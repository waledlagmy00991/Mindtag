namespace Mindtag.Core.Entities;

public sealed class DeviceResetRequest
{
    public Guid Id { get; set; }
    public Guid UserId { get; set; }
    public string CurrentDeviceId { get; set; } = string.Empty;
    public string NewDeviceId { get; set; } = string.Empty;
    public string DeviceFingerprint { get; set; } = string.Empty;
    public string Platform { get; set; } = string.Empty;
    public string State { get; set; } = "Pending";
    public string? ReviewNote { get; set; }
    public Guid? ReviewedByUserId { get; set; }
    public DateTime CreatedAtUtc { get; set; }
    public DateTime? ReviewedAtUtc { get; set; }
}
