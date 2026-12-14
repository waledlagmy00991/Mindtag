using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Mindtag.Core.Entities;
using Mindtag.Core.Enums;
using Mindtag.Core.Interfaces;
using Mindtag.Infrastructure.Data;

namespace Mindtag.Infrastructure.Jobs;

/// <summary>
/// Background Hangfire job that asynchronously fans out in-app & push notifications
/// for new official posts in 500-user chunks so publishing never blocks HTTP requests.
/// </summary>
public sealed class AnnouncementNotificationJob
{
    private readonly AppDbContext _db;
    private readonly IFcmService _fcm;

    public AnnouncementNotificationJob(AppDbContext db, IFcmService fcm)
    {
        _db = db;
        _fcm = fcm;
    }

    public async Task ExecuteAsync(Guid announcementId)
    {
        var post = await _db.Announcements
            .AsNoTracking()
            .Include(a => a.TargetCourses)
            .FirstOrDefaultAsync(a => a.Id == announcementId && a.IsPublished);

        if (post == null) return;

        IQueryable<User> recipientQuery = _db.Users
            .AsNoTracking()
            .Include(u => u.StudentProfile)
            .Where(u => u.IsActive && u.Role == UserRole.Student);

        if (!post.IsGlobal)
        {
            var courseIds = post.TargetCourses.Select(tc => tc.CourseId).ToList();
            if (post.CourseId.HasValue && !courseIds.Contains(post.CourseId.Value))
                courseIds.Add(post.CourseId.Value);

            if (courseIds.Count == 0) return;

            var enrolledUserIds = await _db.Enrollments
                .Where(e => courseIds.Contains(e.CourseId))
                .Select(e => e.StudentId)
                .Distinct()
                .ToListAsync();

            recipientQuery = recipientQuery.Where(u => enrolledUserIds.Contains(u.Id));
        }

        if (!string.IsNullOrWhiteSpace(post.TargetFaculty))
        {
            var fac = post.TargetFaculty.Trim().ToLowerInvariant();
            recipientQuery = recipientQuery.Where(u =>
                u.StudentProfile != null &&
                !string.IsNullOrEmpty(u.StudentProfile.FacultyName) &&
                u.StudentProfile.FacultyName.ToLower() == fac);
        }

        if (!string.IsNullOrWhiteSpace(post.TargetDepartment))
        {
            var dept = post.TargetDepartment.Trim().ToLowerInvariant();
            recipientQuery = recipientQuery.Where(u =>
                u.StudentProfile != null && u.StudentProfile.Department.ToLower() == dept);
        }

        if (post.TargetYear.HasValue)
        {
            var yr = post.TargetYear.Value;
            recipientQuery = recipientQuery.Where(u =>
                u.StudentProfile != null && u.StudentProfile.Year == yr);
        }

        if (!string.IsNullOrWhiteSpace(post.TargetGroupLabel))
        {
            var grp = post.TargetGroupLabel.Trim().ToLowerInvariant();
            recipientQuery = recipientQuery.Where(u =>
                u.StudentProfile != null &&
                !string.IsNullOrEmpty(u.StudentProfile.SectionGroup) &&
                u.StudentProfile.SectionGroup.ToLower() == grp);
        }

        var recipients = await recipientQuery
            .Select(u => new { u.Id, u.FcmToken })
            .ToListAsync();

        if (recipients.Count == 0) return;

        var payloadJson = JsonSerializer.Serialize(new
        {
            announcementId = post.Id.ToString(),
            category = post.Category.ToString(),
            courseId = post.CourseId?.ToString()
        });

        var title = post.Title;
        var shortBody = post.Body.Length > 180 ? post.Body[..177] + "..." : post.Body;
        var now = DateTime.UtcNow;

        var pushData = new Dictionary<string, string>
        {
            ["announcementId"] = post.Id.ToString(),
            ["category"] = post.Category.ToString()
        };

        const int batchSize = 500;
        foreach (var chunk in recipients.Chunk(batchSize))
        {
            var notifications = chunk.Select(r => new Notification
            {
                Id = Guid.NewGuid(),
                UserId = r.Id,
                Type = NotificationType.Announcement,
                Title = title,
                Body = shortBody,
                Data = payloadJson,
                IsRead = false,
                ExpiresAt = now.AddDays(30),
                CreatedAt = now
            }).ToList();

            await _db.Notifications.AddRangeAsync(notifications);
            await _db.SaveChangesAsync();
            _db.ChangeTracker.Clear();

            var batchTokens = chunk
                .Where(x => !string.IsNullOrWhiteSpace(x.FcmToken))
                .Select(x => x.FcmToken!)
                .ToList();

            if (batchTokens.Count > 0)
            {
                try
                {
                    await _fcm.SendMulticastAsync(batchTokens, title, shortBody, pushData);
                }
                catch
                {
                    // Non-fatal push error
                }
            }
        }
    }
}
