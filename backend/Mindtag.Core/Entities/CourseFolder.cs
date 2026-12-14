namespace Mindtag.Core.Entities;

/// <summary>
/// Represents a folder inside a course (e.g., Lectures, Labs, Sections, Week 1).
/// Doctors and Admins control structure and visibility to students.
/// </summary>
public sealed class CourseFolder
{
    public Guid Id { get; set; }
    public Guid CourseId { get; set; }
    public Guid? ParentFolderId { get; set; }

    public string Name { get; set; } = string.Empty;

    /// <summary>Lecture | Lab | Section | Resource | Custom</summary>
    public string FolderType { get; set; } = "Lecture";

    public string? Description { get; set; }
    public int SortOrder { get; set; } = 0;
    public bool IsVisibleToStudents { get; set; } = true;
    public Guid CreatedByUserId { get; set; }
    public DateTime CreatedAt { get; set; }
    public DateTime UpdatedAt { get; set; }

    public Course Course { get; set; } = null!;
    public CourseFolder? ParentFolder { get; set; }
    public ICollection<CourseFolder> SubFolders { get; set; } = new List<CourseFolder>();
    public ICollection<CourseMaterial> Materials { get; set; } = new List<CourseMaterial>();
}
