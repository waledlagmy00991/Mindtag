namespace Mindtag.Core.Entities;

/// <summary>
/// A persistent chat thread owned strictly by a single Doctor, TA, or Admin user.
/// </summary>
public sealed class AssistantConversation
{
    public Guid Id { get; set; }
    public Guid OwnerUserId { get; set; }
    public string OwnerRole { get; set; } = string.Empty;
    public string Title { get; set; } = "New Conversation";
    public DateTime CreatedAt { get; set; }
    public DateTime UpdatedAt { get; set; }

    public User OwnerUser { get; set; } = null!;
    public ICollection<AssistantMessage> Messages { get; set; } = new List<AssistantMessage>();
    public ICollection<AssistantPendingAction> PendingActions { get; set; } = new List<AssistantPendingAction>();
}

/// <summary>
/// A single turn in an AssistantConversation.
/// </summary>
public sealed class AssistantMessage
{
    public Guid Id { get; set; }
    public Guid ConversationId { get; set; }
    public string Role { get; set; } = "user"; // user | assistant
    public string Content { get; set; } = string.Empty;
    public string? AttachmentsJson { get; set; }
    public string? RichBlocksJson { get; set; }
    public Guid? PendingActionId { get; set; }
    public DateTime CreatedAt { get; set; }

    public AssistantConversation Conversation { get; set; } = null!;
}

/// <summary>
/// Long-term persistent memory scoped strictly to a single OwnerUserId across sessions.
/// Stores preferred name/salutation, preferences, and remembered notes.
/// </summary>
public sealed class AssistantUserMemory
{
    public Guid Id { get; set; }
    public Guid OwnerUserId { get; set; }
    public string? PreferredName { get; set; }
    public string? CustomNotesJson { get; set; }
    public DateTime UpdatedAt { get; set; }

    public User OwnerUser { get; set; } = null!;
}

/// <summary>
/// Server-side staged write/mutation awaiting explicit user click confirmation.
/// Never executable by anyone other than OwnerUserId.
/// </summary>
public sealed class AssistantPendingAction
{
    public Guid Id { get; set; }
    public Guid ConversationId { get; set; }
    public Guid OwnerUserId { get; set; }
    public string ToolName { get; set; } = string.Empty;
    public string SummaryTitle { get; set; } = string.Empty;
    public string SummaryDetailsJson { get; set; } = "{}";
    public string ArgumentsJson { get; set; } = "{}";
    public string Status { get; set; } = "Pending"; // Pending | Confirmed | Cancelled | Expired
    public string? ResultMessage { get; set; }
    public DateTime CreatedAt { get; set; }
    public DateTime ExpiresAt { get; set; }
    public DateTime? ResolvedAt { get; set; }

    public AssistantConversation Conversation { get; set; } = null!;
}
