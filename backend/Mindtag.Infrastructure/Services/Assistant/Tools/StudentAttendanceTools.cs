using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Mindtag.Core.DTOs.Assistant;
using Mindtag.Core.Enums;
using Mindtag.Core.Interfaces;
using Mindtag.Infrastructure.Data;

namespace Mindtag.Infrastructure.Services.Assistant.Tools;

public sealed class SearchStudentsTool : IAssistantTool
{
    private readonly AppDbContext _db;

    public SearchStudentsTool(AppDbContext db) => _db = db;

    public AssistantToolDefinition Definition { get; } = new(
        Name: "search_students",
        Description: "Search for students by name, email, or university student ID. Doctors and TAs only see students enrolled in their own courses.",
        AllowedRoles: new[] { "Admin", "Doctor", "TeachingAssistant" },
        IsMutating: false,
        ParametersSchema: new
        {
            type = "object",
            properties = new
            {
                query = new { type = "string", description = "Student name, university ID, or email fragment." },
                courseCode = new { type = "string", description = "Optional course code filter (e.g. CS101)." }
            }
        });

    public async Task<AssistantToolExecutionResult> InvokeAsync(
        AssistantExecutionContext context,
        JsonElement arguments,
        CancellationToken ct = default)
    {
        var query = AssistantToolHelpers.ReadString(arguments, "query", "studentName", "name");
        var courseCode = AssistantToolHelpers.ReadString(arguments, "courseCode");

        Guid? courseFilter = null;
        if (!string.IsNullOrWhiteSpace(courseCode))
        {
            var course = await AssistantToolHelpers.ResolveAuthorizedCourseAsync(_db, context, null, courseCode, ct);
            courseFilter = course.Id;
        }

        var students = await AssistantToolHelpers.FindScopedStudentsAsync(_db, context, query, courseFilter, ct);
        var items = students.Select(s => new
        {
            userId = s.Id,
            fullName = s.FullName,
            studentId = s.StudentProfile?.StudentId ?? "—",
            email = s.Email,
            faculty = s.StudentProfile?.FacultyName,
            department = s.StudentProfile?.Department,
            year = s.StudentProfile?.Year,
            sectionGroup = s.StudentProfile?.SectionGroup
        }).ToList();

        var blocks = items.Count > 0
            ? new List<AssistantRichBlockDTO>
            {
                new(
                    Type: "student_list",
                    Title: context.PreferredLanguage == "ar" ? $"نتائج البحث عن الطلاب ({items.Count})" : $"Student Results ({items.Count})",
                    Data: AssistantToolHelpers.ToJsonElement(items))
            }
            : null;

        return new AssistantToolExecutionResult(true, Definition.Name, new { count = items.Count, students = items }, blocks);
    }
}

public sealed class GetStudentAttendanceReportTool : IAssistantTool
{
    private readonly AppDbContext _db;

    public GetStudentAttendanceReportTool(AppDbContext db) => _db = db;

    public AssistantToolDefinition Definition { get; } = new(
        Name: "get_student_attendance_report",
        Description: "Get a student's detailed attendance count (present, late, excused, absent, rate, absence limit) across authorized courses.",
        AllowedRoles: new[] { "Admin", "Doctor", "TeachingAssistant" },
        IsMutating: false,
        ParametersSchema: new
        {
            type = "object",
            properties = new
            {
                studentQuery = new { type = "string", description = "Student full/partial name, email, or university ID." },
                courseCode = new { type = "string", description = "Optional course code filter." }
            },
            required = new[] { "studentQuery" }
        });

    public async Task<AssistantToolExecutionResult> InvokeAsync(
        AssistantExecutionContext context,
        JsonElement arguments,
        CancellationToken ct = default)
    {
        var query = AssistantToolHelpers.ReadString(arguments, "studentQuery", "query", "studentName", "name");
        var courseCode = AssistantToolHelpers.ReadString(arguments, "courseCode");

        Guid? courseFilter = null;
        if (!string.IsNullOrWhiteSpace(courseCode))
        {
            var course = await AssistantToolHelpers.ResolveAuthorizedCourseAsync(_db, context, null, courseCode, ct);
            courseFilter = course.Id;
        }

        var matches = await AssistantToolHelpers.FindScopedStudentsAsync(_db, context, query, courseFilter, ct);
        if (matches.Count == 0)
        {
            return new AssistantToolExecutionResult(
                false,
                Definition.Name,
                new { error = "No matching student found within your authorized courses." });
        }

        var student = matches[0];
        var enrollmentsQuery = _db.Enrollments
            .Include(e => e.Course)
                .ThenInclude(c => c.Sessions)
                    .ThenInclude(s => s.AttendanceRecords.Where(a => a.StudentId == student.Id))
            .Where(e => e.StudentId == student.Id && e.Course.IsActive);

        if (courseFilter.HasValue)
            enrollmentsQuery = enrollmentsQuery.Where(e => e.CourseId == courseFilter.Value);
        else if (!context.IsAdmin)
            enrollmentsQuery = enrollmentsQuery.Where(e => context.AuthorizedCourseIds.Contains(e.CourseId));

        var enrollments = await enrollmentsQuery.AsNoTracking().ToListAsync(ct);

        var courseReports = enrollments.Select(e =>
        {
            var c = e.Course;
            var endedOrRecorded = c.Sessions
                .Where(s => s.Status == SessionStatus.Ended || s.AttendanceRecords.Any())
                .ToList();

            var present = endedOrRecorded.SelectMany(s => s.AttendanceRecords).Count(a => a.Status == AttendanceStatus.Present);
            var late = endedOrRecorded.SelectMany(s => s.AttendanceRecords).Count(a => a.Status == AttendanceStatus.Late);
            var totalSessions = endedOrRecorded.Count;
            var attendedTotal = present + late;
            var missed = Math.Max(0, totalSessions - attendedTotal);
            var pct = totalSessions == 0 ? 100.0 : Math.Round((double)attendedTotal / totalSessions * 100.0, 1);
            var risk = missed >= c.AbsenceLimit ? "Danger" : (missed >= Math.Max(1, c.AbsenceLimit - 2) ? "Warning" : "Safe");

            return new
            {
                courseId = c.Id,
                courseCode = c.Code,
                courseName = c.Name,
                totalSessions,
                attendedCount = attendedTotal,
                presentCount = present,
                lateCount = late,
                excusedCount = 0,
                missedCount = missed,
                attendanceRate = pct,
                absenceLimit = c.AbsenceLimit,
                riskStatus = risk
            };
        }).ToList();

        var report = new
        {
            student = new
            {
                userId = student.Id,
                fullName = student.FullName,
                studentId = student.StudentProfile?.StudentId ?? "—",
                email = student.Email,
                department = student.StudentProfile?.Department,
                year = student.StudentProfile?.Year,
                sectionGroup = student.StudentProfile?.SectionGroup
            },
            otherMatchesCount = matches.Count - 1,
            courses = courseReports
        };

        var blocks = new List<AssistantRichBlockDTO>
        {
            new(
                Type: "student_attendance",
                Title: context.PreferredLanguage == "ar" ? $"تقرير حضور: {student.FullName}" : $"Attendance: {student.FullName}",
                Data: AssistantToolHelpers.ToJsonElement(report))
        };

        return new AssistantToolExecutionResult(true, Definition.Name, report, blocks);
    }
}

public sealed class GetAtRiskStudentsTool : IAssistantTool
{
    private readonly AppDbContext _db;

    public GetAtRiskStudentsTool(AppDbContext db) => _db = db;

    public AssistantToolDefinition Definition { get; } = new(
        Name: "get_at_risk_students",
        Description: "List students approaching or exceeding their course absence limit inside authorized courses.",
        AllowedRoles: new[] { "Admin", "Doctor", "TeachingAssistant" },
        IsMutating: false,
        ParametersSchema: new
        {
            type = "object",
            properties = new
            {
                courseCode = new { type = "string", description = "Optional course code filter." }
            }
        });

    public async Task<AssistantToolExecutionResult> InvokeAsync(
        AssistantExecutionContext context,
        JsonElement arguments,
        CancellationToken ct = default)
    {
        var courseCode = AssistantToolHelpers.ReadString(arguments, "courseCode");
        var coursesQuery = AssistantToolHelpers.GetAuthorizedCoursesQuery(_db, context)
            .Include(c => c.Enrollments).ThenInclude(e => e.Student).ThenInclude(u => u.StudentProfile)
            .Include(c => c.Sessions).ThenInclude(s => s.AttendanceRecords)
            .AsQueryable();

        if (!string.IsNullOrWhiteSpace(courseCode))
        {
            var resolved = await AssistantToolHelpers.ResolveAuthorizedCourseAsync(_db, context, null, courseCode, ct);
            coursesQuery = coursesQuery.Where(c => c.Id == resolved.Id);
        }

        var courses = await coursesQuery.AsNoTracking().ToListAsync(ct);
        var atRisk = new List<object>();

        foreach (var c in courses)
        {
            var closedSessions = c.Sessions.Where(s => s.Status == SessionStatus.Ended).ToList();
            if (closedSessions.Count == 0) continue;

            foreach (var e in c.Enrollments)
            {
                var attended = closedSessions
                    .SelectMany(s => s.AttendanceRecords)
                    .Count(a => a.StudentId == e.StudentId &&
                                (a.Status == AttendanceStatus.Present || a.Status == AttendanceStatus.Late));
                var missed = Math.Max(0, closedSessions.Count - attended);
                if (missed >= Math.Max(1, c.AbsenceLimit - 2))
                {
                    atRisk.Add(new
                    {
                        studentName = e.Student.FullName,
                        studentId = e.Student.StudentProfile?.StudentId ?? "—",
                        courseCode = c.Code,
                        courseName = c.Name,
                        missedCount = missed,
                        absenceLimit = c.AbsenceLimit,
                        status = missed >= c.AbsenceLimit ? "Danger" : "Warning"
                    });
                }
            }
        }

        var blocks = atRisk.Count > 0
            ? new List<AssistantRichBlockDTO>
            {
                new(
                    Type: "at_risk_list",
                    Title: context.PreferredLanguage == "ar" ? $"طلاب قرب حد الغياب ({atRisk.Count})" : $"At-Risk Students ({atRisk.Count})",
                    Data: AssistantToolHelpers.ToJsonElement(atRisk))
            }
            : null;

        return new AssistantToolExecutionResult(true, Definition.Name, new { count = atRisk.Count, students = atRisk }, blocks);
    }
}
