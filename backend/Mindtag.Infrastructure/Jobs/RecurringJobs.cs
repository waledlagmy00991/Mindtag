using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Options;
using Mindtag.Core.Interfaces;
using Mindtag.Core.Enums;
using Mindtag.Core.Settings;
using Mindtag.Infrastructure.Data;

namespace Mindtag.Infrastructure.Jobs;


/// <summary>
/// Sends push notification reminders 15 minutes before scheduled lectures. PRD §10.
/// Daily batch cleanup of expired in-app notifications.
/// </summary>
public sealed class LectureReminderJob
{
    private readonly INotificationService _notificationService;
    private readonly AppDbContext _db;
    private readonly ILogger<LectureReminderJob> _logger;

    public LectureReminderJob(INotificationService notificationService, AppDbContext db, ILogger<LectureReminderJob> logger)
    {
        _notificationService = notificationService;
        _db = db;
        _logger = logger;
    }

    public async Task ExecuteAsync()
    {
        // 1. Calculate target time = NOW + 10 mins
        var targetTime = DateTime.UtcNow.AddMinutes(10);
        var targetDay = (Mindtag.Core.Enums.DayOfWeek)(int)targetTime.DayOfWeek;
        // Strip seconds to match database TimeSpan precisely
        var targetTimeOfDay = new TimeSpan(targetTime.Hour, targetTime.Minute, 0);

        var schedules = await _db.CourseSchedules
            .Include(s => s.Course)
            .Where(s => s.DayOfWeek == targetDay && s.StartTime == targetTimeOfDay)
            .ToListAsync();

        if (!schedules.Any()) return;

        int dispatchCount = 0;
        foreach (var schedule in schedules)
        {
            var studentIds = await _db.Enrollments
                .Where(e => e.CourseId == schedule.CourseId)
                .Select(e => e.StudentId)
                .ToListAsync();

            foreach (var studentId in studentIds)
            {
                await _notificationService.CreateAndSendAsync(
                    studentId,
                    Mindtag.Core.Enums.NotificationType.LectureReminder,
                    $"Lecture starts soon: {schedule.Course.Code}",
                    $"Your class {schedule.Course.Name} starts in 10 minutes at {schedule.Room ?? "TBA"}.",
                    new Dictionary<string, string> { { "courseId", schedule.CourseId.ToString() } }
                );
                dispatchCount++;
            }
        }
        
        _logger.LogInformation($"Dispatched {dispatchCount} lecture reminders for {schedules.Count} upcoming modules.");
    }
}

/// <summary>
/// Cleans up expired notifications at 02:00 daily. PRD §10.
/// </summary>
public sealed class NotificationCleanupJob
{
    private const int BatchSize = 500;
    private readonly AppDbContext _db;
    private readonly ILogger<NotificationCleanupJob> _logger;

    public NotificationCleanupJob(AppDbContext db, ILogger<NotificationCleanupJob> logger)
    {
        _db = db;
        _logger = logger;
    }

    public async Task ExecuteAsync(CancellationToken cancellationToken = default)
    {
        var now = DateTime.UtcNow;
        var deletedTotal = 0;
        while (true)
        {
            cancellationToken.ThrowIfCancellationRequested();
            var ids = await _db.Notifications.AsNoTracking()
                .Where(notification => notification.ExpiresAt <= now)
                .OrderBy(notification => notification.ExpiresAt)
                .Select(notification => notification.Id)
                .Take(BatchSize)
                .ToArrayAsync(cancellationToken);
            if (ids.Length == 0) break;

            if (_db.Database.IsRelational())
            {
                deletedTotal += await _db.Notifications
                    .Where(notification => ids.Contains(notification.Id))
                    .ExecuteDeleteAsync(cancellationToken);
            }
            else
            {
                var batch = await _db.Notifications.Where(notification => ids.Contains(notification.Id))
                    .ToListAsync(cancellationToken);
                _db.Notifications.RemoveRange(batch);
                deletedTotal += await _db.SaveChangesAsync(cancellationToken);
            }
        }

        _logger.LogInformation("Removed {Count} expired notifications.", deletedTotal);
    }
}

/// <summary>
/// Cleans up audit log entries older than retention period at 03:00 daily. PRD §14.9.
/// Removes expired audit records in bounded batches using the configured retention period.
/// </summary>
public sealed class AuditCleanupJob
{
    private const int BatchSize = 500;
    private readonly AppDbContext _db;
    private readonly AuditLogSettings _settings;
    private readonly ILogger<AuditCleanupJob> _logger;

    public AuditCleanupJob(AppDbContext db, IOptions<AuditLogSettings> settings, ILogger<AuditCleanupJob> logger)
    {
        _db = db;
        _settings = settings.Value;
        _logger = logger;
    }

    public async Task ExecuteAsync(CancellationToken cancellationToken = default)
    {
        var retentionDays = Math.Clamp(_settings.RetentionDays, 1, 3650);
        var cutoff = DateTime.UtcNow.AddDays(-retentionDays);
        var deletedTotal = 0;
        while (true)
        {
            cancellationToken.ThrowIfCancellationRequested();
            var ids = await _db.AuditLogs.AsNoTracking()
                .Where(log => log.CreatedAt < cutoff)
                .OrderBy(log => log.CreatedAt)
                .Select(log => log.Id)
                .Take(BatchSize)
                .ToArrayAsync(cancellationToken);
            if (ids.Length == 0) break;

            if (_db.Database.IsRelational())
            {
                deletedTotal += await _db.AuditLogs
                    .Where(log => ids.Contains(log.Id))
                    .ExecuteDeleteAsync(cancellationToken);
            }
            else
            {
                var batch = await _db.AuditLogs.Where(log => ids.Contains(log.Id))
                    .ToListAsync(cancellationToken);
                _db.AuditLogs.RemoveRange(batch);
                deletedTotal += await _db.SaveChangesAsync(cancellationToken);
            }
        }

        _logger.LogInformation("Removed {Count} audit records older than {RetentionDays} days.", deletedTotal, retentionDays);
    }
}

/// <summary>
/// Recalculates risk status for all enrollments at 23:00 daily. PRD §14.7.3.
/// Recalculates enrollment risk from completed sessions using bounded, set-based queries.
/// </summary>
public sealed class RiskDetectionJob
{
    private const int BatchSize = 500;
    private readonly AppDbContext _db;
    private readonly ILogger<RiskDetectionJob> _logger;

    public RiskDetectionJob(AppDbContext db, ILogger<RiskDetectionJob> logger)
    {
        _db = db;
        _logger = logger;
    }

    public async Task ExecuteAsync(CancellationToken cancellationToken = default)
    {
        var offset = 0;
        var updatedTotal = 0;
        while (true)
        {
            cancellationToken.ThrowIfCancellationRequested();
            var batch = await (
                from enrollment in _db.Enrollments.AsNoTracking()
                let totalSessions = _db.Sessions.Count(session =>
                    session.CourseId == enrollment.CourseId && session.EndedAt != null)
                let attendedSessions = _db.AttendanceRecords.Count(record =>
                    record.StudentId == enrollment.StudentId &&
                    record.Session.CourseId == enrollment.CourseId &&
                    record.Session.EndedAt != null &&
                    (record.Status == AttendanceStatus.Present ||
                     (!enrollment.Course.CountLateAsAbsence && record.Status == AttendanceStatus.Late)))
                orderby enrollment.Id
                select new
                {
                    enrollment.Id,
                    enrollment.RiskStatus,
                    enrollment.Course.AbsenceLimit,
                    TotalSessions = totalSessions,
                    AttendedSessions = attendedSessions
                })
                .Skip(offset)
                .Take(BatchSize)
                .ToListAsync(cancellationToken);

            if (batch.Count == 0) break;
            var ids = batch.Select(item => item.Id).ToArray();
            var enrollments = await _db.Enrollments
                .Where(enrollment => ids.Contains(enrollment.Id))
                .ToDictionaryAsync(enrollment => enrollment.Id, cancellationToken);
            var updatedAt = DateTime.UtcNow;

            foreach (var item in batch)
            {
                var missed = Math.Max(0, item.TotalSessions - item.AttendedSessions);
                var absenceLimit = Math.Max(1, item.AbsenceLimit);
                var risk = missed >= absenceLimit
                    ? RiskStatus.Danger
                    : missed > 0 && missed >= Math.Max(1, absenceLimit - 2)
                        ? RiskStatus.Warning
                        : RiskStatus.Safe;
                var enrollment = enrollments[item.Id];
                if (enrollment.RiskStatus == risk) continue;
                enrollment.RiskStatus = risk;
                enrollment.RiskStatusUpdatedAt = updatedAt;
            }

            updatedTotal += await _db.SaveChangesAsync(cancellationToken);
            _db.ChangeTracker.Clear();
            offset += batch.Count;
        }

        _logger.LogInformation("Recalculated risk for {Count} course enrollments.", updatedTotal);
    }
}
