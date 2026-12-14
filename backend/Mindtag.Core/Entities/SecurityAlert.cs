namespace Mindtag.Core.Entities;

public sealed class SecurityAlert
{
    public Guid Id { get; set; }
    public string Rule { get; set; } = string.Empty;
    public string DeduplicationKey { get; set; } = string.Empty;
    public string Severity { get; set; } = "High";
    public string State { get; set; } = "Open";
    public string Guidance { get; set; } = string.Empty;
    public int OccurrenceCount { get; set; }
    public DateTime FirstOccurredAtUtc { get; set; }
    public DateTime LastOccurredAtUtc { get; set; }
    public Guid? OwnerUserId { get; set; }
    public Guid? AcknowledgedByUserId { get; set; }
    public DateTime? AcknowledgedAtUtc { get; set; }
    public Guid? ResolvedByUserId { get; set; }
    public DateTime? ResolvedAtUtc { get; set; }
    public string? Note { get; set; }
    public DateTime UpdatedAtUtc { get; set; }
}
