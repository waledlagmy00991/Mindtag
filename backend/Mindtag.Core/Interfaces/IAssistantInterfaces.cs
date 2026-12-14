using System.Text.Json;
using Mindtag.Core.DTOs.Assistant;

namespace Mindtag.Core.Interfaces;

public interface IAssistantService
{
    Task<AssistantContextInfoDTO> GetContextInfoAsync(Guid userId, string role, string preferredLanguage = "ar");
    Task<AssistantMemoryDTO> GetUserMemoryAsync(Guid userId);
    Task ClearUserMemoryAsync(Guid userId);
    Task<List<AssistantConversationSummaryDTO>> ListConversationsAsync(Guid userId);
    Task<AssistantConversationDetailDTO> GetConversationAsync(Guid userId, Guid conversationId);
    Task DeleteConversationAsync(Guid userId, Guid conversationId);
    Task<AssistantChatResponseDTO> ChatAsync(Guid userId, string role, AssistantChatRequest request);
    Task<AssistantActionDecisionDTO> ConfirmActionAsync(Guid userId, string role, Guid actionId);
    Task<AssistantActionDecisionDTO> CancelActionAsync(Guid userId, Guid actionId);
}

public interface IAssistantTool
{
    AssistantToolDefinition Definition { get; }

    Task<AssistantToolExecutionResult> InvokeAsync(
        AssistantExecutionContext context,
        JsonElement arguments,
        CancellationToken ct = default);

    Task<string> ExecuteConfirmedAsync(
        AssistantExecutionContext context,
        JsonElement arguments,
        CancellationToken ct = default)
        => throw new NotSupportedException($"Tool '{Definition.Name}' does not support staged mutation execution.");
}

public sealed record AiProviderTurnMessage(
    string Role,
    string Content,
    IReadOnlyList<AssistantAttachmentDTO>? Attachments = null);

public sealed record AiProviderResult(
    string ProviderName,
    string ReplyText,
    List<AssistantRichBlockDTO> RichBlocks,
    PendingActionStage? StagedAction);

public interface IAiProviderClient
{
    string ProviderName { get; }
    bool IsConfigured { get; }

    Task<AiProviderResult> RunTurnAsync(
        AssistantExecutionContext context,
        string systemPrompt,
        IReadOnlyList<AiProviderTurnMessage> history,
        string userMessage,
        IReadOnlyList<IAssistantTool> allowedTools,
        Func<string, JsonElement, Task<AssistantToolExecutionResult>> executeToolAsync,
        CancellationToken ct = default);
}
