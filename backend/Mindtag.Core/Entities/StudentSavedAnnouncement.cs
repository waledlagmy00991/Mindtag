namespace Mindtag.Core.Entities;

/// <summary>
/// Private per-student bookmark for saving announcements/posts to Profile -> Saved Posts.
/// </summary>
public sealed class StudentSavedAnnouncement
{
    public Guid Id { get; set; }
    public Guid StudentId { get; set; }
    public Guid AnnouncementId { get; set; }
    public DateTime SavedAt { get; set; }

    public User Student { get; set; } = null!;
    public Announcement Announcement { get; set; } = null!;
}
