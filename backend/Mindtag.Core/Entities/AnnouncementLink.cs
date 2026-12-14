namespace Mindtag.Core.Entities;

/// <summary>
/// Validated HTTP/HTTPS external link attached to an announcement/post.
/// </summary>
public sealed class AnnouncementLink
{
    public Guid Id { get; set; }
    public Guid AnnouncementId { get; set; }
    public int OrderIndex { get; set; }
    public string Label { get; set; } = string.Empty;
    public string Url { get; set; } = string.Empty;

    public Announcement Announcement { get; set; } = null!;
}
