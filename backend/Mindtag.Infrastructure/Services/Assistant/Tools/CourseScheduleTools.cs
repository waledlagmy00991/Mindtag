using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Mindtag.Core.DTOs.Assistant;
using Mindtag.Core.DTOs.Course;
using Mindtag.Core.DTOs.Session;
using Mindtag.Core.Enums;
using Mindtag.Core.Interfaces;
using Mindtag.Infrastructure.Data;
using DayOfWeek = Mindtag.Core.Enums.DayOfWeek;

namespace Mindtag.Infrastructure.Services.Assistant.Tools;

public sealed class ListCoursesAndSchedulesTool : IAssistantTool
{
    private readonly AppDbContext _db;

    public ListCoursesAndSchedulesTool(AppDbContext db) => _db = db;

    public AssistantToolDefinition Definition { get; } = new(
        Name: "list_my_courses_and_schedules",
        Description: "List courses owned or taught by the current user (or all courses for Admin) along with schedules and enrollment counts.",
        AllowedRoles: new[] { "Admin", "Doctor", "TeachingAssistant" },
        IsMutating: false,
        ParametersSchema: new { type = "object", properties = new { } });

    public async Task<AssistantToolExecutionResult> InvokeAsync(
        AssistantExecutionContext context,
        JsonElement arguments,
        CancellationToken ct = default)
    {
        var courses = await AssistantToolHelpers.GetAuthorizedCoursesQuery(_db, context)
            .Include(c => c.Doctor)
            .Include(c => c.Schedules)
            .Include(c => c.Enrollments)
            .Include(c => c.Sessions)
            .OrderBy(c => c.Code)
            .AsNoTracking()
            .ToListAsync(ct);

        var items = courses.Select(c => new
        {
            id = c.Id,
            code = c.Code,
            name = c.Name,
            doctorName = c.Doctor?.FullName ?? "Doctor",
            enrolledStudents = c.Enrollments.Count,
            activeSessions = c.Sessions.Count(s => s.Status == SessionStatus.Active),
            totalSessions = c.Sessions.Count,
            schedules = c.Schedules.Select(s => new
            {
                id = s.Id,
                day = s.DayOfWeek.ToString(),
                startTime = s.StartTime.ToString(@"hh\:mm"),
                endTime = s.EndTime.ToString(@"hh\:mm"),
                room = s.Room ?? "TBA"
            }).ToList()
        }).ToList();

        var blocks = items.Count > 0
            ? new List<AssistantRichBlockDTO>
            {
                new(
                    Type: "course_list",
                    Title: context.PreferredLanguage == "ar" ? $"المواد المتاحة في نطاقك ({items.Count})" : $"Authorized Courses ({items.Count})",
                    Data: AssistantToolHelpers.ToJsonElement(items))
            }
            : null;

        return new AssistantToolExecutionResult(true, Definition.Name, new { count = items.Count, courses = items }, blocks);
    }
}

public sealed class ManageCourseScheduleTool : IAssistantTool
{
    private readonly AppDbContext _db;
    private readonly ICourseService _courseService;
    private readonly IAuditLogService _audit;

    public ManageCourseScheduleTool(AppDbContext db, ICourseService courseService, IAuditLogService audit)
    {
        _db = db;
        _courseService = courseService;
        _audit = audit;
    }

    public AssistantToolDefinition Definition { get; } = new(
        Name: "manage_course_schedule_slot",
        Description: "Stage adding a weekly lecture/lab time slot to a course (Doctor/Admin only). Requires user confirmation before saving.",
        AllowedRoles: new[] { "Admin", "Doctor" },
        IsMutating: true,
        ParametersSchema: new
        {
            type = "object",
            properties = new
            {
                courseCode = new { type = "string", description = "Course code e.g. CS101" },
                dayOfWeek = new { type = "string", description = "Monday, Tuesday, Wednesday, Thursday, Friday, Saturday, or Sunday" },
                startTime = new { type = "string", description = "HH:mm e.g. 10:00" },
                endTime = new { type = "string", description = "HH:mm e.g. 12:00" },
                room = new { type = "string", description = "Hall or Lab name" }
            }
        });

    public async Task<AssistantToolExecutionResult> InvokeAsync(
        AssistantExecutionContext context,
        JsonElement arguments,
        CancellationToken ct = default)
    {
        var courseCode = AssistantToolHelpers.ReadString(arguments, "courseCode");
        var dayStr = AssistantToolHelpers.ReadString(arguments, "dayOfWeek", "day");
        var startStr = AssistantToolHelpers.ReadString(arguments, "startTime");
        var endStr = AssistantToolHelpers.ReadString(arguments, "endTime");
        var room = AssistantToolHelpers.ReadString(arguments, "room", "location") ?? "Hall A";

        if (string.IsNullOrWhiteSpace(courseCode) || string.IsNullOrWhiteSpace(dayStr) ||
            string.IsNullOrWhiteSpace(startStr) || string.IsNullOrWhiteSpace(endStr))
        {
            var prompt = context.PreferredLanguage == "ar"
                ? "لإضافة ميعاد جديد في جدول المادة، حدد لي من فضلك: كود المادة، اليوم، وقت البداية والنهاية، واسم القاعة."
                : "To add a schedule slot, please provide the course code, day of week, start/end times, and room.";
            return new AssistantToolExecutionResult(false, Definition.Name, new { missingFields = true }, DirectUserPrompt: prompt);
        }

        var course = await AssistantToolHelpers.ResolveAuthorizedCourseAsync(_db, context, null, courseCode, ct);

        if (!Enum.TryParse<DayOfWeek>(dayStr, true, out var parsedDay))
        {
            return new AssistantToolExecutionResult(false, Definition.Name, new { error = $"Invalid day '{dayStr}'." });
        }

        if (!TimeSpan.TryParse(startStr, out var st) || !TimeSpan.TryParse(endStr, out var et) || et <= st)
        {
            return new AssistantToolExecutionResult(false, Definition.Name, new { error = "Invalid start/end time range." });
        }

        var payload = new
        {
            courseId = course.Id,
            courseCode = course.Code,
            dayOfWeek = parsedDay.ToString(),
            startTime = st.ToString(@"hh\:mm"),
            endTime = et.ToString(@"hh\:mm"),
            room
        };

        var details = new Dictionary<string, string>
        {
            [context.PreferredLanguage == "ar" ? "المادة" : "Course"] = $"{course.Code} — {course.Name}",
            [context.PreferredLanguage == "ar" ? "اليوم" : "Day"] = parsedDay.ToString(),
            [context.PreferredLanguage == "ar" ? "الوقت" : "Time"] = $"{st:hh\\:mm} - {et:hh\\:mm}",
            [context.PreferredLanguage == "ar" ? "القاعة" : "Room"] = room
        };

        return new AssistantToolExecutionResult(
            true,
            Definition.Name,
            new { staged = true, details },
            StagedAction: new PendingActionStage(
                Definition.Name,
                context.PreferredLanguage == "ar" ? "تأكيد إضافة ميعاد للمادة" : "Confirm Add Course Schedule Slot",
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
        var day = Enum.Parse<DayOfWeek>(AssistantToolHelpers.ReadString(arguments, "dayOfWeek")!, true);
        var start = TimeSpan.Parse(AssistantToolHelpers.ReadString(arguments, "startTime")!);
        var end = TimeSpan.Parse(AssistantToolHelpers.ReadString(arguments, "endTime")!);
        var room = AssistantToolHelpers.ReadString(arguments, "room") ?? "Hall A";

        var slot = await _courseService.AddScheduleSlotAsync(
            course.Id,
            context.UserId,
            context.Role,
            new CreateScheduleRequest(day, start, end, room));

        await _audit.LogAsync(context.UserId, AuditAction.AiActionExecuted, $"AddCourseSchedule:{course.Code}:{slot.Id}");

        return context.PreferredLanguage == "ar"
            ? $"تمت إضافة الميعاد لمادة {course.Code} يوم {day} من {start:hh\\:mm} إلى {end:hh\\:mm} في {room}."
            : $"Added schedule slot for {course.Code} on {day} ({start:hh\\:mm} - {end:hh\\:mm}, {room}).";
    }
}

public sealed class ManageSessionTool : IAssistantTool
{
    private readonly AppDbContext _db;
    private readonly ISessionService _sessionService;
    private readonly IAuditLogService _audit;

    public ManageSessionTool(AppDbContext db, ISessionService sessionService, IAuditLogService audit)
    {
        _db = db;
        _sessionService = sessionService;
        _audit = audit;
    }

    public AssistantToolDefinition Definition { get; } = new(
        Name: "manage_session",
        Description: "Stage starting a live attendance session or ending an active session for an authorized course.",
        AllowedRoles: new[] { "Admin", "Doctor", "TeachingAssistant" },
        IsMutating: true,
        ParametersSchema: new
        {
            type = "object",
            properties = new
            {
                action = new { type = "string", description = "start or end" },
                courseCode = new { type = "string", description = "Course code e.g. CS101" },
                title = new { type = "string", description = "Optional lecture session title" }
            },
            required = new[] { "action", "courseCode" }
        });

    public async Task<AssistantToolExecutionResult> InvokeAsync(
        AssistantExecutionContext context,
        JsonElement arguments,
        CancellationToken ct = default)
    {
        var action = (AssistantToolHelpers.ReadString(arguments, "action") ?? "start").ToLowerInvariant();
        var courseCode = AssistantToolHelpers.ReadString(arguments, "courseCode");
        if (string.IsNullOrWhiteSpace(courseCode))
        {
            return new AssistantToolExecutionResult(
                false,
                Definition.Name,
                new { missingFields = true },
                DirectUserPrompt: context.PreferredLanguage == "ar" ? "حدد كود المادة المطلوب بدء أو إنهاء جلستها." : "Please specify the course code.");
        }

        var course = await AssistantToolHelpers.ResolveAuthorizedCourseAsync(_db, context, null, courseCode, ct);
        var title = AssistantToolHelpers.ReadString(arguments, "title") ?? $"{course.Code} Live Lecture";

        var details = new Dictionary<string, string>
        {
            [context.PreferredLanguage == "ar" ? "الإجراء" : "Action"] = action == "end"
                ? (context.PreferredLanguage == "ar" ? "إنهاء الجلسة النشطة" : "End Active Session")
                : (context.PreferredLanguage == "ar" ? "بدء جلسة حضور مباشر" : "Start Live QR Session"),
            [context.PreferredLanguage == "ar" ? "المادة" : "Course"] = $"{course.Code} — {course.Name}",
            [context.PreferredLanguage == "ar" ? "العنوان" : "Title"] = title
        };

        var payload = new { action, courseId = course.Id, courseCode = course.Code, title };
        return new AssistantToolExecutionResult(
            true,
            Definition.Name,
            new { staged = true, details },
            StagedAction: new PendingActionStage(
                Definition.Name,
                action == "end"
                    ? (context.PreferredLanguage == "ar" ? "تأكيد إنهاء الجلسة" : "Confirm End Session")
                    : (context.PreferredLanguage == "ar" ? "تأكيد بدء جلسة حضور" : "Confirm Start Session"),
                details,
                JsonSerializer.Serialize(payload)));
    }

    public async Task<string> ExecuteConfirmedAsync(
        AssistantExecutionContext context,
        JsonElement arguments,
        CancellationToken ct = default)
    {
        var action = AssistantToolHelpers.ReadString(arguments, "action") ?? "start";
        var courseId = AssistantToolHelpers.ReadGuid(arguments, "courseId")!.Value;
        var course = await AssistantToolHelpers.ResolveAuthorizedCourseAsync(_db, context, courseId, null, ct);

        if (action == "end")
        {
            var active = await _db.Sessions
                .Where(s => s.CourseId == course.Id && s.Status == SessionStatus.Active)
                .OrderByDescending(s => s.StartedAt)
                .FirstOrDefaultAsync(ct);

            if (active is null)
                return context.PreferredLanguage == "ar" ? $"لا توجد جلسة نشطة حالياً لمادة {course.Code}." : $"No active session found for {course.Code}.";

            await _sessionService.EndSessionAsync(course.DoctorId, active.Id);
            await _audit.LogAsync(context.UserId, AuditAction.AiActionExecuted, $"EndSession:{active.Id}");
            return context.PreferredLanguage == "ar" ? $"تم إنهاء الجلسة النشطة لمادة {course.Code}." : $"Ended active session for {course.Code}.";
        }

        var startedId = await _sessionService.StartSessionAsync(
            course.DoctorId,
            new StartSessionRequest(course.Id, 31.2001, 29.9187));
        await _audit.LogAsync(context.UserId, AuditAction.AiActionExecuted, $"StartSession:{startedId}");
        return context.PreferredLanguage == "ar"
            ? $"تم بدء جلسة حضور لمادة {course.Code} بنجاح."
            : $"Started live attendance session for {course.Code}.";
    }
}
