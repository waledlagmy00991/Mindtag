using System.Security.Claims;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Mindtag.API.Auth;
using Mindtag.API.Extensions;
using Mindtag.Infrastructure.Utils;
using Mindtag.Core.DTOs.Announcement;
using Mindtag.Core.Enums;
using Mindtag.Core.Exceptions;
using Mindtag.Core.Interfaces;

namespace Mindtag.API.Controllers;

[Authorize]
[ApiController]
[Route("announcements")]
public sealed class AnnouncementsController : ControllerBase
{
    private const long MaxImageBytes = 10 * 1024 * 1024; // 10 MB
    private readonly IAnnouncementService _announcementService;
    private readonly IWebHostEnvironment _env;
    private readonly Mindtag.Infrastructure.Data.AppDbContext _db;

    public AnnouncementsController(
        IAnnouncementService announcementService,
        IWebHostEnvironment env,
        Mindtag.Infrastructure.Data.AppDbContext db)
    {
        _announcementService = announcementService;
        _env = env;
        _db = db;
    }

    /// <summary>POST /announcements/audience-preview — Returns real DB departments, years, groups & matching student count.</summary>
    [AuthorizeRoles("Doctor", "TeachingAssistant", "Admin")]
    [HttpPost("audience-preview")]
    public async Task<IActionResult> PreviewAudience([FromBody] AudiencePreviewRequest req)
    {
        if (req.CourseIds?.Count > 100)
            throw new AppException("VALIDATION_ERROR", "An audience preview may target at most 100 courses.");
        if (req.TargetYear is < 0 or > 20)
            throw new AppException("VALIDATION_ERROR", "Target year must be between 1 and 20.");
        var userId = HttpContext.GetCurrentUserId();
        var role = GetCurrentRole();
        var isGlobal = req.IsGlobal && role == UserRole.Admin;
        var courseIds = (req.CourseIds ?? new List<Guid>()).Where(id => id != Guid.Empty).Distinct().ToList();

        if (!isGlobal && role != UserRole.Admin && courseIds.Count > 0)
        {
            var owned = await _db.Courses.Where(c => c.IsActive && c.DoctorId == userId).Select(c => c.Id).ToListAsync();
            var staff = await _db.CourseStaff.Where(cs => cs.UserId == userId).Select(cs => cs.CourseId).ToListAsync();
            var allowed = owned.Concat(staff).ToHashSet();
            courseIds = courseIds.Where(allowed.Contains).ToList();
        }

        IQueryable<Core.Entities.User> baseQuery = _db.Users
            .AsNoTracking()
            .Include(u => u.StudentProfile)
            .Where(u => u.IsActive && u.Role == UserRole.Student && u.StudentProfile != null);

        if (!isGlobal)
        {
            if (courseIds.Count == 0)
            {
                return Ok(new
                {
                    success = true,
                    data = new AudienceOptionsDTO(Array.Empty<string>(), Array.Empty<int>(), Array.Empty<string>(), 0, Array.Empty<string>())
                });
            }

            var enrolledIds = await _db.Enrollments
                .Where(e => courseIds.Contains(e.CourseId))
                .Select(e => e.StudentId)
                .Distinct()
                .ToListAsync();
            baseQuery = baseQuery.Where(u => enrolledIds.Contains(u.Id));
        }

        var profileQuery = baseQuery.Select(u => u.StudentProfile!);

        var facultyList = (await profileQuery
            .Where(p => p.FacultyName != null && p.FacultyName != "")
            .Select(p => p.FacultyName!)
            .Distinct()
            .ToListAsync())
            .Select(f => f.Trim())
            .Where(f => !string.IsNullOrWhiteSpace(f));

        var deptList = (await profileQuery
            .Where(p => p.Department != null && p.Department != "")
            .Select(p => p.Department!)
            .Distinct()
            .ToListAsync())
            .Select(d => d.Trim())
            .Where(d => !string.IsNullOrWhiteSpace(d));

        var yearList = (await profileQuery
            .Where(p => p.Year > 0)
            .Select(p => p.Year)
            .Distinct()
            .ToListAsync())
            .AsEnumerable();

        var groupList = (await profileQuery
            .Where(p => p.SectionGroup != null && p.SectionGroup != "")
            .Select(p => p.SectionGroup!)
            .Distinct()
            .ToListAsync())
            .Select(g => g.Trim())
            .Where(g => !string.IsNullOrWhiteSpace(g));

        if (isGlobal)
        {
            facultyList = facultyList.Concat(await _db.Faculties.AsNoTracking().Select(f => f.Name).ToListAsync());
            yearList = yearList.Concat(await _db.AcademicYears.AsNoTracking().Select(y => y.YearNumber).ToListAsync());
            deptList = deptList.Concat(await _db.AcademicDepartments.AsNoTracking().Select(d => d.Name).ToListAsync());
            groupList = groupList.Concat(await _db.StudentGroups.AsNoTracking().Select(g => g.Name).ToListAsync());
        }

        var faculties = facultyList
            .Distinct(StringComparer.OrdinalIgnoreCase)
            .OrderBy(f => f)
            .ToList();

        var departments = deptList
            .Distinct(StringComparer.OrdinalIgnoreCase)
            .OrderBy(d => d)
            .ToList();

        var years = yearList
            .Distinct()
            .OrderBy(y => y)
            .ToList();

        var groups = groupList
            .Distinct(StringComparer.OrdinalIgnoreCase)
            .OrderBy(g => g)
            .ToList();

        var filteredQuery = profileQuery;
        if (!string.IsNullOrWhiteSpace(req.TargetFaculty))
        {
            var facNorm = req.TargetFaculty.Trim().ToLowerInvariant();
            filteredQuery = filteredQuery.Where(p => p.FacultyName != null && p.FacultyName.Trim().ToLower() == facNorm);
        }
        if (!string.IsNullOrWhiteSpace(req.TargetDepartment))
        {
            var deptNorm = req.TargetDepartment.Trim().ToLowerInvariant();
            filteredQuery = filteredQuery.Where(p => p.Department != null && p.Department.Trim().ToLower() == deptNorm);
        }
        if (req.TargetYear.HasValue && req.TargetYear.Value > 0)
        {
            var targetYr = req.TargetYear.Value;
            filteredQuery = filteredQuery.Where(p => p.Year == targetYr);
        }
        if (!string.IsNullOrWhiteSpace(req.TargetGroupLabel))
        {
            var grpNorm = req.TargetGroupLabel.Trim().ToLowerInvariant();
            filteredQuery = filteredQuery.Where(p => p.SectionGroup != null && p.SectionGroup.Trim().ToLower() == grpNorm);
        }

        var matchingCount = await filteredQuery.CountAsync();

        return Ok(new
        {
            success = true,
            data = new AudienceOptionsDTO(departments, years, groups, matchingCount, faculties)
        });
    }

    private UserRole GetCurrentRole()
    {
        var roleStr = User.FindFirstValue(ClaimTypes.Role) ?? nameof(UserRole.Student);
        return Enum.TryParse<UserRole>(roleStr, true, out var role) ? role : UserRole.Student;
    }

    private async Task EnsureUniversityStudentForAnnouncementsAsync(Guid userId, UserRole role)
    {
        if (role != UserRole.Student) return;
        var isUniversity = await _db.StudentProfiles.AsNoTracking().AnyAsync(sp => sp.UserId == userId)
            || await _db.Enrollments.AsNoTracking().AnyAsync(e => e.StudentId == userId);
        if (!isUniversity)
            throw new AppException("FORBIDDEN", "تنبيهات وإعلانات الجامعة متاحة فقط للطلاب المسجلين في الجامعة.");
    }

    /// <summary>GET /announcements/feed — High-scale cohort-isolated cursor feed with ETag & 304 Not Modified.</summary>
    [HttpGet("feed")]
    public async Task<IActionResult> GetFeed(
        [FromQuery] string? category = null,
        [FromQuery] Guid? courseId = null,
        [FromQuery] string? cursor = null,
        [FromQuery] int limit = 15)
    {
        limit = Math.Clamp(limit, 1, 40);
        var userId = HttpContext.GetCurrentUserId();
        var role = GetCurrentRole();
        await EnsureUniversityStudentForAnnouncementsAsync(userId, role);
        var ifNoneMatch = Request.Headers.IfNoneMatch.FirstOrDefault();

        var (feed, etag, notModified) = await _announcementService.GetFeedForUserAsync(
            userId, role, category, courseId, cursor, limit, ifNoneMatch);

        Response.Headers.ETag = etag;
        Response.Headers.CacheControl = "private, max-age=30, stale-while-revalidate=120";
        Response.Headers.Vary = "Authorization, If-None-Match";

        if (notModified)
            return StatusCode(StatusCodes.Status304NotModified);

        return Ok(new { success = true, data = feed });
    }

    /// <summary>GET /announcements/manage — Portal feed for Doctor / TA / Admin.</summary>
    [AuthorizeRoles("Doctor", "TeachingAssistant", "Admin")]
    [HttpGet("manage")]
    public async Task<IActionResult> GetManageable(
        [FromQuery] string? category = null,
        [FromQuery] Guid? courseId = null,
        [FromQuery] int page = 1,
        [FromQuery] int limit = 25)
    {
        page = Math.Clamp(page, 1, 10_000);
        limit = Math.Clamp(limit, 1, 100);
        var userId = HttpContext.GetCurrentUserId();
        var role = GetCurrentRole();
        var (items, total) = await _announcementService.GetManageableAsync(userId, role, category, courseId, page, limit);
        return Ok(new { success = true, data = new { items, total, page, limit } });
    }

    /// <summary>GET /announcements — Legacy offset feed (privacy-safe & role-checked).</summary>
    [HttpGet]
    public async Task<IActionResult> Get([FromQuery] Guid? courseId, [FromQuery] int page = 1, [FromQuery] int limit = 20)
    {
        var userId = HttpContext.GetCurrentUserId();
        var role = GetCurrentRole();
        if (role == UserRole.Student)
        {
            page = 1;
            limit = Math.Clamp(limit, 1, 40);
        }
        else
        {
            page = Math.Clamp(page, 1, 10_000);
            limit = Math.Clamp(limit, 1, 100);
        }
        if (role == UserRole.Student)
        {
            await EnsureUniversityStudentForAnnouncementsAsync(userId, role);
            var (feed, etag, _) = await _announcementService.GetFeedForUserAsync(userId, role, null, courseId, null, limit, null);
            Response.Headers.ETag = etag;
            return Ok(new { success = true, data = new { items = feed?.Items ?? [], total = feed?.Items.Count ?? 0, page = 1, limit } });
        }

        var (items, total) = await _announcementService.GetManageableAsync(userId, role, null, courseId, page, limit);
        return Ok(new { success = true, data = new { items, total, page, limit } });
    }

    /// <summary>GET /announcements/bookmarks/ids — Tiny cached Guid list for O(1) client merge.</summary>
    [AuthorizeRoles("Student")]
    [HttpGet("bookmarks/ids")]
    public async Task<IActionResult> GetBookmarkIds()
    {
        var studentId = HttpContext.GetCurrentUserId();
        var ifNoneMatch = Request.Headers.IfNoneMatch.FirstOrDefault();
        var (ids, etag, notModified) = await _announcementService.GetBookmarkIdsAsync(studentId, ifNoneMatch);

        Response.Headers.ETag = etag;
        Response.Headers.CacheControl = "private, max-age=15";
        if (notModified)
            return StatusCode(StatusCodes.Status304NotModified);

        return Ok(new { success = true, data = ids });
    }

    /// <summary>GET /announcements/bookmarks — Paginated saved posts for Student Profile -> Saved Posts.</summary>
    [AuthorizeRoles("Student")]
    [HttpGet("bookmarks")]
    public async Task<IActionResult> GetBookmarks([FromQuery] int page = 1, [FromQuery] int limit = 20)
    {
        page = Math.Clamp(page, 1, 10_000);
        limit = Math.Clamp(limit, 1, 50);
        var studentId = HttpContext.GetCurrentUserId();
        var (items, total) = await _announcementService.GetBookmarksAsync(studentId, page, limit);
        return Ok(new { success = true, data = new { items, total, page, limit } });
    }

    /// <summary>GET /announcements/{id} — Single post with strict fail-closed student visibility check.</summary>
    [HttpGet("{id:guid}")]
    public async Task<IActionResult> GetById(Guid id)
    {
        var userId = HttpContext.GetCurrentUserId();
        var role = GetCurrentRole();
        var ifNoneMatch = Request.Headers.IfNoneMatch.FirstOrDefault();

        var (post, etag, notModified) = await _announcementService.GetByIdForUserAsync(id, userId, role, ifNoneMatch);
        Response.Headers.ETag = etag;
        Response.Headers.CacheControl = "private, max-age=60";

        if (notModified)
            return StatusCode(StatusCodes.Status304NotModified);

        return Ok(new { success = true, data = post });
    }

    /// <summary>POST /announcements/media — Upload validated carousel images (magic-byte inspected).</summary>
    [AuthorizeRoles("Doctor", "TeachingAssistant", "Admin")]
    [HttpPost("media")]
    [RequestSizeLimit(50 * 1024 * 1024)]
    public async Task<IActionResult> UploadMedia([FromForm] List<IFormFile> files)
    {
        if (files == null || files.Count == 0)
            throw new AppException("VALIDATION_ERROR", "Please select at least one image.");
        if (files.Any(file => file.Length <= 0 || file.Length > MaxImageBytes))
            throw new AppException("VALIDATION_ERROR", "Each image must be non-empty and no larger than 10 MB.");
        if (!UploadValidation.IsWithinBatchLimit(files.Select(file => file.Length), 10, 20 * 1024 * 1024, MaxImageBytes))
            throw new AppException("VALIDATION_ERROR", "The combined image upload must not exceed 20 MB.");

        var monthFolder = DateTime.UtcNow.ToString("yyyy-MM");
        var targetDir = Path.Combine(_env.ContentRootPath, "wwwroot", "uploads", "announcements", monthFolder);
        Directory.CreateDirectory(targetDir);

        var uploaded = new List<UploadedMediaResultDTO>();
        var createdPaths = new List<string>();

        try
        {
            foreach (var file in files)
            {
                await using var input = file.OpenReadStream();
                var header = new byte[12];
                var headerLength = await input.ReadAsync(header.AsMemory(), HttpContext.RequestAborted);
                var detected = ImageSignaturePolicy.Detect(header.AsSpan(0, headerLength));
                if (detected is null || !detected.Value.ContentType.StartsWith("image/", StringComparison.Ordinal))
                    throw new AppException("VALIDATION_ERROR", $"File '{file.FileName}' is not a valid JPEG, PNG, or WebP image.");

                var (safeExt, mime) = detected.Value;
                var uniqueName = $"{Guid.NewGuid():N}{safeExt}";
                var fullPath = Path.Combine(targetDir, uniqueName);
                createdPaths.Add(fullPath);
                await using var output = new FileStream(fullPath, FileMode.CreateNew, FileAccess.Write, FileShare.None, 81920, useAsync: true);
                await output.WriteAsync(header.AsMemory(0, headerLength), HttpContext.RequestAborted);
                await input.CopyToAsync(output, HttpContext.RequestAborted);

                uploaded.Add(new UploadedMediaResultDTO(
                    Url: $"/uploads/announcements/{monthFolder}/{uniqueName}",
                    FileName: Path.GetFileName(file.FileName),
                    ContentType: mime,
                    FileSizeBytes: file.Length));
            }
        }
        catch
        {
            foreach (var path in createdPaths)
                if (System.IO.File.Exists(path)) System.IO.File.Delete(path);
            throw;
        }

        return Ok(new { success = true, data = uploaded });
    }

    /// <summary>POST /announcements — Create official post & enqueue async fan-out.</summary>
    [AuthorizeRoles("Doctor", "TeachingAssistant", "Admin")]
    [HttpPost]
    public async Task<IActionResult> Create([FromBody] CreateAnnouncementRequest request)
    {
        var authorId = HttpContext.GetCurrentUserId();
        var data = await _announcementService.CreateAndNotifyAsync(authorId, request);
        return Created($"/announcements/{data.Id}", new { success = true, data });
    }

    /// <summary>PATCH /announcements/{id} — Update post fields, targets, carousel media, or links.</summary>
    [AuthorizeRoles("Doctor", "TeachingAssistant", "Admin")]
    [HttpPatch("{id:guid}")]
    public async Task<IActionResult> Update(Guid id, [FromBody] UpdateAnnouncementRequest request)
    {
        var actorId = HttpContext.GetCurrentUserId();
        var data = await _announcementService.UpdateAsync(id, actorId, GetCurrentRole(), request);
        return Ok(new { success = true, data });
    }

    /// <summary>PATCH /announcements/{id}/pin — Toggle pin-to-top state.</summary>
    [AuthorizeRoles("Doctor", "TeachingAssistant", "Admin")]
    [HttpPatch("{id:guid}/pin")]
    public async Task<IActionResult> SetPin(Guid id, [FromBody] PinAnnouncementRequest request)
    {
        var actorId = HttpContext.GetCurrentUserId();
        var data = await _announcementService.SetPinnedAsync(id, actorId, GetCurrentRole(), request.IsPinned);
        return Ok(new { success = true, data });
    }

    /// <summary>PATCH /announcements/reorder — Update priority sort order & pin flags.</summary>
    [AuthorizeRoles("Doctor", "TeachingAssistant", "Admin")]
    [HttpPatch("reorder")]
    public async Task<IActionResult> Reorder([FromBody] ReorderAnnouncementsRequest request)
    {
        var actorId = HttpContext.GetCurrentUserId();
        await _announcementService.ReorderAsync(actorId, GetCurrentRole(), request);
        return Ok(new { success = true, message = "Order updated." });
    }

    /// <summary>DELETE /announcements/{id} — Delete an announcement.</summary>
    [AuthorizeRoles("Doctor", "TeachingAssistant", "Admin")]
    [HttpDelete("{id:guid}")]
    public async Task<IActionResult> Delete(Guid id)
    {
        var actorId = HttpContext.GetCurrentUserId();
        await _announcementService.DeleteAsync(id, actorId, GetCurrentRole());
        return Ok(new { success = true, message = "Announcement deleted." });
    }

    /// <summary>POST /announcements/{id}/bookmark — Save post to Student's Profile bookmarks.</summary>
    [AuthorizeRoles("Student")]
    [HttpPost("{id:guid}/bookmark")]
    public async Task<IActionResult> Bookmark(Guid id)
    {
        var studentId = HttpContext.GetCurrentUserId();
        await _announcementService.AddBookmarkAsync(studentId, id);
        return Ok(new { success = true, saved = true });
    }

    /// <summary>DELETE /announcements/{id}/bookmark — Remove post from Student's Profile bookmarks.</summary>
    [AuthorizeRoles("Student")]
    [HttpDelete("{id:guid}/bookmark")]
    public async Task<IActionResult> Unbookmark(Guid id)
    {
        var studentId = HttpContext.GetCurrentUserId();
        await _announcementService.RemoveBookmarkAsync(studentId, id);
        return Ok(new { success = true, saved = false });
    }

}
