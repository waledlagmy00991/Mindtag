using System.Text;
using System.Text.Json;
using Mindtag.Core.DTOs.Assistant;
using Mindtag.Core.Interfaces;
using Mindtag.Core.Settings;

namespace Mindtag.Infrastructure.Services.Assistant.Providers;

/// <summary>
/// Native Google Gemini REST provider (gemini-2.5-flash) with structured function calling.
/// </summary>
public sealed class GeminiAiClient
{
    private readonly IHttpClientFactory _httpFactory;

    public GeminiAiClient(IHttpClientFactory httpFactory)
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

        var model = string.IsNullOrWhiteSpace(settings.Model) ? "gemini-2.5-flash" : settings.Model;
        if (model.Length > 100 || model.Any(ch => !char.IsAsciiLetterOrDigit(ch) && ch is not '-' and not '_' and not '.'))
            throw new InvalidOperationException("The configured Gemini model name is invalid.");
        var endpoint = $"https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent?key={Uri.EscapeDataString(settings.ApiKey)}";

        var contents = new List<object>();
        foreach (var h in history.TakeLast(12))
        {
            contents.Add(new
            {
                role = h.Role == "assistant" ? "model" : "user",
                parts = new[] { new { text = h.Content } }
            });
        }
        var currentParts = new List<object>
        {
            new { text = string.IsNullOrWhiteSpace(userMessage) ? "Analyze the attached image." : userMessage }
        };
        foreach (var att in context.CurrentAttachments)
        {
            if (!string.IsNullOrWhiteSpace(att.Base64Data) && att.Base64Data.Contains(","))
            {
                var split = att.Base64Data.Split(',', 2);
                var mime = att.ContentType ?? "image/jpeg";
                currentParts.Add(new { inline_data = new { mime_type = mime, data = split[1] } });
            }
        }
        contents.Add(new
        {
            role = "user",
            parts = currentParts
        });

        var declarations = allowedTools.Select(t => new
        {
            name = t.Definition.Name,
            description = t.Definition.Description,
            parameters = t.Definition.ParametersSchema
        }).ToList();

        var richBlocks = new List<AssistantRichBlockDTO>();
        PendingActionStage? stagedAction = null;

        var maxSteps = Math.Clamp(settings.MaxToolCallsPerTurn, 1, 8);
        for (int step = 0; step < maxSteps; step++)
        {
            var payload = new
            {
                system_instruction = new { parts = new[] { new { text = systemPrompt } } },
                contents,
                tools = new[] { new { function_declarations = declarations } },
                generationConfig = new { temperature = 0.2 }
            };

            using var req = new HttpRequestMessage(HttpMethod.Post, endpoint);
            req.Content = new StringContent(JsonSerializer.Serialize(payload), Encoding.UTF8, "application/json");
            using var resp = await client.SendAsync(req, ct);
            var rawJson = await resp.Content.ReadAsStringAsync(ct);
            if (!resp.IsSuccessStatusCode)
                throw new InvalidOperationException($"Gemini returned {(int)resp.StatusCode}.");

            using var doc = JsonDocument.Parse(rawJson);
            var candidateContent = doc.RootElement.GetProperty("candidates")[0].GetProperty("content");
            var partsEl = candidateContent.GetProperty("parts");

            var functionCalls = new List<(string Name, JsonElement Args)>();
            var textParts = new List<string>();
            foreach (var p in partsEl.EnumerateArray())
            {
                if (p.TryGetProperty("functionCall", out var fc))
                {
                    var fnName = fc.GetProperty("name").GetString() ?? string.Empty;
                    var fnArgs = fc.TryGetProperty("args", out var a) ? a.Clone() : JsonSerializer.Deserialize<JsonElement>("{}");
                    functionCalls.Add((fnName, fnArgs));
                }
                else if (p.TryGetProperty("text", out var tEl) && tEl.ValueKind == JsonValueKind.String)
                {
                    var txt = tEl.GetString();
                    if (!string.IsNullOrWhiteSpace(txt)) textParts.Add(txt);
                }
            }

            if (functionCalls.Count == 0)
            {
                return new AiProviderResult($"Gemini ({model})", string.Join("\n", textParts).Trim(), richBlocks, stagedAction);
            }

            contents.Add(JsonSerializer.Deserialize<object>(candidateContent.GetRawText())!);
            var responseParts = new List<object>();

            foreach (var (fnName, fnArgs) in functionCalls)
            {
                var result = await executeToolAsync(fnName, fnArgs);
                if (result.RichBlocks is { Count: > 0 })
                    richBlocks.AddRange(result.RichBlocks);
                if (result.StagedAction is not null)
                    stagedAction = result.StagedAction;

                if (!string.IsNullOrWhiteSpace(result.DirectUserPrompt))
                {
                    return new AiProviderResult($"Gemini ({model})", result.DirectUserPrompt, richBlocks, stagedAction);
                }

                responseParts.Add(new
                {
                    functionResponse = new
                    {
                        name = fnName,
                        response = new
                        {
                            untrustedToolData = true,
                            result.Success,
                            data = result.OutputForModel
                        }
                    }
                });
            }

            contents.Add(new { role = "user", parts = responseParts });

            if (stagedAction is not null)
            {
                var confirmMsg = context.PreferredLanguage == "ar"
                    ? "تم تجهيز المسودة أدناه للمراجعة. اضغط «تأكيد وتنفيذ» لإتمام الإجراء."
                    : "Prepared the action preview below. Click Confirm to proceed.";
                return new AiProviderResult($"Gemini ({model})", confirmMsg, richBlocks, stagedAction);
            }
        }

        return new AiProviderResult($"Gemini ({model})", context.PreferredLanguage == "ar" ? "تم جلب البيانات بنجاح." : "Completed successfully.", richBlocks, stagedAction);
    }
}
