namespace Mindtag.Core.Entities;

public sealed class SecurityAlertAction
{
    public Guid Id { get; set; }
    public Guid AlertId { get; set; }
    public Guid? ActorUserId { get; set; }
    public string Action { get; set; } = string.Empty;
    public Guid? OwnerUserId { get; set; }
    public string? Note { get; set; }
    public DateTime CreatedAtUtc { get; set; }
}
