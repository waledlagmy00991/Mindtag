using Mindtag.Core.Enums;

namespace Mindtag.Core.Entities;

/// <summary>
/// Represents an official university, faculty, or course post/announcement.
/// Strictly read-only broadcast for students (no public likes or comments).
/// </summary>
public sealed class Announcement
{
    public Guid Id { get; set; }

    /// <summary>Legacy single-course link kept for backwards compatibility; null when global or multi-course.</summary>
    public Guid? CourseId { get; set; }

    /// <summary>Private owner reference used for authorization & audit logs (stripped from student DTOs when ShowAuthorInfo is false).</summary>
    public Guid AuthorId { get; set; }

    /// <summary>True when published by Admin to the whole university/cohort regardless of course enrollment.</summary>
    public bool IsGlobal { get; set; }

    /// <summary>Structured post category (General, Exams, Schedules, Academic, Activities, Urgent).</summary>
    public AnnouncementCategory Category { get; set; } = AnnouncementCategory.General;

    /// <summary>When false, post renders cleanly without author name, title, or avatar.</summary>
    public bool ShowAuthorInfo { get; set; } = true;

    /// <summary>Display badge snapshot for the author when ShowAuthorInfo is true (e.g., "University Administration", "Prof.", "TA").</summary>
    public string AuthorRoleLabel { get; set; } = string.Empty;

    /// <summary>Optional department targeting filter.</summary>
    public string? TargetDepartment { get; set; }

    /// <summary>Optional faculty targeting filter.</summary>
    public string? TargetFaculty { get; set; }

    /// <summary>Optional academic year targeting filter (1..6).</summary>
    public int? TargetYear { get; set; }

    /// <summary>Optional cohort/section/group tag (e.g. "Group A", "Section 3").</summary>
    public string? TargetGroupLabel { get; set; }

    public string Title { get; set; } = string.Empty;
    public string Body { get; set; } = string.Empty;

    /// <summary>Pinned posts stay ordered above unpinned posts.</summary>
    public bool IsPinned { get; set; }

    /// <summary>Manual ordering priority controlled by Admin/Doctor/TA (lower appears first).</summary>
    public int SortOrder { get; set; }

    /// <summary>Allows hiding/archiving without permanent deletion.</summary>
    public bool IsPublished { get; set; } = true;

    public DateTime CreatedAt { get; set; }
    public DateTime UpdatedAt { get; set; }

    // ─── Navigation Properties ─────────────────────────────────────────────

    public Course? Course { get; set; }
    public User Author { get; set; } = null!;
    public ICollection<AnnouncementTargetCourse> TargetCourses { get; set; } = new List<AnnouncementTargetCourse>();
    public ICollection<AnnouncementMedia> MediaItems { get; set; } = new List<AnnouncementMedia>();
    public ICollection<AnnouncementLink> Links { get; set; } = new List<AnnouncementLink>();
    public ICollection<StudentSavedAnnouncement> SavedByStudents { get; set; } = new List<StudentSavedAnnouncement>();
}
