using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Mindtag.API.Auth;
using Mindtag.API.Extensions;
using Mindtag.Core.DTOs.Course;
using Mindtag.Core.Interfaces;
using System.Security.Claims;

namespace Mindtag.API.Controllers;

[Authorize]
[ApiController]
[Route("courses")]
public sealed class CoursesController : ControllerBase
{
    private readonly ICourseService _courseService;
    private readonly IAttendanceService _attendanceService;
    private readonly Mindtag.Infrastructure.Data.AppDbContext _db;

    public CoursesController(ICourseService courseService, IAttendanceService attendanceService, Mindtag.Infrastructure.Data.AppDbContext db)
    {
        _courseService = courseService;
        _attendanceService = attendanceService;
        _db = db;
    }

    /// <summary>GET /courses/my-staff-courses — Courses assigned to the logged-in Doctor, TA, or Admin.</summary>
    [AuthorizeRoles("Doctor", "TeachingAssistant", "Admin")]
    [HttpGet("my-staff-courses")]
    public async Task<IActionResult> GetMyStaffCourses([FromQuery] int page = 1, [FromQuery] int limit = 100)
    {
        var userId = HttpContext.GetCurrentUserId();
        var role = User.FindFirstValue(ClaimTypes.Role) ?? "";
        page = Math.Clamp(page, 1, 10_000);
        limit = Math.Clamp(limit, 1, 100);

        var query = _db.Courses
            .Include(c => c.Doctor).ThenInclude(d => d.DoctorProfile)
            .Include(c => c.Schedules)
            .Include(c => c.StaffMembers).ThenInclude(sm => sm.User).ThenInclude(u => u.DoctorProfile)
            .Where(c => c.IsActive);

        if (role != "Admin")
        {
            query = query.Where(c => c.DoctorId == userId || c.StaffMembers.Any(sm => sm.UserId == userId));
        }

        var total = await query.CountAsync();

        var items = await query
            .OrderBy(c => c.Code)
            .Skip((page - 1) * limit)
            .Take(limit)
            .Select(c => new
            {
                c.Id,
                c.Code,
                c.Name,
                c.Description,
                c.CreditHours,
                c.DoctorId,
                IsOwner = role == "Admin" || c.DoctorId == userId,
                Doctor = c.Doctor == null ? null : new
                {
                    c.Doctor.Id,
                    c.Doctor.FullName,
                    Title = c.Doctor.DoctorProfile != null ? c.Doctor.DoctorProfile.Title : null
                },
                Schedules = c.Schedules.Select(s => new
                {
                    s.Id,
                    s.DayOfWeek,
                    s.StartTime,
                    s.EndTime,
                    s.Room
                }),
                StaffMembers = c.StaffMembers
                    .Where(sm => sm.User != null && sm.User.IsActive)
                    .Select(sm => new
                    {
                        sm.UserId,
                        sm.User.FullName,
                        sm.User.Email,
                        Role = sm.User.Role.ToString(),
                        Title = sm.User.DoctorProfile != null ? sm.User.DoctorProfile.Title : null
                    })
            })
            .ToListAsync();

        return Ok(new { success = true, data = new { items, total, page, limit } });
    }

    /// <summary>GET /courses/public — Unauthenticated catalog for student onboarding step 2 before registration completes.</summary>
    [AllowAnonymous]
    [HttpGet("public")]
    public async Task<IActionResult> GetPublicCatalog([FromQuery] string? search, [FromQuery] string? department = null, [FromQuery] int page = 1, [FromQuery] int limit = 100)
    {
        var result = await _courseService.GetAllAsync(search, department, page, limit);
        var items = result.Items.Select(MapPublicCatalogItem).ToList();
        return Ok(new
        {
            success = true,
            data = new
            {
                Items = items,
                result.TotalCount,
                result.CurrentPage,
                result.PageSize,
                result.TotalPages,
                result.HasNextPage,
                result.HasPreviousPage
            }
        });
    }

    internal static object MapPublicCatalogItem(CourseDTO course) => new
    {
        course.Id,
        course.Code,
        course.Name,
        course.Description,
        course.CreditHours,
        course.IsActive,
        course.CreatedAt,
        Schedules = course.Schedules.Select(schedule => new
        {
            schedule.Id,
            schedule.DayOfWeek,
            schedule.StartTime,
            schedule.EndTime,
            schedule.Room
        })
    };

    /// <summary>GET /courses/available-tas — Active Teaching Assistants list for course owners (Doctor / Admin only).</summary>
    [AuthorizeRoles("Doctor", "Admin")]
    [HttpGet("available-tas")]
    public async Task<IActionResult> GetAvailableTeachingAssistants()
    {
        var tas = await _db.Users
            .AsNoTracking()
            .Include(u => u.DoctorProfile)
            .Where(u => u.IsActive && u.Role == Mindtag.Core.Enums.UserRole.TeachingAssistant)
            .OrderBy(u => u.FullName)
            .Select(u => new
            {
                id = u.Id,
                fullName = u.FullName,
                email = u.Email,
                title = u.DoctorProfile != null ? u.DoctorProfile.Title : null,
                department = u.DoctorProfile != null ? u.DoctorProfile.Department : null
            })
            .ToListAsync();

        return Ok(new { success = true, data = tas });
    }

    [AllowAnonymous]
    [HttpGet]
    public async Task<IActionResult> GetAll([FromQuery] string? search, [FromQuery] string? department, [FromQuery] int page = 1, [FromQuery] int limit = 10)
    {
        var result = await _courseService.GetAllAsync(search, department, page, limit);
        var userId = User.Identity?.IsAuthenticated == true ? HttpContext.GetCurrentUserId() : (Guid?)null;
        var role = User.FindFirstValue(ClaimTypes.Role);
        var staffIds = role == "Admin" ? null : await _db.CourseStaff.Where(cs => cs.UserId == userId).Select(cs => cs.CourseId).ToListAsync();
        var items = result.Items.Select(course => course.Doctor.Id == userId || staffIds?.Contains(course.Id) == true || role == "Admin"
            ? course
            : course with { StaffMembers = null }).ToList();
        return Ok(new { success = true, data = result with { Items = items } });
    }

    [HttpGet("{id}")]
    public async Task<IActionResult> GetById(Guid id)
    {
        var userId = User.Identity?.IsAuthenticated == true ? HttpContext.GetCurrentUserId() : (Guid?)null;
        var role = User.FindFirstValue(ClaimTypes.Role);
        var result = await _courseService.GetByIdAsync(id, userId, role);
        return Ok(new { success = true, data = result });
    }

    [AuthorizeRoles("Doctor", "Admin")]
    [HttpPost]
    public async Task<IActionResult> Create([FromBody] CreateCourseRequest request)
    {
        var userId = HttpContext.GetCurrentUserId();
        var userRole = User.FindFirstValue(ClaimTypes.Role) ?? "";
        
        var result = await _courseService.CreateAsync(userId, userRole, request);
        return CreatedAtAction(nameof(GetById), new { id = result.Id }, new { success = true, data = result });
    }

    [AuthorizeRoles("Doctor", "Admin")]
    [HttpPatch("{id}")]
    public async Task<IActionResult> Update(Guid id, [FromBody] PatchCourseRequest request)
    {
        var userId = HttpContext.GetCurrentUserId();
        var userRole = User.FindFirstValue(ClaimTypes.Role) ?? "";
        
        var result = await _courseService.UpdateAsync(id, userId, userRole, request);
        return Ok(new { success = true, data = result });
    }

    [AuthorizeRoles("Admin")]
    [HttpDelete("{id}")]
    public async Task<IActionResult> SoftDelete(Guid id)
    {
        await _courseService.SoftDeleteAsync(id);
        return Ok(new { success = true, message = "Course deleted successfully." });
    }

    [AuthorizeRoles("Doctor", "TeachingAssistant", "Admin")]
    [HttpGet("{id}/attendance-archive")]
    public async Task<IActionResult> GetAttendanceArchive(Guid id)
    {
        var userId = HttpContext.GetCurrentUserId();
        var role = User.FindFirstValue(ClaimTypes.Role) ?? "";
        
        var result = await _attendanceService.GetCourseArchiveAsync(id, userId, role);
        return Ok(new { success = true, data = result });
    }

    // ─── Enrollments ───────────────────────────────────────────────────────────

    [AuthorizeRoles("Admin")]
    [HttpPost("{id}/enroll")]
    public async Task<IActionResult> Enroll(Guid id)
    {
        var studentId = HttpContext.GetCurrentUserId();
        await _courseService.EnrollStudentAsync(id, studentId);
        return Ok(new { success = true, message = "Enrolled successfully." });
    }

    [AuthorizeRoles("Admin")]
    [HttpDelete("{id}/enroll")]
    public async Task<IActionResult> Unenroll(Guid id)
    {
        var studentId = HttpContext.GetCurrentUserId();
        await _courseService.UnenrollStudentAsync(id, studentId);
        return Ok(new { success = true, message = "Unenrolled successfully." });
    }

    [AuthorizeRoles("Doctor", "TeachingAssistant", "Admin")]
    [HttpGet("{id}/students")]
    public async Task<IActionResult> GetEnrolledStudents(Guid id)
    {
        var userId = HttpContext.GetCurrentUserId();
        var userRole = User.FindFirstValue(ClaimTypes.Role) ?? "";

        var result = await _courseService.GetEnrolledStudentsAsync(id, userId, userRole);
        return Ok(new { success = true, data = result });
    }

    // ─── Schedules ─────────────────────────────────────────────────────────────

    [AuthorizeRoles("Doctor", "TeachingAssistant", "Admin")]
    [HttpPost("{id}/schedule")]
    public async Task<IActionResult> AddSchedule(Guid id, [FromBody] CreateScheduleRequest request)
    {
        var userId = HttpContext.GetCurrentUserId();
        var userRole = User.FindFirstValue(ClaimTypes.Role) ?? "";

        var result = await _courseService.AddScheduleSlotAsync(id, userId, userRole, request);
        return Ok(new { success = true, data = result });
    }

    [AuthorizeRoles("Doctor", "TeachingAssistant", "Admin")]
    [HttpDelete("{id}/schedule/{slotId}")]
    public async Task<IActionResult> RemoveSchedule(Guid id, Guid slotId)
    {
        var userId = HttpContext.GetCurrentUserId();
        var userRole = User.FindFirstValue(ClaimTypes.Role) ?? "";

        await _courseService.RemoveScheduleSlotAsync(id, slotId, userId, userRole);
        return Ok(new { success = true, message = "Schedule slot removed." });
    }
}
