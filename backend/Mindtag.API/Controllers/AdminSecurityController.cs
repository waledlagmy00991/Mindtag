using System.Globalization;
using System.Security.Claims;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Mindtag.API.Auth;
using Mindtag.Core.Enums;
using Mindtag.Core.Interfaces;
using Mindtag.Infrastructure.Data;

namespace Mindtag.API.Controllers;

[ApiController]
[Route("admin/security")]
[Authorize]
[AuthorizeRoles("Admin")]
public sealed class AdminSecurityController(AppDbContext db, IAuditLogService audit, ISecurityAlertService alerts) : ControllerBase
{
    [HttpGet("audit")]
    public async Task<IActionResult> SearchAudit(
        [FromQuery] DateTime? fromUtc,
        [FromQuery] DateTime? toUtc,
        [FromQuery] Guid? actorId,
        [FromQuery] AuditAction? action,
        [FromQuery] bool? success,
        [FromQuery] string? ip,
        [FromQuery] string? route,
        [FromQuery] string? correlationId,
        [FromQuery] string? targetId,
        [FromQuery] int page = 1,
        [FromQuery] int limit = 50)
    {
        if (!HasStepUp()) return Unauthorized(new { error = "Step-up verification required." });
        if (fromUtc?.Kind == DateTimeKind.Local || toUtc?.Kind == DateTimeKind.Local ||
            fromUtc.HasValue && toUtc.HasValue && toUtc <= fromUtc ||
            fromUtc.HasValue && toUtc.HasValue && toUtc.Value - fromUtc.Value > TimeSpan.FromDays(31))
            return BadRequest(new { error = "A valid UTC range of no more than 31 days is required." });

        page = Math.Clamp(page, 1, 1000);
        limit = Math.Clamp(limit, 1, 100);
        ip = Bound(ip, 45);
        route = Bound(route, 200);
        correlationId = Bound(correlationId, 100);
        targetId = Bound(targetId, 100);

        var query = db.AuditLogs.AsNoTracking();
        if (fromUtc.HasValue) query = query.Where(x => x.CreatedAt >= DateTime.SpecifyKind(fromUtc.Value, DateTimeKind.Utc));
        if (toUtc.HasValue) query = query.Where(x => x.CreatedAt < DateTime.SpecifyKind(toUtc.Value, DateTimeKind.Utc));
        if (actorId.HasValue) query = query.Where(x => x.UserId == actorId);
        if (action.HasValue) query = query.Where(x => x.Action == action);
        if (success.HasValue) query = query.Where(x => x.IsSuccess == success);
        if (!string.IsNullOrWhiteSpace(ip)) query = query.Where(x => x.IpAddress == ip);
        if (!string.IsNullOrWhiteSpace(route)) query = query.Where(x => x.Route != null && x.Route.Contains(route));
        if (!string.IsNullOrWhiteSpace(correlationId)) query = query.Where(x => x.CorrelationId == correlationId);
        if (!string.IsNullOrWhiteSpace(targetId)) query = query.Where(x => x.TargetId == targetId);

        await audit.LogAsync(GetActorId(), AuditAction.SecurityAuditViewed);
        var total = await query.CountAsync();
        var items = await query.OrderByDescending(x => x.CreatedAt).ThenByDescending(x => x.Id)
             .Skip((page - 1) * limit).Take(limit)
             .Select(x => new
             {
                x.Id, x.CreatedAt, x.Action, x.UserId, x.TargetId, x.IpAddress,
                UserAgentReported = x.UserAgent, x.IsSuccess,
                x.CorrelationId, x.Route, x.HttpMethod, x.StatusCode, x.ActorRole,
                x.IpProvenance, x.Metadata,
                actor = x.User == null ? null : new { x.User.Id, x.User.Email, x.User.FullName, role = x.User.Role.ToString(), x.User.IsActive, x.User.CreatedAt }
            }).ToListAsync();

        return Ok(new { success = true, data = new { items, total, page, limit, timezone = "UTC" } });
    }

    [HttpGet("audit/export")]
    public async Task<IActionResult> ExportAudit([FromQuery] DateTime fromUtc, [FromQuery] DateTime toUtc)
    {
        if (!HasStepUp()) return Unauthorized(new { error = "Step-up verification required." });
        if (fromUtc.Kind == DateTimeKind.Local || toUtc.Kind == DateTimeKind.Local || toUtc <= fromUtc || toUtc - fromUtc > TimeSpan.FromDays(7))
            return BadRequest(new { error = "A valid UTC range of no more than 7 days is required." });
        var start = DateTime.SpecifyKind(fromUtc, DateTimeKind.Utc);
        var end = DateTime.SpecifyKind(toUtc, DateTimeKind.Utc);
        var rows = await db.AuditLogs.AsNoTracking().Where(x => x.CreatedAt >= start && x.CreatedAt < end)
            .OrderBy(x => x.CreatedAt).Take(5001).ToListAsync();
        if (rows.Count > 5000) return BadRequest(new { error = "Export exceeds 5,000 records. Narrow the date range." });
        await audit.LogAsync(GetActorId(), AuditAction.AuditExported, metadata: "{\"rangeDaysMax\":7,\"rowLimit\":5000}");
        var csv = new System.Text.StringBuilder("event_id,utc_time,event_type,outcome,actor_id,role,target_id,route,method,status,correlation_id\r\n");
        foreach (var row in rows)
            csv.AppendLine(string.Join(',', new[] { row.Id.ToString("D"), row.CreatedAt.ToString("O"), row.Action.ToString(), row.IsSuccess ? "success" : "denied", row.UserId?.ToString("D") ?? "", row.ActorRole ?? "", row.TargetId ?? "", row.Route ?? "", row.HttpMethod ?? "", row.StatusCode?.ToString() ?? "", row.CorrelationId ?? "" }.Select(CsvCell)));
        var payload = System.Text.Encoding.UTF8.GetPreamble().Concat(System.Text.Encoding.UTF8.GetBytes(csv.ToString())).ToArray();
        return File(payload, "text/csv; charset=utf-8", "audit-export.csv");
    }

    [HttpGet("alerts")]
    public async Task<IActionResult> ListAlerts([FromQuery] string? state, [FromQuery] int page = 1, [FromQuery] int limit = 50)
    {
        if (!HasStepUp()) return Unauthorized(new { error = "Step-up verification required." });
        page = Math.Clamp(page, 1, 500);
        limit = Math.Clamp(limit, 1, 100);
        if (state?.Length > 16) return BadRequest(new { error = "Invalid state." });
        return Ok(new { success = true, data = await alerts.ListAsync(page, limit, state) });
    }

    [HttpGet("device-cases")]
    public async Task<IActionResult> ListDeviceCases([FromQuery] string? state = "Pending", [FromQuery] int page = 1, [FromQuery] int limit = 50)
    {
        page = Math.Clamp(page, 1, 1000); limit = Math.Clamp(limit, 1, 100);
        var query = db.DeviceSecurityCases.AsNoTracking();
        if (!string.IsNullOrWhiteSpace(state)) query = query.Where(x => x.State == state);
        var total = await query.CountAsync();
        var items = await query.OrderByDescending(x => x.CreatedAtUtc).Skip((page - 1) * limit).Take(limit)
            .Select(x => new
            {
                x.Id, x.State, x.CreatedAtUtc, x.ReviewedAtUtc, x.ReviewNote,
                firstUser = db.Users.Where(u => u.Id == x.FirstUserId).Select(u => new { u.Id, u.Email, u.FullName, role = u.Role.ToString(), u.IsActive, u.SecurityReviewSuspended }).FirstOrDefault(),
                secondUser = db.Users.Where(u => u.Id == x.SecondUserId).Select(u => new { u.Id, u.Email, u.FullName, role = u.Role.ToString(), u.IsActive, u.SecurityReviewSuspended }).FirstOrDefault(),
                x.FirstDeviceId, x.SecondDeviceId, x.FirstDeviceFingerprint, x.SecondDeviceFingerprint, x.FirstPlatform, x.SecondPlatform
            }).ToListAsync();
        return Ok(new { success = true, data = new { items, total, page, limit } });
    }

    [HttpPost("device-cases/{id:guid}/review")]
    public async Task<IActionResult> ReviewDeviceCase(Guid id, [FromBody] DeviceCaseReviewRequest request)
    {
        if (request.Decision is not ("Clear" or "KeepSuspended") || string.IsNullOrWhiteSpace(request.Note) || request.Note.Length > 1000)
            return BadRequest(new { error = "A valid decision and review note are required." });
        await using var transaction = db.Database.IsRelational() ? await db.Database.BeginTransactionAsync(System.Data.IsolationLevel.Serializable) : null;
        var item = await db.DeviceSecurityCases.FirstOrDefaultAsync(x => x.Id == id);
        if (item is null) return NotFound(new { error = "Device security case not found." });
        if (item.State != "Pending") return Conflict(new { error = "This case has already been reviewed." });
        var first = await db.Users.FirstAsync(x => x.Id == item.FirstUserId);
        var second = await db.Users.FirstAsync(x => x.Id == item.SecondUserId);
        var firstSuspensionBelongsToCase = first.SecurityReviewSuspended &&
            first.SecurityReviewSuspendedAtUtc.HasValue && Math.Abs((first.SecurityReviewSuspendedAtUtc.Value - item.CreatedAtUtc).TotalSeconds) < 2;
        var secondSuspensionBelongsToCase = second.SecurityReviewSuspended &&
            second.SecurityReviewSuspendedAtUtc.HasValue && Math.Abs((second.SecurityReviewSuspendedAtUtc.Value - item.CreatedAtUtc).TotalSeconds) < 2;
        first.SecurityReviewSuspended = request.Decision == "KeepSuspended";
        second.SecurityReviewSuspended = request.Decision == "KeepSuspended";
        if (request.Decision == "Clear")
        {
            if (firstSuspensionBelongsToCase)
            {
                first.IsActive = true;
                first.SecurityReviewSuspendedAtUtc = null;
                first.SecurityReviewReason = null;
            }
            if (secondSuspensionBelongsToCase)
            {
                second.IsActive = true;
                second.SecurityReviewSuspendedAtUtc = null;
                second.SecurityReviewReason = null;
            }
            db.RefreshTokens.RemoveRange(db.RefreshTokens.Where(x => x.UserId == first.Id || x.UserId == second.Id));
        }
        else
        {
            first.SecurityReviewSuspendedAtUtc ??= DateTime.UtcNow;
            second.SecurityReviewSuspendedAtUtc ??= DateTime.UtcNow;
            first.SecurityReviewReason ??= "Device account conflict pending admin review";
            second.SecurityReviewReason ??= "Device account conflict pending admin review";
            db.RefreshTokens.RemoveRange(db.RefreshTokens.Where(x => x.UserId == first.Id || x.UserId == second.Id));
        }
        item.State = request.Decision == "Clear" ? "Cleared" : "Suspended";
        item.ReviewNote = request.Note;
        item.ReviewedByUserId = GetActorId();
        item.ReviewedAtUtc = DateTime.UtcNow;
        await db.SaveChangesAsync();
        await audit.LogAsync(GetActorId(), AuditAction.DeviceCaseReviewed, id.ToString(), System.Text.Json.JsonSerializer.Serialize(new { request.Decision }));
        if (transaction is not null) await transaction.CommitAsync();
        return Ok(new { success = true, data = new { item.Id, item.State, item.ReviewedAtUtc } });
    }

    [HttpGet("device-reset-requests")]
    public async Task<IActionResult> ListDeviceResetRequests([FromQuery] string? state = "Pending", [FromQuery] int page = 1, [FromQuery] int limit = 50)
    {
        page = Math.Clamp(page, 1, 1000); limit = Math.Clamp(limit, 1, 100);
        var query = db.DeviceResetRequests.AsNoTracking();
        if (!string.IsNullOrWhiteSpace(state)) query = query.Where(x => x.State == state);
        var total = await query.CountAsync();
        var items = await query.OrderByDescending(x => x.CreatedAtUtc).Skip((page - 1) * limit).Take(limit)
            .Select(x => new
            {
                x.Id, x.State, x.CreatedAtUtc, x.CurrentDeviceId, x.NewDeviceId, x.DeviceFingerprint, x.Platform, x.ReviewNote,
                user = db.Users.Where(u => u.Id == x.UserId).Select(u => new { u.Id, u.FullName, u.Email, role = u.Role.ToString(), u.IsActive, u.SecurityReviewSuspended }).FirstOrDefault()
            }).ToListAsync();
        return Ok(new { success = true, data = new { items, total, page, limit } });
    }

    [HttpPost("device-reset-requests/{id:guid}/review")]
    public async Task<IActionResult> ReviewDeviceResetRequest(Guid id, [FromBody] DeviceResetReviewRequest request)
    {
        if (request.Decision is not ("Approve" or "Reject") || string.IsNullOrWhiteSpace(request.Note) || request.Note.Length > 1000)
            return BadRequest(new { error = "A valid decision and review note are required." });

        await using var transaction = db.Database.IsRelational() ? await db.Database.BeginTransactionAsync() : null;
        var item = await db.DeviceResetRequests.FirstOrDefaultAsync(x => x.Id == id);
        if (item is null) return NotFound(new { error = "Device reset request not found." });
        if (item.State != "Pending") return Conflict(new { error = "This request has already been reviewed." });
        var user = await db.Users.FirstOrDefaultAsync(x => x.Id == item.UserId);
        if (user is null || user.Role != Mindtag.Core.Enums.UserRole.Student) return Conflict(new { error = "Student account is unavailable." });
        if (request.Decision == "Approve")
        {
            if (!user.IsActive || user.SecurityReviewSuspended) return Conflict(new { error = "Suspended or inactive accounts cannot change devices." });
            if (await db.DeviceBindings.AnyAsync(x => x.IsActive && x.DeviceId == item.NewDeviceId && x.UserId != item.UserId))
                return Conflict(new { error = "Requested device is now bound to another account." });
            var binding = await db.DeviceBindings.FirstOrDefaultAsync(x => x.UserId == item.UserId && x.IsActive);
            if (binding is null || binding.DeviceId != item.CurrentDeviceId)
                return Conflict(new { error = "Current device binding changed after this request was submitted." });
            binding.DeviceId = item.NewDeviceId;
            binding.DeviceFingerprint = item.DeviceFingerprint;
            binding.Platform = item.Platform;
            binding.BoundAt = DateTime.UtcNow;
            binding.LastSeenAt = DateTime.UtcNow;
            db.RefreshTokens.RemoveRange(db.RefreshTokens.Where(x => x.UserId == item.UserId));
        }
        item.State = request.Decision == "Approve" ? "Approved" : "Rejected";
        item.ReviewNote = request.Note;
        item.ReviewedByUserId = GetActorId();
        item.ReviewedAtUtc = DateTime.UtcNow;
        await db.SaveChangesAsync();
        await audit.LogAsync(GetActorId(), AuditAction.DeviceResetReviewed, id.ToString(), System.Text.Json.JsonSerializer.Serialize(new { request.Decision, item.UserId }));
        if (transaction is not null) await transaction.CommitAsync();
        return Ok(new { success = true, data = new { item.Id, item.State, item.ReviewedAtUtc } });
    }

    [HttpPost("alerts/{id:guid}/acknowledge")]
    public Task<IActionResult> AcknowledgeAlert(Guid id, [FromBody] AlertActionRequest request) => MutateAlert(id, request, "Acknowledged");

    [HttpPost("alerts/{id:guid}/assign")]
    public Task<IActionResult> AssignAlert(Guid id, [FromBody] AlertActionRequest request) => MutateAlert(id, request, "Assigned");

    [HttpPost("alerts/{id:guid}/resolve")]
    public Task<IActionResult> ResolveAlert(Guid id, [FromBody] AlertActionRequest request) => MutateAlert(id, request, "Resolved");

    [HttpGet("alerts/{id:guid}/history")]
    public async Task<IActionResult> GetAlertHistory(Guid id, [FromQuery] int limit = 100)
    {
        if (!HasStepUp()) return Unauthorized(new { error = "Step-up verification required." });
        limit = Math.Clamp(limit, 1, 100);
        if (!await db.SecurityAlerts.AnyAsync(x => x.Id == id)) return NotFound(new { error = "Alert not found." });
        var actions = await db.SecurityAlertActions.AsNoTracking().Where(x => x.AlertId == id)
            .OrderByDescending(x => x.CreatedAtUtc).Take(limit)
            .Select(x => new { x.Id, x.ActorUserId, x.Action, x.OwnerUserId, x.Note, x.CreatedAtUtc }).ToListAsync();
        return Ok(new { success = true, data = actions });
    }

    private async Task<IActionResult> MutateAlert(Guid id, AlertActionRequest request, string action)
    {
        if (!HasStepUp()) return Unauthorized(new { error = "Step-up verification required." });
        if (request.Note?.Length > 1000) return BadRequest(new { error = "Note is too long." });
        var alert = await db.SecurityAlerts.FirstOrDefaultAsync(x => x.Id == id);
        if (alert is null) return NotFound(new { error = "Alert not found." });
        await using var transaction = db.Database.IsRelational() ? await db.Database.BeginTransactionAsync(System.Data.IsolationLevel.Serializable) : null;
        var actor = GetActorId();
        var now = DateTime.UtcNow;
        alert.UpdatedAtUtc = now;
        alert.Note = request.Note;
        if (action == "Acknowledged") { alert.State = "Acknowledged"; alert.AcknowledgedByUserId = actor; alert.AcknowledgedAtUtc = now; }
        else if (action == "Assigned") alert.OwnerUserId = request.OwnerUserId ?? actor;
        else { alert.State = "Resolved"; alert.ResolvedByUserId = actor; alert.ResolvedAtUtc = now; }
        db.SecurityAlertActions.Add(new Mindtag.Core.Entities.SecurityAlertAction
        {
            Id = Guid.NewGuid(), AlertId = id, ActorUserId = actor, Action = action,
            OwnerUserId = action == "Assigned" ? request.OwnerUserId ?? actor : null,
            Note = request.Note, CreatedAtUtc = now
        });
        await db.SaveChangesAsync();
        await audit.LogAsync(actor, action switch { "Acknowledged" => AuditAction.AlertAcknowledged, "Assigned" => AuditAction.AlertAssigned, _ => AuditAction.AlertResolved }, id.ToString());
        if (transaction is not null) await transaction.CommitAsync();
        return Ok(new { success = true, data = new { alert.Id, alert.State, alert.OwnerUserId, alert.UpdatedAtUtc } });
    }

    private bool HasStepUp()
    {
        if (User.FindFirstValue("must_change_password") == "true" || !Guid.TryParse(User.FindFirstValue(ClaimTypes.NameIdentifier), out var id)) return false;
        var user = db.Users.AsNoTracking().Where(x => x.Id == id).Select(x => new { x.TotpEnabled, x.StepUpVerifiedAtUtc }).FirstOrDefault();
        return user is { TotpEnabled: true, StepUpVerifiedAtUtc: not null } && user.StepUpVerifiedAtUtc >= DateTime.UtcNow.AddMinutes(-5) && user.StepUpVerifiedAtUtc <= DateTime.UtcNow.AddMinutes(1);
    }

    private Guid? GetActorId() => Guid.TryParse(User.FindFirstValue(ClaimTypes.NameIdentifier), out var id) ? id : null;
    private static string? Bound(string? value, int max) => value is null ? null : value[..Math.Min(value.Length, max)];
    private static string CsvCell(string value)
    {
        if (value.Length > 500) value = value[..500];
        if (value.Length > 0 && "=+-@\t\r".Contains(value[0])) value = "'" + value;
        return "\"" + value.Replace("\"", "\"\"") + "\"";
    }
}

public sealed record AlertActionRequest(Guid? OwnerUserId, string? Note);
public sealed record DeviceCaseReviewRequest(string Decision, string Note);
public sealed record DeviceResetReviewRequest(string Decision, string Note);
