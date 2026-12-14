using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging;
using Mindtag.Core.Entities;
using Mindtag.Core.Enums;
using Mindtag.Core.Interfaces;
using Mindtag.Infrastructure.Data;

namespace Mindtag.Infrastructure.Services;

public sealed class SecurityAlertService(AppDbContext db, ILogger<SecurityAlertService> logger) : ISecurityAlertService
{
    private static readonly IReadOnlyDictionary<AuditAction, (int Threshold, int WindowMinutes, string Severity, string Guidance)> Rules =
        new Dictionary<AuditAction, (int, int, string, string)>
        {
            [AuditAction.LoginFailure] = (5, 10, "High", "Review the account/source, then apply account recovery or abuse controls."),
            [AuditAction.AccountLocked] = (1, 10, "High", "Confirm whether the lockout is user-driven or coordinated abuse."),
            [AuditAction.ForbiddenRequest] = (5, 10, "High", "Review denied policy scopes and correlated requests."),
            [AuditAction.RefreshTokenReuse] = (1, 10, "Critical", "Revoke active sessions and investigate refresh-token reuse."),
            [AuditAction.AdminUserCreated] = (3, 30, "High", "Confirm administrator provisioning activity."),
            [AuditAction.AdminUserImported] = (1, 30, "Medium", "Review the initiating import and row counts."),
            [AuditAction.AuditPersistenceFailure] = (1, 1, "Critical", "Investigate audit storage immediately; this alert is persisted only if the database is available.")
        };

    public async Task EvaluateAsync(AuditLog entry, CancellationToken cancellationToken = default)
    {
        if (!Rules.TryGetValue(entry.Action, out var rule)) return;
        var key = $"{entry.Action}:{entry.UserId?.ToString() ?? entry.IpAddress ?? "unknown"}";
        var since = DateTime.UtcNow.AddMinutes(-rule.WindowMinutes);
        var count = await db.AuditLogs.CountAsync(x => x.Action == entry.Action && x.CreatedAt >= since &&
            (entry.UserId.HasValue ? x.UserId == entry.UserId : x.IpAddress == entry.IpAddress), cancellationToken);
        if (count < rule.Threshold) return;
        logger.LogWarning("Security alert threshold reached for {Action} ({CorrelationId}).", entry.Action, entry.CorrelationId);

        await using var transaction = db.Database.IsRelational() ? await db.Database.BeginTransactionAsync(cancellationToken) : null;
        var alert = await db.SecurityAlerts.FirstOrDefaultAsync(x => x.DeduplicationKey == key && x.State != "Resolved", cancellationToken);
        var now = DateTime.UtcNow;
        var created = alert is null;
        if (created)
        {
            alert = new SecurityAlert { Id = Guid.NewGuid(), Rule = entry.Action.ToString(), DeduplicationKey = key,
                Severity = rule.Severity, State = "Open", Guidance = rule.Guidance, FirstOccurredAtUtc = now,
                OccurrenceCount = 0, LastOccurredAtUtc = now, UpdatedAtUtc = now };
            db.SecurityAlerts.Add(alert);
            db.SecurityAlertDeliveries.Add(new SecurityAlertDelivery { Id = Guid.NewGuid(), AlertId = alert.Id, State = "Pending", NextAttemptAtUtc = now });
        }
        else
        {
            alert!.LastOccurredAtUtc = now;
            alert.UpdatedAtUtc = now;
        }
        alert!.OccurrenceCount++;
        db.SecurityAlertEvents.Add(new SecurityAlertEvent { Id = Guid.NewGuid(), AlertId = alert.Id, AuditLogId = entry.Id,
            OccurredAtUtc = now, SafeCorrelationId = entry.CorrelationId });
        try
        {
            await db.SaveChangesAsync(cancellationToken);
            if (transaction is not null) await transaction.CommitAsync(cancellationToken);
        }
        catch (DbUpdateException ex) when (created)
        {
            if (transaction is not null) await transaction.RollbackAsync(cancellationToken);
            db.ChangeTracker.Clear();
            logger.LogWarning(ex, "Concurrent security alert deduplication conflict for {Action}.", entry.Action);
            await AddEventToExistingAlertAsync(key, entry, cancellationToken);
        }
    }

    private async Task AddEventToExistingAlertAsync(string key, AuditLog entry, CancellationToken cancellationToken)
    {
        var alert = await db.SecurityAlerts.FirstOrDefaultAsync(x => x.DeduplicationKey == key && x.State != "Resolved", cancellationToken);
        if (alert is null) throw new InvalidOperationException("Alert deduplication conflict had no existing alert.");
        var now = DateTime.UtcNow;
        alert.OccurrenceCount++;
        alert.LastOccurredAtUtc = now;
        alert.UpdatedAtUtc = now;
        db.SecurityAlertEvents.Add(new SecurityAlertEvent
        {
            Id = Guid.NewGuid(), AlertId = alert.Id, AuditLogId = entry.Id, OccurredAtUtc = now, SafeCorrelationId = entry.CorrelationId
        });
        await db.SaveChangesAsync(cancellationToken);
    }

    public async Task<IReadOnlyList<SecurityAlert>> ListAsync(int page, int limit, string? state, CancellationToken cancellationToken = default)
    {
        var query = db.SecurityAlerts.AsNoTracking();
        if (!string.IsNullOrWhiteSpace(state)) query = query.Where(x => x.State == state);
        return await query.OrderByDescending(x => x.LastOccurredAtUtc).Skip((page - 1) * limit).Take(limit).ToListAsync(cancellationToken);
    }

    public static IReadOnlyDictionary<AuditAction, (int Threshold, int WindowMinutes, string Severity, string Guidance)> GetRules() => Rules;
}
