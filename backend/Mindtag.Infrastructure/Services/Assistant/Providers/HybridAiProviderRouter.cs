using System.Text.Json;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Options;
using Mindtag.Core.DTOs.Assistant;
using Mindtag.Core.Interfaces;
using Mindtag.Core.Settings;

namespace Mindtag.Infrastructure.Services.Assistant.Providers;

/// <summary>
/// Routes requests to the configured free cloud model (Groq / OpenAI-compatible / Gemini)
/// and fails over seamlessly to the built-in zero-limit deterministic Arabic/English engine.
/// </summary>
public sealed class HybridAiProviderRouter : IAiProviderClient
{
    private readonly AiAssistantSettings _settings;
    private readonly OpenAiCompatibleAiClient _openAi;
    private readonly GeminiAiClient _gemini;
    private readonly LocalDeterministicAiEngine _local;
    private readonly ILogger<HybridAiProviderRouter> _logger;

    public HybridAiProviderRouter(
        IOptions<AiAssistantSettings> settings,
        OpenAiCompatibleAiClient openAi,
        GeminiAiClient gemini,
        LocalDeterministicAiEngine local,
        ILogger<HybridAiProviderRouter> logger)
    {
        _settings = settings.Value;
        _openAi = openAi;
        _gemini = gemini;
        _local = local;
        _logger = logger;
    }

    public bool IsConfigured => !string.IsNullOrWhiteSpace(_settings.ApiKey) ||
                                _settings.BaseUrl.Contains("localhost", StringComparison.OrdinalIgnoreCase);

    public string ProviderName
    {
        get
        {
            var mode = (_settings.Provider ?? "Auto").Trim();
            if (mode.Equals("Local", StringComparison.OrdinalIgnoreCase) || !IsConfigured)
                return "Mindtag Smart Engine";
            if (mode.Equals("Gemini", StringComparison.OrdinalIgnoreCase))
                return $"Gemini ({_settings.Model})";
            return $"LLM ({_settings.Model})";
        }
    }

    public async Task<AiProviderResult> RunTurnAsync(
        AssistantExecutionContext context,
        string systemPrompt,
        IReadOnlyList<AiProviderTurnMessage> history,
        string userMessage,
        IReadOnlyList<IAssistantTool> allowedTools,
        Func<string, JsonElement, Task<AssistantToolExecutionResult>> executeToolAsync,
        CancellationToken ct = default)
    {
        var mode = (_settings.Provider ?? "Auto").Trim();

        if (!mode.Equals("Local", StringComparison.OrdinalIgnoreCase) && IsConfigured)
        {
            try
            {
                if (mode.Equals("Gemini", StringComparison.OrdinalIgnoreCase) ||
                    _settings.BaseUrl.Contains("generativelanguage.googleapis.com", StringComparison.OrdinalIgnoreCase))
                {
                    return await _gemini.RunAsync(_settings, context, systemPrompt, history, userMessage, allowedTools, executeToolAsync, ct);
                }

                return await _openAi.RunAsync(_settings, context, systemPrompt, history, userMessage, allowedTools, executeToolAsync, ct);
            }
            catch (Exception ex)
            {
                _logger.LogWarning(ex, "External AI provider failed or rate-limited; falling back seamlessly to LocalDeterministicAiEngine.");
            }
        }

        return await _local.RunAsync(context, history, userMessage, allowedTools, executeToolAsync);
    }
}
