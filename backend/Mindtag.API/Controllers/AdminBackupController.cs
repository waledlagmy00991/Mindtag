using System.Security.Claims;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Options;
using Mindtag.API.Auth;
using Mindtag.Core.Enums;
using Mindtag.Core.Interfaces;
using Mindtag.Core.Settings;
using Mindtag.Infrastructure.Data;

namespace Mindtag.API.Controllers;

[ApiController]
[Route("admin/backups")]
[Authorize]
[AuthorizeRoles("Admin")]
public sealed class AdminBackupController(AppDbContext db, IBackupProvider provider, IOptions<BackupSettings> settings, IAuditLogService audit) : ControllerBase
{
    [HttpGet]
    public async Task<IActionResult> Get([FromQuery] int page = 1, [FromQuery] int limit = 50)
    {
        page = Math.Clamp(page, 1, 100); limit = Math.Clamp(limit, 1, 100);
        var history = await db.BackupRecords.AsNoTracking().OrderByDescending(x => x.StartedAtUtc).Skip((page - 1) * limit).Take(limit).ToListAsync();
        var configured = IsConfigured();
        return Ok(new { success = true, data = new { enabled = configured, provider = provider.Name, providerReady = provider.IsProductionReady && configured, history } });
    }

    [HttpPost("run")]
    public async Task<IActionResult> Run([FromHeader(Name = "Idempotency-Key")] string? idempotencyKey)
    {
        if (!StepUpValid()) return Unauthorized(new { error = "Step-up verification required." });
        if (string.IsNullOrWhiteSpace(idempotencyKey) || idempotencyKey.Length > 100) return BadRequest(new { error = "Valid idempotency key required." });
        if (!IsConfigured() || !provider.IsProductionReady) return StatusCode(503, new { error = "Backup prerequisites are not configured." });
        await audit.LogAsync(ActorId(), AuditAction.BackupAction, metadata: "{\"operation\":\"run\"}");
        return StatusCode(501, new { error = "No approved consistent SQL backup adapter is configured." });
    }

    [HttpPost("{id:guid}/verify")]
    public async Task<IActionResult> Verify(Guid id)
    {
        if (!StepUpValid()) return Unauthorized(new { error = "Step-up verification required." });
        var record = await db.BackupRecords.AsNoTracking().FirstOrDefaultAsync(x => x.Id == id);
        if (record is null || record.ArtifactId is null || record.Sha256 is null) return NotFound(new { error = "Backup artifact not found." });
        var verified = await provider.VerifyAsync(record.ArtifactId, record.Sha256, HttpContext.RequestAborted);
        await audit.LogAsync(ActorId(), AuditAction.BackupAction, id.ToString(), "{\"operation\":\"verify\"}", verified);
        return Ok(new { success = true, verified });
    }

    [HttpPost("{id:guid}/restore")]
    public async Task<IActionResult> Restore(Guid id, [FromBody] RestoreRequest request)
    {
        if (!StepUpValid()) return Unauthorized(new { error = "Step-up verification required." });
        if (string.IsNullOrWhiteSpace(settings.Value.RestoreApprover) || string.IsNullOrWhiteSpace(settings.Value.OwnerApprovedRpo) || string.IsNullOrWhiteSpace(settings.Value.OwnerApprovedRto) || string.IsNullOrWhiteSpace(settings.Value.OwnerApprovedRetention))
            return StatusCode(503, new { error = "Owner-approved recovery policy is not configured." });
        if (request.Target != "isolated-disposable") return BadRequest(new { error = "Only an approved isolated disposable target is supported." });
        await audit.LogAsync(ActorId(), AuditAction.BackupAction, id.ToString(), "{\"operation\":\"restore\",\"target\":\"isolated-disposable\"}", false);
        return StatusCode(501, new { error = "Restore adapter and pre-restore safety backup are not configured." });
    }

    private bool IsConfigured() => settings.Value.Enabled && !string.IsNullOrWhiteSpace(settings.Value.Provider) && !string.IsNullOrWhiteSpace(settings.Value.DatabaseBackupCommand) && !string.IsNullOrWhiteSpace(settings.Value.EncryptionKeyReference) && !string.IsNullOrWhiteSpace(settings.Value.OwnerApprovedRpo) && !string.IsNullOrWhiteSpace(settings.Value.OwnerApprovedRto) && !string.IsNullOrWhiteSpace(settings.Value.OwnerApprovedRetention) && !string.IsNullOrWhiteSpace(settings.Value.PrivateUploadRoot);
    private bool StepUpValid()
    {
        if (User.FindFirstValue("must_change_password") == "true" || !Guid.TryParse(User.FindFirstValue(ClaimTypes.NameIdentifier), out var id)) return false;
        var u = db.Users.AsNoTracking().Where(x => x.Id == id).Select(x => new { x.TotpEnabled, x.StepUpVerifiedAtUtc }).FirstOrDefault();
        return u is { TotpEnabled: true, StepUpVerifiedAtUtc: not null } && u.StepUpVerifiedAtUtc >= DateTime.UtcNow.AddMinutes(-5) && u.StepUpVerifiedAtUtc <= DateTime.UtcNow.AddMinutes(1);
    }
    private Guid? ActorId() => Guid.TryParse(User.FindFirstValue(ClaimTypes.NameIdentifier), out var id) ? id : null;
}

public sealed record RestoreRequest(string Target, string Confirmation);
