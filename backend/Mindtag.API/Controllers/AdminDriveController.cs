using System.Security.Claims;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Mindtag.API.Auth;
using Mindtag.Core.Interfaces;
using Mindtag.Infrastructure.Data;

namespace Mindtag.API.Controllers;

[ApiController]
[Route("admin/backups/drive")]
[Authorize]
[AuthorizeRoles("Admin")]
public sealed class AdminDriveController(IConfiguration configuration, AppDbContext db, IAuditLogService audit) : ControllerBase
{
    [HttpGet("status")]
    public IActionResult Status() => Ok(new { success = true, data = new { connected = false, enabled = IsConfigured(), provider = "Google Drive", scope = (string?)null, destination = (string?)null } });

    [HttpPost("connect")]
    public async Task<IActionResult> Connect()
    {
        if (!StepUpValid()) return Unauthorized(new { error = "Step-up verification required." });
        if (!IsConfigured()) return StatusCode(503, new { error = "Google OAuth client, key protection, redirect allowlist, and destination must be configured." });
        await audit.LogAsync(ActorId(), Mindtag.Core.Enums.AuditAction.DriveConnectionAction, metadata: "{\"operation\":\"connect\"}");
        return StatusCode(501, new { error = "OAuth authorization-code PKCE integration is not implemented; connection is unavailable." });
    }

    [HttpPost("disconnect")]
    public async Task<IActionResult> Disconnect()
    {
        if (!StepUpValid()) return Unauthorized(new { error = "Step-up verification required." });
        await audit.LogAsync(ActorId(), Mindtag.Core.Enums.AuditAction.DriveConnectionAction, metadata: "{\"operation\":\"disconnect\"}");
        return StatusCode(503, new { error = "No OAuth grant is stored." });
    }

    private bool StepUpValid()
    {
        if (User.FindFirstValue("must_change_password") == "true" || !Guid.TryParse(User.FindFirstValue(ClaimTypes.NameIdentifier), out var id)) return false;
        var user = db.Users.AsNoTracking().Where(x => x.Id == id).Select(x => new { x.TotpEnabled, x.StepUpVerifiedAtUtc }).FirstOrDefault();
        return user is { TotpEnabled: true, StepUpVerifiedAtUtc: not null } && user.StepUpVerifiedAtUtc >= DateTime.UtcNow.AddMinutes(-5) && user.StepUpVerifiedAtUtc <= DateTime.UtcNow.AddMinutes(1);
    }

    private Guid? ActorId() => Guid.TryParse(User.FindFirstValue(ClaimTypes.NameIdentifier), out var id) ? id : null;

    private bool IsConfigured() => !string.IsNullOrWhiteSpace(configuration["GoogleDrive:ClientId"]) &&
        !string.IsNullOrWhiteSpace(configuration["GoogleDrive:ClientSecret"]) &&
        !string.IsNullOrWhiteSpace(configuration["GoogleDrive:RedirectUri"]) &&
        !string.IsNullOrWhiteSpace(configuration["GoogleDrive:AllowedRedirectUris:0"]) &&
        !string.IsNullOrWhiteSpace(configuration["GoogleDrive:TokenKeyReference"]) &&
        !string.IsNullOrWhiteSpace(configuration["GoogleDrive:DestinationFolderId"]);
}
