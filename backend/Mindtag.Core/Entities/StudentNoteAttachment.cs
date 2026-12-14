namespace Mindtag.Core.Entities;

/// <summary>
/// Image or audio recording attached by a student inside a lecture/lab workspace.
/// </summary>
public sealed class StudentNoteAttachment
{
    public Guid Id { get; set; }
    public Guid NoteId { get; set; }
    public Guid StudentId { get; set; }

    /// <summary>Image | Audio</summary>
    public string Type { get; set; } = "Image";

    public string FileName { get; set; } = string.Empty;
    public string FileUrl { get; set; } = string.Empty;
    public string? ContentType { get; set; }
    public long FileSizeBytes { get; set; }
    public int? DurationSeconds { get; set; }
    public string? Caption { get; set; }
    public DateTime CreatedAt { get; set; }

    public StudentLectureNote Note { get; set; } = null!;
}
