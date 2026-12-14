namespace Mindtag.Core.Entities;

public sealed class BackupRecord
{
    public Guid Id { get; set; }
    public string State { get; set; } = "Blocked";
    public string Provider { get; set; } = "";
    public string? ArtifactId { get; set; }
    public string? Sha256 { get; set; }
    public string? FailureCode { get; set; }
    public DateTime StartedAtUtc { get; set; }
    public DateTime? CompletedAtUtc { get; set; }
}
