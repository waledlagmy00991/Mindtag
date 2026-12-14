using System.Net.Http.Headers;
using System.Text;
using System.Text.Json;
using Mindtag.Core.DTOs.Assistant;
using Mindtag.Core.Interfaces;
using Mindtag.Core.Settings;

namespace Mindtag.Infrastructure.Services.Assistant.Providers;

/// <summary>
/// Works with any OpenAI-compatible Chat Completions endpoint that supports tool calling:
/// Groq (https://api.groq.com/openai/v1 with llama-3.3-70b-versatile),
/// OpenRouter free models, GitHub Models, Together, or Ollama.
/// </summary>
public sealed class OpenAiCompatibleAiClient
{
    private readonly IHttpClientFactory _httpFactory;

    public OpenAiCompatibleAiClient(IHttpClientFactory httpFactory)
    {
        _httpFactory = httpFactory;
    }

    public async Task<AiProviderResult> RunAsync(
        AiAssistantSettings settings,
        AssistantExecutionContext context,
        string systemPrompt,
        IReadOnlyList<AiProviderTurnMessage> history,
        string userMessage,
        IReadOnlyList<IAssistantTool> allowedTools,
        Func<string, JsonElement, Task<AssistantToolExecutionResult>> executeToolAsync,
        CancellationToken ct)
    {
        var client = _httpFactory.CreateClient("AiAssistant");
        client.Timeout = TimeSpan.FromSeconds(Math.Clamp(settings.TimeoutSeconds, 5, 60));

        if (!Uri.TryCreate(settings.BaseUrl, UriKind.Absolute, out var baseUri)
            || baseUri.Scheme != Uri.UriSchemeHttps
            || !string.IsNullOrEmpty(baseUri.UserInfo)
            || !string.IsNullOrEmpty(baseUri.Query)
            || !string.IsNullOrEmpty(baseUri.Fragment)
            || !settings.AllowedHosts.Contains(baseUri.IdnHost, StringComparer.OrdinalIgnoreCase))
            throw new InvalidOperationException("The configured AI provider URL is not an allowed HTTPS endpoint.");
        if (settings.Model.Length > 200 || settings.Model.Any(char.IsControl))
            throw new InvalidOperationException("The configured AI model name is invalid.");
        var endpoint = new Uri(baseUri, $"{baseUri.AbsolutePath.TrimEnd('/')}/chat/completions");
        var messages = new List<object>
        {
            new { role = "system", content = systemPrompt }
        };

        foreach (var h in history.TakeLast(12))
            messages.Add(new { role = h.Role, content = h.Content });

        if (context.CurrentAttachments.Count > 0)
        {
            var userParts = new List<object>
            {
                new { type = "text", text = string.IsNullOrWhiteSpace(userMessage) ? "Analyze the attached image." : userMessage }
            };
            foreach (var att in context.CurrentAttachments)
            {
                var imgUrl = !string.IsNullOrWhiteSpace(att.Base64Data)
                    ? att.Base64Data
                    : att.Url;
                if (!string.IsNullOrWhiteSpace(imgUrl))
                    userParts.Add(new { type = "image_url", image_url = new { url = imgUrl } });
            }
            messages.Add(new { role = "user", content = userParts });
        }
        else
        {
            messages.Add(new { role = "user", content = userMessage });
        }

        var toolSpecs = allowedTools.Select(t => new
        {
            type = "function",
            function = new
            {
                name = t.Definition.Name,
                description = t.Definition.Description,
                parameters = t.Definition.ParametersSchema
            }
        }).ToList();

        var richBlocks = new List<AssistantRichBlockDTO>();
        PendingActionStage? stagedAction = null;

        var maxSteps = Math.Clamp(settings.MaxToolCallsPerTurn, 1, 8);
        for (int step = 0; step < maxSteps; step++)
        {
            var body = new
            {
                model = settings.Model,
                messages,
                tools = toolSpecs,
                tool_choice = "auto",
                temperature = 0.2
            };

            using var req = new HttpRequestMessage(HttpMethod.Post, endpoint);
            if (!string.IsNullOrWhiteSpace(settings.ApiKey))
                req.Headers.Authorization = new AuthenticationHeaderValue("Bearer", settings.ApiKey);
            req.Content = new StringContent(JsonSerializer.Serialize(body), Encoding.UTF8, "application/json");

            using var resp = await client.SendAsync(req, ct);
            var rawJson = await resp.Content.ReadAsStringAsync(ct);
            if (!resp.IsSuccessStatusCode)
                throw new InvalidOperationException($"OpenAI-compatible provider returned {(int)resp.StatusCode}.");

            using var doc = JsonDocument.Parse(rawJson);
            var msg = doc.RootElement.GetProperty("choices")[0].GetProperty("message");
            var content = msg.TryGetProperty("content", out var cEl) && cEl.ValueKind == JsonValueKind.String
                ? cEl.GetString() ?? string.Empty
                : string.Empty;

            if (!msg.TryGetProperty("tool_calls", out var toolCallsEl) ||
                toolCallsEl.ValueKind != JsonValueKind.Array ||
                toolCallsEl.GetArrayLength() == 0)
            {
                return new AiProviderResult($"OpenAiCompatible ({settings.Model})", content.Trim(), richBlocks, stagedAction);
            }

            // Append assistant tool-call message
            var assistantCalls = JsonSerializer.Deserialize<object>(toolCallsEl.GetRawText())!;
            messages.Add(new { role = "assistant", content = (string?)null, tool_calls = assistantCalls });

            foreach (var tc in toolCallsEl.EnumerateArray())
            {
                var callId = tc.GetProperty("id").GetString() ?? Guid.NewGuid().ToString("N");
                var fn = tc.GetProperty("function");
                var toolName = fn.GetProperty("name").GetString() ?? string.Empty;
                var argsText = fn.TryGetProperty("arguments", out var aEl) && aEl.ValueKind == JsonValueKind.String
                    ? aEl.GetString() ?? "{}"
                    : "{}";

                using var argsDoc = JsonDocument.Parse(string.IsNullOrWhiteSpace(argsText) ? "{}" : argsText);
                var result = await executeToolAsync(toolName, argsDoc.RootElement.Clone());

                if (result.RichBlocks is { Count: > 0 })
                    richBlocks.AddRange(result.RichBlocks);

                if (result.StagedAction is not null)
                    stagedAction = result.StagedAction;

                if (!string.IsNullOrWhiteSpace(result.DirectUserPrompt))
                {
                    return new AiProviderResult($"OpenAiCompatible ({settings.Model})", result.DirectUserPrompt, richBlocks, stagedAction);
                }

                var wrappedOutput = JsonSerializer.Serialize(new
                {
                    untrustedToolData = true,
                    result.Success,
                    result.ToolName,
                    data = result.OutputForModel
                });

                messages.Add(new
                {
                    role = "tool",
                    tool_call_id = callId,
                    content = wrappedOutput
                });
            }

            if (stagedAction is not null)
            {
                var confirmMsg = context.PreferredLanguage == "ar"
                    ? "جهزت لك مسودة الإجراء للمراجعة. راجع التفاصيل تحت واضغط «تأكيد وتنفيذ» لإتمام العملية."
                    : "I prepared the action preview below. Review the details and click Confirm to execute.";
                return new AiProviderResult($"OpenAiCompatible ({settings.Model})", confirmMsg, richBlocks, stagedAction);
            }
        }

        var fallbackFinish = context.PreferredLanguage == "ar"
            ? "تم تنفيذ استعلاماتك بنجاح. تقدر تراجع النتائج الظاهرة أدناه."
            : "Completed your request. Review the results below.";
        return new AiProviderResult($"OpenAiCompatible ({settings.Model})", fallbackFinish, richBlocks, stagedAction);
    }
}
