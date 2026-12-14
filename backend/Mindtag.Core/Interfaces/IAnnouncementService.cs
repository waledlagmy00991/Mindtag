using Mindtag.Core.DTOs.Announcement;
using Mindtag.Core.Enums;

namespace Mindtag.Core.Interfaces;

public interface IAnnouncementService
{
    Task<AnnouncementDTO> CreateAndNotifyAsync(Guid authorId, CreateAnnouncementRequest request);
    Task<(IReadOnlyCollection<AnnouncementDTO> items, int total)> GetAsync(Guid? courseId, int page, int limit);

    Task<(CursorFeedResponseDTO<AnnouncementDTO>? feed, string etag, bool notModified)> GetFeedForUserAsync(
        Guid userId,
        UserRole role,
        string? category,
        Guid? courseId,
        string? cursor,
        int limit,
        string? ifNoneMatch);

    Task<(AnnouncementDTO? post, string etag, bool notModified)> GetByIdForUserAsync(
        Guid announcementId,
        Guid userId,
        UserRole role,
        string? ifNoneMatch);

    Task<(IReadOnlyCollection<AnnouncementDTO> items, int total)> GetManageableAsync(
        Guid userId,
        UserRole role,
        string? category,
        Guid? courseId,
        int page,
        int limit);

    Task<AnnouncementDTO> UpdateAsync(Guid announcementId, Guid actorId, UserRole actorRole, UpdateAnnouncementRequest request);
    Task<AnnouncementDTO> SetPinnedAsync(Guid announcementId, Guid actorId, UserRole actorRole, bool isPinned);
    Task ReorderAsync(Guid actorId, UserRole actorRole, ReorderAnnouncementsRequest request);
    Task DeleteAsync(Guid announcementId, Guid actorId, UserRole actorRole);

    Task<(IReadOnlyCollection<Guid> ids, string etag, bool notModified)> GetBookmarkIdsAsync(Guid studentId, string? ifNoneMatch);
    Task<(IReadOnlyCollection<AnnouncementDTO> items, int total)> GetBookmarksAsync(Guid studentId, int page, int limit);
    Task AddBookmarkAsync(Guid studentId, Guid announcementId);
    Task RemoveBookmarkAsync(Guid studentId, Guid announcementId);
}
