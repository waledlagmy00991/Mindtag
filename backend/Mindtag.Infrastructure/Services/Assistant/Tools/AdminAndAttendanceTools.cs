using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Mindtag.Core.DTOs.Assistant;
using Mindtag.Core.DTOs.Attendance;
using Mindtag.Core.Enums;
using Mindtag.Core.Exceptions;
using Mindtag.Core.Interfaces;
using Mindtag.Infrastructure.Data;

namespace Mindtag.Infrastructure.Services.Assistant.Tools;

public sealed class OverrideOrManualAttendanceTool : IAssistantTool
{
    private readonly AppDbContext _db;
    private readonly IAttendanceService _attendanceService;
    private readonly IAuditLogService _audit;

    public OverrideOrManualAttendanceTool(AppDbContext db, IAttendanceService attendanceService, IAuditLogService audit)
    {
        _db = db;
        _attendanceService = attendanceService;
        _audit = audit;
    }

    public AssistantToolDefinition Definition { get; } = new(
        Name: "manual_attendance_mark",
        Description: "Stage manually marking or overriding a student's attendance status (Present, Late, Absent) on the latest session of an authorized course.",
        AllowedRoles: new[] { "Admin", "Doctor", "TeachingAssistant" },
        IsMutating: true,
        ParametersSchema: new
        {
            type = "object",
            properties = new
            {
                studentQuery = new { type = "string", description = "Student name, email, or university ID." },
                courseCode = new { type = "string", description = "Course code e.g. CS101." },
                status = new { type = "string", description = "Present, Late, or Absent." },
                reason = new { type = "string", description = "Reason for manual marking or adjustment." }
            },
            required = new[] { "studentQuery", "courseCode", "status" }
        });

    public async Task<AssistantToolExecutionResult> InvokeAsync(
        AssistantExecutionContext context,
        JsonElement arguments,
        CancellationToken ct = default)
    {
        var studentQuery = AssistantToolHelpers.ReadString(arguments, "studentQuery", "studentName");
        var courseCode = AssistantToolHelpers.ReadString(arguments, "courseCode");
        var statusStr = AssistantToolHelpers.ReadString(arguments, "status") ?? "Present";
        var reason = AssistantToolHelpers.ReadString(arguments, "reason") ?? "Manual adjustment via Assistant";

        if (string.IsNullOrWhiteSpace(studentQuery) || string.IsNullOrWhiteSpace(courseCode))
        {
            return new AssistantToolExecutionResult(
                false,
                Definition.Name,
                new { missingFields = true },
                DirectUserPrompt: context.PreferredLanguage == "ar"
                    ? "لتعديل حضور طالب، حدد اسم/كود الطالب، كود المادة، والحالة المطلوبة (حاضر / متأخر / بعذر)."
                    : "Please provide the student name/ID, course code, and attendance status (Present/Late/Excused).");
        }

        var course = await AssistantToolHelpers.ResolveAuthorizedCourseAsync(_db, context, null, courseCode, ct);
        var students = await AssistantToolHelpers.FindScopedStudentsAsync(_db, context, studentQuery, course.Id, ct);
        if (students.Count == 0)
            throw new AppException("NOT_FOUND", "Student is not enrolled in this course.");

        var student = students[0];
        var latestSession = await _db.Sessions
            .Where(s => s.CourseId == course.Id)
            .OrderByDescending(s => s.StartedAt)
            .FirstOrDefaultAsync(ct);

        if (latestSession is null)
            throw new AppException("NOT_FOUND", $"No sessions exist yet for {course.Code}.");

        if (!Enum.TryParse<AttendanceStatus>(statusStr, true, out var status))
            status = AttendanceStatus.Present;

        var details = new Dictionary<string, string>
        {
            [context.PreferredLanguage == "ar" ? "الطالب" : "Student"] = $"{student.FullName} ({student.StudentProfile?.StudentId ?? "—"})",
            [context.PreferredLanguage == "ar" ? "المادة" : "Course"] = $"{course.Code} — {course.Name}",
            [context.PreferredLanguage == "ar" ? "الحالة" : "Status"] = status.ToString(),
            [context.PreferredLanguage == "ar" ? "السبب" : "Reason"] = reason
        };

        var payload = new
        {
            studentId = student.Id,
            courseId = course.Id,
            sessionId = latestSession.Id,
            status = status.ToString(),
            reason
        };

        return new AssistantToolExecutionResult(
            true,
            Definition.Name,
            new { staged = true, details },
            StagedAction: new PendingActionStage(
                Definition.Name,
                context.PreferredLanguage == "ar" ? "تأكيد تعديل حضور طالب" : "Confirm Attendance Adjustment",
                details,
                JsonSerializer.Serialize(payload)));
    }

    public async Task<string> ExecuteConfirmedAsync(
        AssistantExecutionContext context,
        JsonElement arguments,
        CancellationToken ct = default)
    {
        var courseId = AssistantToolHelpers.ReadGuid(arguments, "courseId")!.Value;
        var course = await AssistantToolHelpers.ResolveAuthorizedCourseAsync(_db, context, courseId, null, ct);
        var studentId = AssistantToolHelpers.ReadGuid(arguments, "studentId")!.Value;
        var sessionId = AssistantToolHelpers.ReadGuid(arguments, "sessionId")!.Value;
        var status = Enum.Parse<AttendanceStatus>(AssistantToolHelpers.ReadString(arguments, "status") ?? "Present", true);
        var reason = AssistantToolHelpers.ReadString(arguments, "reason") ?? "Manual adjustment via Assistant";

        var existingRecord = await _db.AttendanceRecords
            .FirstOrDefaultAsync(a => a.SessionId == sessionId && a.StudentId == studentId, ct);

        if (existingRecord is not null)
        {
            await _attendanceService.OverrideAttendanceAsync(context.UserId, existingRecord.Id, new OverrideAttendanceRequest(status, reason));
        }
        else
        {
            await _attendanceService.ManualAddAttendanceAsync(context.UserId, sessionId, new ManualAttendanceRequest(studentId, status, reason));
        }

        await _audit.LogAsync(context.UserId, AuditAction.AiActionExecuted, $"Attendance:{course.Code}:{studentId}:{status}");

        return context.PreferredLanguage == "ar"
            ? $"تم تحديث حضور الطالب في {course.Code} إلى {status} بنجاح."
            : $"Updated student attendance in {course.Code} to {status}.";
    }
}

public sealed class GetPlatformStatsTool : IAssistantTool
{
    private readonly AppDbContext _db;

    public GetPlatformStatsTool(AppDbContext db) => _db = db;

    public AssistantToolDefinition Definition { get; } = new(
        Name: "get_platform_analytics",
        Description: "Admin-only tool: Get university-wide platform statistics including users, courses, active sessions, and today's attendance.",
        AllowedRoles: new[] { "Admin" },
        IsMutating: false,
        ParametersSchema: new { type = "object", properties = new { } });

    public async Task<AssistantToolExecutionResult> InvokeAsync(
        AssistantExecutionContext context,
        JsonElement arguments,
        CancellationToken ct = default)
    {
        if (!context.IsAdmin)
            throw new AppException("FORBIDDEN", "Only Admins can view platform-wide analytics.");

        var stats = new
        {
            totalUsers = await _db.Users.CountAsync(ct),
            totalStudents = await _db.Users.CountAsync(u => u.Role == UserRole.Student, ct),
            totalDoctors = await _db.Users.CountAsync(u => u.Role == UserRole.Doctor, ct),
            totalTeachingAssistants = await _db.Users.CountAsync(u => u.Role == UserRole.TeachingAssistant, ct),
            totalCourses = await _db.Courses.CountAsync(c => c.IsActive, ct),
            activeSessions = await _db.Sessions.CountAsync(s => s.Status == SessionStatus.Active, ct),
            attendanceToday = await _db.AttendanceRecords.CountAsync(a => a.ScannedAt.Date == DateTime.UtcNow.Date, ct),
            totalAnnouncements = await _db.Announcements.CountAsync(ct)
        };

        var blocks = new List<AssistantRichBlockDTO>
        {
            new(
                Type: "stats_grid",
                Title: context.PreferredLanguage == "ar" ? "إحصائيات المنصة الشاملة" : "Platform Overview",
                Data: AssistantToolHelpers.ToJsonElement(stats))
        };

        return new AssistantToolExecutionResult(true, Definition.Name, stats, blocks);
    }
}

public sealed class AdminResetStudentDeviceTool : IAssistantTool
{
    private readonly AppDbContext _db;
    private readonly IAuditLogService _audit;

    public AdminResetStudentDeviceTool(AppDbContext db, IAuditLogService audit)
    {
        _db = db;
        _audit = audit;
    }

    public AssistantToolDefinition Definition { get; } = new(
        Name: "admin_reset_student_device",
        Description: "Admin-only tool: Stage resetting a student's bound mobile device so they can sign in from a new phone.",
        AllowedRoles: new[] { "Admin" },
        IsMutating: true,
        ParametersSchema: new
        {
            type = "object",
            properties = new
            {
                studentQuery = new { type = "string", description = "Student name, email, or university ID." }
            },
            required = new[] { "studentQuery" }
        });

    public async Task<AssistantToolExecutionResult> InvokeAsync(
        AssistantExecutionContext context,
        JsonElement arguments,
        CancellationToken ct = default)
    {
        if (!context.IsAdmin)
            throw new AppException("FORBIDDEN", "Only Admins can reset student device bindings.");

        var query = AssistantToolHelpers.ReadString(arguments, "studentQuery", "query", "studentName");
        if (string.IsNullOrWhiteSpace(query))
        {
            return new AssistantToolExecutionResult(
                false,
                Definition.Name,
                new { missingFields = true },
                DirectUserPrompt: context.PreferredLanguage == "ar" ? "حدد اسم أو إيميل الطالب المطلوب تصفير جهازه." : "Please specify which student's device to reset.");
        }

        var students = await AssistantToolHelpers.FindScopedStudentsAsync(_db, context, query, null, ct);
        if (students.Count == 0)
            throw new AppException("NOT_FOUND", "No matching student found.");

        var student = students[0];
        var details = new Dictionary<string, string>
        {
            [context.PreferredLanguage == "ar" ? "الإجراء" : "Action"] = context.PreferredLanguage == "ar" ? "فك ارتباط الجهاز" : "Reset Device Binding",
            [context.PreferredLanguage == "ar" ? "الطالب" : "Student"] = student.FullName,
            [context.PreferredLanguage == "ar" ? "البريد" : "Email"] = student.Email,
            [context.PreferredLanguage == "ar" ? "الرقم الجامعي" : "Student ID"] = student.StudentProfile?.StudentId ?? "—"
        };

        return new AssistantToolExecutionResult(
            true,
            Definition.Name,
            new { staged = true, details },
            StagedAction: new PendingActionStage(
                Definition.Name,
                context.PreferredLanguage == "ar" ? "تأكيد تصفير جهاز الطالب" : "Confirm Student Device Reset",
                details,
                JsonSerializer.Serialize(new { studentId = student.Id, studentName = student.FullName })));
    }

    public async Task<string> ExecuteConfirmedAsync(
        AssistantExecutionContext context,
        JsonElement arguments,
        CancellationToken ct = default)
    {
        if (!context.IsAdmin)
            throw new AppException("FORBIDDEN", "Only Admins can reset student device bindings.");

        var studentId = AssistantToolHelpers.ReadGuid(arguments, "studentId")!.Value;
        var bindings = await _db.DeviceBindings.Where(b => b.UserId == studentId && b.IsActive).ToListAsync(ct);
        foreach (var b in bindings)
            b.IsActive = false;

        await _db.SaveChangesAsync(ct);
        await _audit.LogAsync(context.UserId, AuditAction.AiActionExecuted, $"ResetDevice:{studentId}");

        return context.PreferredLanguage == "ar"
            ? $"تم فك ارتباط الجهاز بنجاح ({bindings.Count} ربط نشط) ويمكن للطالب الدخول من جهازه الجديد."
            : $"Device binding reset ({bindings.Count} cleared). Student can now sign in from a new device.";
    }
}
