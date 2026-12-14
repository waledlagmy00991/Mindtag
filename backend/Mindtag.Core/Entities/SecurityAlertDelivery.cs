namespace Mindtag.Core.Entities;

public sealed class SecurityAlertDelivery
{
    public Guid Id { get; set; }
    public Guid AlertId { get; set; }
    public int AttemptCount { get; set; }
    public DateTime NextAttemptAtUtc { get; set; }
    public DateTime? DeliveredAtUtc { get; set; }
    public string State { get; set; } = "Pending";
    public string? FailureCode { get; set; }
}
