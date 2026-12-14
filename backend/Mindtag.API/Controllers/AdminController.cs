using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Mindtag.API.Auth;
using Mindtag.API.Extensions;
using Mindtag.API.Utilities;
using Mindtag.Core.DTOs.Course;
using Mindtag.Core.DTOs.User;
using Mindtag.Core.Entities;
using Mindtag.Core.Exceptions;
using Mindtag.Core.Enums;
using Mindtag.Core.Interfaces;
using Mindtag.Infrastructure.Data;

namespace Mindtag.API.Controllers;

[Authorize]
[AuthorizeRoles("Admin")]
[ApiController]
[Route("admin")]
public sealed class AdminController : ControllerBase
{
    private readonly IUserService _userService;
    private readonly AppDbContext _db;
    private readonly Mindtag.Infrastructure.Services.AnnouncementCacheService _announcementCache;

    public AdminController(
        IUserService userService,
        AppDbContext db,
        Mindtag.Infrastructure.Services.AnnouncementCacheService announcementCache)
    {
        _userService = userService;
        _db = db;
        _announcementCache = announcementCache;
    }

    /// <summary>GET /admin/users — list all users with optional role/search/academic-hierarchy filters</summary>
    [HttpGet("users")]
    public async Task<IActionResult> GetUsers(
        [FromQuery] string? role,
        [FromQuery] string? search,
        [FromQuery] Guid? facultyId = null,
        [FromQuery] string? department = null,
        [FromQuery] int? year = null,
        [FromQuery] Guid? groupId = null,
        [FromQuery] int page = 1,
        [FromQuery] int limit = 20)
    {
        page = Math.Clamp(page, 1, 10_000);
        limit = Math.Clamp(limit, 1, 250);
        if (search?.Length > 200) search = search[..200];
        if (department?.Length > 200) department = department[..200];

        var query = _db.Users
            .Include(u => u.StudentProfile)
            .Include(u => u.DoctorProfile)
            .AsQueryable();

        if (!string.IsNullOrWhiteSpace(role) && Enum.TryParse<UserRole>(role, true, out var parsedRole))
            query = query.Where(u => u.Role == parsedRole);

        if (facultyId.HasValue && facultyId.Value != Guid.Empty)
        {
            var faculty = await _db.Faculties
                .AsNoTracking()
                .Include(f => f.AcademicYears)
                    .ThenInclude(y => y.Departments)
                .FirstOrDefaultAsync(f => f.Id == facultyId.Value);

            if (faculty is not null)
            {
                var facId = faculty.Id;
                var facNameLower = faculty.Name.ToLower();
                var facCodeLower = faculty.Code.ToLower();
                var deptNamesLower = faculty.AcademicYears
                    .SelectMany(y => y.Departments)
                    .Select(d => d.Name.ToLower())
                    .Distinct()
                    .ToList();

                query = query.Where(u =>
                    (u.StudentProfile != null && (
                        u.StudentProfile.FacultyId == facId ||
                        (u.StudentProfile.FacultyName != null && u.StudentProfile.FacultyName.ToLower() == facNameLower)))
                    ||
                    (u.DoctorProfile != null && (
                        deptNamesLower.Contains(u.DoctorProfile.Department.ToLower()) ||
                        u.DoctorProfile.Department.ToLower() == facNameLower ||
                        u.DoctorProfile.Department.ToLower() == facCodeLower)));
            }
            else
            {
                query = query.Where(u => u.StudentProfile != null && u.StudentProfile.FacultyId == facultyId.Value);
            }
        }

        if (!string.IsNullOrWhiteSpace(department))
        {
            var deptLower = department.Trim().ToLower();
            query = query.Where(u =>
                (u.StudentProfile != null && u.StudentProfile.Department.ToLower() == deptLower) ||
                (u.DoctorProfile != null && u.DoctorProfile.Department.ToLower() == deptLower));
        }

        if (year.HasValue && year.Value > 0)
        {
            query = query.Where(u => u.StudentProfile != null && u.StudentProfile.Year == year.Value);
        }

        if (groupId.HasValue && groupId.Value != Guid.Empty)
        {
            var group = await _db.StudentGroups.AsNoTracking().FirstOrDefaultAsync(g => g.Id == groupId.Value);
            if (group is not null)
            {
                var gNameLower = group.Name.ToLower();
                query = query.Where(u => u.StudentProfile != null && (
                    u.StudentProfile.StudentGroupId == groupId.Value ||
                    (u.StudentProfile.SectionGroup != null && u.StudentProfile.SectionGroup.ToLower() == gNameLower)));
            }
            else
            {
                query = query.Where(u => u.StudentProfile != null && u.StudentProfile.StudentGroupId == groupId.Value);
            }
        }

        if (!string.IsNullOrWhiteSpace(search))
        {
            var term = search.Trim().ToLower();
            query = query.Where(u =>
                u.FullName.ToLower().Contains(term) ||
                u.Email.ToLower().Contains(term) ||
                (u.StudentProfile != null && u.StudentProfile.StudentId.ToLower().Contains(term)));
        }

        var total = await query.CountAsync();

        var users = await query
            .OrderByDescending(u => u.CreatedAt)
            .Skip((page - 1) * limit)
            .Take(limit)
            .AsNoTracking()
            .ToListAsync();

        var items = users.Select(u => new UserProfileDTO(
            u.Id, u.Email, u.FullName, u.Role.ToString(),
            u.AvatarUrl, u.IsActive, u.CreatedAt, u.UpdatedAt,
            u.StudentProfile?.StudentId,
            u.StudentProfile?.Department ?? u.DoctorProfile?.Department,
            u.StudentProfile?.Year,
            u.DoctorProfile?.Title,
            u.StudentProfile?.FacultyName,
            u.StudentProfile?.SectionGroup
        )).ToList();

        return Ok(new { success = true, data = new { items, total, page, limit } });
    }

    /// <summary>GET /admin/stats — platform overview statistics</summary>
    [HttpGet("stats")]
    public async Task<IActionResult> GetStats()
    {
        var roleCounts = await _db.Users
            .AsNoTracking()
            .GroupBy(u => u.Role)
            .Select(g => new { Role = g.Key, Count = g.Count() })
            .ToDictionaryAsync(x => x.Role, x => x.Count);

        var totalUsers = roleCounts.Values.Sum();
        var totalStudents = roleCounts.GetValueOrDefault(UserRole.Student);
        var totalDoctors = roleCounts.GetValueOrDefault(UserRole.Doctor);
        var totalTeachingAssistants = roleCounts.GetValueOrDefault(UserRole.TeachingAssistant);
        var totalCourses = await _db.Courses.AsNoTracking().CountAsync();
        var activeSessions = await _db.Sessions.AsNoTracking().CountAsync(s => s.Status == SessionStatus.Active);

        var utcToday = DateTime.UtcNow.Date;
        var utcTomorrow = utcToday.AddDays(1);
        var attendanceToday = await _db.AttendanceRecords
            .AsNoTracking()
            .CountAsync(a => a.ScannedAt >= utcToday && a.ScannedAt < utcTomorrow);

        return Ok(new
        {
            success = true,
            data = new
            {
                totalUsers,
                totalStudents,
                totalDoctors,
                totalTeachingAssistants,
                totalCourses,
                activeSessions,
                attendanceToday
            }
        });
    }

    /// <summary>POST /admin/users — create a new user (admin can create any role)</summary>
    [HttpPost("users")]
    public async Task<IActionResult> CreateUser([FromBody] AdminCreateUserRequest request)
    {
        var email = request.Email?.Trim();
        var fullName = request.FullName?.Trim();
        if (string.IsNullOrWhiteSpace(email) || email.Length > 254 || !System.Net.Mail.MailAddress.TryCreate(email, out var address) || address.Address != email)
            throw new AppException("VALIDATION_ERROR", "A valid email address is required.");
        if (string.IsNullOrWhiteSpace(fullName) || fullName.Length > 200)
            throw new AppException("VALIDATION_ERROR", "Full name is required and must be 200 characters or fewer.");
        if (string.IsNullOrWhiteSpace(request.Password) || request.Password.Length < 12 || System.Text.Encoding.UTF8.GetByteCount(request.Password) > 72)
            throw new AppException("VALIDATION_ERROR", "Password must be at least 12 characters and no more than 72 UTF-8 bytes.");
        if (!Enum.TryParse<UserRole>(request.Role, true, out var role) || !Enum.IsDefined(role))
            throw new AppException("VALIDATION_ERROR", "A valid user role is required.");

        var emailLower = email!.ToLowerInvariant();
        var existing = await _db.Users.AnyAsync(u => u.Email.ToLower() == emailLower);
        if (existing)
            return Conflict(new { success = false, error = new { code = "DUPLICATE_EMAIL", message = "Email already registered." } });

        if (role == UserRole.Student && !string.IsNullOrWhiteSpace(request.StudentId))
        {
            var dupSid = await _db.StudentProfiles.AnyAsync(sp => sp.StudentId == request.StudentId.Trim());
            if (dupSid)
                return Conflict(new { success = false, error = new { code = "DUPLICATE_STUDENT_ID", message = "Student ID already registered." } });
        }

        var user = new Core.Entities.User
        {
            Id = Guid.NewGuid(),
            Email = emailLower,
            PasswordHash = BCrypt.Net.BCrypt.HashPassword(request.Password!, 12),
            FullName = fullName!,
            Role = role,
            IsActive = true,
            CreatedAt = DateTime.UtcNow,
            UpdatedAt = DateTime.UtcNow
        };

        _db.Users.Add(user);

        // Create role-specific profile
        if (user.Role == UserRole.Student)
        {
            var studentProfile = new Core.Entities.StudentProfile
            {
                Id = Guid.NewGuid(),
                UserId = user.Id,
                StudentId = string.IsNullOrWhiteSpace(request.StudentId) ? $"MT-{new Random().Next(100000, 999999)}" : request.StudentId.Trim(),
                Department = request.Department ?? "General",
                Year = request.Year ?? 1,
                FacultyName = string.IsNullOrWhiteSpace(request.FacultyName) ? null : request.FacultyName.Trim(),
                SectionGroup = string.IsNullOrWhiteSpace(request.SectionGroup) ? null : request.SectionGroup.Trim()
            };
            await Mindtag.Infrastructure.Utils.AcademicHierarchyResolver.ApplyToStudentProfileAsync(
                _db, studentProfile,
                request.FacultyId, request.FacultyName,
                request.AcademicYearId, request.Year,
                request.AcademicDepartmentId, request.Department,
                request.StudentGroupId, request.SectionGroup);
            _db.StudentProfiles.Add(studentProfile);
        }
        else if (user.Role is UserRole.Doctor or UserRole.TeachingAssistant)
        {
            _db.DoctorProfiles.Add(new Core.Entities.DoctorProfile
            {
                Id = Guid.NewGuid(),
                UserId = user.Id,
                Department = request.Department ?? "General",
                Title = string.IsNullOrWhiteSpace(request.Title)
                    ? (user.Role == UserRole.TeachingAssistant ? "Eng." : "Dr.")
                    : request.Title
            });
        }

        await _db.SaveChangesAsync();

        await HttpContext.RequestServices.GetRequiredService<IAuditLogService>()
            .LogAsync(GetAdminActorId(), AuditAction.AdminUserCreated, user.Id.ToString());

        return Created($"/admin/users/{user.Id}", new { success = true, data = new { user.Id, user.Email, user.FullName, Role = user.Role.ToString() } });
    }

    /// <summary>POST /admin/users/import — bulk import users (students/doctors/admins) from Excel & optionally enroll students in a course</summary>
    [HttpPost("users/import")]
    public async Task<IActionResult> ImportUsers([FromBody] AdminBulkImportUsersRequest request)
    {
        var rows = request.Users ?? [];
        if (rows.Count > 5000)
            throw new AppException("VALIDATION_ERROR", "An import may contain at most 5,000 rows.");
        Course? targetCourse = null;
        if (request.CourseId.HasValue && request.CourseId.Value != Guid.Empty)
        {
            targetCourse = await _db.Courses.FirstOrDefaultAsync(c => c.Id == request.CourseId.Value && c.IsActive);
        }

        int created = 0, updated = 0, enrolled = 0, failed = 0;
        var errors = new List<ImportRowErrorDTO>();
        var temporaryCredentials = new List<TemporaryCredentialDTO>();

        for (int i = 0; i < rows.Count; i++)
        {
            var rowNum = i + 1;
            var r = rows[i];
            var email = (r.Email ?? "").Trim().ToLowerInvariant();
            var fullName = (r.FullName ?? "").Trim();
            var roleStr = string.IsNullOrWhiteSpace(r.Role) ? "Student" : r.Role.Trim();
            var studentId = (r.StudentId ?? "").Trim();

            if (!Mindtag.Infrastructure.Utils.ImportInputValidation.IsValidEmail(email))
            {
                failed++;
                errors.Add(new ImportRowErrorDTO(rowNum, email, studentId, "Invalid or missing email."));
                continue;
            }
            var roleLower = roleStr.ToLowerInvariant();
            UserRole role;
            if (roleLower is "ta" or "teachingassistant" or "teaching assistant" or "assistant" or "معيد" or "م")
                role = UserRole.TeachingAssistant;
            else if (roleLower is "doctor" or "dr" or "prof" or "دكتور")
                role = UserRole.Doctor;
            else if (roleLower is "admin" or "أدمن" or "ادمن")
                role = UserRole.Admin;
            else if (!Enum.TryParse<UserRole>(roleStr, true, out role) || !Enum.IsDefined(role))
            {
                failed++;
                errors.Add(new ImportRowErrorDTO(rowNum, email, studentId, "Unknown user role."));
                continue;
            }
            if (role == UserRole.Student && string.IsNullOrWhiteSpace(studentId))
            {
                failed++;
                errors.Add(new ImportRowErrorDTO(rowNum, email, studentId, "Missing Student ID for student row."));
                continue;
            }
            if (string.IsNullOrWhiteSpace(fullName))
            {
                fullName = email.Split('@')[0];
            }
            if (email.Length > 254 || !System.Net.Mail.MailAddress.TryCreate(email, out var parsedEmail) || parsedEmail.Address != email || fullName.Length > 200)
            {
                failed++;
                errors.Add(new ImportRowErrorDTO(rowNum, email, studentId, "Invalid email or full name exceeds 200 characters."));
                continue;
            }
            if ((role == UserRole.Student && !Mindtag.Infrastructure.Utils.ImportInputValidation.IsValidStudentFields(studentId, r.Department, r.SectionGroup, r.Year)) ||
                (role is UserRole.Doctor or UserRole.TeachingAssistant && !Mindtag.Infrastructure.Utils.ImportInputValidation.IsValidStaffFields(r.Department, r.Title)))
            {
                failed++;
                errors.Add(new ImportRowErrorDTO(rowNum, email, studentId, "Profile fields exceed supported limits."));
                continue;
            }

            var existingUser = await _db.Users
                .Include(u => u.StudentProfile)
                .Include(u => u.DoctorProfile)
                .FirstOrDefaultAsync(u => u.Email.ToLower() == email);

            if (role == UserRole.Student && !string.IsNullOrWhiteSpace(studentId))
            {
                var ownerById = await _db.StudentProfiles
                    .Include(sp => sp.User)
                    .FirstOrDefaultAsync(sp => sp.StudentId == studentId);
                if (ownerById != null && (existingUser == null || ownerById.UserId != existingUser.Id))
                {
                    failed++;
                    errors.Add(new ImportRowErrorDTO(rowNum, email, studentId,
                        $"Conflict: Student ID '{studentId}' belongs to {ownerById.User.Email}."));
                    continue;
                }
            }

            User targetUser;
            if (existingUser != null)
            {
                targetUser = existingUser;
                targetUser.FullName = fullName;
                targetUser.UpdatedAt = DateTime.UtcNow;

                if (targetUser.Role == UserRole.Student)
                {
                    if (targetUser.StudentProfile == null)
                    {
                        targetUser.StudentProfile = new StudentProfile
                        {
                            Id = Guid.NewGuid(),
                            UserId = targetUser.Id,
                            StudentId = studentId,
                            Department = r.Department ?? "General",
                            Year = r.Year ?? 1,
                            SectionGroup = string.IsNullOrWhiteSpace(r.SectionGroup) ? null : r.SectionGroup.Trim()
                        };
                        _db.StudentProfiles.Add(targetUser.StudentProfile);
                    }
                    else
                    {
                        if (!string.IsNullOrWhiteSpace(studentId)) targetUser.StudentProfile.StudentId = studentId;
                        if (!string.IsNullOrWhiteSpace(r.Department)) targetUser.StudentProfile.Department = r.Department;
                        if (r.Year.HasValue) targetUser.StudentProfile.Year = r.Year.Value;
                        if (!string.IsNullOrWhiteSpace(r.SectionGroup)) targetUser.StudentProfile.SectionGroup = r.SectionGroup.Trim();
                    }
                }
                else if (targetUser.Role is UserRole.Doctor or UserRole.TeachingAssistant)
                {
                    if (targetUser.DoctorProfile == null)
                    {
                        targetUser.DoctorProfile = new DoctorProfile
                        {
                            Id = Guid.NewGuid(),
                            UserId = targetUser.Id,
                            Department = r.Department ?? "General",
                            Title = string.IsNullOrWhiteSpace(r.Title)
                                ? (targetUser.Role == UserRole.TeachingAssistant ? "Eng." : "Dr.")
                                : r.Title
                        };
                        _db.DoctorProfiles.Add(targetUser.DoctorProfile);
                    }
                    else
                    {
                        if (!string.IsNullOrWhiteSpace(r.Department)) targetUser.DoctorProfile.Department = r.Department;
                        if (!string.IsNullOrWhiteSpace(r.Title)) targetUser.DoctorProfile.Title = r.Title;
                    }
                }

                updated++;
            }
            else
            {
                var temporaryPassword = TemporaryPasswordGenerator.Create();
                var passHash = BCrypt.Net.BCrypt.HashPassword(temporaryPassword, 12);
                temporaryCredentials.Add(new TemporaryCredentialDTO(email, temporaryPassword));

                targetUser = new User
                {
                    Id = Guid.NewGuid(),
                    Email = email,
                    PasswordHash = passHash,
                    MustChangePassword = true,
                    FullName = fullName,
                    Role = role,
                    IsActive = true,
                    CreatedAt = DateTime.UtcNow,
                    UpdatedAt = DateTime.UtcNow
                };
                _db.Users.Add(targetUser);

                if (role == UserRole.Student)
                {
                    _db.StudentProfiles.Add(new StudentProfile
                    {
                        Id = Guid.NewGuid(),
                        UserId = targetUser.Id,
                        StudentId = studentId,
                        Department = r.Department ?? "General",
                        Year = r.Year ?? 1,
                        SectionGroup = string.IsNullOrWhiteSpace(r.SectionGroup) ? null : r.SectionGroup.Trim()
                    });
                }
                else if (role is UserRole.Doctor or UserRole.TeachingAssistant)
                {
                    _db.DoctorProfiles.Add(new DoctorProfile
                    {
                        Id = Guid.NewGuid(),
                        UserId = targetUser.Id,
                        Department = r.Department ?? "General",
                        Title = string.IsNullOrWhiteSpace(r.Title)
                            ? (role == UserRole.TeachingAssistant ? "Eng." : "Dr.")
                            : r.Title
                    });
                }

                created++;
            }

            if (targetCourse != null && targetUser.Role == UserRole.Student)
            {
                var alreadyEnrolled = await _db.Enrollments
                    .AnyAsync(e => e.CourseId == targetCourse.Id && e.StudentId == targetUser.Id);
                if (!alreadyEnrolled)
                {
                    _db.Enrollments.Add(new Enrollment
                    {
                        Id = Guid.NewGuid(),
                        CourseId = targetCourse.Id,
                        StudentId = targetUser.Id,
                        EnrolledAt = DateTime.UtcNow
                    });
                    enrolled++;
                }
            }

            await _db.SaveChangesAsync();
            if (targetCourse != null && targetUser.Role == UserRole.Student)
                await _announcementCache.InvalidateStudentCohortAsync(targetUser.Id);
        }

        await HttpContext.RequestServices.GetRequiredService<IAuditLogService>()
            .LogAsync(GetAdminActorId(), AuditAction.AdminUserImported, metadata: System.Text.Json.JsonSerializer.Serialize(new { rows = rows.Count, created, updated, enrolled, failed }));

        return Ok(new
        {
            success = true,
            data = new
            {
                totalRows = rows.Count,
                createdCount = created,
                updatedCount = updated,
                enrolledCount = enrolled,
                failedCount = failed,
                temporaryCredentials,
                errors
            }
        });
    }

    /// <summary>DELETE /admin/users/:id — soft delete a user</summary>
    [HttpDelete("users/{id}")]
    public async Task<IActionResult> DeleteUser(Guid id)
    {
        var result = await _userService.UpdateUserStatusAsync(id, new UpdateUserStatusRequest(false));
        return Ok(new { success = true, data = result, message = "User deactivated and refresh sessions invalidated." });
    }

    private Guid? GetAdminActorId() => Guid.TryParse(User.FindFirst(System.Security.Claims.ClaimTypes.NameIdentifier)?.Value, out var id) ? id : null;
}

public sealed record AdminCreateUserRequest(
    string Email,
    string Password,
    string FullName,
    string Role,
    string? StudentId,
    string? Department,
    int? Year,
    string? Title,
    string? SectionGroup = null,
    string? FacultyName = null,
    Guid? FacultyId = null,
    Guid? AcademicYearId = null,
    Guid? AcademicDepartmentId = null,
    Guid? StudentGroupId = null);

public sealed record AdminImportUserRowDTO(
    string FullName,
    string Email,
    string? Role = "Student",
    string? StudentId = null,
    string? Department = null,
    int? Year = null,
    string? Title = null,
    string? SectionGroup = null);

public sealed record AdminBulkImportUsersRequest(
    List<AdminImportUserRowDTO> Users,
    Guid? CourseId = null);
