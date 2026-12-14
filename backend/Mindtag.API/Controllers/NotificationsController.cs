using System.Security.Claims;
using System.Text.Json;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Mindtag.API.Auth;
using Mindtag.API.Extensions;
using Mindtag.Core.Entities;
using Mindtag.Core.Enums;
using Mindtag.Core.Exceptions;
using Mindtag.Core.Interfaces;
using Mindtag.Infrastructure.Data;

namespace Mindtag.API.Controllers;

[Authorize]
[ApiController]
[Route("notifications")]
public sealed class NotificationsController : ControllerBase
{
    private readonly INotificationService _notificationService;
    private readonly INotificationRepository _notificationRepo;
    private readonly IFcmService _fcm;
    private readonly IWebSocketNotifier _notifier;
    private readonly AppDbContext _db;

    public NotificationsController(
        INotificationService notificationService,
        INotificationRepository notificationRepo,
        IFcmService fcm,
        IWebSocketNotifier notifier,
        AppDbContext db)
    {
        _notificationService = notificationService;
        _notificationRepo = notificationRepo;
        _fcm = fcm;
        _notifier = notifier;
        _db = db;
    }

    public sealed record SendQuickNotificationRequest(
        string Title,
        string Body,
        bool IsGlobal = false,
        List<Guid>? CourseIds = null,
        string? TargetFaculty = null,
        string? TargetDepartment = null,
        int? TargetYear = null,
        string? TargetGroupLabel = null,
        string? ActionUrl = null,
        string? ActionLabel = null,
        bool Urgent = false);

    /// <summary>POST /notifications/send — Send a direct Quick Alert (Push + Alerts Modal) WITHOUT creating a Campus Feed post.</summary>
    [AuthorizeRoles("Doctor", "TeachingAssistant", "Admin")]
    [HttpPost("send")]
    public async Task<IActionResult> SendQuickAlert([FromBody] SendQuickNotificationRequest req)
    {
        var senderId = HttpContext.GetCurrentUserId();
        var roleStr = User.FindFirstValue(ClaimTypes.Role) ?? nameof(UserRole.Student);
        Enum.TryParse<UserRole>(roleStr, true, out var senderRole);

        var title = (req.Title ?? string.Empty).Trim();
        var body = (req.Body ?? string.Empty).Trim();
        if (string.IsNullOrWhiteSpace(title) || title.Length > 200)
            throw new AppException("VALIDATION_ERROR", "Notification title is required (<= 200 chars).");
        if (string.IsNullOrWhiteSpace(body) || body.Length > 2000)
            throw new AppException("VALIDATION_ERROR", "Notification message is required (<= 2000 chars).");

        string? safeUrl = null;
        if (!string.IsNullOrWhiteSpace(req.ActionUrl))
        {
            if (!Uri.TryCreate(req.ActionUrl.Trim(), UriKind.Absolute, out var uri) ||
                (uri.Scheme != Uri.UriSchemeHttp && uri.Scheme != Uri.UriSchemeHttps))
            {
                throw new AppException("VALIDATION_ERROR", "Link URL must be a valid http:// or https:// address.");
            }
            safeUrl = uri.ToString();
        }
        if (req.ActionLabel?.Length > 100)
            throw new AppException("VALIDATION_ERROR", "Action label must be 100 characters or fewer.");
        if (req.TargetYear is < 0 or > 20)
            throw new AppException("VALIDATION_ERROR", "Target year must be between 1 and 20.");
        if (req.CourseIds?.Count > 100)
            throw new AppException("VALIDATION_ERROR", "An alert may target at most 100 courses.");

        var targetCourseIds = (req.CourseIds ?? new List<Guid>()).Where(id => id != Guid.Empty).Distinct().ToList();

        if (req.IsGlobal)
        {
            if (senderRole != UserRole.Admin)
                throw new AppException("FORBIDDEN", "Only administrators can send university-wide alerts.");
        }
        else
        {
            if (targetCourseIds.Count == 0)
                throw new AppException("VALIDATION_ERROR", "Select at least one course (or choose University-Wide if Admin).");

            if (senderRole != UserRole.Admin)
            {
                var owned = await _db.Courses
                    .Where(c => c.IsActive && c.DoctorId == senderId)
                    .Select(c => c.Id)
                    .ToListAsync();
                var staff = await _db.CourseStaff
                    .Where(cs => cs.UserId == senderId && cs.Course.IsActive)
                    .Select(cs => cs.CourseId)
                    .ToListAsync();
                var authorizedSet = owned.Concat(staff).ToHashSet();

                if (targetCourseIds.Any(cid => !authorizedSet.Contains(cid)))
                    throw new AppException("FORBIDDEN", "You can only send alerts to courses you are assigned to.");
            }
        }

        IQueryable<User> studentQuery = _db.Users
            .AsNoTracking()
            .Include(u => u.StudentProfile)
            .Where(u => u.IsActive && u.Role == UserRole.Student);

        if (!req.IsGlobal)
        {
            var enrolledStudentIds = await _db.Enrollments
                .Where(e => targetCourseIds.Contains(e.CourseId))
                .Select(e => e.StudentId)
                .Distinct()
                .ToListAsync();

            studentQuery = studentQuery.Where(u => enrolledStudentIds.Contains(u.Id));
        }

        if (!string.IsNullOrWhiteSpace(req.TargetFaculty))
        {
            var fac = req.TargetFaculty.Trim().ToLowerInvariant();
            studentQuery = studentQuery.Where(u =>
                u.StudentProfile != null &&
                !string.IsNullOrEmpty(u.StudentProfile.FacultyName) &&
                u.StudentProfile.FacultyName.ToLower() == fac);
        }

        if (!string.IsNullOrWhiteSpace(req.TargetDepartment))
        {
            var dept = req.TargetDepartment.Trim().ToLowerInvariant();
            studentQuery = studentQuery.Where(u =>
                u.StudentProfile != null && u.StudentProfile.Department.ToLower() == dept);
        }

        if (req.TargetYear.HasValue && req.TargetYear.Value > 0)
        {
            var yr = req.TargetYear.Value;
            studentQuery = studentQuery.Where(u =>
                u.StudentProfile != null && u.StudentProfile.Year == yr);
        }

        if (!string.IsNullOrWhiteSpace(req.TargetGroupLabel))
        {
            var grp = req.TargetGroupLabel.Trim().ToLowerInvariant();
            studentQuery = studentQuery.Where(u =>
                u.StudentProfile != null &&
                !string.IsNullOrEmpty(u.StudentProfile.SectionGroup) &&
                u.StudentProfile.SectionGroup.ToLower() == grp);
        }

        if (await studentQuery.CountAsync() > 100_000)
            throw new AppException("VALIDATION_ERROR", "The alert audience exceeds the supported recipient limit.");
        var recipients = await studentQuery.Select(u => new { u.Id, u.FcmToken }).ToListAsync();

        var sender = await _db.Users.AsNoTracking()
            .Where(u => u.Id == senderId)
            .Select(u => u.FullName)
            .FirstOrDefaultAsync() ?? "Staff";

        var courseCodes = targetCourseIds.Count > 0
            ? await _db.Courses.AsNoTracking().Where(c => targetCourseIds.Contains(c.Id)).Select(c => c.Code).ToListAsync()
            : new List<string>();

        var payloadJson = JsonSerializer.Serialize(new
        {
            kind = "QuickAlert",
            urgent = req.Urgent,
            senderName = sender,
            senderRole = senderRole.ToString(),
            courseCodes,
            actionUrl = safeUrl,
            actionLabel = string.IsNullOrWhiteSpace(req.ActionLabel) ? null : req.ActionLabel.Trim()
        });

        var formattedTitle = title;
        var now = DateTime.UtcNow;
        var notifType = req.Urgent ? NotificationType.AttendanceUpdate : NotificationType.LectureReminder;

        const int batchSize = 500;
        foreach (var chunk in recipients.Chunk(batchSize))
        {
            var rows = chunk.Select(r => new Notification
            {
                Id = Guid.NewGuid(),
                UserId = r.Id,
                Type = notifType,
                Title = formattedTitle,
                Body = body,
                Data = payloadJson,
                IsRead = false,
                ExpiresAt = now.AddDays(14),
                CreatedAt = now
            }).ToList();

            await _db.Notifications.AddRangeAsync(rows);
            await _db.SaveChangesAsync();

            foreach (var row in rows)
            {
                await _notifier.SendToUserAsync(row.UserId.ToString(), "NewNotification", new
                {
                    id = row.Id,
                    type = row.Type.ToString(),
                    title = row.Title,
                    body = row.Body,
                    data = row.Data,
                    isRead = false,
                    createdAt = row.CreatedAt
                });
            }

            foreach (var rec in chunk.Where(x => !string.IsNullOrWhiteSpace(x.FcmToken)))
            {
                try
                {
                    await _fcm.SendAsync(rec.FcmToken!, formattedTitle, body, new Dictionary<string, string>
                    {
                        ["kind"] = "QuickAlert",
                        ["actionUrl"] = safeUrl ?? ""
                    });
                }
                catch { }
            }
        }

        return Ok(new
        {
            success = true,
            data = new
            {
                recipientCount = recipients.Count,
                title = formattedTitle,
                sentAt = now
            }
        });
    }

    /// <summary>GET /notifications — paginated list for current user</summary>
    [HttpGet]
    public async Task<IActionResult> GetNotifications([FromQuery] int page = 1, [FromQuery] int limit = 30)
    {
        page = Math.Clamp(page, 1, 10_000);
        limit = Math.Clamp(limit, 1, 100);
        var userId = HttpContext.GetCurrentUserId();
        var (items, total) = await _notificationService.GetMyHistoryAsync(userId, page, limit);
        return Ok(new { success = true, data = new { items, total, page, limit } });
    }

    /// <summary>PATCH|POST /notifications/:id/read — mark single notification as read</summary>
    [HttpPatch("{id}/read")]
    [HttpPost("{id}/read")]
    public async Task<IActionResult> MarkAsRead(Guid id)
    {
        var userId = HttpContext.GetCurrentUserId();
        var item = await _db.Notifications.FirstOrDefaultAsync(n => n.Id == id && n.UserId == userId);
        if (item != null && !item.IsRead)
        {
            item.IsRead = true;
            await _db.SaveChangesAsync();
        }
        return Ok(new { success = true, message = "Notification marked as read." });
    }

    /// <summary>PATCH|POST /notifications/read-all — mark all notifications as read</summary>
    [HttpPatch("read-all")]
    [HttpPost("read-all")]
    public async Task<IActionResult> MarkAllAsRead()
    {
        var userId = HttpContext.GetCurrentUserId();
        await _notificationService.ReadAllAsync(userId);
        return Ok(new { success = true, message = "All notifications marked as read." });
    }

    /// <summary>DELETE /notifications/:id — delete a notification (strict owner check)</summary>
    [HttpDelete("{id}")]
    public async Task<IActionResult> Delete(Guid id)
    {
        var userId = HttpContext.GetCurrentUserId();
        var item = await _db.Notifications.FirstOrDefaultAsync(n => n.Id == id && n.UserId == userId);
        if (item != null)
        {
            _db.Notifications.Remove(item);
            await _db.SaveChangesAsync();
        }
        return Ok(new { success = true, message = "Notification deleted." });
    }
}
