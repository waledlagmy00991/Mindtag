using System.Security.Claims;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.Extensions.Options;
using Mindtag.API.Auth;
using Mindtag.API.Extensions;
using Mindtag.Core.DTOs.Session;
using Mindtag.Core.Enums;
using Mindtag.Core.Interfaces;
using Mindtag.Core.Settings;
using Mindtag.Infrastructure.Utils;

namespace Mindtag.API.Controllers;

[Authorize]
[ApiController]
[Route("sessions")]
public sealed class SessionsController : ControllerBase
{
    private readonly ISessionService _sessionService;
    private readonly ISessionRepository _sessionRepo;
    private readonly IAttendanceRepository _attendanceRepo;
    private readonly IRedisService _redisService;
    private readonly QrSecuritySettings _qrSecurity;

    public SessionsController(
        ISessionService sessionService,
        ISessionRepository sessionRepo,
        IAttendanceRepository attendanceRepo,
        IRedisService redisService,
        IOptions<QrSecuritySettings> qrSecurity)
    {
        _sessionService = sessionService;
        _sessionRepo = sessionRepo;
        _attendanceRepo = attendanceRepo;
        _redisService = redisService;
        _qrSecurity = qrSecurity.Value;
    }

    [AuthorizeRoles("Doctor", "TeachingAssistant")]
    [HttpPost]
    public async Task<IActionResult> StartSession([FromBody] StartSessionRequest request)
    {
        var doctorId = HttpContext.GetCurrentUserId();
        var initialPayload = await _sessionService.StartSessionAsync(doctorId, request);
        return Ok(new { success = true, data = initialPayload });
    }

    private async Task<bool> CanAccessSessionAsync(Guid sessionId)
    {
        var role = User.FindFirstValue(ClaimTypes.Role) ?? "";
        if (role == "Admin") return true;
        var userId = HttpContext.GetCurrentUserId();
        var session = await _sessionRepo.GetByIdAsync(sessionId);
        if (session is null) return false;
        // Teaching Assistants can ONLY access sessions they personally started (strict isolation from Lectures & other TAs)
        if (role == "TeachingAssistant")
            return session.DoctorId == userId;
        // Course owner Doctor can access their own lecture sessions and their course's section sessions
        return session.DoctorId == userId || session.Course.DoctorId == userId;
    }

    [AuthorizeRoles("Doctor", "TeachingAssistant", "Admin")]
    [HttpGet("{id}/qr")]
    public async Task<IActionResult> GetCurrentQr(Guid id)
    {
        if (!await CanAccessSessionAsync(id))
            return Forbid();

        var payloadJson = await _redisService.GetAsync($"qr:{id}");

        if (string.IsNullOrEmpty(payloadJson))
        {
            var session = await _sessionRepo.GetByIdAsync(id);
            if (session is null || session.Status != SessionStatus.Active)
            {
                return NotFound(new { success = false, message = "Session is not active or QR token expired." });
            }

            var now = DateTime.UtcNow;
            var expiresAt = now.AddSeconds(6);
            var iat = ((DateTimeOffset)now).ToUnixTimeSeconds();
            var exp = ((DateTimeOffset)expiresAt).ToUnixTimeSeconds();
            var token = QrGenerator.GenerateCryptoToken();

            payloadJson = QrGenerator.GenerateQrPayloadJson(
                session.Id,
                token,
                session.Course.Code,
                session.Doctor?.FullName ?? session.Course.Doctor.FullName,
                session.Course.Schedules.FirstOrDefault()?.Room ?? "Unknown",
                iat,
                exp,
                _qrSecurity.HmacSecret);

            await _redisService.SetAsync($"qr:{id}", payloadJson, TimeSpan.FromSeconds(6));
        }

        return Content(payloadJson, "application/json");
    }

    [AuthorizeRoles("Doctor", "TeachingAssistant", "Admin")]
    [HttpPatch("{id}/end")]
    public async Task<IActionResult> EndSession(Guid id)
    {
        var actorId = HttpContext.GetCurrentUserId();
        var actorRole = User.FindFirstValue(ClaimTypes.Role) ?? "";
        await _sessionService.EndSessionAsync(actorId, id, actorRole);
        return Ok(new { success = true, message = "Session ended successfully." });
    }

    // ─── Attendance Stub (M6) ──────────────────────────────────────────────────

    [AuthorizeRoles("Doctor", "TeachingAssistant", "Admin")]
    [HttpGet("{id}/attendance")]
    public async Task<IActionResult> GetAttendance(Guid id)
    {
        if (!await CanAccessSessionAsync(id))
            return Forbid();

        var records = await _attendanceRepo.GetBySessionAsync(id);
        var items = records.Select(r => new
        {
            id = r.Id,
            studentId = r.StudentId,
            studentAcademicId = r.Student?.StudentProfile?.StudentId ?? "N/A",
            studentName = r.Student?.FullName ?? "Student",
            status = r.Status.ToString(),
            scannedAt = r.ScannedAt,
            distance = r.Distance,
            isSuspicious = r.IsSuspicious
        });
        return Ok(new { success = true, data = items });
    }
}
