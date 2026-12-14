using Mindtag.Core.Entities;
using Mindtag.Core.Enums;

namespace Mindtag.Core.Interfaces;

public interface IAnnouncementRepository
{
    Task<Announcement> CreateAsync(Announcement announcement);
    Task<Announcement?> GetByIdWithDetailsAsync(Guid id);
    Task UpdateAsync(Announcement announcement);
    Task DeleteAsync(Announcement announcement);
    Task<List<Announcement>> GetByIdsAsync(IEnumerable<Guid> ids);

    /// <summary>Legacy offset pagination (kept for backwards compatibility).</summary>
    Task<(IReadOnlyCollection<Announcement> items, int total)> GetAsync(Guid? courseId, int page, int limit);

    /// <summary>Student keyset cursor feed strictly isolated to Global + Enrolled Courses + Cohort rules.</summary>
    Task<(IReadOnlyCollection<Announcement> items, string? nextCursor, bool hasMore)> GetStudentFeedCursorAsync(
        IReadOnlyCollection<Guid> enrolledCourseIds,
        string? studentFaculty,
        string? studentDepartment,
        int? studentYear,
        string? studentSectionGroup,
        AnnouncementCategory? category,
        Guid? filterCourseId,
        string? cursor,
        int limit);

    /// <summary>Management feed for Admin (all) or Doctor/TA (authorized courses + own posts).</summary>
    Task<(IReadOnlyCollection<Announcement> items, int total)> GetManageableAsync(
        Guid userId,
        UserRole role,
        IReadOnlyCollection<Guid> authorizedCourseIds,
        AnnouncementCategory? category,
        Guid? courseId,
        int page,
        int limit);

    /// <summary>Bookmark IDs for O(1) client merge.</summary>
    Task<List<Guid>> GetBookmarkedIdsAsync(Guid studentId);

    /// <summary>Paginated saved posts strictly filtered by current visibility access.</summary>
    Task<(IReadOnlyCollection<Announcement> items, int total)> GetBookmarkedAnnouncementsAsync(
        Guid studentId,
        IReadOnlyCollection<Guid> enrolledCourseIds,
        string? studentFaculty,
        string? studentDepartment,
        int? studentYear,
        string? studentSectionGroup,
        int page,
        int limit);

    Task<bool> AddBookmarkAsync(Guid studentId, Guid announcementId);
    Task<bool> RemoveBookmarkAsync(Guid studentId, Guid announcementId);
}
