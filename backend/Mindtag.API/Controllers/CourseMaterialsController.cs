using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Options;
using Mindtag.API.Auth;
using Mindtag.API.Extensions;
using Mindtag.API.Utilities;
using Mindtag.Core.DTOs.Course;
using Mindtag.Core.Entities;
using Mindtag.Core.Enums;
using Mindtag.Core.Exceptions;
using Mindtag.Core.Interfaces;
using Mindtag.Infrastructure.Data;
using Mindtag.Infrastructure.Utils;
using MiniExcelLibs;
using System.Security.Claims;
using System.Security.Cryptography;
using System.Text;

namespace Mindtag.API.Controllers;

[Authorize]
[ApiController]
[Route("courses")]
public sealed class CourseMaterialsController : ControllerBase
{
    private readonly AppDbContext _db;
    private readonly IAuditLogService _audit;
    private readonly IWebHostEnvironment _env;
    private readonly Mindtag.Infrastructure.Services.AnnouncementCacheService _announcementCache;
    private readonly Mindtag.Core.Settings.JwtSettings _jwtSettings;
    private readonly IObjectStorageService? _objectStorage;

    public CourseMaterialsController(
        AppDbContext db,
        IAuditLogService audit,
        IWebHostEnvironment env,
        Mindtag.Infrastructure.Services.AnnouncementCacheService announcementCache,
        IOptions<Mindtag.Core.Settings.JwtSettings> jwtSettings,
        IObjectStorageService? objectStorage = null)
    {
        _db = db;
        _audit = audit;
        _env = env;
        _announcementCache = announcementCache;
        _jwtSettings = jwtSettings.Value;
        _objectStorage = objectStorage;
    }

    private async Task<Course> GetAuthorizedCourseAsync(Guid courseId, bool allowStudentIfEnrolled = false, bool requirePrimaryDoctorOrAdmin = false)
    {
        var userId = HttpContext.GetCurrentUserId();
        var role = User.FindFirstValue(ClaimTypes.Role) ?? "";

        var course = await _db.Courses.FirstOrDefaultAsync(c => c.Id == courseId && c.IsActive)
            ?? throw new AppException("NOT_FOUND", "Course not found.");

        if (role == "Admin") return course;
        if (course.DoctorId == userId && (role == "Doctor" || role == "TeachingAssistant")) return course;

        if (!requirePrimaryDoctorOrAdmin && (role == "Doctor" || role == "TeachingAssistant"))
        {
            var isStaff = await _db.CourseStaff.AnyAsync(cs => cs.CourseId == courseId && cs.UserId == userId);
            if (isStaff) return course;
        }

        if (allowStudentIfEnrolled && role == "Student")
        {
            var enrolled = await _db.Enrollments.AnyAsync(e => e.CourseId == courseId && e.StudentId == userId);
            if (enrolled) return course;
        }

        throw new AppException("FORBIDDEN", "You do not have permission to access this course.");
    }

    private CourseMaterialDTO MapMaterialToDto(CourseMaterial material)
    {
        var fileUrl = string.IsNullOrWhiteSpace(material.FileUrl) ? null : CreateSignedDownloadUrl(material);
        return new CourseMaterialDTO(
            material.Id, material.FolderId, material.CourseId, material.Title, material.Description,
            material.FileName, fileUrl, material.ContentType, material.FileSizeBytes,
            material.ExternalUrl, material.IsVisibleToStudents, material.CreatedAt);
    }

    private string CreateSignedDownloadUrl(CourseMaterial material) =>
        CourseMaterialUrlSigner.CreateSignedDownloadUrl(material.CourseId, material.Id, _jwtSettings.AccessSecret);

    private bool IsValidDownloadSignature(Guid courseId, Guid materialId, long expires, string? signature) =>
        CourseMaterialUrlSigner.IsValidSignature(courseId, materialId, expires, signature, _jwtSettings.AccessSecret);

    private void DeleteStoredMaterialFile(CourseMaterial material)
    {
        if (string.IsNullOrWhiteSpace(material.FileUrl)) return;
        var storedName = Path.GetFileName(Uri.UnescapeDataString(material.FileUrl.Split('/').Last()));
        if (string.IsNullOrWhiteSpace(storedName) || storedName is "." or "..") return;
        var paths = new[]
        {
            Path.Combine(_env.ContentRootPath, "private-uploads", "courses", material.CourseId.ToString("N"), storedName),
            Path.Combine(_env.ContentRootPath, "wwwroot", "uploads", "courses", material.CourseId.ToString(), storedName)
        };
        foreach (var path in paths)
        {
            try { if (System.IO.File.Exists(path)) System.IO.File.Delete(path); }
            catch (IOException) { }
            catch (UnauthorizedAccessException) { }
        }
    }

    // ─── COURSE STAFF (TEACHING ASSISTANTS / CO-INSTRUCTORS) ──────────────────

    public sealed record AssignCourseStaffRequest(Guid? UserId, string? Email);

    /// <summary>GET /courses/{id}/staff — List teaching assistants / staff assigned to this course.</summary>
    [AuthorizeRoles("Doctor", "TeachingAssistant", "Admin")]
    [HttpGet("{id}/staff")]
    public async Task<IActionResult> GetCourseStaff(Guid id)
    {
        await GetAuthorizedCourseAsync(id);
        var staff = await _db.CourseStaff
            .AsNoTracking()
            .Include(cs => cs.User).ThenInclude(u => u.DoctorProfile)
            .Where(cs => cs.CourseId == id && cs.User.IsActive)
            .OrderBy(cs => cs.AssignedAt)
            .Select(cs => new
            {
                userId = cs.UserId,
                fullName = cs.User.FullName,
                email = cs.User.Email,
                role = cs.User.Role.ToString(),
                title = cs.User.DoctorProfile != null ? cs.User.DoctorProfile.Title : null,
                department = cs.User.DoctorProfile != null ? cs.User.DoctorProfile.Department : null,
                assignedAt = cs.AssignedAt
            })
            .ToListAsync();

        return Ok(new { success = true, data = staff });
    }

    /// <summary>POST /courses/{id}/staff — Assign a Teaching Assistant (or Co-Doctor) to this course (Owner Doctor / Admin only).</summary>
    [AuthorizeRoles("Doctor", "Admin")]
    [HttpPost("{id}/staff")]
    public async Task<IActionResult> AssignCourseStaff(Guid id, [FromBody] AssignCourseStaffRequest request)
    {
        var course = await GetAuthorizedCourseAsync(id, requirePrimaryDoctorOrAdmin: true);
        var actorId = HttpContext.GetCurrentUserId();

        User? staffUser = null;
        if (request.UserId.HasValue && request.UserId.Value != Guid.Empty)
        {
            staffUser = await _db.Users.Include(u => u.DoctorProfile)
                .FirstOrDefaultAsync(u => u.Id == request.UserId.Value && u.IsActive);
        }
        else if (!string.IsNullOrWhiteSpace(request.Email))
        {
            var emailLower = request.Email.Trim().ToLowerInvariant();
            staffUser = await _db.Users.Include(u => u.DoctorProfile)
                .FirstOrDefaultAsync(u => u.Email.ToLower() == emailLower && u.IsActive);
        }

        if (staffUser == null)
            throw new AppException("NOT_FOUND", "Staff account not found.");

        if (staffUser.Id == course.DoctorId)
            throw new AppException("VALIDATION_ERROR", "The primary doctor is already the owner of this course.");

        if (staffUser.Role is not (UserRole.TeachingAssistant or UserRole.Doctor))
            throw new AppException("VALIDATION_ERROR", "Only TeachingAssistant or Doctor accounts can be assigned to a course.");

        var exists = await _db.CourseStaff.AnyAsync(cs => cs.CourseId == id && cs.UserId == staffUser.Id);
        if (!exists)
        {
            _db.CourseStaff.Add(new CourseStaff
            {
                Id = Guid.NewGuid(),
                CourseId = id,
                UserId = staffUser.Id,
                AssignedAt = DateTime.UtcNow
            });
            await _db.SaveChangesAsync();
            await _audit.LogAsync(actorId, AuditAction.AdminActionOnUser, $"AssignCourseStaff:{course.Code}:{staffUser.Id}");
        }

        return Ok(new
        {
            success = true,
            data = new
            {
                userId = staffUser.Id,
                fullName = staffUser.FullName,
                email = staffUser.Email,
                role = staffUser.Role.ToString(),
                title = staffUser.DoctorProfile?.Title,
                department = staffUser.DoctorProfile?.Department
            }
        });
    }

    /// <summary>DELETE /courses/{id}/staff/{userId} — Unassign a Teaching Assistant from this course (Owner Doctor / Admin only).</summary>
    [AuthorizeRoles("Doctor", "Admin")]
    [HttpDelete("{id}/staff/{userId}")]
    public async Task<IActionResult> RemoveCourseStaff(Guid id, Guid userId)
    {
        var course = await GetAuthorizedCourseAsync(id, requirePrimaryDoctorOrAdmin: true);
        var actorId = HttpContext.GetCurrentUserId();
        var entry = await _db.CourseStaff.FirstOrDefaultAsync(cs => cs.CourseId == id && cs.UserId == userId);
        if (entry != null)
        {
            _db.CourseStaff.Remove(entry);
            await _db.SaveChangesAsync();
            await _audit.LogAsync(actorId, AuditAction.AdminActionOnUser, $"RemoveCourseStaff:{course.Code}:{userId}");
        }
        return Ok(new { success = true, message = "Staff member removed from course." });
    }

    // ─── EXCEL STUDENT IMPORT & ROSTER MANAGEMENT ──────────────────────────────

    /// <summary>POST /courses/{id}/students/import — Import students from JSON rows (parsed Excel preview) and auto-enroll.</summary>
    [AuthorizeRoles("Doctor", "TeachingAssistant", "Admin")]
    [HttpPost("{id}/students/import")]
    public async Task<IActionResult> ImportStudentsJson(Guid id, [FromBody] ImportStudentsJsonRequest request)
    {
        if ((request.Students?.Count ?? 0) > 5000)
            throw new AppException("VALIDATION_ERROR", "An import may contain at most 5,000 rows.");
        var course = await GetAuthorizedCourseAsync(id);
        var result = await ProcessStudentImportRowsAsync(course, request.Students ?? []);
        return Ok(new { success = true, data = result });
    }

    /// <summary>POST /courses/{id}/students/import-file — Upload Excel (.xlsx/.csv) directly and auto-enroll.</summary>
    [AuthorizeRoles("Doctor", "TeachingAssistant", "Admin")]
    [HttpPost("{id}/students/import-file")]
    [RequestSizeLimit(20 * 1024 * 1024)]
    public async Task<IActionResult> ImportStudentsFile(Guid id, IFormFile file)
    {
        var course = await GetAuthorizedCourseAsync(id);
        if (file == null || !UploadValidation.IsWithinLimit(file.Length, 20 * 1024 * 1024))
            throw new AppException("VALIDATION_ERROR", "Please upload a valid Excel (.xlsx) or CSV file.");

        var ext = Path.GetExtension(file.FileName).ToLowerInvariant();
        if (ext is not (".xlsx" or ".csv"))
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

        var rows = new List<StudentImportRowDTO>();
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
                    {
                        if (normalized.TryGetValue(k, out var val) && !string.IsNullOrWhiteSpace(val))
                            return val;
                    }
                    // Fuzzy contains fallback
                    foreach (var kv in normalized)
                    {
                        if (keys.Any(k => kv.Key.Contains(k, StringComparison.OrdinalIgnoreCase)) && !string.IsNullOrWhiteSpace(kv.Value))
                            return kv.Value;
                    }
                    return "";
                }

                var fullName = Pick("fullname", "full name", "full_name", "name", "studentname", "student name", "الاسم", "اسم الطالب");
                var studentId = Pick("studentid", "student id", "student_id", "academicid", "academic id", "academic_id", "universityid", "university_id", "id", "code", "الرقم الجامعي", "الرقم الأكاديمي", "رقم الطالب", "الكود");
                var email = Pick("email", "e-mail", "mail", "universityemail", "الايميل", "الايميل الجامعي", "البريد", "البريد الإلكتروني");
                var dept = Pick("department", "dept", "القسم");
                var yearStr = Pick("year", "level", "السنة", "الفرقة");
                var sectionGrp = Pick("sectiongroup", "section", "group", "المجموعة", "السكشن");
                int? year = int.TryParse(yearStr, out var y) ? y : null;

                if (string.IsNullOrWhiteSpace(fullName) && string.IsNullOrWhiteSpace(studentId) && string.IsNullOrWhiteSpace(email))
                    continue;

                rows.Add(new StudentImportRowDTO(
                    fullName,
                    studentId,
                    email,
                    string.IsNullOrWhiteSpace(dept) ? null : dept,
                    year,
                    string.IsNullOrWhiteSpace(sectionGrp) ? null : sectionGrp));
            }
        }

        var result = await ProcessStudentImportRowsAsync(course, rows);
        return Ok(new { success = true, data = result });
    }

    /// <summary>GET /courses/{id}/available-students — Directory of active students not yet enrolled in this course, filterable by Faculty -> Department -> Year -> Group.</summary>
    [AuthorizeRoles("Doctor", "Admin")]
    [HttpGet("{id}/available-students")]
    public async Task<IActionResult> GetAvailableStudentsForCourse(
        Guid id,
        [FromQuery] Guid? facultyId = null,
        [FromQuery] string? department = null,
        [FromQuery] int? year = null,
        [FromQuery] string? groupName = null,
        [FromQuery] string? search = null,
        [FromQuery] bool useDefaultFaculty = false)
    {
        var course = await GetAuthorizedCourseAsync(id, requirePrimaryDoctorOrAdmin: true);
        if (search?.Length > 200) search = search[..200];
        if (department?.Length > 200) department = department[..200];
        if (groupName?.Length > 100) groupName = groupName[..100];

        var enrolledIds = await _db.Enrollments
            .AsNoTracking()
            .Where(e => e.CourseId == id)
            .Select(e => e.StudentId)
            .ToListAsync();

        // Detect course's faculty automatically:
        // 1) Most frequent faculty among currently enrolled students
        // 2) Fallback: match course doctor's department to an academic faculty
        Guid? detectedFacultyId = null;
        string? detectedFacultyName = null;

        if (enrolledIds.Count > 0)
        {
            var topFac = await _db.StudentProfiles
                .AsNoTracking()
                .Where(sp => enrolledIds.Contains(sp.UserId) && sp.FacultyId != null)
                .GroupBy(sp => new { sp.FacultyId, sp.FacultyName })
                .OrderByDescending(g => g.Count())
                .Select(g => g.Key)
                .FirstOrDefaultAsync();
            if (topFac?.FacultyId is not null)
            {
                detectedFacultyId = topFac.FacultyId;
                detectedFacultyName = topFac.FacultyName;
            }
        }

        if (detectedFacultyId is null)
        {
            var docDept = await _db.DoctorProfiles
                .AsNoTracking()
                .Where(dp => dp.UserId == course.DoctorId)
                .Select(dp => dp.Department)
                .FirstOrDefaultAsync();

            if (!string.IsNullOrWhiteSpace(docDept))
            {
                var docDeptLower = docDept.Trim().ToLower();
                var matchedFac = await _db.AcademicDepartments
                    .AsNoTracking()
                    .Include(d => d.AcademicYear)
                        .ThenInclude(y => y.Faculty)
                    .Where(d => d.Name.ToLower() == docDeptLower || (d.Code != null && d.Code.ToLower() == docDeptLower))
                    .Select(d => d.AcademicYear.Faculty)
                    .FirstOrDefaultAsync();

                matchedFac ??= await _db.Faculties
                    .AsNoTracking()
                    .FirstOrDefaultAsync(f =>
                        f.Name.ToLower().Contains(docDeptLower) ||
                        f.Code.ToLower() == docDeptLower);

                if (matchedFac is not null)
                {
                    detectedFacultyId = matchedFac.Id;
                    detectedFacultyName = matchedFac.Name;
                }
            }
        }

        var effectiveFacultyId = (facultyId.HasValue && facultyId.Value != Guid.Empty)
            ? facultyId
            : (useDefaultFaculty ? detectedFacultyId : null);

        var query = _db.Users
            .AsNoTracking()
            .Include(u => u.StudentProfile)
            .Where(u => u.Role == UserRole.Student && u.IsActive && !enrolledIds.Contains(u.Id));

        if (effectiveFacultyId.HasValue && effectiveFacultyId.Value != Guid.Empty)
        {
            var fac = await _db.Faculties.AsNoTracking().FirstOrDefaultAsync(f => f.Id == effectiveFacultyId.Value);
            var facNameLower = fac?.Name.ToLower();
            var targetFacId = effectiveFacultyId.Value;

            query = query.Where(u => u.StudentProfile != null && (
                u.StudentProfile.FacultyId == targetFacId ||
                (facNameLower != null && u.StudentProfile.FacultyName != null && u.StudentProfile.FacultyName.ToLower() == facNameLower)));
        }

        if (!string.IsNullOrWhiteSpace(department))
        {
            var deptLower = department.Trim().ToLower();
            query = query.Where(u => u.StudentProfile != null && u.StudentProfile.Department.ToLower() == deptLower);
        }

        if (year.HasValue && year.Value > 0)
        {
            query = query.Where(u => u.StudentProfile != null && u.StudentProfile.Year == year.Value);
        }

        if (!string.IsNullOrWhiteSpace(groupName))
        {
            var grpLower = groupName.Trim().ToLower();
            query = query.Where(u => u.StudentProfile != null && u.StudentProfile.SectionGroup != null && u.StudentProfile.SectionGroup.ToLower() == grpLower);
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
        var items = await query
            .OrderBy(u => u.FullName)
            .Take(250)
            .Select(u => new
            {
                id = u.Id,
                fullName = u.FullName,
                email = u.Email,
                studentId = u.StudentProfile != null ? u.StudentProfile.StudentId : "N/A",
                facultyId = u.StudentProfile != null ? u.StudentProfile.FacultyId : null,
                facultyName = u.StudentProfile != null ? u.StudentProfile.FacultyName : null,
                department = u.StudentProfile != null ? u.StudentProfile.Department : null,
                year = u.StudentProfile != null ? u.StudentProfile.Year : (int?)null,
                sectionGroup = u.StudentProfile != null ? u.StudentProfile.SectionGroup : null
            })
            .ToListAsync();

        return Ok(new
        {
            success = true,
            data = new
            {
                items,
                total,
                detectedFacultyId,
                detectedFacultyName
            }
        });
    }

    /// <summary>POST /courses/{id}/students/enroll-existing — Enroll one or multiple existing college students into this course.</summary>
    [AuthorizeRoles("Doctor", "Admin")]
    [HttpPost("{id}/students/enroll-existing")]
    public async Task<IActionResult> EnrollExistingStudents(Guid id, [FromBody] EnrollExistingStudentsRequest req)
    {
        var course = await GetAuthorizedCourseAsync(id, requirePrimaryDoctorOrAdmin: true);
        var distinctIds = (req.StudentIds ?? []).Where(x => x != Guid.Empty).Distinct().ToList();
        if (distinctIds.Count == 0)
            throw new AppException("VALIDATION_ERROR", "Please select at least one student to enroll.");
        if (distinctIds.Count > 500)
            throw new AppException("VALIDATION_ERROR", "You can enroll at most 500 students per request.");

        var validStudentIds = await _db.Users
            .AsNoTracking()
            .Where(u => distinctIds.Contains(u.Id) && u.Role == UserRole.Student && u.IsActive)
            .Select(u => u.Id)
            .ToListAsync();

        var alreadyEnrolledIds = (await _db.Enrollments
            .AsNoTracking()
            .Where(e => e.CourseId == id && validStudentIds.Contains(e.StudentId))
            .Select(e => e.StudentId)
            .ToListAsync())
            .ToHashSet();

        var toEnroll = validStudentIds.Where(sid => !alreadyEnrolledIds.Contains(sid)).ToList();
        var nowUtc = DateTime.UtcNow;

        foreach (var sid in toEnroll)
        {
            _db.Enrollments.Add(new Enrollment
            {
                Id = Guid.NewGuid(),
                CourseId = course.Id,
                StudentId = sid,
                EnrolledAt = nowUtc
            });
        }

        if (toEnroll.Count > 0)
        {
            await _db.SaveChangesAsync();
            foreach (var sid in toEnroll)
            {
                await _announcementCache.InvalidateStudentCohortAsync(sid);
            }
            await _audit.LogAsync(
                HttpContext.GetCurrentUserId(),
                AuditAction.StudentEnrolled,
                $"Course:{course.Code}|EnrolledFromDirectory:{toEnroll.Count}");
        }

        return Ok(new
        {
            success = true,
            data = new
            {
                enrolledCount = toEnroll.Count,
                alreadyEnrolledCount = alreadyEnrolledIds.Count,
                skippedCount = distinctIds.Count - validStudentIds.Count
            }
        });
    }

    /// <summary>POST /courses/{id}/students/enroll-manual — Manually add/link & enroll a single student.</summary>
    [AuthorizeRoles("Doctor", "Admin")]
    [HttpPost("{id}/students/enroll-manual")]
    public async Task<IActionResult> EnrollSingleStudent(Guid id, [FromBody] ManualEnrollStudentRequest req)
    {
        var course = await GetAuthorizedCourseAsync(id);
        var result = await ProcessStudentImportRowsAsync(
            course,
            [new StudentImportRowDTO(req.FullName, req.StudentId, req.Email, req.Department, req.Year)]);

        if (result.Errors.Count > 0)
            throw new AppException("VALIDATION_ERROR", result.Errors[0].Message);

        return Ok(new { success = true, data = result });
    }

    /// <summary>DELETE /courses/{id}/students/{studentId} — Unenroll a student from this course.</summary>
    [AuthorizeRoles("Doctor", "Admin")]
    [HttpDelete("{id}/students/{studentId}")]
    public async Task<IActionResult> RemoveStudentFromCourse(Guid id, Guid studentId)
    {
        await GetAuthorizedCourseAsync(id);
        var enrollment = await _db.Enrollments
            .FirstOrDefaultAsync(e => e.CourseId == id && e.StudentId == studentId);

        if (enrollment is not null)
        {
            _db.Enrollments.Remove(enrollment);
            await _db.SaveChangesAsync();
            await _announcementCache.InvalidateStudentCohortAsync(studentId);
            await _audit.LogAsync(HttpContext.GetCurrentUserId(), AuditAction.StudentUnenrolled, $"{id}|{studentId}");
        }

        return Ok(new { success = true, message = "Student removed from course." });
    }

    private async Task<ImportStudentsResultDTO> ProcessStudentImportRowsAsync(
        Course course,
        List<StudentImportRowDTO> rows)
    {
        int created = 0, linked = 0, enrolled = 0, alreadyEnrolled = 0, failed = 0;
        var imported = new List<ImportedStudentItemDTO>();
        var errors = new List<ImportRowErrorDTO>();
        var temporaryCredentials = new List<TemporaryCredentialDTO>();
        var invalidatedUserIds = new HashSet<Guid>();

        // Pre-fetch all matching users, student profiles, and course enrollments in 3 bulk queries
        // instead of executing 3+ SQL queries & SaveChanges per row (eliminates N+1 import bottleneck).
        var batchEmails = rows
            .Select(r => (r.Email ?? "").Trim().ToLowerInvariant())
            .Where(e => !string.IsNullOrWhiteSpace(e))
            .Distinct()
            .ToList();
        var batchStudentIds = rows
            .Select(r => (r.StudentId ?? "").Trim())
            .Where(s => !string.IsNullOrWhiteSpace(s))
            .Distinct()
            .ToList();

        var existingUsers = batchEmails.Count == 0
            ? new List<User>()
            : await _db.Users
                .Include(u => u.StudentProfile)
                .Where(u => batchEmails.Contains(u.Email.ToLower()))
                .ToListAsync();
        var usersByEmail = existingUsers.ToDictionary(u => u.Email.ToLowerInvariant(), u => u);

        var existingProfiles = batchStudentIds.Count == 0
            ? new List<StudentProfile>()
            : await _db.StudentProfiles
                .Include(sp => sp.User)
                .Where(sp => batchStudentIds.Contains(sp.StudentId))
                .ToListAsync();
        var profilesByStudentId = existingProfiles.ToDictionary(sp => sp.StudentId, sp => sp);

        var enrolledStudentIds = (await _db.Enrollments
            .AsNoTracking()
            .Where(e => e.CourseId == course.Id)
            .Select(e => e.StudentId)
            .ToListAsync())
            .ToHashSet();

        const int flushChunkSize = 50;
        var pendingWrites = 0;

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
            {
                fullName = email.Split('@')[0];
            }
            if (fullName.Length > 200)
            {
                failed++;
                errors.Add(new ImportRowErrorDTO(rowNum, email, studentId, "Full name must be 200 characters or fewer."));
                continue;
            }

            // O(1) dictionary lookups against pre-loaded batch
            usersByEmail.TryGetValue(email, out var userByEmail);
            profilesByStudentId.TryGetValue(studentId, out var profileById);

            if (userByEmail != null && profileById != null && userByEmail.Id != profileById.UserId)
            {
                failed++;
                errors.Add(new ImportRowErrorDTO(rowNum, email, studentId,
                    $"Conflict: Student ID '{studentId}' is already bound to {profileById.User.Email}."));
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

                if (targetUser.StudentProfile == null)
                {
                    targetUser.StudentProfile = new StudentProfile
                    {
                        Id = Guid.NewGuid(),
                        UserId = targetUser.Id,
                        StudentId = studentId,
                        Department = r.Department ?? "General",
                        Year = r.Year ?? 1,
                        SectionGroup = string.IsNullOrWhiteSpace(r.SectionGroup) ? null : r.SectionGroup.Trim(),
                        User = targetUser
                    };
                    _db.StudentProfiles.Add(targetUser.StudentProfile);
                    profilesByStudentId[studentId] = targetUser.StudentProfile;
                }
                else
                {
                    targetUser.StudentProfile.StudentId = studentId;
                    if (!string.IsNullOrWhiteSpace(r.Department))
                        targetUser.StudentProfile.Department = r.Department;
                    if (r.Year.HasValue)
                        targetUser.StudentProfile.Year = r.Year.Value;
                    if (!string.IsNullOrWhiteSpace(r.SectionGroup))
                        targetUser.StudentProfile.SectionGroup = r.SectionGroup.Trim();
                    profilesByStudentId[studentId] = targetUser.StudentProfile;
                }

                if (!string.IsNullOrWhiteSpace(fullName))
                    targetUser.FullName = fullName;
                targetUser.UpdatedAt = DateTime.UtcNow;

                linked++;
                action = "LinkedAndEnrolled";
            }
            else if (profileById != null)
            {
                targetUser = profileById.User;
                linked++;
                action = "LinkedAndEnrolled";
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
                var profile = new StudentProfile
                {
                    Id = Guid.NewGuid(),
                    UserId = targetUser.Id,
                    StudentId = studentId,
                    Department = r.Department ?? "General",
                    Year = r.Year ?? 1,
                    SectionGroup = string.IsNullOrWhiteSpace(r.SectionGroup) ? null : r.SectionGroup.Trim(),
                    User = targetUser
                };
                targetUser.StudentProfile = profile;
                _db.Users.Add(targetUser);
                _db.StudentProfiles.Add(profile);
                usersByEmail[email] = targetUser;
                profilesByStudentId[studentId] = profile;
                created++;
                action = "CreatedAndEnrolled";
            }

            // Ensure enrollment in this course
            if (enrolledStudentIds.Add(targetUser.Id))
            {
                _db.Enrollments.Add(new Enrollment
                {
                    Id = Guid.NewGuid(),
                    CourseId = course.Id,
                    StudentId = targetUser.Id,
                    EnrolledAt = DateTime.UtcNow
                });
                enrolled++;
            }
            else
            {
                alreadyEnrolled++;
                if (action == "LinkedAndEnrolled") action = "AlreadyEnrolled";
            }

            invalidatedUserIds.Add(targetUser.Id);
            pendingWrites++;

            if (pendingWrites >= flushChunkSize)
            {
                await _db.SaveChangesAsync();
                pendingWrites = 0;
            }

            imported.Add(new ImportedStudentItemDTO(
                targetUser.Id,
                targetUser.FullName,
                studentId,
                targetUser.Email,
                action));
        }

        if (pendingWrites > 0)
        {
            await _db.SaveChangesAsync();
        }

        foreach (var uid in invalidatedUserIds)
        {
            await _announcementCache.InvalidateStudentCohortAsync(uid);
        }

        await _audit.LogAsync(HttpContext.GetCurrentUserId(), AuditAction.StudentEnrolled,
            $"BulkImport|{course.Id}|Created:{created}|Linked:{linked}|Enrolled:{enrolled}");

        return new ImportStudentsResultDTO(
            rows.Count, created, linked, enrolled, alreadyEnrolled, failed,
            temporaryCredentials, imported, errors);
    }

    // ─── COURSE FOLDERS & MATERIALS (DOCTOR / ADMIN) ───────────────────────────

    private static bool IsLabOrSectionType(string? folderType) =>
        string.Equals(folderType?.Trim(), "Lab", StringComparison.OrdinalIgnoreCase)
        || string.Equals(folderType?.Trim(), "Section", StringComparison.OrdinalIgnoreCase);

    private static bool CanManageFolder(string role, Guid userId, string? folderType, Guid? createdByUserId)
    {
        if (role == "Admin") return true;
        var isLabOrSection = IsLabOrSectionType(folderType);
        if (role == "Doctor")
            return !isLabOrSection; // Doctors manage Lectures, Resources, Custom (Labs/Sections are for TAs)
        if (role == "TeachingAssistant")
            return isLabOrSection && (!createdByUserId.HasValue || createdByUserId.Value == Guid.Empty || createdByUserId.Value == userId);
        return false;
    }

    private void EnsureCanManageFolder(string? folderType, Guid? createdByUserId = null)
    {
        var role = User.FindFirstValue(ClaimTypes.Role) ?? "";
        var userId = HttpContext.GetCurrentUserId();
        if (CanManageFolder(role, userId, folderType, createdByUserId)) return;

        if (role == "Doctor")
            throw new AppException("FORBIDDEN", "Doctors can only manage Lecture and Resource folders. Labs and Sections are managed by Teaching Assistants.");
        if (role == "TeachingAssistant")
            throw new AppException("FORBIDDEN", "Teaching Assistants can only manage their own Lab and Section folders.");

        throw new AppException("FORBIDDEN", "You do not have permission to manage this folder.");
    }

    /// <summary>GET /courses/{id}/folders — List folders and materials for a course.</summary>
    [HttpGet("{id}/folders")]
    public async Task<IActionResult> GetFolders(Guid id)
    {
        await GetAuthorizedCourseAsync(id, allowStudentIfEnrolled: true);
        var userId = HttpContext.GetCurrentUserId();
        var role = User.FindFirstValue(ClaimTypes.Role) ?? "";
        var isStudent = role == "Student";

        var folders = await _db.CourseFolders
            .Include(f => f.Materials)
            .Where(f => f.CourseId == id && (!isStudent || f.IsVisibleToStudents))
            .OrderBy(f => f.SortOrder)
            .ThenBy(f => f.CreatedAt)
            .AsNoTracking()
            .ToListAsync();

        var result = folders.Select(f => new CourseFolderDTO(
            f.Id,
            f.CourseId,
            f.ParentFolderId,
            f.Name,
            f.FolderType,
            f.Description,
            f.SortOrder,
            f.IsVisibleToStudents,
            f.CreatedAt,
            f.Materials
                .Where(m => !isStudent || m.IsVisibleToStudents)
                .OrderByDescending(m => m.CreatedAt)
                .Select(MapMaterialToDto)
                .ToList(),
            f.CreatedByUserId,
            CanManageFolder(role, userId, f.FolderType, f.CreatedByUserId)
        )).ToList();

        return Ok(new { success = true, data = result });
    }

    /// <summary>POST /courses/{id}/folders — Doctor creates Lecture/Resource folders; TA creates Lab/Section folders; Admin creates any.</summary>
    [AuthorizeRoles("Doctor", "TeachingAssistant", "Admin")]
    [HttpPost("{id}/folders")]
    public async Task<IActionResult> CreateFolder(Guid id, [FromBody] CreateFolderRequest req)
    {
        await GetAuthorizedCourseAsync(id);
        if (string.IsNullOrWhiteSpace(req.Name))
            throw new AppException("VALIDATION_ERROR", "Folder name is required.");

        var role = User.FindFirstValue(ClaimTypes.Role) ?? "";
        var defaultType = role == "TeachingAssistant" ? "Lab" : "Lecture";
        var normalizedType = string.IsNullOrWhiteSpace(req.FolderType) ? defaultType : req.FolderType.Trim();
        EnsureCanManageFolder(normalizedType);

        var creatorId = HttpContext.GetCurrentUserId();
        var folder = new CourseFolder
        {
            Id = Guid.NewGuid(),
            CourseId = id,
            ParentFolderId = req.ParentFolderId,
            Name = req.Name.Trim(),
            FolderType = normalizedType,
            Description = req.Description?.Trim(),
            SortOrder = req.SortOrder,
            IsVisibleToStudents = req.IsVisibleToStudents,
            CreatedByUserId = creatorId,
            CreatedAt = DateTime.UtcNow,
            UpdatedAt = DateTime.UtcNow
        };

        _db.CourseFolders.Add(folder);
        await _db.SaveChangesAsync();

        var dto = new CourseFolderDTO(
            folder.Id, folder.CourseId, folder.ParentFolderId, folder.Name,
            folder.FolderType, folder.Description, folder.SortOrder,
            folder.IsVisibleToStudents, folder.CreatedAt, [], folder.CreatedByUserId, true);

        return Created($"/courses/{id}/folders/{folder.Id}", new { success = true, data = dto });
    }

    /// <summary>PATCH /courses/{id}/folders/{folderId} — Rename, reorder, or toggle student visibility.</summary>
    [AuthorizeRoles("Doctor", "TeachingAssistant", "Admin")]
    [HttpPatch("{id}/folders/{folderId}")]
    public async Task<IActionResult> UpdateFolder(Guid id, Guid folderId, [FromBody] UpdateFolderRequest req)
    {
        await GetAuthorizedCourseAsync(id);
        var folder = await _db.CourseFolders
            .Include(f => f.Materials)
            .FirstOrDefaultAsync(f => f.Id == folderId && f.CourseId == id)
            ?? throw new AppException("NOT_FOUND", "Folder not found.");

        EnsureCanManageFolder(folder.FolderType, folder.CreatedByUserId);
        if (!string.IsNullOrWhiteSpace(req.FolderType))
            EnsureCanManageFolder(req.FolderType.Trim(), folder.CreatedByUserId);

        if (!string.IsNullOrWhiteSpace(req.Name)) folder.Name = req.Name.Trim();
        if (!string.IsNullOrWhiteSpace(req.FolderType)) folder.FolderType = req.FolderType.Trim();
        if (req.Description is not null) folder.Description = req.Description.Trim();
        if (req.SortOrder.HasValue) folder.SortOrder = req.SortOrder.Value;
        if (req.IsVisibleToStudents.HasValue) folder.IsVisibleToStudents = req.IsVisibleToStudents.Value;
        folder.UpdatedAt = DateTime.UtcNow;

        await _db.SaveChangesAsync();

        var dto = new CourseFolderDTO(
            folder.Id, folder.CourseId, folder.ParentFolderId, folder.Name,
            folder.FolderType, folder.Description, folder.SortOrder,
            folder.IsVisibleToStudents, folder.CreatedAt,
            folder.Materials.Select(MapMaterialToDto).ToList(),
            folder.CreatedByUserId, true);

        return Ok(new { success = true, data = dto });
    }

    /// <summary>DELETE /courses/{id}/folders/{folderId} — Delete folder and its materials.</summary>
    [AuthorizeRoles("Doctor", "TeachingAssistant", "Admin")]
    [HttpDelete("{id}/folders/{folderId}")]
    public async Task<IActionResult> DeleteFolder(Guid id, Guid folderId)
    {
        await GetAuthorizedCourseAsync(id);
        var folder = await _db.CourseFolders
            .Include(f => f.Materials)
            .FirstOrDefaultAsync(f => f.Id == folderId && f.CourseId == id)
            ?? throw new AppException("NOT_FOUND", "Folder not found.");

        EnsureCanManageFolder(folder.FolderType, folder.CreatedByUserId);

        _db.CourseFolders.Remove(folder);
        await _db.SaveChangesAsync();
        foreach (var material in folder.Materials)
            DeleteStoredMaterialFile(material);

        return Ok(new { success = true, message = "Folder deleted." });
    }

    /// <summary>GET /courses/{id}/materials/{materialId}/download — time-limited private material download.</summary>
    [AllowAnonymous]
    [HttpGet("{id:guid}/materials/{materialId:guid}/download")]
    public async Task<IActionResult> DownloadMaterial(Guid id, Guid materialId, [FromQuery] long expires, [FromQuery] string? signature)
    {
        var now = DateTimeOffset.UtcNow.ToUnixTimeSeconds();
        if (expires < now || expires > now + 16 * 60 || !IsValidDownloadSignature(id, materialId, expires, signature))
            return NotFound();

        var material = await _db.CourseMaterials.AsNoTracking()
            .Include(m => m.Folder)
            .FirstOrDefaultAsync(m => m.Id == materialId && m.CourseId == id);
        if (material is null || string.IsNullOrWhiteSpace(material.FileUrl)) return NotFound();

        if (!material.IsVisibleToStudents || !material.Folder.IsVisibleToStudents)
            return NotFound();

        if (User.Identity?.IsAuthenticated == true && User.FindFirstValue(ClaimTypes.Role) == "Student")
        {
            try { await GetAuthorizedCourseAsync(id, allowStudentIfEnrolled: true); }
            catch (AppException) { return NotFound(); }
        }

        var storedName = Uri.UnescapeDataString(material.FileUrl.Split('/').Last());
        storedName = Path.GetFileName(storedName);
        if (string.IsNullOrWhiteSpace(storedName) || storedName is "." or "..") return NotFound();

        var privatePath = Path.Combine(_env.ContentRootPath, "private-uploads", "courses", id.ToString("N"), storedName);
        var legacyPath = Path.Combine(_env.ContentRootPath, "wwwroot", "uploads", "courses", id.ToString(), storedName);
        var path = System.IO.File.Exists(privatePath) ? privatePath : legacyPath;
        if (!System.IO.File.Exists(path)) return NotFound();

        if (_objectStorage?.IsCloudStorage == true)
        {
            var cloudStoredName = Path.GetFileName(Uri.UnescapeDataString(material.FileUrl.Split('/').Last()));
            if (!string.IsNullOrWhiteSpace(cloudStoredName) && cloudStoredName is not "." and not "..")
            {
                var objectKey = $"courses/{material.CourseId:N}/{cloudStoredName}";
                var presigned = _objectStorage.CreatePresignedDownloadUrl(objectKey, material.FileName);
                if (!string.IsNullOrWhiteSpace(presigned))
                {
                    Response.Headers.CacheControl = "private, no-store";
                    return Redirect(presigned);
                }
            }
        }

        Response.Headers.CacheControl = "private, no-store";
        Response.Headers["X-Content-Type-Options"] = "nosniff";
        Response.Headers["Content-Security-Policy"] = "sandbox; default-src 'none'";
        Response.Headers["Referrer-Policy"] = "no-referrer";
        Response.Headers["Content-Disposition"] = "attachment";
        var stream = new FileStream(path, FileMode.Open, FileAccess.Read, FileShare.Read, 81920, useAsync: true);
        return File(stream, "application/octet-stream", Path.GetFileName(material.FileName ?? "course-material"), enableRangeProcessing: true);
    }

    /// <summary>POST /courses/{id}/folders/{folderId}/materials — Upload file or external link into a folder.</summary>
    [AuthorizeRoles("Doctor", "TeachingAssistant", "Admin")]
    [HttpPost("{id}/folders/{folderId}/materials")]
    [RequestSizeLimit(100 * 1024 * 1024)]
    public async Task<IActionResult> UploadMaterial(
        Guid id,
        Guid folderId,
        [FromForm] string? title,
        [FromForm] string? description,
        [FromForm] string? externalUrl,
        [FromForm] bool isVisibleToStudents = true,
        IFormFile? file = null)
    {
        await GetAuthorizedCourseAsync(id);
        var folder = await _db.CourseFolders
            .FirstOrDefaultAsync(f => f.Id == folderId && f.CourseId == id)
            ?? throw new AppException("NOT_FOUND", "Folder not found.");

        EnsureCanManageFolder(folder.FolderType, folder.CreatedByUserId);

        if (file == null && string.IsNullOrWhiteSpace(externalUrl))
            throw new AppException("VALIDATION_ERROR", "Please attach a file or provide a link URL.");

        string? storedFileName = null;
        string? fileUrl = null;
        string? contentType = null;
        long fileSize = 0;

        if (file != null)
        {
            if (!UploadValidation.IsWithinLimit(file.Length, 100 * 1024 * 1024))
                throw new AppException("VALIDATION_ERROR", "Course material files must be non-empty and no larger than 100 MB.");

            var safeName = Path.GetFileName(file.FileName);
            var uniqueName = $"{Guid.NewGuid():N}{Path.GetExtension(safeName)}";
            if (_objectStorage?.IsCloudStorage == true)
            {
                var objectKey = $"courses/{id:N}/{uniqueName}";
                await using var inputStream = file.OpenReadStream();
                await _objectStorage.UploadAsync(objectKey, inputStream, file.ContentType ?? "application/octet-stream", HttpContext.RequestAborted);
            }
            else
            {
                var targetDir = Path.Combine(_env.ContentRootPath, "private-uploads", "courses", id.ToString("N"));
                Directory.CreateDirectory(targetDir);
                var fullPath = Path.Combine(targetDir, uniqueName);
                try
                {
                    await using (var stream = new FileStream(fullPath, FileMode.CreateNew, FileAccess.Write, FileShare.None, 81920, useAsync: true))
                        await file.CopyToAsync(stream, HttpContext.RequestAborted);
                }
                catch
                {
                    if (System.IO.File.Exists(fullPath)) System.IO.File.Delete(fullPath);
                    throw;
                }
            }

            storedFileName = safeName;
            fileUrl = uniqueName;
            contentType = file.ContentType;
            fileSize = file.Length;
        }

        var materialTitle = !string.IsNullOrWhiteSpace(title)
            ? title.Trim()
            : (storedFileName ?? "Resource Link");

        var material = new CourseMaterial
        {
            Id = Guid.NewGuid(),
            FolderId = folder.Id,
            CourseId = id,
            Title = materialTitle,
            Description = description?.Trim(),
            FileName = storedFileName,
            FileUrl = fileUrl,
            ContentType = contentType,
            FileSizeBytes = fileSize,
            ExternalUrl = string.IsNullOrWhiteSpace(externalUrl) ? null : externalUrl.Trim(),
            IsVisibleToStudents = isVisibleToStudents,
            UploadedByUserId = HttpContext.GetCurrentUserId(),
            CreatedAt = DateTime.UtcNow
        };

        _db.CourseMaterials.Add(material);
        try
        {
            await _db.SaveChangesAsync();
        }
        catch
        {
            if (fileUrl is not null)
            {
                var fullPath = Path.Combine(_env.ContentRootPath, "private-uploads", "courses", id.ToString("N"), fileUrl);
                if (System.IO.File.Exists(fullPath)) System.IO.File.Delete(fullPath);
            }
            throw;
        }

        var dto = MapMaterialToDto(material);

        return Created($"/courses/{id}/folders/{folderId}/materials/{material.Id}", new { success = true, data = dto });
    }

    /// <summary>PATCH /courses/{id}/materials/{materialId} — Toggle visibility or update title/description.</summary>
    [AuthorizeRoles("Doctor", "TeachingAssistant", "Admin")]
    [HttpPatch("{id}/materials/{materialId}")]
    public async Task<IActionResult> UpdateMaterial(Guid id, Guid materialId, [FromBody] UpdateMaterialRequest req)
    {
        await GetAuthorizedCourseAsync(id);
        var material = await _db.CourseMaterials
            .Include(m => m.Folder)
            .FirstOrDefaultAsync(m => m.Id == materialId && m.CourseId == id)
            ?? throw new AppException("NOT_FOUND", "Material not found.");

        EnsureCanManageFolder(material.Folder?.FolderType, material.Folder?.CreatedByUserId);

        if (!string.IsNullOrWhiteSpace(req.Title)) material.Title = req.Title.Trim();
        if (req.Description is not null) material.Description = req.Description.Trim();
        if (req.IsVisibleToStudents.HasValue) material.IsVisibleToStudents = req.IsVisibleToStudents.Value;
        if (req.ExternalUrl is not null) material.ExternalUrl = string.IsNullOrWhiteSpace(req.ExternalUrl) ? null : req.ExternalUrl.Trim();

        await _db.SaveChangesAsync();

        var dto = MapMaterialToDto(material);

        return Ok(new { success = true, data = dto });
    }

    /// <summary>DELETE /courses/{id}/materials/{materialId} — Delete material.</summary>
    [AuthorizeRoles("Doctor", "TeachingAssistant", "Admin")]
    [HttpDelete("{id}/materials/{materialId}")]
    public async Task<IActionResult> DeleteMaterial(Guid id, Guid materialId)
    {
        await GetAuthorizedCourseAsync(id);
        var material = await _db.CourseMaterials
            .Include(m => m.Folder)
            .FirstOrDefaultAsync(m => m.Id == materialId && m.CourseId == id)
            ?? throw new AppException("NOT_FOUND", "Material not found.");

        EnsureCanManageFolder(material.Folder?.FolderType, material.Folder?.CreatedByUserId);

        _db.CourseMaterials.Remove(material);
        await _db.SaveChangesAsync();
        DeleteStoredMaterialFile(material);

        return Ok(new { success = true, message = "Material deleted." });
    }
}
