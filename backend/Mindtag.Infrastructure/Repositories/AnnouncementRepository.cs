using System.Text;
using Microsoft.EntityFrameworkCore;
using Mindtag.Core.Entities;
using Mindtag.Core.Enums;
using Mindtag.Core.Interfaces;
using Mindtag.Infrastructure.Data;

namespace Mindtag.Infrastructure.Repositories;

public sealed class AnnouncementRepository : IAnnouncementRepository
{
    private readonly AppDbContext _db;

    public AnnouncementRepository(AppDbContext db)
    {
        _db = db;
    }

    public async Task<Announcement> CreateAsync(Announcement announcement)
    {
        _db.Announcements.Add(announcement);
        await _db.SaveChangesAsync();
        return announcement;
    }

    public async Task<Announcement?> GetByIdWithDetailsAsync(Guid id)
    {
        return await _db.Announcements
            .Include(a => a.Course)
            .Include(a => a.Author)
                .ThenInclude(u => u.DoctorProfile)
            .Include(a => a.TargetCourses)
                .ThenInclude(tc => tc.Course)
            .Include(a => a.MediaItems)
            .Include(a => a.Links)
            .AsSplitQuery()
            .FirstOrDefaultAsync(a => a.Id == id);
    }

    public async Task UpdateAsync(Announcement announcement)
    {
        announcement.UpdatedAt = DateTime.UtcNow;
        await _db.SaveChangesAsync();
    }

    public async Task DeleteAsync(Announcement announcement)
    {
        _db.Announcements.Remove(announcement);
        await _db.SaveChangesAsync();
    }

    public async Task<List<Announcement>> GetByIdsAsync(IEnumerable<Guid> ids)
    {
        var idList = ids.Distinct().ToList();
        return await _db.Announcements
            .Include(a => a.TargetCourses)
            .Where(a => idList.Contains(a.Id))
            .ToListAsync();
    }

    public async Task<(IReadOnlyCollection<Announcement> items, int total)> GetAsync(Guid? courseId, int page, int limit)
    {
        var query = BaseDetailQuery().Where(a => a.IsPublished);

        if (courseId.HasValue)
        {
            var cid = courseId.Value;
            query = query.Where(a => a.CourseId == cid || a.TargetCourses.Any(tc => tc.CourseId == cid));
        }

        var total = await query.CountAsync();
        var items = await query
            .OrderByDescending(a => a.IsPinned)
            .ThenBy(a => a.SortOrder)
            .ThenByDescending(a => a.CreatedAt)
            .ThenByDescending(a => a.Id)
            .Skip((page - 1) * limit)
            .Take(limit)
            .AsNoTracking()
            .AsSplitQuery()
            .ToListAsync();

        return (items, total);
    }

    public async Task<(IReadOnlyCollection<Announcement> items, string? nextCursor, bool hasMore)> GetStudentFeedCursorAsync(
        IReadOnlyCollection<Guid> enrolledCourseIds,
        string? studentFaculty,
        string? studentDepartment,
        int? studentYear,
        string? studentSectionGroup,
        AnnouncementCategory? category,
        Guid? filterCourseId,
        string? cursor,
        int limit)
    {
        var query = ApplyStudentVisibilityFilter(BaseDetailQuery(), enrolledCourseIds, studentFaculty, studentDepartment, studentYear, studentSectionGroup);

        if (category.HasValue)
            query = query.Where(a => a.Category == category.Value);

        if (filterCourseId.HasValue)
        {
            var cid = filterCourseId.Value;
            query = query.Where(a => a.CourseId == cid || a.TargetCourses.Any(tc => tc.CourseId == cid));
        }

        // Order key: (IsPinned DESC, SortOrder ASC, CreatedAt DESC, Id DESC)
        if (TryDecodeCursor(cursor, out var cPinned, out var cSortOrder, out var cCreatedAt, out var cId))
        {
            query = query.Where(a =>
                (cPinned && !a.IsPinned) ||
                (a.IsPinned == cPinned && a.SortOrder > cSortOrder) ||
                (a.IsPinned == cPinned && a.SortOrder == cSortOrder && a.CreatedAt < cCreatedAt) ||
                (a.IsPinned == cPinned && a.SortOrder == cSortOrder && a.CreatedAt == cCreatedAt && a.Id.CompareTo(cId) < 0));
        }

        var rows = await query
            .OrderByDescending(a => a.IsPinned)
            .ThenBy(a => a.SortOrder)
            .ThenByDescending(a => a.CreatedAt)
            .ThenByDescending(a => a.Id)
            .Take(limit + 1)
            .AsNoTracking()
            .AsSplitQuery()
            .ToListAsync();

        var hasMore = rows.Count > limit;
        if (hasMore)
            rows = rows.Take(limit).ToList();

        string? nextCursor = null;
        if (hasMore && rows.Count > 0)
        {
            var last = rows[^1];
            nextCursor = EncodeCursor(last.IsPinned, last.SortOrder, last.CreatedAt, last.Id);
        }

        return (rows, nextCursor, hasMore);
    }

    public async Task<(IReadOnlyCollection<Announcement> items, int total)> GetManageableAsync(
        Guid userId,
        UserRole role,
        IReadOnlyCollection<Guid> authorizedCourseIds,
        AnnouncementCategory? category,
        Guid? courseId,
        int page,
        int limit)
    {
        var query = BaseDetailQuery();

        if (role != UserRole.Admin)
        {
            query = query.Where(a =>
                (a.CourseId.HasValue && authorizedCourseIds.Contains(a.CourseId.Value)) ||
                a.TargetCourses.Any(tc => authorizedCourseIds.Contains(tc.CourseId)));
        }

        if (category.HasValue)
            query = query.Where(a => a.Category == category.Value);

        if (courseId.HasValue)
        {
            var cid = courseId.Value;
            query = query.Where(a => a.CourseId == cid || a.TargetCourses.Any(tc => tc.CourseId == cid));
        }

        var total = await query.CountAsync();
        var items = await query
            .OrderByDescending(a => a.IsPinned)
            .ThenBy(a => a.SortOrder)
            .ThenByDescending(a => a.CreatedAt)
            .ThenByDescending(a => a.Id)
            .Skip((page - 1) * limit)
            .Take(limit)
            .AsNoTracking()
            .AsSplitQuery()
            .ToListAsync();

        return (items, total);
    }

    public async Task<List<Guid>> GetBookmarkedIdsAsync(Guid studentId)
    {
        return await _db.StudentSavedAnnouncements
            .AsNoTracking()
            .Where(s => s.StudentId == studentId)
            .OrderByDescending(s => s.SavedAt)
            .Select(s => s.AnnouncementId)
            .ToListAsync();
    }

    public async Task<(IReadOnlyCollection<Announcement> items, int total)> GetBookmarkedAnnouncementsAsync(
        Guid studentId,
        IReadOnlyCollection<Guid> enrolledCourseIds,
        string? studentFaculty,
        string? studentDepartment,
        int? studentYear,
        string? studentSectionGroup,
        int page,
        int limit)
    {
        var savedIds = _db.StudentSavedAnnouncements
            .Where(s => s.StudentId == studentId)
            .Select(s => s.AnnouncementId);

        var query = ApplyStudentVisibilityFilter(BaseDetailQuery(), enrolledCourseIds, studentFaculty, studentDepartment, studentYear, studentSectionGroup)
            .Where(a => savedIds.Contains(a.Id));

        var total = await query.CountAsync();
        var items = await query
            .OrderByDescending(a => a.IsPinned)
            .ThenBy(a => a.SortOrder)
            .ThenByDescending(a => a.CreatedAt)
            .Skip((page - 1) * limit)
            .Take(limit)
            .AsNoTracking()
            .AsSplitQuery()
            .ToListAsync();

        return (items, total);
    }

    public async Task<bool> AddBookmarkAsync(Guid studentId, Guid announcementId)
    {
        var exists = await _db.StudentSavedAnnouncements
            .AnyAsync(s => s.StudentId == studentId && s.AnnouncementId == announcementId);
        if (exists) return false;

        _db.StudentSavedAnnouncements.Add(new StudentSavedAnnouncement
        {
            Id = Guid.NewGuid(),
            StudentId = studentId,
            AnnouncementId = announcementId,
            SavedAt = DateTime.UtcNow
        });
        await _db.SaveChangesAsync();
        return true;
    }

    public async Task<bool> RemoveBookmarkAsync(Guid studentId, Guid announcementId)
    {
        var existing = await _db.StudentSavedAnnouncements
            .FirstOrDefaultAsync(s => s.StudentId == studentId && s.AnnouncementId == announcementId);
        if (existing == null) return false;

        _db.StudentSavedAnnouncements.Remove(existing);
        await _db.SaveChangesAsync();
        return true;
    }

    private IQueryable<Announcement> BaseDetailQuery()
    {
        return _db.Announcements
            .Include(a => a.Course)
            .Include(a => a.Author)
                .ThenInclude(u => u.DoctorProfile)
            .Include(a => a.TargetCourses)
                .ThenInclude(tc => tc.Course)
            .Include(a => a.MediaItems)
            .Include(a => a.Links);
    }

    private static IQueryable<Announcement> ApplyStudentVisibilityFilter(
        IQueryable<Announcement> query,
        IReadOnlyCollection<Guid> enrolledCourseIds,
        string? studentFaculty,
        string? studentDepartment,
        int? studentYear,
        string? studentSectionGroup)
    {
        var facultyNorm = studentFaculty?.Trim().ToLowerInvariant();
        var deptNorm = studentDepartment?.Trim().ToLowerInvariant();
        var groupNorm = studentSectionGroup?.Trim().ToLowerInvariant();

        return query.Where(a =>
            a.IsPublished &&
            (a.IsGlobal ||
             (a.CourseId.HasValue && enrolledCourseIds.Contains(a.CourseId.Value)) ||
             a.TargetCourses.Any(tc => enrolledCourseIds.Contains(tc.CourseId))) &&
            (string.IsNullOrEmpty(a.TargetFaculty) ||
             (facultyNorm != null && a.TargetFaculty.ToLower() == facultyNorm)) &&
            (string.IsNullOrEmpty(a.TargetDepartment) ||
             (deptNorm != null && a.TargetDepartment.ToLower() == deptNorm)) &&
            (!a.TargetYear.HasValue || (studentYear.HasValue && a.TargetYear.Value == studentYear.Value)) &&
            (string.IsNullOrEmpty(a.TargetGroupLabel) ||
             (groupNorm != null && a.TargetGroupLabel.ToLower() == groupNorm)));
    }

    private static string EncodeCursor(bool isPinned, int sortOrder, DateTime createdAt, Guid id)
    {
        var raw = $"{(isPinned ? 1 : 0)}|{sortOrder}|{createdAt.Ticks}|{id}";
        return Convert.ToBase64String(Encoding.UTF8.GetBytes(raw))
            .TrimEnd('=')
            .Replace('+', '-')
            .Replace('/', '_');
    }

    private static bool TryDecodeCursor(string? cursor, out bool isPinned, out int sortOrder, out DateTime createdAt, out Guid id)
    {
        isPinned = false;
        sortOrder = 0;
        createdAt = default;
        id = Guid.Empty;

        if (string.IsNullOrWhiteSpace(cursor)) return false;

        try
        {
            var padded = cursor.Replace('-', '+').Replace('_', '/');
            switch (padded.Length % 4)
            {
                case 2: padded += "=="; break;
                case 3: padded += "="; break;
            }
            var raw = Encoding.UTF8.GetString(Convert.FromBase64String(padded));
            var parts = raw.Split('|');
            if (parts.Length != 4) return false;
            isPinned = parts[0] == "1";
            if (!int.TryParse(parts[1], out sortOrder)) return false;
            if (!long.TryParse(parts[2], out var ticks)) return false;
            createdAt = new DateTime(ticks, DateTimeKind.Utc);
            return Guid.TryParse(parts[3], out id);
        }
        catch
        {
            return false;
        }
    }
}
