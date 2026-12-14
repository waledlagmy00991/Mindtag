using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Mindtag.Core.DTOs.Assistant;
using Mindtag.Core.Enums;
using Mindtag.Core.Exceptions;
using Mindtag.Core.Interfaces;
using Mindtag.Infrastructure.Data;

namespace Mindtag.Infrastructure.Services.Assistant.Tools;

public sealed class GetCourseDeepAnalyticsTool : IAssistantTool
{
    private readonly AppDbContext _db;

    public GetCourseDeepAnalyticsTool(AppDbContext db) => _db = db;

    public AssistantToolDefinition Definition { get; } = new(
        Name: "get_course_deep_analytics",
        Description: "Get comprehensive analytics for a specific authorized course: enrolled student count, total & active sessions, average attendance rate, at-risk count, folders, and weekly schedules.",
        AllowedRoles: new[] { "Admin", "Doctor", "TeachingAssistant" },
        IsMutating: false,
        ParametersSchema: new
        {
            type = "object",
            properties = new
            {
                courseCode = new { type = "string", description = "Course code or name e.g. CS101" }
            },
            required = new[] { "courseCode" }
        });

    public async Task<AssistantToolExecutionResult> InvokeAsync(
        AssistantExecutionContext context,
        JsonElement arguments,
        CancellationToken ct = default)
    {
        var courseCode = AssistantToolHelpers.ReadString(arguments, "courseCode", "course");
        var course = await AssistantToolHelpers.ResolveAuthorizedCourseAsync(_db, context, null, courseCode, ct);

        var full = await _db.Courses
            .Include(c => c.Doctor).ThenInclude(d => d.DoctorProfile)
            .Include(c => c.Schedules)
            .Include(c => c.Enrollments)
            .Include(c => c.Folders)
            .Include(c => c.Sessions).ThenInclude(s => s.AttendanceRecords)
            .AsNoTracking()
            .FirstAsync(c => c.Id == course.Id, ct);

        var closed = full.Sessions.Where(s => s.Status == SessionStatus.Ended).ToList();
        var active = full.Sessions.Count(s => s.Status == SessionStatus.Active);
        var enrolledCount = full.Enrollments.Count;

        double avgRate = 100.0;
        if (closed.Count > 0 && enrolledCount > 0)
        {
            var totalPossible = closed.Count * enrolledCount;
            var totalPresentOrLate = closed.Sum(s =>
                s.AttendanceRecords.Count(a => a.Status == AttendanceStatus.Present || a.Status == AttendanceStatus.Late));
            avgRate = Math.Round((double)totalPresentOrLate / totalPossible * 100.0, 1);
        }

        int atRiskCount = 0;
        if (closed.Count > 0)
        {
            foreach (var e in full.Enrollments)
            {
                var attended = closed.SelectMany(s => s.AttendanceRecords)
                    .Count(a => a.StudentId == e.StudentId &&
                                (a.Status == AttendanceStatus.Present || a.Status == AttendanceStatus.Late));
                var missed = Math.Max(0, closed.Count - attended);
                if (missed >= Math.Max(1, full.AbsenceLimit - 2)) atRiskCount++;
            }
        }

        var report = new
        {
            courseId = full.Id,
            code = full.Code,
            name = full.Name,
            doctor = $"{full.Doctor?.DoctorProfile?.Title} {full.Doctor?.FullName}".Trim(),
            enrolledStudents = enrolledCount,
            totalSessions = full.Sessions.Count,
            activeSessions = active,
            averageAttendanceRate = avgRate,
            atRiskStudents = atRiskCount,
            absenceLimit = full.AbsenceLimit,
            foldersCount = full.Folders.Count,
            schedules = full.Schedules.Select(s => new
            {
                day = s.DayOfWeek.ToString(),
                startTime = s.StartTime.ToString(@"hh\:mm"),
                endTime = s.EndTime.ToString(@"hh\:mm"),
                room = s.Room ?? "TBA"
            }).ToList()
        };

        var blocks = new List<AssistantRichBlockDTO>
        {
            new(
                Type: "course_overview",
                Title: context.PreferredLanguage == "ar" ? $"تقرير مادة: {full.Code}" : $"Course Analytics: {full.Code}",
                Data: AssistantToolHelpers.ToJsonElement(report))
        };

        return new AssistantToolExecutionResult(true, Definition.Name, report, blocks);
    }
}

public sealed class AdminDirectoryAndStructureTool : IAssistantTool
{
    private readonly AppDbContext _db;

    public AdminDirectoryAndStructureTool(AppDbContext db) => _db = db;

    public AssistantToolDefinition Definition { get; } = new(
        Name: "admin_directory_and_structure",
        Description: "Admin-only tool: Query Doctors, Teaching Assistants, or the full Academic Hierarchy (Faculties, Years, Departments, Groups).",
        AllowedRoles: new[] { "Admin" },
        IsMutating: false,
        ParametersSchema: new
        {
            type = "object",
            properties = new
            {
                target = new { type = "string", description = "doctors | tas | structure" }
            },
            required = new[] { "target" }
        });

    public async Task<AssistantToolExecutionResult> InvokeAsync(
        AssistantExecutionContext context,
        JsonElement arguments,
        CancellationToken ct = default)
    {
        if (!context.IsAdmin)
            throw new AppException("FORBIDDEN", "Only Admins can browse the full university directory or academic structure.");

        var target = (AssistantToolHelpers.ReadString(arguments, "target") ?? "structure").ToLowerInvariant();

        if (target is "doctors" or "tas")
        {
            var roleFilter = target == "tas" ? UserRole.TeachingAssistant : UserRole.Doctor;
            var staff = await _db.Users
                .Include(u => u.DoctorProfile)
                .Where(u => u.IsActive && u.Role == roleFilter)
                .OrderBy(u => u.FullName)
                .AsNoTracking()
                .ToListAsync(ct);

            var items = staff.Select(u => new
            {
                id = u.Id,
                fullName = $"{u.DoctorProfile?.Title} {u.FullName}".Trim(),
                email = u.Email,
                department = u.DoctorProfile?.Department ?? "General",
                role = u.Role.ToString()
            }).ToList();

            var blocks = new List<AssistantRichBlockDTO>
            {
                new(
                    Type: "staff_list",
                    Title: target == "tas"
                        ? (context.PreferredLanguage == "ar" ? $"المعيدين ({items.Count})" : $"Teaching Assistants ({items.Count})")
                        : (context.PreferredLanguage == "ar" ? $"الدكاترة ({items.Count})" : $"Doctors ({items.Count})"),
                    Data: AssistantToolHelpers.ToJsonElement(items))
            };

            return new AssistantToolExecutionResult(true, Definition.Name, new { count = items.Count, staff = items }, blocks);
        }

        var faculties = await _db.Faculties
            .Include(f => f.AcademicYears)
                .ThenInclude(y => y.Departments)
                    .ThenInclude(d => d.Groups)
            .OrderBy(f => f.Name)
            .AsNoTracking()
            .ToListAsync(ct);

        var tree = faculties.Select(f => new
        {
            id = f.Id,
            code = f.Code,
            name = f.Name,
            yearsCount = f.AcademicYears.Count,
            departmentsCount = f.AcademicYears.Sum(y => y.Departments.Count),
            groupsCount = f.AcademicYears.SelectMany(y => y.Departments).Sum(d => d.Groups.Count),
            years = f.AcademicYears.OrderBy(y => y.YearNumber).Select(y => new
            {
                yearNumber = y.YearNumber,
                name = y.Name,
                departments = y.Departments.OrderBy(d => d.Name).Select(d => new
                {
                    name = d.Name,
                    code = d.Code,
                    groups = d.Groups.OrderBy(g => g.Name).Select(g => g.Name).ToList()
                }).ToList()
            }).ToList()
        }).ToList();

        var structBlocks = new List<AssistantRichBlockDTO>
        {
            new(
                Type: "academic_structure",
                Title: context.PreferredLanguage == "ar" ? $"الهيكل الأكاديمي ({tree.Count} كليات)" : $"Academic Structure ({tree.Count} Faculties)",
                Data: AssistantToolHelpers.ToJsonElement(tree))
        };

        return new AssistantToolExecutionResult(true, Definition.Name, new { facultiesCount = tree.Count, faculties = tree }, structBlocks);
    }
}
