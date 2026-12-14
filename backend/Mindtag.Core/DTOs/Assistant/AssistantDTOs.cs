using System.Text.Json;

namespace Mindtag.Core.DTOs.Assistant;

// ─── Requests & Attachments ────────────────────────────────────────────────

public sealed record AssistantAttachmentDTO(
    string Url,
    string? FileName = null,
    string? ContentType = null,
    string? Base64Data = null);

public sealed record AssistantChatRequest(
    string Message,
    Guid? ConversationId = null,
    string? PreferredLanguage = "ar",
    List<AssistantAttachmentDTO>? Attachments = null);

public sealed record AssistantProviderConfigRequest(
    string Provider, // Auto | OpenAiCompatible | Gemini | Local
    string? BaseUrl = null,
    string? ApiKey = null,
    string? Model = null);

// ─── Execution Context (Derived Strictly from JWT Claims + User Memory) ─────

public sealed record AssistantExecutionContext(
    Guid UserId,
    string FullName,
    string Email,
    string Role,
    bool IsAdmin,
    IReadOnlySet<Guid> AuthorizedCourseIds,
    string PreferredLanguage,
    string? PreferredName,
    IReadOnlyList<string> RememberedNotes,
    IReadOnlyList<string> PastConversationSummaries,
    IReadOnlyList<AssistantAttachmentDTO> CurrentAttachments)
{
    public string DisplayName => string.IsNullOrWhiteSpace(PreferredName) ? FullName : PreferredName!;
    public bool CanAccessCourse(Guid courseId) => IsAdmin || AuthorizedCourseIds.Contains(courseId);
}

// ─── Rich UI Blocks & Pending Actions ──────────────────────────────────────

public sealed record AssistantRichBlockDTO(
    string Type,
    string Title,
    JsonElement Data);

public sealed record PendingActionCardDTO(
    Guid Id,
    string ToolName,
    string SummaryTitle,
    Dictionary<string, string> Details,
    string Status,
    DateTime ExpiresAt,
    string? ResultMessage = null);

public sealed record AssistantMessageDTO(
    Guid Id,
    string Role,
    string Content,
    DateTime CreatedAt,
    List<AssistantRichBlockDTO>? RichBlocks = null,
    PendingActionCardDTO? PendingAction = null,
    List<AssistantAttachmentDTO>? Attachments = null,
    string? BadgeLabel = null);

public sealed record AssistantConversationSummaryDTO(
    Guid Id,
    string Title,
    DateTime UpdatedAt,
    int MessageCount);

public sealed record AssistantConversationDetailDTO(
    Guid Id,
    string Title,
    DateTime CreatedAt,
    DateTime UpdatedAt,
    List<AssistantMessageDTO> Messages);

public sealed record AssistantMemoryDTO(
    string? PreferredName,
    List<string> Notes,
    List<string> RecentTopics);

public sealed record AssistantContextInfoDTO(
    Guid UserId,
    string FullName,
    string? PreferredName,
    string Role,
    int AuthorizedCourseCount,
    List<string> AuthorizedCourseCodes,
    string ActiveProviderMode,
    List<string> SuggestedPrompts,
    int MemoryCount);

public sealed record AssistantChatResponseDTO(
    Guid ConversationId,
    AssistantMessageDTO UserMessage,
    AssistantMessageDTO AssistantMessage,
    string ProviderUsed,
    string? UpdatedPreferredName = null);

public sealed record AssistantActionDecisionDTO(
    Guid ActionId,
    string Status,
    string Message,
    AssistantMessageDTO? FollowUpMessage = null);

// ─── Tool Definitions & Internal Dispatch ──────────────────────────────────

public sealed record AssistantToolDefinition(
    string Name,
    string Description,
    IReadOnlyCollection<string> AllowedRoles,
    bool IsMutating,
    object ParametersSchema);

public sealed record AssistantToolExecutionResult(
    bool Success,
    string ToolName,
    object? OutputForModel,
    List<AssistantRichBlockDTO>? RichBlocks = null,
    PendingActionStage? StagedAction = null,
    string? DirectUserPrompt = null);

public sealed record PendingActionStage(
    string ToolName,
    string SummaryTitle,
    Dictionary<string, string> SummaryDetails,
    string ArgumentsJson);
