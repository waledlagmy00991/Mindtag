namespace Mindtag.Core.Entities;

public sealed class DeviceSecurityCase
{
    public Guid Id { get; set; }
    public Guid FirstUserId { get; set; }
    public Guid SecondUserId { get; set; }
    public string FirstDeviceId { get; set; } = string.Empty;
    public string SecondDeviceId { get; set; } = string.Empty;
    public string FirstDeviceFingerprint { get; set; } = string.Empty;
    public string SecondDeviceFingerprint { get; set; } = string.Empty;
    public string FirstPlatform { get; set; } = string.Empty;
    public string SecondPlatform { get; set; } = string.Empty;
    public string State { get; set; } = "Pending";
    public string? ReviewNote { get; set; }
    public Guid? ReviewedByUserId { get; set; }
    public DateTime CreatedAtUtc { get; set; }
    public DateTime? ReviewedAtUtc { get; set; }
}
