namespace Mindtag.Core.Entities;

/// <summary>
/// Represents a file or external resource uploaded by a doctor or admin inside a CourseFolder.
/// </summary>
public sealed class CourseMaterial
{
    public Guid Id { get; set; }
    public Guid FolderId { get; set; }
    public Guid CourseId { get; set; }

    public string Title { get; set; } = string.Empty;
    public string? Description { get; set; }
    public string? FileName { get; set; }
    public string? FileUrl { get; set; }
    public string? ContentType { get; set; }
    public long FileSizeBytes { get; set; }
    public string? ExternalUrl { get; set; }
    public bool IsVisibleToStudents { get; set; } = true;
    public Guid UploadedByUserId { get; set; }
    public DateTime CreatedAt { get; set; }

    public CourseFolder Folder { get; set; } = null!;
    public Course Course { get; set; } = null!;
}
