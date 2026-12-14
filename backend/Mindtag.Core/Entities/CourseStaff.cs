namespace Mindtag.Core.Entities;

/// <summary>
/// Assigns additional teaching staff (e.g., Teaching Assistants or co-instructors) to a course.
/// </summary>
public sealed class CourseStaff
{
    public Guid Id { get; set; }
    public Guid CourseId { get; set; }
    public Guid UserId { get; set; }
    public DateTime AssignedAt { get; set; }

    public Course Course { get; set; } = null!;
    public User User { get; set; } = null!;
}
