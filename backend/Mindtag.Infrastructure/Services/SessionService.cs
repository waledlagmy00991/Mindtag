using Microsoft.Extensions.Options;
using Mindtag.Core.DTOs.Session;
using Mindtag.Core.Entities;
using Mindtag.Core.Enums;
using Mindtag.Core.Exceptions;
using Mindtag.Core.Interfaces;
using Mindtag.Core.Settings;
using Mindtag.Infrastructure.Utils;

namespace Mindtag.Infrastructure.Services;

public sealed class SessionService : ISessionService
{
    private readonly ISessionRepository _sessionRepo;
    private readonly ICourseRepository _courseRepo;
    private readonly IRedisService _redisService;
    private readonly IWebSocketNotifier _notifier;
    private readonly IAuditLogService _audit;
    private readonly QrSecuritySettings _qrSecurity;
    private readonly AttendanceRulesSettings _rules;

    public SessionService(
        ISessionRepository sessionRepo,
        ICourseRepository courseRepo,
        IRedisService redisService,
        IWebSocketNotifier notifier,
        IAuditLogService audit,
        IOptions<QrSecuritySettings> qrSecurity,
        IOptions<AttendanceRulesSettings>? rules = null)
    {
        _sessionRepo = sessionRepo;
        _courseRepo = courseRepo;
        _redisService = redisService;
        _notifier = notifier;
        _audit = audit;
        _qrSecurity = qrSecurity.Value;
        _rules = rules?.Value ?? new AttendanceRulesSettings();
    }

    // ─── M5-T3: START SESSION ──────────────────────────────────────────────────

    public async Task<string> StartSessionAsync(Guid doctorId, StartSessionRequest request)
    {
        if (!double.IsFinite(request.LocationLat) || !double.IsFinite(request.LocationLng)
            || request.LocationLat is < -90 or > 90 || request.LocationLng is < -180 or > 180)
            throw new AppException("VALIDATION_ERROR", "Session coordinates are invalid.");

        var course = await _courseRepo.GetByIdAsync(request.CourseId)
            ?? throw new AppException("NOT_FOUND", "Course not found.");

        if (course.DoctorId != doctorId && !course.StaffMembers.Any(sm => sm.UserId == doctorId))
            throw new AppException("FORBIDDEN", "Only the assigned teaching staff can start a session for this course.");

        var hostName = course.DoctorId == doctorId
            ? course.Doctor.FullName
            : (course.StaffMembers.FirstOrDefault(sm => sm.UserId == doctorId)?.User?.FullName ?? course.Doctor.FullName);

        // Enforce scheduled class day & 4-hour open window (logged to Admin Audit Log if blocked)
        var windowHours = _rules.SessionWindowHours > 0 ? _rules.SessionWindowHours : 4;
        var localNow = GetCampusLocalNow(_rules.CampusTimeZoneId);
        var activeSlot = FindActiveScheduleSlot(course.Schedules, localNow, windowHours);
        if (activeSlot is null)
        {
            var reason = course.Schedules is null || course.Schedules.Count == 0
                ? "لا يمكن فتح سيشن QR قبل إضافة مواعيد المحاضرات أو السكاشن لهذه المادة في جدول المواعيد."
                : BuildOutsideScheduleMessage(course.Schedules, localNow, windowHours);

            await _audit.LogAsync(
                doctorId,
                AuditAction.SessionStartBlockedOutsideSchedule,
                $"Course:{course.Code}|Host:{hostName}|LocalTime:{localNow:yyyy-MM-dd HH:mm}|Reason:{reason}");

            var errorCode = course.Schedules is null || course.Schedules.Count == 0
                ? "NO_SCHEDULE_CONFIGURED"
                : "OUTSIDE_SCHEDULE_WINDOW";
            throw new AppException(errorCode, reason);
        }

        // Allow concurrent sessions across different hosts (e.g., Doctor's Lecture + TA's Section/Lab),
        // while preventing the same host from starting two overlapping sessions for the same course.
        var existingSession = await _sessionRepo.GetActiveSessionByCourseAndDoctorAsync(course.Id, doctorId);
        if (existingSession is not null)
            throw new AppException("VALIDATION_ERROR", "You already have an active session for this course.");

        // Create new session entity
        var token = QrGenerator.GenerateCryptoToken();
        var now = DateTime.UtcNow;
        var expiresAt = now.AddSeconds(6);
        var hasHostGps = Math.Abs(request.LocationLat) >= 0.0001 || Math.Abs(request.LocationLng) >= 0.0001;

        var session = new Session
        {
            Id = Guid.NewGuid(),
            CourseId = course.Id,
            DoctorId = doctorId,
            Status = SessionStatus.Active,
            CurrentQrToken = token,
            QrExpiresAt = expiresAt,
            LocationLat = hasHostGps ? request.LocationLat : 0,
            LocationLng = hasHostGps ? request.LocationLng : 0,
            StartedAt = now
        };

        await _sessionRepo.CreateAsync(session);

        // Calculate HMAC signature for exactly PRD compliant payload
        var iat = ((DateTimeOffset)now).ToUnixTimeSeconds();
        var exp = ((DateTimeOffset)expiresAt).ToUnixTimeSeconds();
        
        var payloadJson = QrGenerator.GenerateQrPayloadJson(
            session.Id, 
            token, 
            course.Code, 
            hostName, 
            activeSlot.Room ?? course.Schedules.FirstOrDefault()?.Room ?? "Unknown", 
            iat, 
            exp, 
            _qrSecurity.HmacSecret);

        // Store active payload directly in MemoryCache for lightning fast retrieval
        await _redisService.SetAsync($"qr:{session.Id}", payloadJson, TimeSpan.FromSeconds(6));

        var locationMode = hasHostGps
            ? $"HostGPS({session.LocationLat:F5},{session.LocationLng:F5})"
            : "PendingFirstScanCalibration";

        await _audit.LogAsync(
            doctorId,
            AuditAction.SessionStarted,
            $"Session:{session.Id}|Course:{course.Code}|Host:{hostName}|Slot:{activeSlot.DayOfWeek} {activeSlot.StartTime:hh\\:mm}|Window:{windowHours}h|Loc:{locationMode}");

        return payloadJson;
    }

    // ─── M5-T4: END SESSION ────────────────────────────────────────────────────

    public async Task EndSessionAsync(Guid actorId, Guid sessionId, string actorRole = "Doctor")
    {
        var session = await _sessionRepo.GetByIdAsync(sessionId)
            ?? throw new AppException("NOT_FOUND", "Session not found.");

        var isStaff = session.Course.StaffMembers?.Any(sm => sm.UserId == actorId) == true;
        if (actorRole != "Admin" && session.DoctorId != actorId && session.Course.DoctorId != actorId && !isStaff)
            throw new AppException("FORBIDDEN", "You do not have permission to end this session.");
            
        if (session.Status != SessionStatus.Active)
            throw new AppException("VALIDATION_ERROR", "Session is already ended.");

        await _sessionRepo.EndSessionAsync(sessionId);

        // Purge token from memory to ensure rotation jobs skip it
        await _redisService.DeleteAsync($"qr:{sessionId}");

        // Emit network event
        await _notifier.SendToGroupAsync($"session:{sessionId}", "SessionEnded");

        await _audit.LogAsync(
            actorId,
            AuditAction.SessionEnded,
            $"Session:{session.Id}|Course:{session.Course.Code}|EndedBy:{actorRole}");
    }

    internal static DateTime GetCampusLocalNow(string? configuredTimeZoneId)
    {
        var candidateIds = new[]
        {
            configuredTimeZoneId,
            "Egypt Standard Time",
            "Africa/Cairo"
        };

        foreach (var tzId in candidateIds)
        {
            if (string.IsNullOrWhiteSpace(tzId)) continue;
            try
            {
                var tz = TimeZoneInfo.FindSystemTimeZoneById(tzId);
                return TimeZoneInfo.ConvertTimeFromUtc(DateTime.UtcNow, tz);
            }
            catch (TimeZoneNotFoundException) { }
            catch (InvalidTimeZoneException) { }
        }

        return DateTime.Now;
    }

    internal static Mindtag.Core.Enums.DayOfWeek ToMindtagDay(System.DayOfWeek systemDay) =>
        (Mindtag.Core.Enums.DayOfWeek)(((int)systemDay + 6) % 7);

    internal static CourseSchedule? FindActiveScheduleSlot(
        ICollection<CourseSchedule>? schedules,
        DateTime localNow,
        int windowHours)
    {
        if (schedules is null || schedules.Count == 0)
            return null;

        var window = TimeSpan.FromHours(Math.Max(1, windowHours));
        var today = ToMindtagDay(localNow.DayOfWeek);
        var yesterday = ToMindtagDay(localNow.AddDays(-1).DayOfWeek);
        var timeOfDay = localNow.TimeOfDay;

        foreach (var slot in schedules)
        {
            var windowEnd = slot.StartTime.Add(window);
            if (slot.DayOfWeek == today && timeOfDay >= slot.StartTime && timeOfDay < windowEnd)
                return slot;

            if (slot.DayOfWeek == yesterday && windowEnd > TimeSpan.FromDays(1))
            {
                var overflowEnd = windowEnd - TimeSpan.FromDays(1);
                if (timeOfDay < overflowEnd)
                    return slot;
            }
        }

        return null;
    }

    private static string BuildOutsideScheduleMessage(
        ICollection<CourseSchedule> schedules,
        DateTime localNow,
        int windowHours)
    {
        var todayIndex = (int)ToMindtagDay(localNow.DayOfWeek);
        var timeOfDay = localNow.TimeOfDay;

        var dayNamesAr = new[] { "الإثنين", "الثلاثاء", "الأربعاء", "الخميس", "الجمعة", "السبت", "الأحد" };

        CourseSchedule? nextSlot = null;
        var minMinutesAhead = double.MaxValue;

        foreach (var slot in schedules)
        {
            var slotDayIndex = (int)slot.DayOfWeek;
            var daysAhead = (slotDayIndex - todayIndex + 7) % 7;
            var minutesAhead = (daysAhead * 1440.0) + (slot.StartTime - timeOfDay).TotalMinutes;
            if (minutesAhead <= 0)
                minutesAhead += 7 * 1440.0;

            if (minutesAhead < minMinutesAhead)
            {
                minMinutesAhead = minutesAhead;
                nextSlot = slot;
            }
        }

        if (nextSlot is null)
            return $"فتح سيشن QR غير متاح حالياً. يُسمح بالفتح فقط في أيام ومواعيد المادة (لمدة {windowHours} ساعات من بداية الميعاد).";

        var nextDayName = dayNamesAr[(int)nextSlot.DayOfWeek];
        var nextTime = nextSlot.StartTime.ToString(@"hh\:mm");
        var isLaterToday = (int)nextSlot.DayOfWeek == todayIndex && nextSlot.StartTime > timeOfDay;

        return isLaterToday
            ? $"سيشن QR غير متاح الآن. سيُفتح اليوم الساعة {nextTime} ويظل متاحاً لمدة {windowHours} ساعات."
            : $"سيشن QR غير متاح اليوم. الميعاد القادم: {nextDayName} الساعة {nextTime} (متاح لمدة {windowHours} ساعات).";
    }
}
