using System.Text.Json;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Options;
using Mindtag.Core.DTOs.Attendance;
using Mindtag.Core.DTOs.Session;
using Mindtag.Core.Entities;
using Mindtag.Core.Enums;
using Mindtag.Core.Exceptions;
using Mindtag.Core.Interfaces;
using Mindtag.Core.Settings;
using Mindtag.Infrastructure.Utils;
using Microsoft.EntityFrameworkCore;
using Mindtag.Infrastructure.Data;

namespace Mindtag.Infrastructure.Services;

public sealed class AttendanceService : IAttendanceService
{
    private readonly IAttendanceRepository _attendanceRepo;
    private readonly ISessionRepository _sessionRepo;
    private readonly IEnrollmentRepository _enrollmentRepo;
    private readonly IRedisService _redisService;
    private readonly IWebSocketNotifier _notifier;
    private readonly IAuditLogService _audit;
    private readonly QrSecuritySettings _qrSecurity;
    private readonly AttendanceRulesSettings _rules;
    private readonly ILogger<AttendanceService> _logger;
    private readonly AppDbContext _db;

    private static readonly JsonSerializerOptions _jsonOptions = new() { PropertyNamingPolicy = JsonNamingPolicy.CamelCase };

    public AttendanceService(
        IAttendanceRepository attendanceRepo,
        ISessionRepository sessionRepo,
        IEnrollmentRepository enrollmentRepo,
        IRedisService redisService,
        IWebSocketNotifier notifier,
        IAuditLogService audit,
        IOptions<QrSecuritySettings> qrSecurity,
        IOptions<AttendanceRulesSettings> rules,
        ILogger<AttendanceService> logger,
        AppDbContext db)
    {
        _attendanceRepo = attendanceRepo;
        _sessionRepo = sessionRepo;
        _enrollmentRepo = enrollmentRepo;
        _redisService = redisService;
        _notifier = notifier;
        _audit = audit;
        _qrSecurity = qrSecurity.Value;
        _rules = rules.Value;
        _logger = logger;
        _db = db;
    }

    private async Task<object> BuildAttendanceUpdatePayloadAsync(
        Guid studentId,
        Guid recordId,
        AttendanceStatus status,
        DateTime scannedAt,
        double? distance,
        bool isSuspicious)
    {
        var student = await _db.Users
            .Include(u => u.StudentProfile)
            .FirstOrDefaultAsync(u => u.Id == studentId);
        return new
        {
            id = recordId,
            studentId,
            studentAcademicId = student?.StudentProfile?.StudentId ?? "N/A",
            studentName = student?.FullName ?? "Unknown Student",
            status = status.ToString(),
            scannedAt,
            distance = distance is null ? (double?)null : Math.Round(distance.Value, 1),
            isSuspicious
        };
    }

    private async Task EnsureUniversityStudentAsync(Guid studentId)
    {
        var isUniversity = await _db.StudentProfiles.AsNoTracking().AnyAsync(sp => sp.UserId == studentId)
            || await _db.Enrollments.AsNoTracking().AnyAsync(e => e.StudentId == studentId);
        if (!isUniversity)
            throw new AppException("FORBIDDEN", "هذه الميزة مخصصة لطلاب الجامعة المسجلين من خلال إدارة الجامعة فقط.");
    }

    // ─── M6-T2: THE SCAN PIPELINE (NO NETWORK/IP LOCK, STRICT ONE-SCAN-PER-SESSION) ──

    public async Task<AttendanceRecordDTO> ScanAttendanceAsync(Guid studentId, ScanAttendanceRequest request)
    {
        await EnsureUniversityStudentAsync(studentId);

        if (!double.IsFinite(request.StudentLat) || !double.IsFinite(request.StudentLng)
            || request.StudentLat is < -90 or > 90 || request.StudentLng is < -180 or > 180)
            throw new AppException("GPS_INVALID", "GPS coordinates are invalid.");
        if (!double.IsFinite(request.Accuracy) || request.Accuracy < 0)
            throw new AppException("GPS_INVALID", "GPS accuracy is invalid.");
        if (string.IsNullOrWhiteSpace(request.QrToken) || request.QrToken.Length > 2048)
            throw new AppException("QR_INVALID", "Invalid QR code format.");

        // STEP 1: GPS Provided
        if (Math.Abs(request.StudentLat) < 0.0001 && Math.Abs(request.StudentLng) < 0.0001)
            throw new AppException("GPS_REQUIRED", "GPS coordinates are required to scan attendance.");

        // STEP 2: Session Exists and is Active
        var session = await _sessionRepo.GetByIdAsync(request.SessionId)
            ?? throw new AppException("SESSION_NOT_FOUND", "Session not found.");

        if (session.Status != SessionStatus.Active)
            throw new AppException("SESSION_NOT_ACTIVE", "Session is no longer active.");

        // Enforce 4-hour hard session duration even if background job has not run yet
        var maxSessionHours = _rules.SessionAutoEndHours > 0 ? _rules.SessionAutoEndHours : 4;
        if ((DateTime.UtcNow - session.StartedAt).TotalHours >= maxSessionHours)
        {
            await _sessionRepo.EndSessionAsync(session.Id);
            await _redisService.DeleteAsync($"qr:{session.Id}");
            await _notifier.SendToGroupAsync($"session:{session.Id}", "SessionEnded", new { sessionId = session.Id, reason = "auto_ended" });
            await _audit.LogAsync(null, AuditAction.SessionAutoEnded, $"Session:{session.Id}|Course:{session.Course?.Code}|Auto-ended on scan after {maxSessionHours}h limit");
            throw new AppException("SESSION_NOT_ACTIVE", $"انتهت مدة السيشن ({maxSessionHours} ساعات) وتم إغلاقه تلقائياً.");
        }

        if (!double.IsFinite(session.LocationLat) || !double.IsFinite(session.LocationLng)
            || session.LocationLat is < -90 or > 90 || session.LocationLng is < -180 or > 180)
            throw new AppException("SESSION_LOCATION_INVALID", "Session location is invalid.");

        // STEP 3a: Deserialize the QR payload from the string
        QrPayload? payload;
        try
        {
            payload = JsonSerializer.Deserialize<QrPayload>(request.QrToken, _jsonOptions);
            if (payload is null) throw new Exception();
        }
        catch
        {
            throw new AppException("QR_INVALID", "Invalid QR code format.");
        }

        if (payload.SessionId != request.SessionId)
            throw new AppException("QR_INVALID", "QR code belongs to a different session.");
        if (string.IsNullOrWhiteSpace(payload.Token) || payload.Token.Length > 128
            || string.IsNullOrWhiteSpace(payload.Signature) || payload.Signature.Length != 64
            || payload.Exp < payload.Iat || payload.Exp - payload.Iat > 30)
            throw new AppException("QR_INVALID", "QR code payload is invalid.");

        // STEP 3b: Cryptographic Signature Validation
        if (!QrGenerator.VerifySignature(payload, _qrSecurity.HmacSecret))
            throw new AppException("QR_INVALID", "QR code signature verification failed.");

        // STEP 3c: Timestamp bounds (ClockSkewToleranceSeconds, min 2s)
        var skew = Math.Max(2, _qrSecurity.ClockSkewToleranceSeconds);
        var now = DateTimeOffset.UtcNow.ToUnixTimeSeconds();
        if (now < payload.Iat - skew || now > payload.Exp + skew)
            throw new AppException("QR_EXPIRED", "This QR code has expired.");

        // STEP 3d: Attendance Window check (default 240 mins = 4 hours)
        var closedMins = _rules.AttendanceClosedMinutes > 0 ? _rules.AttendanceClosedMinutes : 240;
        var minutesSinceStart = (DateTime.UtcNow - session.StartedAt).TotalMinutes;
        if (minutesSinceStart > closedMins)
            throw new AppException("ATTENDANCE_WINDOW_CLOSED", $"Attendance can only be recorded within {closedMins} minutes of session start.");

        // STEP 4: Enrolled Check
        if (!await _enrollmentRepo.ExistsAsync(studentId, session.CourseId))
            throw new AppException("NOT_ENROLLED", "You are not enrolled in this course.");

        // STEP 5: Strict Duplicate Check — once checked in for this session, student CANNOT scan again
        if (await _attendanceRepo.ExistsAsync(session.Id, studentId))
            throw new AppException("ALREADY_CHECKED_IN", "You have already recorded attendance for this session.");

        // Atomic concurrency guard (SET NX EX) against simultaneous double-scans by the same student
        var studentSessionLockKey = $"scan:lock:{session.Id}:{studentId}";
        var lockAcquired = await _redisService.SetIfNotExistsAsync(studentSessionLockKey, "1", TimeSpan.FromSeconds(15));
        if (!lockAcquired)
            throw new AppException("ALREADY_CHECKED_IN", "You have already recorded attendance for this session.");

        try
        {
            // STEP 5b: Atomic Per-student QR Replay Protection (allows multiple students in hall to scan same 5s QR frame)
            var usedKey = $"qr:used:{session.Id}:{payload.Token}:{studentId}";
            var qrClaimed = await _redisService.SetIfNotExistsAsync(usedKey, "1", TimeSpan.FromSeconds(15));
            if (!qrClaimed)
                throw new AppException("QR_ALREADY_USED", "This QR code flash was already scanned by your account.");

            // STEP 6: Accuracy Guard (indoor university halls routinely report 60-150m accuracy)
            var maxAccuracy = _rules.MaxGpsAccuracyMeters > 0 ? _rules.MaxGpsAccuracyMeters : 200;
            if (request.Accuracy > maxAccuracy)
            {
                await _audit.LogAsync(studentId, AuditAction.AttendanceScanRejected, $"Session:{session.Id}|GPS_ACCURACY_LOW|Acc:{request.Accuracy:N0}m|Max:{maxAccuracy}m");
                throw new AppException("GPS_ACCURACY_LOW", $"دقة الـ GPS ضعيفة ({request.Accuracy:N0}م). جرّب الاقتراب من نافذة أو تشغيل دقة الموقع العالية.");
            }

            // STEP 7a: Mock GPS Check
            if (request.IsMockLocation)
            {
                await _audit.LogAsync(studentId, AuditAction.SuspiciousActivity, $"Session:{session.Id}|GPS_MOCK_DETECTED");
                throw new AppException("GPS_MOCK_DETECTED", "Mock GPS locations are strictly prohibited.");
            }

            // STEP 7b: Smart Geofencing + First-Scan Hall Calibration
            // If the Doctor/TA started from a desktop browser without real GPS (sent 0,0 instead of fake coordinates),
            // anchor the hall location cleanly to the first verified real-GPS student who scans the 5s dynamic QR.
            var sessionHasAnchoredLocation = Math.Abs(session.LocationLat) >= 0.0001 || Math.Abs(session.LocationLng) >= 0.0001;
            double distance;
            bool calibratedHall = false;

            if (!sessionHasAnchoredLocation)
            {
                await _sessionRepo.UpdateLocationAsync(session.Id, request.StudentLat, request.StudentLng);
                session.LocationLat = request.StudentLat;
                session.LocationLng = request.StudentLng;
                distance = 0;
                calibratedHall = true;
            }
            else
            {
                var baseMaxDistance = _rules.MaxDistanceMeters > 0 ? _rules.MaxDistanceMeters : 400;
                var accuracyPadding = Math.Min(Math.Max(request.Accuracy, 0), 150);
                var effectiveMaxDistance = baseMaxDistance + accuracyPadding;
                distance = GeoUtils.CalculateDistanceInMeters(session.LocationLat, session.LocationLng, request.StudentLat, request.StudentLng);

                if (distance > effectiveMaxDistance)
                {
                    await _audit.LogAsync(
                        studentId,
                        AuditAction.AttendanceScanRejected,
                        $"Session:{session.Id}|OUT_OF_RANGE|Dist:{distance:N0}m|Allowed:{effectiveMaxDistance:N0}m|Acc:{request.Accuracy:N0}m");
                    throw new AppException(
                        "OUT_OF_RANGE",
                        $"أنت على بُعد {distance:N0} متر من القاعة (الحد المسموح {baseMaxDistance}م). تأكد من تفعيل الموقع بدقة عالية.");
                }
            }

            // STEP 7c: Speed Anomaly (Suspicious Log, no throw)
            bool isSuspicious = false;
            var lastRecord = await _attendanceRepo.GetLastRecordTodayAsync(studentId);
            if (lastRecord is not null && lastRecord.SessionId != session.Id)
            {
                var hoursSinceLast = (DateTime.UtcNow - lastRecord.ScannedAt).TotalHours;
                if (hoursSinceLast > 0)
                {
                    var distanceSinceLast = GeoUtils.CalculateDistanceInMeters(
                        lastRecord.Session.LocationLat, lastRecord.Session.LocationLng,
                        request.StudentLat, request.StudentLng);

                    var speedKmh = (distanceSinceLast / 1000.0) / hoursSinceLast;
                    if (speedKmh > 120.0)
                    {
                        isSuspicious = true;
                        _logger.LogWarning($"Speed anomaly detected for student {studentId}: {speedKmh:N0} km/h.");
                    }
                }
            }

            // Determine Status
            var lateMins = _rules.LateThresholdMinutes > 0 ? _rules.LateThresholdMinutes : 15;
            var finalStatus = minutesSinceStart <= lateMins ? AttendanceStatus.Present : AttendanceStatus.Late;

            // Create Record
            var record = new AttendanceRecord
            {
                Id = Guid.NewGuid(),
                SessionId = session.Id,
                StudentId = studentId,
                Status = finalStatus,
                ScannedAt = DateTime.UtcNow,
                StudentLat = request.StudentLat,
                StudentLng = request.StudentLng,
                Distance = distance,
                IsSuspicious = isSuspicious,
                SuspiciousReason = isSuspicious ? "Speed anomaly flagged." : null
            };

            try
            {
                await _attendanceRepo.CreateAsync(record);
            }
            catch (DbUpdateException)
            {
                if (await _attendanceRepo.ExistsAsync(session.Id, studentId))
                    throw new AppException("ALREADY_CHECKED_IN", "You have already recorded attendance for this session.");
                throw;
            }
            await _sessionRepo.IncrementPresentCountAsync(session.Id);

            await _audit.LogAsync(studentId, AuditAction.AttendanceScan,
                $"{session.Id}|Dist:{distance:N0}m|Acc:{request.Accuracy:N0}m|{finalStatus}{(calibratedHall ? "|HallCalibrated" : "")}");

            var attendanceNotification = await BuildAttendanceUpdatePayloadAsync(
                studentId,
                record.Id,
                finalStatus,
                record.ScannedAt,
                record.Distance,
                record.IsSuspicious);
            await _notifier.SendToGroupAsync($"session:{session.Id}", "AttendanceUpdate", attendanceNotification);

            return new AttendanceRecordDTO(
                record.Id, record.Status, record.ScannedAt, record.Distance,
                session.Course.Name, session.Course.Doctor.FullName, record.IsSuspicious);
        }
        catch
        {
            // Release lock if validation failed before creating record so student can retry (unless already checked in)
            if (!await _attendanceRepo.ExistsAsync(session.Id, studentId))
                await _redisService.DeleteAsync(studentSessionLockKey);
            throw;
        }
    }

    // ─── M6-T3: GET STUDENT SUMMARY ────────────────────────────────────────────

    public async Task<IReadOnlyCollection<AttendanceSummaryItemDTO>> GetSummaryAsync(Guid studentId)
    {
        await EnsureUniversityStudentAsync(studentId);
        var enrollments = await _attendanceRepo.GetStudentEnrollmentsWithHistoryAsync(studentId);
        var results = new List<AttendanceSummaryItemDTO>();

        foreach (var e in enrollments)
        {
            var course = e.Course;
            int totalSessions = course.Sessions.Count; // only Ended sessions were eager loaded
            
            var allRecords = course.Sessions.SelectMany(s => s.AttendanceRecords).ToList();
            
            int presentAndLate = allRecords.Count(a => a.Status == AttendanceStatus.Present || a.Status == AttendanceStatus.Late);
            int missed = totalSessions - presentAndLate;

            // PRD: Absence Limit logic. Course.AbsenceLimit might be 5.
            var limit = course.AbsenceLimit;

            double percentage = totalSessions == 0 ? 100.0 : ((double)presentAndLate / totalSessions) * 100.0;
            
            string status = "Safe";
            if (missed >= limit) status = "Danger";
            else if (missed > 0 && missed >= Math.Max(1, limit - 2)) status = "Warning"; // Warning if 1 or 2 absences away from failing

            results.Add(new AttendanceSummaryItemDTO(
                course.Id,
                course.Code,
                course.Name,
                totalSessions,
                presentAndLate,
                missed,
                Math.Round(percentage, 1),
                limit,
                missed,
                status
            ));
        }

        return results;
    }

    private async Task<bool> CanManageCourseAttendanceAsync(Guid courseId, Guid primaryDoctorId, Guid actorId, string actorRole)
    {
        if (actorRole == "Admin" || primaryDoctorId == actorId)
            return true;

        return await _db.CourseStaff.AnyAsync(cs => cs.CourseId == courseId && cs.UserId == actorId);
    }

    private static bool CanManageSessionAttendance(Session session, Guid courseOwnerDoctorId, Guid actorId, string actorRole)
    {
        if (actorRole == "Admin") return true;
        // Teaching Assistants can ONLY view/edit attendance for sessions THEY personally started
        if (actorRole == "TeachingAssistant") return session.DoctorId == actorId;
        // Course owner Doctor can edit attendance for both their lectures and their course's sections
        return courseOwnerDoctorId == actorId || session.DoctorId == actorId;
    }

    // ─── M6-T4: DOCTOR / TA / ADMIN OVERRIDE ─────────────────────────────────────

    public async Task OverrideAttendanceAsync(Guid actorId, Guid recordId, OverrideAttendanceRequest request, string actorRole = "Doctor")
    {
        if (!Enum.IsDefined(request.Status))
            throw new AppException("VALIDATION_ERROR", "Invalid attendance status.");

        var record = await _attendanceRepo.GetByIdAsync(recordId)
            ?? throw new AppException("NOT_FOUND", "Attendance record not found.");

        if (!await CanManageCourseAttendanceAsync(record.Session.CourseId, record.Session.Course.DoctorId, actorId, actorRole)
            || !CanManageSessionAttendance(record.Session, record.Session.Course.DoctorId, actorId, actorRole))
            throw new AppException("FORBIDDEN", "You do not have permission to edit attendance for this session.");

        if (string.IsNullOrWhiteSpace(request.Reason) || request.Reason.Trim().Length < 5 || request.Reason.Length > 500)
            throw new AppException("VALIDATION_ERROR", "Reason must be between 5 and 500 characters.");

        var oldStatus = record.Status;
        if (oldStatus == request.Status) return; // No change

        record.Status = request.Status;
        record.SuspiciousReason = $"[Staff Override] {request.Reason} (Was: {oldStatus})";

        await _attendanceRepo.UpdateAsync(record);

        AdjustPresentCount(record.Session, oldStatus, request.Status);
        await _db.SaveChangesAsync();

        await _audit.LogAsync(actorId, AuditAction.AttendanceManualOverride, 
            $"{recordId}|{oldStatus}->{request.Status}|{request.Reason}");

        var attendanceNotification = await BuildAttendanceUpdatePayloadAsync(
            record.StudentId,
            record.Id,
            record.Status,
            record.ScannedAt,
            record.Distance,
            record.IsSuspicious);
        await _notifier.SendToGroupAsync($"session:{record.SessionId}", "AttendanceUpdate", attendanceNotification);
    }

    internal static void AdjustPresentCount(Session session, AttendanceStatus oldStatus, AttendanceStatus newStatus)
    {
        var wasPresent = oldStatus is AttendanceStatus.Present or AttendanceStatus.Late;
        var isPresent = newStatus is AttendanceStatus.Present or AttendanceStatus.Late;
        if (wasPresent == isPresent) return;

        session.TotalPresent = isPresent
            ? session.TotalPresent + 1
            : Math.Max(0, session.TotalPresent - 1);
    }

    // ─── M6-T5: DOCTOR / TA / ADMIN MANUAL ADD ──────────────────────────────────

    public async Task ManualAddAttendanceAsync(Guid actorId, Guid sessionId, ManualAttendanceRequest request, string actorRole = "Doctor")
    {
        if (!Enum.IsDefined(request.Status))
            throw new AppException("VALIDATION_ERROR", "Invalid attendance status.");
        if (string.IsNullOrWhiteSpace(request.Reason) || request.Reason.Trim().Length < 5 || request.Reason.Length > 500)
            throw new AppException("VALIDATION_ERROR", "Reason must be between 5 and 500 characters.");

        var session = await _sessionRepo.GetByIdAsync(sessionId)
            ?? throw new AppException("NOT_FOUND", "Session not found.");

        if (!await CanManageCourseAttendanceAsync(session.CourseId, session.Course.DoctorId, actorId, actorRole)
            || !CanManageSessionAttendance(session, session.Course.DoctorId, actorId, actorRole))
            throw new AppException("FORBIDDEN", "You do not have permission to add manual attendance for this session.");

        if (!await _enrollmentRepo.ExistsAsync(request.StudentId, session.CourseId))
            throw new AppException("NOT_ENROLLED", "Student is not enrolled in this course.");

        if (await _attendanceRepo.ExistsAsync(sessionId, request.StudentId))
            throw new AppException("ALREADY_CHECKED_IN", "An attendance record already exists for this student in this session.");

        var record = new AttendanceRecord
        {
            Id = Guid.NewGuid(),
            SessionId = sessionId,
            StudentId = request.StudentId,
            Status = request.Status,
            ScannedAt = DateTime.UtcNow,
            StudentLat = 0,
            StudentLng = 0,
            Distance = 0,
            IsSuspicious = false,
            SuspiciousReason = $"[Manual Add] {request.Reason}"
        };

        await _attendanceRepo.CreateAsync(record);

        if (request.Status is AttendanceStatus.Present or AttendanceStatus.Late)
        {
            await _sessionRepo.IncrementPresentCountAsync(sessionId);
        }

        await _audit.LogAsync(actorId, AuditAction.AttendanceManualAdd, $"{request.StudentId}|{request.Status}|{request.Reason}");
        var attendanceNotification = await BuildAttendanceUpdatePayloadAsync(
            request.StudentId,
            record.Id,
            record.Status,
            record.ScannedAt,
            record.Distance,
            record.IsSuspicious);
        await _notifier.SendToGroupAsync($"session:{sessionId}", "AttendanceUpdate", attendanceNotification);
    }

    // ─── Phase 7: ATTENDANCE ARCHIVE ─────────────────────────────────────────────

    public async Task<CourseArchiveDTO> GetCourseArchiveAsync(Guid courseId, Guid userId, string role)
    {
        var course = await _db.Courses
            .Include(c => c.Doctor)
            .FirstOrDefaultAsync(c => c.Id == courseId)
            ?? throw new AppException("NOT_FOUND", "Course not found.");

        if (!await CanManageCourseAttendanceAsync(course.Id, course.DoctorId, userId, role))
            throw new AppException("FORBIDDEN", "Only assigned teaching staff or an admin can access this archive.");

        var enrollments = await _db.Enrollments
            .Include(e => e.Student)
            .ThenInclude(s => s.StudentProfile)
            .Where(e => e.CourseId == courseId)
            .ToListAsync();

        var sessionsQuery = _db.Sessions
            .Include(s => s.Doctor)
            .Where(s => s.CourseId == courseId);

        if (role == "TeachingAssistant")
            sessionsQuery = sessionsQuery.Where(s => s.DoctorId == userId);

        var sessions = await sessionsQuery
            .OrderBy(s => s.StartedAt)
            .ToListAsync();

        var sessionIds = sessions.Select(s => s.Id).ToList();

        var records = await _db.AttendanceRecords
            .Where(r => sessionIds.Contains(r.SessionId))
            .ToListAsync();

        return new CourseArchiveDTO(
            CourseId: course.Id,
            CourseCode: course.Code,
            CourseName: course.Name,
            CreditHours: course.CreditHours,
            DoctorName: course.Doctor.FullName,
            Students: enrollments.Select(e => new ArchiveStudentDTO(
                e.StudentId, e.Student.StudentProfile?.StudentId ?? "N/A", e.Student.FullName)).ToList(),
            Sessions: sessions.Select(s => new ArchiveSessionDTO(
                s.Id,
                s.StartedAt,
                s.EndedAt,
                SessionType: s.Doctor?.Role == UserRole.TeachingAssistant ? "Section" : "Lecture",
                HostName: s.Doctor?.FullName ?? course.Doctor.FullName,
                HostUserId: s.DoctorId)).ToList(),
            Records: records.Select(r => new ArchiveRecordDTO(
                r.StudentId, r.SessionId, r.Status.ToString())).ToList()
        );
    }

    public async Task AdminToggleAttendanceAsync(Guid actorId, AdminToggleAttendanceRequest request, string actorRole = "Admin")
    {
        if (!Enum.TryParse<AttendanceStatus>(request.Status, true, out var parsedStatus))
            throw new AppException("VALIDATION_ERROR", "Invalid status.");
        if (!Enum.IsDefined(parsedStatus))
            throw new AppException("VALIDATION_ERROR", "Invalid status.");

        var session = await _db.Sessions
            .Include(s => s.Course)
            .FirstOrDefaultAsync(s => s.Id == request.SessionId)
            ?? throw new AppException("NOT_FOUND", "Session not found.");

        if (!await CanManageCourseAttendanceAsync(session.CourseId, session.Course.DoctorId, actorId, actorRole)
            || !CanManageSessionAttendance(session, session.Course.DoctorId, actorId, actorRole))
            throw new AppException("FORBIDDEN", "You do not have permission to modify attendance for this session.");

        if (!await _enrollmentRepo.ExistsAsync(request.StudentId, session.CourseId))
            throw new AppException("NOT_ENROLLED", "Student is not enrolled in this course.");

        var existingRecord = await _db.AttendanceRecords
            .FirstOrDefaultAsync(r => r.SessionId == request.SessionId && r.StudentId == request.StudentId);

        if (existingRecord is not null)
        {
            var oldStatus = existingRecord.Status;
            if (oldStatus == parsedStatus) return;

            existingRecord.Status = parsedStatus;
            existingRecord.SuspiciousReason = $"[{actorRole} Toggle] Status changed from {oldStatus} to {parsedStatus}.";
            
            AdjustPresentCount(session, oldStatus, parsedStatus);
        }
        else
        {
            var newRecord = new AttendanceRecord
            {
                Id = Guid.NewGuid(),
                SessionId = request.SessionId,
                StudentId = request.StudentId,
                Status = parsedStatus,
                ScannedAt = DateTime.UtcNow,
                IsSuspicious = false,
                SuspiciousReason = $"[{actorRole} Toggle] Forced {parsedStatus}."
            };
            _db.AttendanceRecords.Add(newRecord);

            if (parsedStatus == AttendanceStatus.Present || parsedStatus == AttendanceStatus.Late)
                session.TotalPresent += 1;
        }

        await _db.SaveChangesAsync();
        await _audit.LogAsync(actorId, AuditAction.AttendanceManualOverride, $"{actorRole} toggled {request.StudentId} to {parsedStatus} in {request.SessionId}");
    }
}
