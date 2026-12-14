using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Mindtag.API.Auth;
using Mindtag.API.Extensions;
using Mindtag.API.Utilities;
using Mindtag.Core.DTOs.Course;
using Mindtag.Core.Entities;
using Mindtag.Core.Enums;
using Mindtag.Core.Exceptions;
using Mindtag.Core.Interfaces;
using Mindtag.Infrastructure.Data;
using Mindtag.Infrastructure.Services;
using Mindtag.Infrastructure.Utils;
using MiniExcelLibs;

namespace Mindtag.API.Controllers;

[Authorize]
[ApiController]
[Route("academic")]
public sealed class AcademicStructureController : ControllerBase
{
    private readonly AppDbContext _db;
    private readonly IAuditLogService _audit;
    private readonly AnnouncementCacheService _announcementCache;

    public AcademicStructureController(
        AppDbContext db,
        IAuditLogService audit,
        AnnouncementCacheService announcementCache)
    {
        _db = db;
        _audit = audit;
        _announcementCache = announcementCache;
    }

    public sealed record CreateFacultyRequest(string Name, string Code, int AutoCreateYears = 4);
    public sealed record CreateAcademicYearRequest(int YearNumber, string? Name);
    public sealed record CreateAcademicDepartmentRequest(string Name, string? Code);
    public sealed record CreateStudentGroupRequest(string Name);
    public sealed record GroupImportStudentsRequest(
        List<StudentImportRowDTO> Students,
        Guid? CourseId = null);

    /// <summary>GET /academic/public-tree — Public University Hierarchy for student registration & profile setup (no student PII).</summary>
    [AllowAnonymous]
    [HttpGet("public-tree")]
    public async Task<IActionResult> GetPublicTree()
    {
        var faculties = await _db.Faculties
            .AsNoTracking()
            .Include(f => f.AcademicYears)
                .ThenInclude(y => y.Departments)
                    .ThenInclude(d => d.Groups)
            .AsSplitQuery()
            .OrderBy(f => f.Name)
            .ToListAsync();

        var tree = faculties.Select(f => new
        {
            id = f.Id,
            name = f.Name,
            code = f.Code,
            years = f.AcademicYears
                .OrderBy(y => y.YearNumber)
                .Select(y => new
                {
                    id = y.Id,
                    yearNumber = y.YearNumber,
                    name = y.Name,
                    departments = y.Departments
                        .OrderBy(d => d.Name)
                        .Select(d => new
                        {
                            id = d.Id,
                            name = d.Name,
                            code = d.Code,
                            groups = d.Groups
                                .OrderBy(g => g.Name)
                                .Select(g => new
                                {
                                    id = g.Id,
                                    name = g.Name
                                }).ToList()
                        }).ToList()
                }).ToList()
        }).ToList();

        return Ok(new { success = true, data = tree });
    }

    /// <summary>GET /academic/tree — Full University Hierarchy (Faculty -> Years -> Departments -> Groups + Student Counts).</summary>
    [AuthorizeRoles("Doctor", "TeachingAssistant", "Admin")]
    [HttpGet("tree")]
    public async Task<IActionResult> GetTree()
    {
        var faculties = await _db.Faculties
            .AsNoTracking()
            .Include(f => f.AcademicYears)
                .ThenInclude(y => y.Departments)
                    .ThenInclude(d => d.Groups)
                        .ThenInclude(g => g.Students)
            .AsSplitQuery()
            .OrderBy(f => f.Name)
            .ToListAsync();

        var tree = faculties.Select(f => new
        {
            id = f.Id,
            name = f.Name,
            code = f.Code,
            studentCount = f.AcademicYears.SelectMany(y => y.Departments).SelectMany(d => d.Groups).Sum(g => g.Students.Count),
            years = f.AcademicYears
                .OrderBy(y => y.YearNumber)
                .Select(y => new
                {
                    id = y.Id,
                    facultyId = y.FacultyId,
                    yearNumber = y.YearNumber,
                    name = y.Name,
                    studentCount = y.Departments.SelectMany(d => d.Groups).Sum(g => g.Students.Count),
                    departments = y.Departments
                        .OrderBy(d => d.Name)
                        .Select(d => new
                        {
                            id = d.Id,
                            academicYearId = d.AcademicYearId,
                            name = d.Name,
                            code = d.Code,
                            studentCount = d.Groups.Sum(g => g.Students.Count),
                            groups = d.Groups
                                .OrderBy(g => g.Name)
                                .Select(g => new
                                {
                                    id = g.Id,
                                    academicDepartmentId = g.AcademicDepartmentId,
                                    name = g.Name,
                                    studentCount = g.Students.Count
                                }).ToList()
                        }).ToList()
                }).ToList()
        }).ToList();

        return Ok(new { success = true, data = tree });
    }

    /// <summary>POST /academic/faculties — Create a Faculty and optionally auto-generate Years 1..N.</summary>
    [AuthorizeRoles("Admin")]
    [HttpPost("faculties")]
    public async Task<IActionResult> CreateFaculty([FromBody] CreateFacultyRequest req)
    {
        var name = (req.Name ?? "").Trim();
        var code = (req.Code ?? "").Trim().ToUpperInvariant();
        if (string.IsNullOrWhiteSpace(name))
            throw new AppException("VALIDATION_ERROR", "Faculty name is required.");
        if (string.IsNullOrWhiteSpace(code))
            code = name.Length >= 4 ? name[..4].ToUpperInvariant() : name.ToUpperInvariant();

        var dup = await _db.Faculties.AnyAsync(f => f.Code.ToUpper() == code || f.Name.ToLower() == name.ToLower());
        if (dup)
            return Conflict(new { success = false, error = new { code = "DUPLICATE_FACULTY", message = "Faculty name or code already exists." } });

        var now = DateTime.UtcNow;
        var faculty = new Faculty
        {
            Id = Guid.NewGuid(),
            Name = name,
            Code = code,
            CreatedAt = now
        };
        _db.Faculties.Add(faculty);

        var yearsToCreate = Math.Clamp(req.AutoCreateYears, 0, 7);
        for (int i = 1; i <= yearsToCreate; i++)
        {
            _db.AcademicYears.Add(new AcademicYear
            {
                Id = Guid.NewGuid(),
                FacultyId = faculty.Id,
                YearNumber = i,
                Name = FormatYearLabel(i),
                CreatedAt = now
            });
        }

        await _db.SaveChangesAsync();
        return Created($"/academic/faculties/{faculty.Id}", new { success = true, data = new { faculty.Id, faculty.Name, faculty.Code } });
    }

    [AuthorizeRoles("Admin")]
    [HttpDelete("faculties/{id:guid}")]
    public async Task<IActionResult> DeleteFaculty(Guid id)
    {
        var faculty = await _db.Faculties.FindAsync(id)
            ?? throw new AppException("NOT_FOUND", "Faculty not found.");
        _db.Faculties.Remove(faculty);
        await _db.SaveChangesAsync();
        return Ok(new { success = true });
    }

    [AuthorizeRoles("Admin")]
    [HttpPost("faculties/{facultyId:guid}/years")]
    public async Task<IActionResult> CreateYear(Guid facultyId, [FromBody] CreateAcademicYearRequest req)
    {
        var exists = await _db.Faculties.AnyAsync(f => f.Id == facultyId);
        if (!exists) throw new AppException("NOT_FOUND", "Faculty not found.");

        if (req.YearNumber < 1 || req.YearNumber > 7)
            throw new AppException("VALIDATION_ERROR", "YearNumber must be between 1 and 7.");

        var dup = await _db.AcademicYears.AnyAsync(y => y.FacultyId == facultyId && y.YearNumber == req.YearNumber);
        if (dup)
            return Conflict(new { success = false, error = new { code = "DUPLICATE_YEAR", message = "Academic year already exists in this faculty." } });

        var yr = new AcademicYear
        {
            Id = Guid.NewGuid(),
            FacultyId = facultyId,
            YearNumber = req.YearNumber,
            Name = string.IsNullOrWhiteSpace(req.Name) ? FormatYearLabel(req.YearNumber) : req.Name.Trim(),
            CreatedAt = DateTime.UtcNow
        };
        _db.AcademicYears.Add(yr);
        await _db.SaveChangesAsync();
        return Created($"/academic/years/{yr.Id}", new { success = true, data = new { yr.Id, yr.FacultyId, yr.YearNumber, yr.Name } });
    }

    private static string FormatYearLabel(int yearNumber) => yearNumber switch
    {
        1 => "الفرقة الأولى / Year 1",
        2 => "الفرقة الثانية / Year 2",
        3 => "الفرقة الثالثة / Year 3",
        4 => "الفرقة الرابعة / Year 4",
        5 => "الفرقة الخامسة / Year 5",
        6 => "الفرقة السادسة / Year 6",
        7 => "الفرقة السابعة / Year 7",
        _ => $"الفرقة {yearNumber} / Year {yearNumber}"
    };

    [AuthorizeRoles("Admin")]
    [HttpDelete("years/{id:guid}")]
    public async Task<IActionResult> DeleteYear(Guid id)
    {
        var yr = await _db.AcademicYears.FindAsync(id)
            ?? throw new AppException("NOT_FOUND", "Academic year not found.");
        _db.AcademicYears.Remove(yr);
        await _db.SaveChangesAsync();
        return Ok(new { success = true });
    }

    [AuthorizeRoles("Admin")]
    [HttpPost("years/{yearId:guid}/departments")]
    public async Task<IActionResult> CreateDepartment(Guid yearId, [FromBody] CreateAcademicDepartmentRequest req)
    {
        var yrExists = await _db.AcademicYears.AnyAsync(y => y.Id == yearId);
        if (!yrExists) throw new AppException("NOT_FOUND", "Academic year not found.");

        var name = (req.Name ?? "").Trim();
        if (string.IsNullOrWhiteSpace(name))
            throw new AppException("VALIDATION_ERROR", "Department / specialization name is required.");

        var dup = await _db.AcademicDepartments.AnyAsync(d => d.AcademicYearId == yearId && d.Name.ToLower() == name.ToLower());
        if (dup)
            return Conflict(new { success = false, error = new { code = "DUPLICATE_DEPARTMENT", message = "Department already exists in this academic year." } });

        var dept = new AcademicDepartment
        {
            Id = Guid.NewGuid(),
            AcademicYearId = yearId,
            Name = name,
            Code = string.IsNullOrWhiteSpace(req.Code)
                ? (name.Length >= 3 ? name[..3].ToUpperInvariant() : name.ToUpperInvariant())
                : req.Code.Trim().ToUpperInvariant(),
            CreatedAt = DateTime.UtcNow
        };
        _db.AcademicDepartments.Add(dept);
        await _db.SaveChangesAsync();
        return Created($"/academic/departments/{dept.Id}", new { success = true, data = new { dept.Id, dept.AcademicYearId, dept.Name, dept.Code } });
    }

    [AuthorizeRoles("Admin")]
    [HttpDelete("departments/{id:guid}")]
    public async Task<IActionResult> DeleteDepartment(Guid id)
    {
        var dept = await _db.AcademicDepartments.FindAsync(id)
            ?? throw new AppException("NOT_FOUND", "Department not found.");
        _db.AcademicDepartments.Remove(dept);
        await _db.SaveChangesAsync();
        return Ok(new { success = true });
    }

    [AuthorizeRoles("Admin")]
    [HttpPost("departments/{deptId:guid}/groups")]
    public async Task<IActionResult> CreateGroup(Guid deptId, [FromBody] CreateStudentGroupRequest req)
    {
        var deptExists = await _db.AcademicDepartments.AnyAsync(d => d.Id == deptId);
        if (!deptExists) throw new AppException("NOT_FOUND", "Department not found.");

        var name = (req.Name ?? "").Trim();
        if (string.IsNullOrWhiteSpace(name))
            throw new AppException("VALIDATION_ERROR", "Group name is required.");

        var dup = await _db.StudentGroups.AnyAsync(g => g.AcademicDepartmentId == deptId && g.Name.ToLower() == name.ToLower());
        if (dup)
            return Conflict(new { success = false, error = new { code = "DUPLICATE_GROUP", message = "Group already exists in this department." } });

        var grp = new StudentGroup
        {
            Id = Guid.NewGuid(),
            AcademicDepartmentId = deptId,
            Name = name,
            CreatedAt = DateTime.UtcNow
        };
        _db.StudentGroups.Add(grp);
        await _db.SaveChangesAsync();
        return Created($"/academic/groups/{grp.Id}", new { success = true, data = new { grp.Id, grp.AcademicDepartmentId, grp.Name } });
    }

    [AuthorizeRoles("Admin")]
    [HttpDelete("groups/{id:guid}")]
    public async Task<IActionResult> DeleteGroup(Guid id)
    {
        var grp = await _db.StudentGroups.FindAsync(id)
            ?? throw new AppException("NOT_FOUND", "Group not found.");
        _db.StudentGroups.Remove(grp);
        await _db.SaveChangesAsync();
        return Ok(new { success = true });
    }

    /// <summary>GET /academic/groups/{groupId}/students — List students assigned to this exact group.</summary>
    [AuthorizeRoles("Doctor", "TeachingAssistant", "Admin")]
    [HttpGet("groups/{groupId:guid}/students")]
    public async Task<IActionResult> GetGroupStudents(Guid groupId)
    {
        var grp = await _db.StudentGroups
            .AsNoTracking()
            .FirstOrDefaultAsync(g => g.Id == groupId)
            ?? throw new AppException("NOT_FOUND", "Group not found.");

        var userId = HttpContext.GetCurrentUserId();
        var isAdmin = User.IsInRole("Admin");
        var authorizedCourseIds = new List<Guid>();
        if (!isAdmin)
        {
            var ownedCourseIds = await _db.Courses
                .Where(c => c.IsActive && c.DoctorId == userId)
                .Select(c => c.Id)
                .ToListAsync();
            var staffCourseIds = await _db.CourseStaff
                .Where(cs => cs.UserId == userId && cs.Course.IsActive)
                .Select(cs => cs.CourseId)
                .ToListAsync();
            authorizedCourseIds = ownedCourseIds.Concat(staffCourseIds).Distinct().ToList();
        }

        var query = _db.StudentProfiles
            .AsNoTracking()
            .Include(sp => sp.User)
            .Where(sp => sp.StudentGroupId == groupId && sp.User.IsActive);

        if (!isAdmin)
            query = query.Where(sp => _db.Enrollments.Any(e => e.StudentId == sp.UserId && authorizedCourseIds.Contains(e.CourseId)));

        var students = await query
            .OrderBy(sp => sp.StudentId)
            .Select(sp => new
            {
                id = sp.UserId,
                fullName = sp.User.FullName,
                email = sp.User.Email,
                studentId = sp.StudentId,
                facultyName = sp.FacultyName,
                year = sp.Year,
                department = sp.Department,
                sectionGroup = sp.SectionGroup,
                isActive = sp.User.IsActive
            })
            .ToListAsync();

        return Ok(new { success = true, data = students });
    }

    /// <summary>POST /academic/groups/{groupId}/import-students — Bulk import students from Excel JSON into Faculty/Year/Dept/Group.</summary>
    [AuthorizeRoles("Admin")]
    [HttpPost("groups/{groupId:guid}/import-students")]
    public async Task<IActionResult> ImportStudentsToGroup(Guid groupId, [FromBody] GroupImportStudentsRequest req)
    {
        if ((req.Students?.Count ?? 0) > 5000)
            throw new AppException("VALIDATION_ERROR", "An import may contain at most 5,000 rows.");
        var group = await _db.StudentGroups
            .Include(g => g.AcademicDepartment)
                .ThenInclude(d => d.AcademicYear)
                    .ThenInclude(y => y.Faculty)
            .FirstOrDefaultAsync(g => g.Id == groupId)
            ?? throw new AppException("NOT_FOUND", "Target group not found.");

        var result = await ProcessGroupImportAsync(group, req.Students ?? [], req.CourseId);
        return Ok(new { success = true, data = result });
    }

    /// <summary>POST /academic/groups/{groupId}/import-file — Direct .xlsx/.csv file upload into Faculty/Year/Dept/Group.</summary>
    [AuthorizeRoles("Admin")]
    [HttpPost("groups/{groupId:guid}/import-file")]
    [RequestSizeLimit(20 * 1024 * 1024)]
    public async Task<IActionResult> ImportFileToGroup(
        Guid groupId,
        IFormFile file,
        [FromForm] Guid? courseId = null)
    {
        var group = await _db.StudentGroups
            .Include(g => g.AcademicDepartment)
                .ThenInclude(d => d.AcademicYear)
                    .ThenInclude(y => y.Faculty)
            .FirstOrDefaultAsync(g => g.Id == groupId)
            ?? throw new AppException("NOT_FOUND", "Target group not found.");

        if (file == null || !UploadValidation.IsWithinLimit(file.Length, 20 * 1024 * 1024))
            throw new AppException("VALIDATION_ERROR", "Please upload a valid Excel (.xlsx) or CSV file.");

        var rows = new List<StudentImportRowDTO>();
        var ext = Path.GetExtension(file.FileName).ToLowerInvariant();
        if (!UploadValidation.IsSupportedStudentImportExtension(file.FileName))
            throw new AppException("VALIDATION_ERROR", "Only .xlsx and .csv files are supported.");

        using var upload = new MemoryStream((int)file.Length);
        await using (var source = file.OpenReadStream())
            await source.CopyToAsync(upload, HttpContext.RequestAborted);
        if (ext == ".xlsx")
        {
            if (!UploadValidation.IsValidXlsxArchive(upload, 50 * 1024 * 1024, 20 * 1024 * 1024))
                throw new AppException("VALIDATION_ERROR", "The uploaded XLSX file is malformed or exceeds the uncompressed processing limit.");
            upload.Position = 0;
        }

        using (var stream = upload)
        {
            var excelType = ext == ".csv" ? ExcelType.CSV : ExcelType.XLSX;
            var rawRows = stream.Query(useHeaderRow: true, excelType: excelType).Take(5001).ToList();
            if (rawRows.Count > 5000)
                throw new AppException("VALIDATION_ERROR", "An import may contain at most 5,000 rows.");

            foreach (var raw in rawRows)
            {
                if (raw is not IDictionary<string, object> dict) continue;
                if (dict.Count > 100 || dict.Any(kvp => (kvp.Key?.Length ?? 0) > 200 || (kvp.Value?.ToString()?.Length ?? 0) > 4096))
                    throw new AppException("VALIDATION_ERROR", "Workbook columns or cell values exceed the supported limits.");
                var normalized = dict.ToDictionary(
                    kvp => kvp.Key?.Trim().ToLowerInvariant() ?? "",
                    kvp => kvp.Value?.ToString()?.Trim() ?? "");

                string Pick(params string[] keys)
                {
                    foreach (var k in keys)
                        if (normalized.TryGetValue(k, out var val) && !string.IsNullOrWhiteSpace(val)) return val;
                    foreach (var kv in normalized)
                        if (keys.Any(k => kv.Key.Contains(k, StringComparison.OrdinalIgnoreCase)) && !string.IsNullOrWhiteSpace(kv.Value)) return kv.Value;
                    return "";
                }

                var fullName = Pick("fullname", "full name", "full_name", "name", "studentname", "الاسم", "اسم الطالب");
                var studentId = Pick("studentid", "student id", "student_id", "academicid", "id", "code", "الرقم الجامعي", "الرقم الأكاديمي", "الكود");
                var email = Pick("email", "e-mail", "mail", "الايميل", "الإيميل", "البريد");

                if (string.IsNullOrWhiteSpace(fullName) && string.IsNullOrWhiteSpace(studentId) && string.IsNullOrWhiteSpace(email))
                    continue;

                rows.Add(new StudentImportRowDTO(fullName, studentId, email, group.AcademicDepartment.Name, group.AcademicDepartment.AcademicYear.YearNumber, group.Name));
            }
        }

        var result = await ProcessGroupImportAsync(group, rows, courseId);
        return Ok(new { success = true, data = result });
    }

    private async Task<object> ProcessGroupImportAsync(
        StudentGroup group,
        List<StudentImportRowDTO> rows,
        Guid? courseId)
    {
        var dept = group.AcademicDepartment;
        var year = dept.AcademicYear;
        var faculty = year.Faculty;

        Course? targetCourse = null;
        if (courseId.HasValue && courseId.Value != Guid.Empty)
        {
            targetCourse = await _db.Courses.FirstOrDefaultAsync(c => c.Id == courseId.Value && c.IsActive)
                ?? throw new AppException("NOT_FOUND", "Selected course not found.");
        }

        int created = 0, updated = 0, enrolled = 0, failed = 0;
        var errors = new List<ImportRowErrorDTO>();
        var imported = new List<ImportedStudentItemDTO>();
        var temporaryCredentials = new List<TemporaryCredentialDTO>();

        for (int i = 0; i < rows.Count; i++)
        {
            var rowNum = i + 1;
            var r = rows[i];
            var email = (r.Email ?? "").Trim().ToLowerInvariant();
            var studentId = (r.StudentId ?? "").Trim();
            var fullName = (r.FullName ?? "").Trim();

            if (string.IsNullOrWhiteSpace(email) || email.Length > 254 || !System.Net.Mail.MailAddress.TryCreate(email, out var parsedEmail) || parsedEmail.Address != email)
            {
                failed++;
                errors.Add(new ImportRowErrorDTO(rowNum, email, studentId, "Invalid or missing email."));
                continue;
            }
            if (string.IsNullOrWhiteSpace(studentId))
            {
                failed++;
                errors.Add(new ImportRowErrorDTO(rowNum, email, studentId, "Missing Student ID."));
                continue;
            }
            if (!Mindtag.Infrastructure.Utils.ImportInputValidation.IsValidStudentFields(studentId, r.Department, r.SectionGroup, r.Year))
            {
                failed++;
                errors.Add(new ImportRowErrorDTO(rowNum, email, studentId, "Student profile fields exceed supported limits."));
                continue;
            }
            if (string.IsNullOrWhiteSpace(fullName))
                fullName = email.Split('@')[0];
            if (fullName.Length > 200)
            {
                failed++;
                errors.Add(new ImportRowErrorDTO(rowNum, email, studentId, "Full name must be 200 characters or fewer."));
                continue;
            }

            var userByEmail = await _db.Users
                .Include(u => u.StudentProfile)
                .FirstOrDefaultAsync(u => u.Email.ToLower() == email);

            var profileById = await _db.StudentProfiles
                .Include(sp => sp.User)
                .FirstOrDefaultAsync(sp => sp.StudentId == studentId);

            if (userByEmail != null && profileById != null && userByEmail.Id != profileById.UserId)
            {
                failed++;
                errors.Add(new ImportRowErrorDTO(rowNum, email, studentId,
                    $"Conflict: Student ID '{studentId}' belongs to {profileById.User.Email}."));
                continue;
            }

            User targetUser;
            string action;

            if (userByEmail != null)
            {
                targetUser = userByEmail;
                if (targetUser.Role != UserRole.Student)
                {
                    failed++;
                    errors.Add(new ImportRowErrorDTO(rowNum, email, studentId,
                        $"Email '{email}' belongs to a {targetUser.Role} account."));
                    continue;
                }

                targetUser.FullName = fullName;
                targetUser.UpdatedAt = DateTime.UtcNow;

                if (targetUser.StudentProfile == null)
                {
                    targetUser.StudentProfile = new StudentProfile
                    {
                        Id = Guid.NewGuid(),
                        UserId = targetUser.Id,
                        StudentId = studentId
                    };
                    _db.StudentProfiles.Add(targetUser.StudentProfile);
                }

                targetUser.StudentProfile.StudentId = studentId;
                targetUser.StudentProfile.FacultyId = faculty.Id;
                targetUser.StudentProfile.FacultyName = faculty.Name;
                targetUser.StudentProfile.AcademicYearId = year.Id;
                targetUser.StudentProfile.Year = year.YearNumber;
                targetUser.StudentProfile.AcademicDepartmentId = dept.Id;
                targetUser.StudentProfile.Department = dept.Name;
                targetUser.StudentProfile.StudentGroupId = group.Id;
                targetUser.StudentProfile.SectionGroup = group.Name;

                updated++;
                action = "UpdatedAndLinked";
            }
            else if (profileById != null)
            {
                targetUser = profileById.User;
                targetUser.FullName = fullName;
                targetUser.UpdatedAt = DateTime.UtcNow;

                profileById.FacultyId = faculty.Id;
                profileById.FacultyName = faculty.Name;
                profileById.AcademicYearId = year.Id;
                profileById.Year = year.YearNumber;
                profileById.AcademicDepartmentId = dept.Id;
                profileById.Department = dept.Name;
                profileById.StudentGroupId = group.Id;
                profileById.SectionGroup = group.Name;

                updated++;
                action = "UpdatedAndLinked";
            }
            else
            {
                var temporaryPassword = TemporaryPasswordGenerator.Create();
                var effectiveHash = BCrypt.Net.BCrypt.HashPassword(temporaryPassword, workFactor: 12);
                temporaryCredentials.Add(new TemporaryCredentialDTO(email, temporaryPassword));

                targetUser = new User
                {
                    Id = Guid.NewGuid(),
                    Email = email,
                    PasswordHash = effectiveHash,
                    MustChangePassword = true,
                    FullName = fullName,
                    Role = UserRole.Student,
                    IsActive = true,
                    CreatedAt = DateTime.UtcNow,
                    UpdatedAt = DateTime.UtcNow
                };
                _db.Users.Add(targetUser);
                _db.StudentProfiles.Add(new StudentProfile
                {
                    Id = Guid.NewGuid(),
                    UserId = targetUser.Id,
                    StudentId = studentId,
                    FacultyId = faculty.Id,
                    FacultyName = faculty.Name,
                    AcademicYearId = year.Id,
                    Year = year.YearNumber,
                    AcademicDepartmentId = dept.Id,
                    Department = dept.Name,
                    StudentGroupId = group.Id,
                    SectionGroup = group.Name
                });
                created++;
                action = "CreatedAndLinked";
            }

            if (targetCourse != null)
            {
                var isEnrolled = await _db.Enrollments.AnyAsync(e => e.CourseId == targetCourse.Id && e.StudentId == targetUser.Id);
                if (!isEnrolled)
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
            await _announcementCache.InvalidateStudentCohortAsync(targetUser.Id);

            imported.Add(new ImportedStudentItemDTO(targetUser.Id, targetUser.FullName, studentId, targetUser.Email, action));
        }

        await _audit.LogAsync(HttpContext.GetCurrentUserId(), AuditAction.StudentEnrolled,
            $"GroupImport|{faculty.Code}|Y{year.YearNumber}|{dept.Name}|{group.Name}|Created:{created}|Updated:{updated}");

        return new
        {
            totalRows = rows.Count,
            createdCount = created,
            updatedCount = updated,
            enrolledCount = enrolled,
            failedCount = failed,
            facultyName = faculty.Name,
            yearNumber = year.YearNumber,
            departmentName = dept.Name,
            groupName = group.Name,
            temporaryCredentials,
            importedStudents = imported,
            errors
        };
    }
}
