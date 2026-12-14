using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Mindtag.API.Auth;
using Mindtag.API.Extensions;
using Mindtag.Core.DTOs.Course;
using Mindtag.Core.Entities;
using Mindtag.Core.Enums;
using Mindtag.Core.Exceptions;
using Mindtag.Infrastructure.Data;
using Mindtag.Infrastructure.Utils;
using Mindtag.Core.Settings;
using Microsoft.Extensions.Options;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;

namespace Mindtag.API.Controllers;

[Authorize]
[AuthorizeRoles("Student")]
[ApiController]
[Route("student")]
public sealed class StudentWorkspaceController : ControllerBase
{
    private readonly AppDbContext _db;
    private readonly IWebHostEnvironment _env;
    private readonly string _jwtAccessSecret;
    private readonly byte[] _downloadSigningKey;
    private static readonly JsonSerializerOptions _jsonOptions = new() { PropertyNamingPolicy = JsonNamingPolicy.CamelCase };

    public StudentWorkspaceController(AppDbContext db, IWebHostEnvironment env, IOptions<JwtSettings> jwtSettings)
    {
        _db = db;
        _env = env;
        _jwtAccessSecret = jwtSettings.Value.AccessSecret;
        _downloadSigningKey = HMACSHA256.HashData(
            Encoding.UTF8.GetBytes(_jwtAccessSecret),
            Encoding.UTF8.GetBytes("mindtag:student-note-download:v1"));
    }

    private async Task EnsureUniversityStudentAsync(Guid studentId)
    {
        var isUniversity = await _db.StudentProfiles.AsNoTracking().AnyAsync(sp => sp.UserId == studentId)
            || await _db.Enrollments.AsNoTracking().AnyAsync(e => e.StudentId == studentId);
        if (!isUniversity)
            throw new AppException("FORBIDDEN", "مواد الجامعة والملفات متاحة فقط للطلاب المسجلين من خلال الجامعة.");
    }

    /// <summary>GET /student/courses — All enrolled courses with folders count, materials count, and attendance stats.</summary>
    [HttpGet("courses")]
    public async Task<IActionResult> GetMyCourses()
    {
        var studentId = HttpContext.GetCurrentUserId();
        await EnsureUniversityStudentAsync(studentId);

        // Pure SQL projection avoids the 4-way Include Cartesian explosion while fetching only required fields & counts
        var projected = await _db.Enrollments
            .AsNoTracking()
            .Where(e => e.StudentId == studentId && e.Course.IsActive)
            .Select(e => new
            {
                e.Course.Id,
                e.Course.Code,
                e.Course.Name,
                e.Course.Description,
                e.Course.CreditHours,
                e.Course.AbsenceLimit,
                DoctorName = e.Course.Doctor != null ? e.Course.Doctor.FullName : "Doctor",
                DoctorTitle = e.Course.Doctor != null && e.Course.Doctor.DoctorProfile != null
                    ? e.Course.Doctor.DoctorProfile.Title
                    : null,
                FolderCount = e.Course.Folders.Count(f => f.IsVisibleToStudents),
                MaterialCount = e.Course.Folders
                    .Where(f => f.IsVisibleToStudents)
                    .SelectMany(f => f.Materials)
                    .Count(m => m.IsVisibleToStudents),
                TotalSessions = e.Course.Sessions.Count(s =>
                    s.Status == SessionStatus.Ended || s.AttendanceRecords.Any(a => a.StudentId == studentId)),
                AttendedSessions = e.Course.Sessions
                    .Where(s => s.Status == SessionStatus.Ended || s.AttendanceRecords.Any(a => a.StudentId == studentId))
                    .SelectMany(s => s.AttendanceRecords)
                    .Count(a => a.StudentId == studentId && (a.Status == AttendanceStatus.Present || a.Status == AttendanceStatus.Late)),
                Schedules = e.Course.Schedules
                    .Select(s => new ScheduleSlotDTO(s.Id, s.DayOfWeek, s.StartTime, s.EndTime, s.Room))
                    .ToList()
            })
            .ToListAsync();

        var noteCounts = await _db.StudentLectureNotes
            .AsNoTracking()
            .Where(n => n.StudentId == studentId)
            .GroupBy(n => n.CourseId)
            .Select(g => new { CourseId = g.Key, Count = g.Count() })
            .ToDictionaryAsync(x => x.CourseId, x => x.Count);

        var items = projected.Select(c =>
        {
            var missed = Math.Max(0, c.TotalSessions - c.AttendedSessions);
            var pct = c.TotalSessions == 0 ? 100.0 : Math.Round((double)c.AttendedSessions / c.TotalSessions * 100.0, 1);
            var risk = missed >= c.AbsenceLimit ? "Danger" : (missed >= c.AbsenceLimit - 2 ? "Warning" : "Safe");
            noteCounts.TryGetValue(c.Id, out var notesCount);

            return new StudentCourseOverviewDTO(
                c.Id, c.Code, c.Name, c.Description, c.CreditHours,
                c.DoctorName, c.DoctorTitle,
                c.FolderCount, c.MaterialCount, notesCount,
                c.TotalSessions, c.AttendedSessions, missed, pct, c.AbsenceLimit, risk, c.Schedules);
        }).ToList();

        return Ok(new { success = true, data = items });
    }

    /// <summary>GET /student/courses/{courseId}/workspace — Full folder tree + materials + student's personal lecture notes/attachments.</summary>
    [HttpGet("courses/{courseId}/workspace")]
    public async Task<IActionResult> GetCourseWorkspace(Guid courseId)
    {
        var studentId = HttpContext.GetCurrentUserId();

        var enrolled = await _db.Enrollments.AnyAsync(e => e.CourseId == courseId && e.StudentId == studentId);
        if (!enrolled)
            throw new AppException("NOT_ENROLLED", "You are not enrolled in this course.");

        var course = await _db.Courses
            .Include(c => c.Doctor)
                .ThenInclude(d => d.DoctorProfile)
            .Include(c => c.Schedules)
            .FirstOrDefaultAsync(c => c.Id == courseId && c.IsActive)
            ?? throw new AppException("NOT_FOUND", "Course not found.");

        var folders = await _db.CourseFolders
            .Include(f => f.Materials)
            .Where(f => f.CourseId == courseId && f.IsVisibleToStudents)
            .OrderBy(f => f.SortOrder)
            .ThenBy(f => f.CreatedAt)
            .AsNoTracking()
            .ToListAsync();

        var notes = await _db.StudentLectureNotes
            .Include(n => n.Attachments)
            .Where(n => n.StudentId == studentId && n.CourseId == courseId)
            .AsNoTracking()
            .ToListAsync();

        var notesByFolder = notes.ToDictionary(n => n.FolderId, n => n);

        var folderItems = folders.Select(f =>
        {
            var folderDto = new CourseFolderDTO(
                f.Id, f.CourseId, f.ParentFolderId, f.Name, f.FolderType,
                f.Description, f.SortOrder, f.IsVisibleToStudents, f.CreatedAt,
                f.Materials
                    .Where(m => m.IsVisibleToStudents)
                    .OrderByDescending(m => m.CreatedAt)
                    .Select(m => new CourseMaterialDTO(
                        m.Id, m.FolderId, m.CourseId, m.Title, m.Description,
                        m.FileName,
                        string.IsNullOrWhiteSpace(m.FileUrl)
                            ? null
                            : Mindtag.API.Utilities.CourseMaterialUrlSigner.CreateSignedDownloadUrl(m.CourseId, m.Id, _jwtAccessSecret),
                        m.ContentType, m.FileSizeBytes,
                        m.ExternalUrl, m.IsVisibleToStudents, m.CreatedAt, null))
                    .ToList());

            notesByFolder.TryGetValue(f.Id, out var note);
            var noteDto = note == null ? null : MapNoteToDto(note);

            return new CourseWorkspaceFolderItemDTO(folderDto, noteDto);
        }).ToList();

        var schedules = course.Schedules
            .Select(s => new ScheduleSlotDTO(s.Id, s.DayOfWeek, s.StartTime, s.EndTime, s.Room))
            .ToList();

        var workspace = new CourseWorkspaceDTO(
            course.Id, course.Code, course.Name, course.Description,
            course.Doctor?.FullName ?? "Doctor", course.Doctor?.DoctorProfile?.Title,
            course.AbsenceLimit, schedules, folderItems);

        return Ok(new { success = true, data = workspace });
    }

    /// <summary>PUT /student/folders/{folderId}/note — Create or update personal note, schedule, and video links for a lecture/lab folder.</summary>
    [HttpPut("folders/{folderId}/note")]
    public async Task<IActionResult> UpsertFolderNote(Guid folderId, [FromBody] UpsertStudentNoteRequest req)
    {
        var studentId = HttpContext.GetCurrentUserId();

        if (!StudentNoteInputValidation.IsValid(req))
        {
            throw new AppException("VALIDATION_ERROR", "Note fields or video links exceed supported limits or contain an invalid URL.");
        }

        var folder = await _db.CourseFolders
            .FirstOrDefaultAsync(f => f.Id == folderId && f.IsVisibleToStudents)
            ?? throw new AppException("NOT_FOUND", "Lecture folder not found.");

        var enrolled = await _db.Enrollments.AnyAsync(e => e.CourseId == folder.CourseId && e.StudentId == studentId);
        if (!enrolled)
            throw new AppException("NOT_ENROLLED", "You are not enrolled in this course.");

        var note = await _db.StudentLectureNotes
            .Include(n => n.Attachments)
            .FirstOrDefaultAsync(n => n.StudentId == studentId && n.FolderId == folderId);

        var videoLinksJson = JsonSerializer.Serialize(req.VideoLinks ?? [], _jsonOptions);

        if (note == null)
        {
            note = new StudentLectureNote
            {
                Id = Guid.NewGuid(),
                StudentId = studentId,
                CourseId = folder.CourseId,
                FolderId = folder.Id,
                Title = string.IsNullOrWhiteSpace(req.Title) ? folder.Name : req.Title.Trim(),
                Content = req.Content ?? "",
                ScheduledDay = req.ScheduledDay,
                StartTime = req.StartTime,
                EndTime = req.EndTime,
                Room = req.Room,
                SessionKind = req.SessionKind ?? folder.FolderType,
                VideoLinksJson = videoLinksJson,
                CreatedAt = DateTime.UtcNow,
                UpdatedAt = DateTime.UtcNow
            };
            _db.StudentLectureNotes.Add(note);
        }
        else
        {
            if (!string.IsNullOrWhiteSpace(req.Title)) note.Title = req.Title.Trim();
            note.Content = req.Content ?? "";
            note.ScheduledDay = req.ScheduledDay;
            note.StartTime = req.StartTime;
            note.EndTime = req.EndTime;
            note.Room = req.Room;
            if (req.SessionKind is not null) note.SessionKind = req.SessionKind;
            note.VideoLinksJson = videoLinksJson;
            note.UpdatedAt = DateTime.UtcNow;
        }

        await _db.SaveChangesAsync();
        return Ok(new { success = true, data = MapNoteToDto(note) });
    }

    /// <summary>POST /student/folders/{folderId}/attachments — Upload image or audio recording directly to a folder's workspace.</summary>
    [HttpPost("folders/{folderId}/attachments")]
    [RequestSizeLimit(50 * 1024 * 1024)]
    public async Task<IActionResult> UploadAttachment(
        Guid folderId,
        IFormFile file,
        [FromForm] string type = "Image",
        [FromForm] int? durationSeconds = null,
        [FromForm] string? caption = null)
    {
        var studentId = HttpContext.GetCurrentUserId();
        if (file == null || !UploadValidation.IsWithinLimit(file.Length, 50 * 1024 * 1024))
            throw new AppException("VALIDATION_ERROR", "Please select an image or audio file up to 50 MB.");

        var normalizedType = type.Equals("Audio", StringComparison.OrdinalIgnoreCase) ? "Audio" :
            type.Equals("Image", StringComparison.OrdinalIgnoreCase) ? "Image" :
            throw new AppException("VALIDATION_ERROR", "Attachment type must be Image or Audio.");
        if (durationSeconds is < 0 or > 7200)
            throw new AppException("VALIDATION_ERROR", "Audio duration must be between 0 and 7200 seconds.");
        if (caption?.Length > 500)
            throw new AppException("VALIDATION_ERROR", "Caption must be 500 characters or fewer.");

        var header = new byte[16];
        (string Extension, string ContentType)? detectedMedia;
        await using (var input = file.OpenReadStream())
        {
            var read = await input.ReadAsync(header.AsMemory(0, Math.Min(header.Length, (int)file.Length)));
            detectedMedia = ImageSignaturePolicy.Detect(header.AsSpan(0, read));
            if (detectedMedia is null || (normalizedType == "Image") != detectedMedia.Value.ContentType.StartsWith("image/", StringComparison.Ordinal))
                throw new AppException("VALIDATION_ERROR", "The uploaded bytes do not match a supported image or audio format.");
        }

        var folder = await _db.CourseFolders
            .FirstOrDefaultAsync(f => f.Id == folderId && f.IsVisibleToStudents)
            ?? throw new AppException("NOT_FOUND", "Lecture folder not found.");

        var enrolled = await _db.Enrollments.AnyAsync(e => e.CourseId == folder.CourseId && e.StudentId == studentId);
        if (!enrolled)
            throw new AppException("NOT_ENROLLED", "You are not enrolled in this course.");

        var note = await _db.StudentLectureNotes
            .FirstOrDefaultAsync(n => n.StudentId == studentId && n.FolderId == folderId);

        if (note == null)
        {
            note = new StudentLectureNote
            {
                Id = Guid.NewGuid(),
                StudentId = studentId,
                CourseId = folder.CourseId,
                FolderId = folder.Id,
                Title = folder.Name,
                Content = "",
                SessionKind = folder.FolderType,
                VideoLinksJson = "[]",
                CreatedAt = DateTime.UtcNow,
                UpdatedAt = DateTime.UtcNow
            };
            _db.StudentLectureNotes.Add(note);
        }

        var safeName = Path.GetFileName(file.FileName);
        if (string.IsNullOrWhiteSpace(safeName)) safeName = normalizedType == "Audio" ? "recording" : "photo";
        safeName = new string(safeName.Where(ch => !char.IsControl(ch)).Take(250).ToArray());

        var uniqueName = $"{Guid.NewGuid():N}{detectedMedia.Value.Extension}";
        var targetDir = Path.Combine(_env.ContentRootPath, "private-uploads", "student-notes", studentId.ToString("N"));
        Directory.CreateDirectory(targetDir);

        var fullPath = Path.Combine(targetDir, uniqueName);
        try
        {
            await using (var stream = new FileStream(fullPath, FileMode.CreateNew, FileAccess.Write, FileShare.None, 81920, useAsync: true))
            {
                await file.CopyToAsync(stream, HttpContext.RequestAborted);
            }

            var attachment = new StudentNoteAttachment
            {
                Id = Guid.NewGuid(),
                NoteId = note.Id,
                StudentId = studentId,
                Type = normalizedType,
                FileName = safeName,
                FileUrl = uniqueName,
                ContentType = detectedMedia.Value.ContentType,
                FileSizeBytes = file.Length,
                DurationSeconds = durationSeconds,
                Caption = caption?.Trim(),
                CreatedAt = DateTime.UtcNow
            };

            _db.StudentNoteAttachments.Add(attachment);
            note.UpdatedAt = DateTime.UtcNow;
            await _db.SaveChangesAsync();

            var dto = MapAttachmentToDto(attachment);
            return Created($"/student/notes/attachments/{attachment.Id}", new { success = true, data = dto });
        }
        catch
        {
            if (System.IO.File.Exists(fullPath)) System.IO.File.Delete(fullPath);
            throw;
        }
    }

    /// <summary>GET /student/notes/attachments/{id}/content — short-lived signed access URL.</summary>
    [AllowAnonymous]
    [HttpGet("notes/attachments/{attachmentId:guid}/content")]
    public async Task<IActionResult> DownloadAttachment(Guid attachmentId, [FromQuery] long expires, [FromQuery] string signature)
    {
        var now = DateTimeOffset.UtcNow.ToUnixTimeSeconds();
        if (expires < now || expires > now + 31 * 60)
            return NotFound();

        var attachment = await _db.StudentNoteAttachments.AsNoTracking()
            .FirstOrDefaultAsync(a => a.Id == attachmentId);
        if (attachment is null || !IsValidDownloadSignature(attachmentId, attachment.StudentId, expires, signature))
            return NotFound();

        var storedName = GetStoredAttachmentFileName(attachment.FileUrl);
        var privatePath = Path.Combine(_env.ContentRootPath, "private-uploads", "student-notes", attachment.StudentId.ToString("N"), storedName);
        var legacyPath = Path.Combine(_env.ContentRootPath, "wwwroot", "uploads", "student-notes", attachment.StudentId.ToString(), storedName);
        var path = System.IO.File.Exists(privatePath) ? privatePath : legacyPath;
        if (!System.IO.File.Exists(path)) return NotFound();

        var header = new byte[16];
        await using (var input = System.IO.File.OpenRead(path))
        {
            var read = await input.ReadAsync(header.AsMemory());
            var media = ImageSignaturePolicy.Detect(header.AsSpan(0, read));
            if (media is null || (attachment.Type == "Image") != media.Value.ContentType.StartsWith("image/", StringComparison.Ordinal))
                return NotFound();

            Response.Headers.CacheControl = "private, no-store";
            Response.Headers["X-Content-Type-Options"] = "nosniff";
            Response.Headers["Content-Security-Policy"] = "sandbox; default-src 'none'; img-src data:; media-src data:";
            Response.Headers["Referrer-Policy"] = "no-referrer";
        }

        var output = new FileStream(path, FileMode.Open, FileAccess.Read, FileShare.Read, 81920, useAsync: true);
        Response.Headers["Content-Disposition"] = "inline";
        return File(output, ImageSignaturePolicy.Detect(header.AsSpan(0, header.Length))!.Value.ContentType, enableRangeProcessing: true);
    }

    /// <summary>DELETE /student/notes/attachments/{attachmentId} — Remove image or audio attachment.</summary>
    [HttpDelete("notes/attachments/{attachmentId}")]
    public async Task<IActionResult> DeleteAttachment(Guid attachmentId)
    {
        var studentId = HttpContext.GetCurrentUserId();
        var attachment = await _db.StudentNoteAttachments
            .FirstOrDefaultAsync(a => a.Id == attachmentId && a.StudentId == studentId)
            ?? throw new AppException("NOT_FOUND", "Attachment not found.");

        var storedName = GetStoredAttachmentFileName(attachment.FileUrl);
        var privatePath = Path.Combine(_env.ContentRootPath, "private-uploads", "student-notes", studentId.ToString("N"), storedName);
        var legacyPath = Path.Combine(_env.ContentRootPath, "wwwroot", "uploads", "student-notes", studentId.ToString(), storedName);
        _db.StudentNoteAttachments.Remove(attachment);
        await _db.SaveChangesAsync();
        if (System.IO.File.Exists(privatePath)) System.IO.File.Delete(privatePath);
        if (System.IO.File.Exists(legacyPath)) System.IO.File.Delete(legacyPath);

        return Ok(new { success = true, message = "Attachment deleted." });
    }

    [HttpPatch("notes/attachments/{attachmentId}")]
    public async Task<IActionResult> UpdateAttachmentCaption(Guid attachmentId, [FromBody] UpdateAttachmentCaptionRequest request)
    {
        var studentId = HttpContext.GetCurrentUserId();
        if (string.IsNullOrWhiteSpace(request.Caption) || request.Caption.Length > 500)
            throw new AppException("VALIDATION_ERROR", "A name up to 500 characters is required.");

        var attachment = await _db.StudentNoteAttachments
            .FirstOrDefaultAsync(a => a.Id == attachmentId && a.StudentId == studentId)
            ?? throw new AppException("NOT_FOUND", "Attachment not found.");
        attachment.Caption = request.Caption.Trim();
        await _db.SaveChangesAsync();
        return Ok(new { success = true, data = MapAttachmentToDto(attachment) });
    }

    private StudentLectureNoteDTO MapNoteToDto(StudentLectureNote n)
    {
        List<VideoLinkDTO> links;
        try
        {
            links = JsonSerializer.Deserialize<List<VideoLinkDTO>>(n.VideoLinksJson, _jsonOptions) ?? [];
        }
        catch
        {
            links = [];
        }

        var attachments = n.Attachments
            .OrderByDescending(a => a.CreatedAt)
            .Select(MapAttachmentToDto)
            .ToList();

        return new StudentLectureNoteDTO(
            n.Id, n.FolderId, n.CourseId, n.Title, n.Content,
            n.ScheduledDay, n.StartTime, n.EndTime, n.Room, n.SessionKind,
            links, attachments, n.UpdatedAt);
    }

    private StudentNoteAttachmentDTO MapAttachmentToDto(StudentNoteAttachment attachment)
    {
        var expires = DateTimeOffset.UtcNow.AddMinutes(30).ToUnixTimeSeconds();
        var signature = CreateDownloadSignature(attachment.Id, attachment.StudentId, expires);
        var url = $"/student/notes/attachments/{attachment.Id}/content?expires={expires}&signature={signature}";
        return new StudentNoteAttachmentDTO(
            attachment.Id, attachment.NoteId, attachment.Type, attachment.FileName,
            url, attachment.ContentType, attachment.FileSizeBytes,
            attachment.DurationSeconds, attachment.Caption, attachment.CreatedAt);
    }

    private string CreateDownloadSignature(Guid attachmentId, Guid studentId, long expires)
    {
        var payload = Encoding.UTF8.GetBytes($"v1:{attachmentId:N}:{studentId:N}:{expires}");
        return Convert.ToHexString(HMACSHA256.HashData(_downloadSigningKey, payload)).ToLowerInvariant();
    }

    private bool IsValidDownloadSignature(Guid attachmentId, Guid studentId, long expires, string? signature)
    {
        if (string.IsNullOrWhiteSpace(signature)) return false;
        try
        {
            var provided = Convert.FromHexString(signature);
            var expected = Convert.FromHexString(CreateDownloadSignature(attachmentId, studentId, expires));
            return provided.Length == expected.Length && CryptographicOperations.FixedTimeEquals(provided, expected);
        }
        catch (FormatException)
        {
            return false;
        }
    }

    private static string GetStoredAttachmentFileName(string fileUrl)
    {
        var name = Uri.UnescapeDataString(Path.GetFileName(fileUrl));
        if (string.IsNullOrWhiteSpace(name) || name is "." or ".." || name.Contains('/') || name.Contains('\\'))
            throw new AppException("NOT_FOUND", "Attachment not found.");
        return name;
    }

}

public sealed record UpdateAttachmentCaptionRequest(string Caption);
