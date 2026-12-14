using Mindtag.Core.Enums;

namespace Mindtag.Core.Entities;

/// <summary>Append-only application audit record. Retention is owner-configured.</summary>
public sealed class AuditLog
{
    /// <summary>Primary key.</summary>
    public Guid Id { get; set; }

    /// <summary>Foreign key to the acting user. Null for unauthenticated actions.</summary>
    public Guid? UserId { get; set; }

    /// <summary>The action that was performed.</summary>
    public AuditAction Action { get; set; }

    /// <summary>Optional target entity ID (e.g., sessionId, courseId, target userId).</summary>
    public string? TargetId { get; set; }

    /// <summary>Client IP address at the time of the action.</summary>
    public string? IpAddress { get; set; }

    /// <summary>Raw client User-Agent header (truncated to 200 chars); not a verified device model.</summary>
    public string? UserAgent { get; set; }

    /// <summary>JSON metadata with action-specific details.</summary>
    public string? Metadata { get; set; }

    /// <summary>Whether the action completed successfully.</summary>
    public bool IsSuccess { get; set; }

    /// <summary>Request correlation identifier, when available.</summary>
    public string? CorrelationId { get; set; }

    /// <summary>Normalized route template; query strings are never stored.</summary>
    public string? Route { get; set; }

    /// <summary>HTTP method associated with the event.</summary>
    public string? HttpMethod { get; set; }

    /// <summary>Server-observed response status, when available.</summary>
    public int? StatusCode { get; set; }

    /// <summary>Server-generated event timestamp in UTC.</summary>
    public DateTime CreatedAt { get; set; }

    public string? ActorRole { get; set; }

    public string? IpProvenance { get; set; }
    // ─── Navigation Properties ─────────────────────────────────────────────

    /// <summary>The acting user (null for unauthenticated actions).</summary>
    public User? User { get; set; }
}
