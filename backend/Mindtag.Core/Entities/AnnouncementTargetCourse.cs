namespace Mindtag.Core.Entities;

/// <summary>
/// Maps an announcement/post to one or more authorized target courses.
/// </summary>
public sealed class AnnouncementTargetCourse
{
    public Guid Id { get; set; }
    public Guid AnnouncementId { get; set; }
    public Guid CourseId { get; set; }

    public Announcement Announcement { get; set; } = null!;
    public Course Course { get; set; } = null!;
}
