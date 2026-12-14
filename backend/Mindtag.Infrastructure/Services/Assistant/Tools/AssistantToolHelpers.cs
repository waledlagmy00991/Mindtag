using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Mindtag.Core.DTOs.Assistant;
using Mindtag.Core.Entities;
using Mindtag.Core.Enums;
using Mindtag.Core.Exceptions;
using Mindtag.Infrastructure.Data;

namespace Mindtag.Infrastructure.Services.Assistant.Tools;

internal static class AssistantToolHelpers
{
    public static string? ReadString(JsonElement args, params string[] keys)
    {
        if (args.ValueKind != JsonValueKind.Object) return null;
        foreach (var k in keys)
        {
            if (args.TryGetProperty(k, out var val) && val.ValueKind == JsonValueKind.String)
            {
                var str = val.GetString()?.Trim();
                if (!string.IsNullOrWhiteSpace(str)) return str;
            }
        }
        return null;
    }

    public static Guid? ReadGuid(JsonElement args, params string[] keys)
    {
        var str = ReadString(args, keys);
        return Guid.TryParse(str, out var id) ? id : null;
    }

    public static bool? ReadBool(JsonElement args, params string[] keys)
    {
        if (args.ValueKind != JsonValueKind.Object) return null;
        foreach (var k in keys)
        {
            if (args.TryGetProperty(k, out var val))
            {
                if (val.ValueKind == JsonValueKind.True) return true;
                if (val.ValueKind == JsonValueKind.False) return false;
                if (val.ValueKind == JsonValueKind.String && bool.TryParse(val.GetString(), out var parsed)) return parsed;
            }
        }
        return null;
    }

    public static int? ReadInt(JsonElement args, params string[] keys)
    {
        if (args.ValueKind != JsonValueKind.Object) return null;
        foreach (var k in keys)
        {
            if (args.TryGetProperty(k, out var val))
            {
                if (val.ValueKind == JsonValueKind.Number && val.TryGetInt32(out var n)) return n;
                if (val.ValueKind == JsonValueKind.String && int.TryParse(val.GetString(), out var parsed)) return parsed;
            }
        }
        return null;
    }

    public static IQueryable<Course> GetAuthorizedCoursesQuery(AppDbContext db, AssistantExecutionContext ctx)
    {
        var query = db.Courses.Where(c => c.IsActive);
        if (!ctx.IsAdmin)
        {
            query = query.Where(c => ctx.AuthorizedCourseIds.Contains(c.Id));
        }
        return query;
    }

    public static async Task<Course> ResolveAuthorizedCourseAsync(
        AppDbContext db,
        AssistantExecutionContext ctx,
        Guid? courseId,
        string? courseCodeOrName,
        CancellationToken ct)
    {
        Course? course = null;
        if (courseId.HasValue && courseId.Value != Guid.Empty)
        {
            course = await db.Courses
                .Include(c => c.Schedules)
                .FirstOrDefaultAsync(c => c.Id == courseId.Value && c.IsActive, ct);
        }
        else if (!string.IsNullOrWhiteSpace(courseCodeOrName))
        {
            var term = courseCodeOrName.Trim();
            course = await db.Courses
                .Include(c => c.Schedules)
                .Where(c => c.IsActive && (c.Code.ToLower() == term.ToLower() || c.Name.ToLower().Contains(term.ToLower())))
                .OrderByDescending(c => ctx.IsAdmin || ctx.AuthorizedCourseIds.Contains(c.Id))
                .FirstOrDefaultAsync(ct);
        }

        if (course is null)
            throw new AppException("NOT_FOUND", "Course not found.");

        if (!ctx.CanAccessCourse(course.Id))
            throw new AppException("FORBIDDEN", "Access denied: you can only view or manage courses assigned to you.");

        return course;
    }

    public static async Task<List<User>> FindScopedStudentsAsync(
        AppDbContext db,
        AssistantExecutionContext ctx,
        string? query,
        Guid? courseIdFilter,
        CancellationToken ct)
    {
        if (courseIdFilter.HasValue && !ctx.CanAccessCourse(courseIdFilter.Value))
            throw new AppException("FORBIDDEN", "Access denied: you are not assigned to this course.");

        var baseUsers = db.Users
            .Include(u => u.StudentProfile)
            .Where(u => u.IsActive && u.Role == UserRole.Student);

        if (courseIdFilter.HasValue)
        {
            var enrolledIds = db.Enrollments
                .Where(e => e.CourseId == courseIdFilter.Value)
                .Select(e => e.StudentId);
            baseUsers = baseUsers.Where(u => enrolledIds.Contains(u.Id));
        }
        else if (!ctx.IsAdmin)
        {
            var myStudentIds = db.Enrollments
                .Where(e => ctx.AuthorizedCourseIds.Contains(e.CourseId))
                .Select(e => e.StudentId);
            baseUsers = baseUsers.Where(u => myStudentIds.Contains(u.Id));
        }

        if (!string.IsNullOrWhiteSpace(query))
        {
            var term = query.Trim().ToLower();
            baseUsers = baseUsers.Where(u =>
                u.FullName.ToLower().Contains(term) ||
                u.Email.ToLower().Contains(term) ||
                (u.StudentProfile != null && u.StudentProfile.StudentId.ToLower().Contains(term)));
        }

        return await baseUsers
            .OrderBy(u => u.FullName)
            .Take(12)
            .AsNoTracking()
            .ToListAsync(ct);
    }

    public static JsonElement ToJsonElement<T>(T value) =>
        JsonSerializer.SerializeToElement(value);
}
