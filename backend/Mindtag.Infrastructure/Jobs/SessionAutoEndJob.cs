using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Options;
using Mindtag.Core.Enums;
using Mindtag.Core.Interfaces;
using Mindtag.Core.Settings;
using Mindtag.Infrastructure.Data;

namespace Mindtag.Infrastructure.Jobs;

/// <summary>
/// Background job that forcefully ends sessions left open beyond the configured limit (default 4 hours).
/// Designed to run every 5 minutes.
/// </summary>
public sealed class SessionAutoEndJob
{
    private readonly AppDbContext _db;
    private readonly IAuditLogService _audit;
    private readonly IRedisService _redis;
    private readonly IWebSocketNotifier _notifier;
    private readonly AttendanceRulesSettings _rules;
    private readonly ILogger<SessionAutoEndJob> _logger;

    public SessionAutoEndJob(
        AppDbContext db,
        IAuditLogService audit,
        IRedisService redis,
        IWebSocketNotifier notifier,
        ILogger<SessionAutoEndJob> logger,
        IOptions<AttendanceRulesSettings>? rules = null)
    {
        _db = db;
        _audit = audit;
        _redis = redis;
        _notifier = notifier;
        _logger = logger;
        _rules = rules?.Value ?? new AttendanceRulesSettings();
    }

    public async Task ExecuteAsync()
    {
        var autoEndHours = _rules.SessionAutoEndHours > 0 ? _rules.SessionAutoEndHours : 4;
        _logger.LogInformation("Running SessionAutoEndJob ({Hours}h limit) at {Time}", autoEndHours, DateTime.UtcNow);

        var cutoffTime = DateTime.UtcNow.AddHours(-autoEndHours);

        var expiredSessions = await _db.Sessions
            .Include(s => s.Course)
            .Where(s => s.Status == SessionStatus.Active && s.StartedAt < cutoffTime)
            .ToListAsync();

        if (expiredSessions.Count == 0)
            return;

        foreach (var session in expiredSessions)
        {
            session.Status = SessionStatus.Ended;
            session.EndedAt = DateTime.UtcNow;

            await _audit.LogAsync(
                null,
                AuditAction.SessionAutoEnded,
                $"Session:{session.Id}|Course:{session.Course?.Code}|Auto-ended after {autoEndHours}h limit");
        }

        await _db.SaveChangesAsync();

        foreach (var session in expiredSessions)
        {
            await _redis.DeleteAsync($"qr:{session.Id}");
            await _notifier.SendToGroupAsync($"session:{session.Id}", "SessionEnded", new { sessionId = session.Id, reason = "auto_ended" });
        }

        _logger.LogInformation("Auto-ended {Count} expired sessions.", expiredSessions.Count);
    }
}
