namespace Mindtag.Core.Settings;

/// <summary>
/// Configuration for the zero-limit hybrid AI Assistant (Ollama / OpenAI-compatible / Gemini / Built-in Local).
/// </summary>
public sealed class AiAssistantSettings
{
    public const string SectionName = "AiAssistant";

    /// <summary>
    /// Auto | Ollama | OpenAiCompatible | Gemini | Local
    /// Auto checks configured BaseUrl/ApiKey (e.g. local Ollama or free Groq/Gemini) and falls back
    /// seamlessly to the built-in zero-limit deterministic Arabic/English tool engine.
    /// </summary>
    public string Provider { get; set; } = "Auto";

    /// <summary>OpenAI-compatible endpoint base URL (e.g., https://api.groq.com/openai/v1 or https://openrouter.ai/api/v1).</summary>
    public string BaseUrl { get; set; } = "https://api.groq.com/openai/v1";

    /// <summary>Exact HTTPS hostnames allowed for the outbound AI provider.</summary>
    public string[] AllowedHosts { get; set; } = ["api.groq.com"];

    /// <summary>Optional free-tier API key (Groq/Gemini/OpenRouter via env AiAssistant__ApiKey). Leave empty to use built-in zero-limit LocalEngine.</summary>
    public string ApiKey { get; set; } = string.Empty;

    /// <summary>Model name (e.g., llama-3.3-70b-versatile, gemini-2.5-flash).</summary>
    public string Model { get; set; } = "llama-3.3-70b-versatile";

    /// <summary>Maximum number of sequential tool calls per user turn.</summary>
    public int MaxToolCallsPerTurn { get; set; } = 5;

    /// <summary>Minutes before an unconfirmed pending action card expires.</summary>
    public int PendingActionExpiryMinutes { get; set; } = 10;

    /// <summary>HTTP timeout in seconds when calling an external or local LLM provider.</summary>
    public int TimeoutSeconds { get; set; } = 20;
}
