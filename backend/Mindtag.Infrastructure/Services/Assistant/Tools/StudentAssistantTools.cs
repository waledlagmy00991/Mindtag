using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Mindtag.Core.DTOs.Assistant;
using Mindtag.Core.DTOs.Schedule;
using Mindtag.Core.Enums;
using Mindtag.Core.Exceptions;
using Mindtag.Core.Interfaces;
using Mindtag.Infrastructure.Data;
using DayOfWeek = Mindtag.Core.Enums.DayOfWeek;

namespace Mindtag.Infrastructure.Services.Assistant.Tools;

public sealed class StudentProfileAndCoursesTool : IAssistantTool
{
    private readonly AppDbContext _db;

    public StudentProfileAndCoursesTool(AppDbContext db) => _db = db;

    public AssistantToolDefinition Definition { get; } = new(
        Name: "student_get_profile_overview",
        Description: "Student-only tool: Get the authenticated student's full academic profile (ID, faculty, year, department, group, enrolled courses, unread notifications).",
        AllowedRoles: new[] { "Student" },
        IsMutating: false,
        ParametersSchema: new { type = "object", properties = new { } });

    public async Task<AssistantToolExecutionResult> InvokeAsync(
        AssistantExecutionContext context,
        JsonElement arguments,
        CancellationToken ct = default)
    {
        if (!context.Role.Equals("Student", StringComparison.OrdinalIgnoreCase))
            throw new AppException("FORBIDDEN", "This tool is scoped to students.");

        var user = await _db.Users
            .Include(u => u.StudentProfile)
            .AsNoTracking()
            .FirstAsync(u => u.Id == context.UserId, ct);

        var courses = await _db.Enrollments
            .Include(e => e.Course).ThenInclude(c => c.Doctor).ThenInclude(d => d.DoctorProfile)
            .Include(e => e.Course).ThenInclude(c => c.Schedules)
            .Where(e => e.StudentId == context.UserId && e.Course.IsActive)
            .OrderBy(e => e.Course.Code)
            .AsNoTracking()
            .ToListAsync(ct);

        var unreadNotifs = await _db.Notifications
            .CountAsync(n => n.UserId == context.UserId && !n.IsRead, ct);

        var data = new
        {
            fullName = user.FullName,
            preferredName = context.DisplayName,
            studentId = user.StudentProfile?.StudentId ?? "—",
            faculty = user.StudentProfile?.FacultyName ?? "—",
            department = user.StudentProfile?.Department ?? "—",
            year = user.StudentProfile?.Year ?? 1,
            sectionGroup = user.StudentProfile?.SectionGroup ?? "—",
            unreadNotifications = unreadNotifs,
            enrolledCourses = courses.Select(e => new
            {
                courseId = e.CourseId,
                code = e.Course.Code,
                name = e.Course.Name,
                creditHours = e.Course.CreditHours,
                doctor = $"{e.Course.Doctor?.DoctorProfile?.Title} {e.Course.Doctor?.FullName}".Trim(),
                schedulesCount = e.Course.Schedules.Count
            }).ToList()
        };

        var blocks = new List<AssistantRichBlockDTO>
        {
            new(
                "student_profile",
                context.PreferredLanguage == "ar" ? "ملفك الأكاديمي" : "Your Academic Profile",
                AssistantToolHelpers.ToJsonElement(data))
        };

        return new AssistantToolExecutionResult(true, Definition.Name, data, blocks);
    }
}

public sealed class StudentScheduleAndNextClassTool : IAssistantTool
{
    private readonly AppDbContext _db;
    private readonly IScheduleService _scheduleService;

    public StudentScheduleAndNextClassTool(AppDbContext db, IScheduleService scheduleService)
    {
        _db = db;
        _scheduleService = scheduleService;
    }

    public AssistantToolDefinition Definition { get; } = new(
        Name: "student_get_schedule_and_next_class",
        Description: "Student-only tool: Get the student's next lecture (time, hall/room, instructor, live QR status), today's classes, tomorrow's classes, or full weekly timetable.",
        AllowedRoles: new[] { "Student" },
        IsMutating: false,
        ParametersSchema: new
        {
            type = "object",
            properties = new
            {
                scope = new { type = "string", description = "next | today | tomorrow | week" }
            }
        });

    public async Task<AssistantToolExecutionResult> InvokeAsync(
        AssistantExecutionContext context,
        JsonElement arguments,
        CancellationToken ct = default)
    {
        var scope = (AssistantToolHelpers.ReadString(arguments, "scope") ?? "next").ToLowerInvariant();
        var next = await _scheduleService.GetNextLectureAsync(context.UserId);
        var weekly = await _scheduleService.GetWeeklyAsync(context.UserId);

        var localNow = GetCairoLocalTime();
        var todayEnum = MapDay(localNow.DayOfWeek);
        var tomorrowEnum = MapDay(localNow.AddDays(1).DayOfWeek);

        var todaySlots = weekly.TryGetValue(todayEnum.ToString(), out var tList) ? tList : new List<ScheduleSlotDTO>();
        var tomorrowSlots = weekly.TryGetValue(tomorrowEnum.ToString(), out var tmList) ? tmList : new List<ScheduleSlotDTO>();

        // Also include doctor-published CourseSchedules for enrolled courses if personal StudentScheduleSlots is empty
        var fallbackCourseSchedules = await _db.Enrollments
            .Include(e => e.Course).ThenInclude(c => c.Schedules)
            .Include(e => e.Course).ThenInclude(c => c.Doctor)
            .Where(e => e.StudentId == context.UserId && e.Course.IsActive)
            .AsNoTracking()
            .ToListAsync(ct);

        var enrolledIds = fallbackCourseSchedules.Select(e => e.CourseId).ToList();
        var activeSessions = await _db.Sessions
            .Include(s => s.Course)
            .Where(s => s.Status == SessionStatus.Active && enrolledIds.Contains(s.CourseId))
            .AsNoTracking()
            .ToListAsync(ct);

        var payload = new
        {
            scope,
            nextLecture = next,
            activeLiveSessions = activeSessions.Select(s => new
            {
                sessionId = s.Id,
                courseCode = s.Course.Code,
                courseName = s.Course.Name,
                startedAt = s.StartedAt
            }).ToList(),
            todayDay = todayEnum.ToString(),
            todayClasses = todaySlots,
            tomorrowDay = tomorrowEnum.ToString(),
            tomorrowClasses = tomorrowSlots,
            totalWeeklyClasses = weekly.Values.Sum(v => v.Count),
            weekly,
            availableDoctorSchedules = fallbackCourseSchedules.SelectMany(e => e.Course.Schedules.Select(cs => new
            {
                courseScheduleId = cs.Id,
                courseCode = e.Course.Code,
                courseName = e.Course.Name,
                doctorName = e.Course.Doctor?.FullName ?? "Doctor",
                day = cs.DayOfWeek.ToString(),
                startTime = cs.StartTime.ToString(@"hh\:mm"),
                endTime = cs.EndTime.ToString(@"hh\:mm"),
                room = cs.Room ?? "TBA"
            })).ToList()
        };

        var blocks = new List<AssistantRichBlockDTO>
        {
            new(
                "student_schedule",
                context.PreferredLanguage == "ar" ? "جدولك ومحاضرتك القادمة" : "Your Schedule & Next Class",
                AssistantToolHelpers.ToJsonElement(payload))
        };

        return new AssistantToolExecutionResult(true, Definition.Name, payload, blocks);
    }

    private static DateTime GetCairoLocalTime()
    {
        try
        {
            var tz = TimeZoneInfo.FindSystemTimeZoneById("Egypt Standard Time");
            return TimeZoneInfo.ConvertTimeFromUtc(DateTime.UtcNow, tz);
        }
        catch { return DateTime.Now; }
    }

    private static DayOfWeek MapDay(System.DayOfWeek d) => d switch
    {
        System.DayOfWeek.Monday => DayOfWeek.Monday,
        System.DayOfWeek.Tuesday => DayOfWeek.Tuesday,
        System.DayOfWeek.Wednesday => DayOfWeek.Wednesday,
        System.DayOfWeek.Thursday => DayOfWeek.Thursday,
        System.DayOfWeek.Friday => DayOfWeek.Friday,
        System.DayOfWeek.Saturday => DayOfWeek.Saturday,
        _ => DayOfWeek.Sunday
    };
}

public sealed class StudentAttendanceSelfTool : IAssistantTool
{
    private readonly AppDbContext _db;

    public StudentAttendanceSelfTool(AppDbContext db) => _db = db;

    public AssistantToolDefinition Definition { get; } = new(
        Name: "student_get_attendance_report",
        Description: "Student-only tool: Get the authenticated student's own attendance summary (attended, late, missed, percentage, absence limit, remaining margin) across all enrolled courses or a specific course.",
        AllowedRoles: new[] { "Student" },
        IsMutating: false,
        ParametersSchema: new
        {
            type = "object",
            properties = new
            {
                courseCode = new { type = "string", description = "Optional course code e.g. CS101" }
            }
        });

    public async Task<AssistantToolExecutionResult> InvokeAsync(
        AssistantExecutionContext context,
        JsonElement arguments,
        CancellationToken ct = default)
    {
        var courseCode = AssistantToolHelpers.ReadString(arguments, "courseCode");

        var enrollmentsQuery = _db.Enrollments
            .Include(e => e.Course).ThenInclude(c => c.Sessions).ThenInclude(s => s.AttendanceRecords.Where(a => a.StudentId == context.UserId))
            .Where(e => e.StudentId == context.UserId && e.Course.IsActive);

        if (!string.IsNullOrWhiteSpace(courseCode))
        {
            var norm = courseCode.Trim().ToLower();
            enrollmentsQuery = enrollmentsQuery.Where(e => e.Course.Code.ToLower() == norm || e.Course.Name.ToLower().Contains(norm));
        }

        var enrollments = await enrollmentsQuery.AsNoTracking().ToListAsync(ct);

        var items = enrollments.Select(e =>
        {
            var c = e.Course;
            var sessions = c.Sessions.Where(s => s.Status == SessionStatus.Ended || s.AttendanceRecords.Any()).ToList();
            var present = sessions.SelectMany(s => s.AttendanceRecords).Count(a => a.Status == AttendanceStatus.Present);
            var late = sessions.SelectMany(s => s.AttendanceRecords).Count(a => a.Status == AttendanceStatus.Late);
            var attended = present + late;
            var missed = Math.Max(0, sessions.Count - attended);
            var rate = sessions.Count == 0 ? 100.0 : Math.Round((double)attended / sessions.Count * 100.0, 1);
            var remaining = Math.Max(0, c.AbsenceLimit - missed);
            var risk = missed >= c.AbsenceLimit ? "Danger" : (missed >= Math.Max(1, c.AbsenceLimit - 2) ? "Warning" : "Safe");

            return new
            {
                courseId = c.Id,
                courseCode = c.Code,
                courseName = c.Name,
                totalSessions = sessions.Count,
                attendedCount = attended,
                presentCount = present,
                lateCount = late,
                missedCount = missed,
                absenceLimit = c.AbsenceLimit,
                remainingAllowedAbsences = remaining,
                attendanceRate = rate,
                riskStatus = risk
            };
        }).ToList();

        var totalSessionsAll = items.Sum(i => i.totalSessions);
        var totalAttendedAll = items.Sum(i => i.attendedCount);
        var totalMissedAll = items.Sum(i => i.missedCount);
        var overallRate = totalSessionsAll == 0 ? 100.0 : Math.Round((double)totalAttendedAll / totalSessionsAll * 100.0, 1);

        var payload = new
        {
            overallRate,
            totalSessions = totalSessionsAll,
            totalAttended = totalAttendedAll,
            totalMissed = totalMissedAll,
            courses = items
        };

        var blocks = new List<AssistantRichBlockDTO>
        {
            new(
                "student_attendance_self",
                context.PreferredLanguage == "ar" ? "ملخص حضورك وغيابك" : "Your Attendance & Absence Summary",
                AssistantToolHelpers.ToJsonElement(payload))
        };

        return new AssistantToolExecutionResult(true, Definition.Name, payload, blocks);
    }
}

public sealed class StudentPostsAndImportantTool : IAssistantTool
{
    private readonly IAnnouncementService _announcementService;

    public StudentPostsAndImportantTool(IAnnouncementService announcementService)
    {
        _announcementService = announcementService;
    }

    public AssistantToolDefinition Definition { get; } = new(
        Name: "student_get_posts_and_important",
        Description: "Student-only tool: Fetch latest campus posts, important/pinned announcements, exam notices, or the student's saved bookmarks.",
        AllowedRoles: new[] { "Student" },
        IsMutating: false,
        ParametersSchema: new
        {
            type = "object",
            properties = new
            {
                mode = new { type = "string", description = "latest | important | saved | category" },
                category = new { type = "string", description = "Exams | Schedules | Academic | Activities | Urgent | General" }
            }
        });

    public async Task<AssistantToolExecutionResult> InvokeAsync(
        AssistantExecutionContext context,
        JsonElement arguments,
        CancellationToken ct = default)
    {
        var mode = (AssistantToolHelpers.ReadString(arguments, "mode") ?? "latest").ToLowerInvariant();
        var category = AssistantToolHelpers.ReadString(arguments, "category");

        if (mode == "saved")
        {
            var (savedItems, total) = await _announcementService.GetBookmarksAsync(context.UserId, 1, 10);
            var mappedSaved = savedItems.Select(MapPostSummary).ToList();
            var blocks = mappedSaved.Count > 0
                ? new List<AssistantRichBlockDTO>
                {
                    new(
                        "student_posts",
                        context.PreferredLanguage == "ar" ? $"المنشورات المحفوظة ({mappedSaved.Count})" : $"Saved Posts ({mappedSaved.Count})",
                        AssistantToolHelpers.ToJsonElement(mappedSaved))
                }
                : null;
            return new AssistantToolExecutionResult(true, Definition.Name, new { mode, total, posts = mappedSaved }, blocks);
        }

        var (feed, _, _) = await _announcementService.GetFeedForUserAsync(
            context.UserId,
            UserRole.Student,
            category,
            null,
            null,
            15,
            null);

        var items = (feed?.Items ?? Array.Empty<Core.DTOs.Announcement.AnnouncementDTO>()).ToList();
        if (mode is "important" or "pinned")
        {
            var important = items.Where(a => a.IsPinned || a.Category is "Urgent" or "Exams").ToList();
            if (important.Count > 0) items = important;
        }

        var mapped = items.Take(6).Select(MapPostSummary).ToList();
        var title = mode is "important" or "pinned"
            ? (context.PreferredLanguage == "ar" ? "أهم المنشورات والتنبيهات المثبتة" : "Important & Pinned Announcements")
            : (context.PreferredLanguage == "ar" ? "أحدث منشورات الكلية" : "Latest Campus Posts");

        var postBlocks = mapped.Count > 0
            ? new List<AssistantRichBlockDTO>
            {
                new("student_posts", title, AssistantToolHelpers.ToJsonElement(mapped))
            }
            : null;

        return new AssistantToolExecutionResult(true, Definition.Name, new { mode, count = mapped.Count, posts = mapped }, postBlocks);
    }

    private static object MapPostSummary(Core.DTOs.Announcement.AnnouncementDTO a) => new
    {
        id = a.Id,
        title = a.Title,
        body = a.Body.Length > 150 ? a.Body[..150].Trim() + "..." : a.Body,
        category = a.Category,
        isPinned = a.IsPinned,
        isGlobal = a.IsGlobal,
        authorName = a.ShowAuthorInfo ? a.AuthorName : null,
        createdAt = a.CreatedAt,
        hasMedia = a.MediaItems.Count > 0,
        coverImageUrl = a.MediaItems.FirstOrDefault()?.Url
    };
}

public sealed class StudentCourseMaterialsTool : IAssistantTool
{
    private readonly AppDbContext _db;

    public StudentCourseMaterialsTool(AppDbContext db) => _db = db;

    public AssistantToolDefinition Definition { get; } = new(
        Name: "student_get_course_materials",
        Description: "Student-only tool: View visible lecture/lab folders and uploaded materials across the student's enrolled courses.",
        AllowedRoles: new[] { "Student" },
        IsMutating: false,
        ParametersSchema: new
        {
            type = "object",
            properties = new
            {
                courseCode = new { type = "string", description = "Optional course code filter e.g. CS101" }
            }
        });

    public async Task<AssistantToolExecutionResult> InvokeAsync(
        AssistantExecutionContext context,
        JsonElement arguments,
        CancellationToken ct = default)
    {
        var courseCode = AssistantToolHelpers.ReadString(arguments, "courseCode");

        var enrollments = _db.Enrollments
            .Include(e => e.Course)
                .ThenInclude(c => c.Folders.Where(f => f.IsVisibleToStudents))
                    .ThenInclude(f => f.Materials.Where(m => m.IsVisibleToStudents))
            .Where(e => e.StudentId == context.UserId && e.Course.IsActive);

        if (!string.IsNullOrWhiteSpace(courseCode))
        {
            var norm = courseCode.Trim().ToLower();
            enrollments = enrollments.Where(e => e.Course.Code.ToLower() == norm || e.Course.Name.ToLower().Contains(norm));
        }

        var list = await enrollments.AsNoTracking().ToListAsync(ct);
        var foldersSummary = list.SelectMany(e => e.Course.Folders.OrderBy(f => f.SortOrder).Select(f => new
        {
            courseCode = e.Course.Code,
            courseName = e.Course.Name,
            folderId = f.Id,
            folderName = f.Name,
            folderType = f.FolderType,
            materialsCount = f.Materials.Count,
            materials = f.Materials.Take(4).Select(m => new { m.Title, m.ContentType }).ToList()
        })).ToList();

        var blocks = foldersSummary.Count > 0
            ? new List<AssistantRichBlockDTO>
            {
                new(
                    "student_materials",
                    context.PreferredLanguage == "ar" ? $"مجلدات وملفات المواد ({foldersSummary.Count})" : $"Course Folders & Materials ({foldersSummary.Count})",
                    AssistantToolHelpers.ToJsonElement(foldersSummary))
            }
            : null;

        return new AssistantToolExecutionResult(true, Definition.Name, new { count = foldersSummary.Count, folders = foldersSummary }, blocks);
    }
}

public sealed class StudentNotificationsTool : IAssistantTool
{
    private readonly AppDbContext _db;

    public StudentNotificationsTool(AppDbContext db) => _db = db;

    public AssistantToolDefinition Definition { get; } = new(
        Name: "student_get_notifications",
        Description: "Student-only tool: Fetch unread and recent notifications for the authenticated student.",
        AllowedRoles: new[] { "Student" },
        IsMutating: false,
        ParametersSchema: new { type = "object", properties = new { } });

    public async Task<AssistantToolExecutionResult> InvokeAsync(
        AssistantExecutionContext context,
        JsonElement arguments,
        CancellationToken ct = default)
    {
        var notifs = await _db.Notifications
            .Where(n => n.UserId == context.UserId)
            .OrderByDescending(n => n.CreatedAt)
            .Take(8)
            .Select(n => new { n.Id, n.Title, n.Body, n.IsRead, n.CreatedAt })
            .AsNoTracking()
            .ToListAsync(ct);

        var unreadCount = notifs.Count(n => !n.IsRead);
        return new AssistantToolExecutionResult(true, Definition.Name, new { unreadCount, items = notifs });
    }
}

public sealed class StudentStageAddScheduleTool : IAssistantTool
{
    private readonly AppDbContext _db;
    private readonly IScheduleService _scheduleService;

    public StudentStageAddScheduleTool(AppDbContext db, IScheduleService scheduleService)
    {
        _db = db;
        _scheduleService = scheduleService;
    }

    public AssistantToolDefinition Definition { get; } = new(
        Name: "student_add_doctor_schedule_slot",
        Description: "Student-only tool: Pick an official doctor-provided schedule slot for an enrolled course and stage confirmation to add it to the student's timetable.",
        AllowedRoles: new[] { "Student" },
        IsMutating: true,
        ParametersSchema: new
        {
            type = "object",
            properties = new
            {
                courseCode = new { type = "string", description = "Course code e.g. CS101" }
            }
        });

    public async Task<AssistantToolExecutionResult> InvokeAsync(
        AssistantExecutionContext context,
        JsonElement arguments,
        CancellationToken ct = default)
    {
        var courseCode = AssistantToolHelpers.ReadString(arguments, "courseCode");

        var query = _db.Enrollments
            .Include(e => e.Course).ThenInclude(c => c.Schedules)
            .Where(e => e.StudentId == context.UserId && e.Course.IsActive);

        if (!string.IsNullOrWhiteSpace(courseCode))
        {
            var norm = courseCode.Trim().ToLower();
            query = query.Where(e => e.Course.Code.ToLower() == norm || e.Course.Name.ToLower().Contains(norm));
        }

        var enrolled = await query.AsNoTracking().ToListAsync(ct);
        var slots = enrolled.SelectMany(e => e.Course.Schedules.Select(s => new { e.Course, Slot = s })).ToList();

        if (slots.Count == 0)
        {
            return new AssistantToolExecutionResult(
                false,
                Definition.Name,
                new { count = 0 },
                DirectUserPrompt: context.PreferredLanguage == "ar"
                    ? "لا توجد مواعيد متاحة مضافة من دكتور المادة حالياً للاختيار منها."
                    : "No doctor-provided schedule slots are available to add right now.");
        }

        var first = slots[0];
        var details = new Dictionary<string, string>
        {
            [context.PreferredLanguage == "ar" ? "المادة" : "Course"] = $"{first.Course.Code} — {first.Course.Name}",
            [context.PreferredLanguage == "ar" ? "اليوم" : "Day"] = first.Slot.DayOfWeek.ToString(),
            [context.PreferredLanguage == "ar" ? "الميعاد" : "Time"] = $"{first.Slot.StartTime:hh\\:mm} - {first.Slot.EndTime:hh\\:mm}",
            [context.PreferredLanguage == "ar" ? "القاعة" : "Room"] = first.Slot.Room ?? "TBA"
        };

        return new AssistantToolExecutionResult(
            true,
            Definition.Name,
            new { staged = true, details },
            StagedAction: new PendingActionStage(
                Definition.Name,
                context.PreferredLanguage == "ar" ? "تأكيد إضافة ميعاد لجدولك" : "Confirm Add Lecture Slot",
                details,
                JsonSerializer.Serialize(new { courseScheduleId = first.Slot.Id })));
    }

    public async Task<string> ExecuteConfirmedAsync(
        AssistantExecutionContext context,
        JsonElement arguments,
        CancellationToken ct = default)
    {
        var scheduleId = AssistantToolHelpers.ReadGuid(arguments, "courseScheduleId")!.Value;
        var created = await _scheduleService.CreateSlotAsync(
            context.UserId,
            new CreateSlotRequest(CourseScheduleId: scheduleId));

        return context.PreferredLanguage == "ar"
            ? $"تمت إضافة {created.SubjectName} ({created.DayOfWeek} {created.StartTime}-{created.EndTime}) إلى جدولك."
            : $"Added {created.SubjectName} ({created.DayOfWeek} {created.StartTime}-{created.EndTime}) to your schedule.";
    }
}
