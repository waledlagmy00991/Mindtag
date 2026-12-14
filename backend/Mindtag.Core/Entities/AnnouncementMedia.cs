namespace Mindtag.Core.Entities;

/// <summary>
/// Image asset attached to an announcement/post carousel.
/// </summary>
public sealed class AnnouncementMedia
{
    public Guid Id { get; set; }
    public Guid AnnouncementId { get; set; }
    public int OrderIndex { get; set; }
    public string Url { get; set; } = string.Empty;
    public string FileName { get; set; } = string.Empty;
    public string ContentType { get; set; } = "image/jpeg";
    public long FileSizeBytes { get; set; }
    public int? Width { get; set; }
    public int? Height { get; set; }

    public Announcement Announcement { get; set; } = null!;
}
