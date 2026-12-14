namespace Mindtag.Core.Entities;

public sealed class SecurityAlertEvent
{
    public Guid Id { get; set; }
    public Guid AlertId { get; set; }
    public Guid? AuditLogId { get; set; }
    public DateTime OccurredAtUtc { get; set; }
    public string? SafeCorrelationId { get; set; }
}
