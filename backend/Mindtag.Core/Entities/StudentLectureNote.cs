using DayOfWeek = Mindtag.Core.Enums.DayOfWeek;

namespace Mindtag.Core.Entities;

/// <summary>
/// Student's personal workspace for a course lecture/lab folder:
/// unlimited notes, custom schedule timing, video links, and media attachments.
/// </summary>
public sealed class StudentLectureNote
{
    public Guid Id { get; set; }
    public Guid StudentId { get; set; }
    public Guid CourseId { get; set; }
    public Guid FolderId { get; set; }

    public string Title { get; set; } = string.Empty;
    public string Content { get; set; } = string.Empty;

    public DayOfWeek? ScheduledDay { get; set; }
    public string? StartTime { get; set; }
    public string? EndTime { get; set; }
    public string? Room { get; set; }
    public string? SessionKind { get; set; } // "Lecture" | "Lab" | "Section"

    /// <summary>JSON serialized array of VideoLinkDTO.</summary>
    public string VideoLinksJson { get; set; } = "[]";

    public DateTime CreatedAt { get; set; }
    public DateTime UpdatedAt { get; set; }

    public User Student { get; set; } = null!;
    public Course Course { get; set; } = null!;
    public CourseFolder Folder { get; set; } = null!;
    public ICollection<StudentNoteAttachment> Attachments { get; set; } = new List<StudentNoteAttachment>();
}
