using System.Security.Claims;
using System.Net;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Microsoft.Extensions.Options;
using Mindtag.API.Auth;
using Mindtag.API.Extensions;
using Mindtag.Core.DTOs.Assistant;
using Mindtag.Core.Exceptions;
using Mindtag.Core.Interfaces;
using Mindtag.Core.Settings;
using Mindtag.Infrastructure.Utils;

namespace Mindtag.API.Controllers;

[Authorize]
[AuthorizeRoles("Student", "Doctor", "TeachingAssistant", "Admin")]
[ApiController]
[Route("assistant")]
public sealed class AssistantController : ControllerBase
{
    private readonly IAssistantService _assistantService;
    private readonly AiAssistantSettings _aiSettings;
    private readonly IWebHostEnvironment _env;

    public AssistantController(
        IAssistantService assistantService,
        IOptions<AiAssistantSettings> aiSettings,
        IWebHostEnvironment env)
    {
        _assistantService = assistantService;
        _aiSettings = aiSettings.Value;
        _env = env;
    }

    /// <summary>GET /assistant/context — Verified identity, role scope, provider mode & quick prompts.</summary>
    [HttpGet("context")]
    public async Task<IActionResult> GetContext([FromQuery] string lang = "ar")
    {
        var userId = HttpContext.GetCurrentUserId();
        var role = User.FindFirstValue(ClaimTypes.Role) ?? string.Empty;
        var data = await _assistantService.GetContextInfoAsync(userId, role, lang);
        return Ok(new { success = true, data });
    }

    /// <summary>GET /assistant/conversations — List conversations owned strictly by current user.</summary>
    [HttpGet("conversations")]
    public async Task<IActionResult> ListConversations()
    {
        var userId = HttpContext.GetCurrentUserId();
        var data = await _assistantService.ListConversationsAsync(userId);
        return Ok(new { success = true, data });
    }

    /// <summary>GET /assistant/conversations/{id} — Load full thread owned by current user.</summary>
    [HttpGet("conversations/{id:guid}")]
    public async Task<IActionResult> GetConversation(Guid id)
    {
        var userId = HttpContext.GetCurrentUserId();
        var data = await _assistantService.GetConversationAsync(userId, id);
        return Ok(new { success = true, data });
    }

    /// <summary>DELETE /assistant/conversations/{id} — Delete thread owned by current user.</summary>
    [HttpDelete("conversations/{id:guid}")]
    public async Task<IActionResult> DeleteConversation(Guid id)
    {
        var userId = HttpContext.GetCurrentUserId();
        await _assistantService.DeleteConversationAsync(userId, id);
        return Ok(new { success = true, message = "Conversation deleted." });
    }

    /// <summary>POST /assistant/chat — Send a prompt to the role-scoped Mindtag AI Copilot.</summary>
    [HttpPost("chat")]
    public async Task<IActionResult> Chat([FromBody] AssistantChatRequest request)
    {
        var userId = HttpContext.GetCurrentUserId();
        var role = User.FindFirstValue(ClaimTypes.Role) ?? string.Empty;
        var data = await _assistantService.ChatAsync(userId, role, request);
        return Ok(new { success = true, data });
    }

    /// <summary>POST /assistant/actions/{actionId}/confirm — Explicitly approve and execute a staged PendingAction.</summary>
    [HttpPost("actions/{actionId:guid}/confirm")]
    public async Task<IActionResult> ConfirmAction(Guid actionId)
    {
        var userId = HttpContext.GetCurrentUserId();
        var role = User.FindFirstValue(ClaimTypes.Role) ?? string.Empty;
        var data = await _assistantService.ConfirmActionAsync(userId, role, actionId);
        return Ok(new { success = true, data });
    }

    /// <summary>POST /assistant/actions/{actionId}/cancel — Cancel a staged PendingAction.</summary>
    [HttpPost("actions/{actionId:guid}/cancel")]
    public async Task<IActionResult> CancelAction(Guid actionId)
    {
        var userId = HttpContext.GetCurrentUserId();
        var data = await _assistantService.CancelActionAsync(userId, actionId);
        return Ok(new { success = true, data });
    }

    /// <summary>POST /assistant/provider-config — Admin-only runtime setup for free Groq / Gemini / OpenAI-compatible LLM.</summary>
    [AuthorizeRoles("Admin")]
    [HttpPost("provider-config")]
    public IActionResult ConfigureProvider([FromBody] AssistantProviderConfigRequest request)
    {
        var provider = string.IsNullOrWhiteSpace(request.Provider) ? "Auto" : request.Provider.Trim();
        if (provider.Length > 40 || !new[] { "Auto", "OpenAiCompatible", "Gemini", "Local", "Ollama" }
                .Contains(provider, StringComparer.OrdinalIgnoreCase))
            return BadRequest(new { success = false, error = new { message = "Unsupported AI provider." } });

        var requestedBaseUrl = string.IsNullOrWhiteSpace(request.BaseUrl) ? _aiSettings.BaseUrl : request.BaseUrl.Trim();
        var requestedHosts = new HashSet<string>(_aiSettings.AllowedHosts ?? [], StringComparer.OrdinalIgnoreCase);
        if (provider.Equals("Gemini", StringComparison.OrdinalIgnoreCase))
            requestedHosts.Add("generativelanguage.googleapis.com");
        if (provider.Equals("Ollama", StringComparison.OrdinalIgnoreCase) && _env.IsDevelopment())
        {
            requestedHosts.Add("localhost");
            requestedHosts.Add("127.0.0.1");
            requestedHosts.Add("::1");
        }
        Uri? providerUri = null;
        var parsedUrl = requestedBaseUrl.Length <= 500 && Uri.TryCreate(requestedBaseUrl, UriKind.Absolute, out providerUri);
        var localOllama = false;
        if (parsedUrl && providerUri is not null && provider.Equals("Ollama", StringComparison.OrdinalIgnoreCase) && _env.IsDevelopment())
            localOllama = providerUri.Scheme == Uri.UriSchemeHttp && IPAddress.TryParse(providerUri.Host, out var localAddress)
                && IPAddress.IsLoopback(localAddress);
        if (!parsedUrl || providerUri is null
            || (providerUri.Scheme != Uri.UriSchemeHttps && !localOllama)
            || !string.IsNullOrEmpty(providerUri.UserInfo)
            || !string.IsNullOrEmpty(providerUri.Query)
            || !string.IsNullOrEmpty(providerUri.Fragment)
            || !requestedHosts.Contains(providerUri.IdnHost))
            return BadRequest(new { success = false, error = new { message = "AI provider URL must use HTTPS and an approved hostname." } });
        if (request.ApiKey?.Length > 500 || request.Model?.Length > 200)
            return BadRequest(new { success = false, error = new { message = "AI provider configuration exceeds the allowed length." } });

        _aiSettings.Provider = string.IsNullOrWhiteSpace(request.Provider) ? "Auto" : request.Provider.Trim();
        _aiSettings.BaseUrl = requestedBaseUrl.TrimEnd('/');
        _aiSettings.AllowedHosts = requestedHosts.ToArray();
        if (request.ApiKey is not null)
            _aiSettings.ApiKey = request.ApiKey.Trim();
        if (!string.IsNullOrWhiteSpace(request.Model))
            _aiSettings.Model = request.Model.Trim();

        return Ok(new
        {
            success = true,
            data = new
            {
                provider = _aiSettings.Provider,
                baseUrl = _aiSettings.BaseUrl,
                model = _aiSettings.Model,
                hasApiKey = !string.IsNullOrWhiteSpace(_aiSettings.ApiKey)
            }
        });
    }

    /// <summary>GET /assistant/memory — Retrieve user's private persistent memory.</summary>
    [HttpGet("memory")]
    public async Task<IActionResult> GetMemory()
    {
        var userId = HttpContext.GetCurrentUserId();
        var data = await _assistantService.GetUserMemoryAsync(userId);
        return Ok(new { success = true, data });
    }

    /// <summary>DELETE /assistant/memory — Clear user's private persistent memory.</summary>
    [HttpDelete("memory")]
    public async Task<IActionResult> ClearMemory()
    {
        var userId = HttpContext.GetCurrentUserId();
        await _assistantService.ClearUserMemoryAsync(userId);
        return Ok(new { success = true, message = "Memory cleared." });
    }

    /// <summary>POST /assistant/attachments — Upload a validated image attachment for AI chat.</summary>
    [HttpPost("attachments")]
        [RequestSizeLimit(12 * 1024 * 1024)]
    public async Task<IActionResult> UploadAttachment([FromForm] IFormFile file)
    {
        if (file == null || !UploadValidation.IsWithinLimit(file.Length, 10 * 1024 * 1024))
            throw new AppException("VALIDATION_ERROR", "Please select a valid image under 10 MB.");

        var header = new byte[12];
        await using var input = file.OpenReadStream();
        var headerLength = await input.ReadAsync(header.AsMemory(), HttpContext.RequestAborted);
        var detected = ImageSignaturePolicy.Detect(header.AsSpan(0, headerLength));

        if (detected is null || !detected.Value.ContentType.StartsWith("image/", StringComparison.Ordinal))
            throw new AppException("VALIDATION_ERROR", "Only JPEG, PNG, or WebP images are supported.");

        await using var content = new MemoryStream((int)file.Length);
        await content.WriteAsync(header.AsMemory(0, headerLength), HttpContext.RequestAborted);
        await input.CopyToAsync(content, HttpContext.RequestAborted);
        var mimeType = detected.Value.ContentType;
        var encoded = $"data:{mimeType};base64,{Convert.ToBase64String(content.GetBuffer(), 0, (int)content.Length)}";

        return Ok(new
        {
            success = true,
            data = new AssistantAttachmentDTO(
                Url: "",
                FileName: Path.GetFileName(file.FileName),
                ContentType: mimeType,
                Base64Data: encoded)
        });
    }
}
