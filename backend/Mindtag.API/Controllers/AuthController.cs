using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Mindtag.API.Extensions;
using Mindtag.Core.DTOs.Auth;
using Mindtag.Core.Interfaces;
using System.Security.Claims;
using Mindtag.Infrastructure.Data;
using Microsoft.EntityFrameworkCore;

namespace Mindtag.API.Controllers;

[ApiController]
[Route("auth")]
public sealed class AuthController : ControllerBase
{
    private readonly IAuthService _authService;
    private readonly IAuditLogService _audit;
    private readonly AppDbContext _db;

    public AuthController(IAuthService authService, IAuditLogService audit, AppDbContext db)
    {
        _authService = authService;
        _audit = audit;
        _db = db;
    }

    /// <summary>POST /auth/register — Register a new student or doctor.</summary>
    [HttpPost("register")]
    public async Task<IActionResult> Register([FromBody] RegisterRequest request)
    {
        var result = await _authService.RegisterAsync(request);
        return Ok(new { success = true, data = result });
    }

    /// <summary>POST /auth/login — Authenticate and receive tokens.</summary>
    [HttpPost("login")]
    public async Task<IActionResult> Login([FromBody] LoginRequest request)
    {
        var result = await _authService.LoginAsync(request);
        return Ok(new { success = true, data = result });
    }

    /// <summary>POST /auth/refresh — Rotate refresh token and get new token pair.</summary>
    [HttpPost("refresh")]
    public async Task<IActionResult> Refresh([FromBody] RefreshRequest request)
    {
        var result = await _authService.RefreshAsync(request);
        return Ok(new { success = true, data = result });
    }

    /// <summary>POST /auth/logout — Invalidate refresh token and clear FCM.</summary>
    [Authorize]
    [HttpPost("logout")]
    public async Task<IActionResult> Logout([FromBody] LogoutRequest request)
    {
        var userId = HttpContext.GetCurrentUserId();
        await _authService.LogoutAsync(userId, request);
        return Ok(new { success = true, message = "Logged out successfully." });
    }

    /// <summary>POST /auth/fcm-token — Update FCM push notification token.</summary>
    [Authorize]
    [HttpPost("fcm-token")]
    public async Task<IActionResult> UpdateFcmToken([FromBody] FcmTokenRequest request)
    {
        var userId = HttpContext.GetCurrentUserId();
        await _authService.UpdateFcmTokenAsync(userId, request.FcmToken);
        return Ok(new { success = true, message = "FCM token updated." });
    }

    /// <summary>POST /auth/forgot-password — Send a 6-digit verification code to reset password.</summary>
    [AllowAnonymous]
    [HttpPost("forgot-password")]
    public async Task<IActionResult> ForgotPassword([FromBody] ForgotPasswordRequest request)
    {
        await _authService.ForgotPasswordAsync(request, HttpContext.RequestAborted);
        return Ok(new
        {
            success = true,
            message = "If an account exists for this email, a verification code has been sent."
        });
    }

    /// <summary>POST /auth/verify-reset-code — Verify the 6-digit email code and receive a short-lived reset token.</summary>
    [AllowAnonymous]
    [HttpPost("verify-reset-code")]
    public async Task<IActionResult> VerifyResetCode([FromBody] VerifyResetCodeRequest request)
    {
        var result = await _authService.VerifyPasswordResetCodeAsync(request, HttpContext.RequestAborted);
        return Ok(new { success = true, data = result });
    }

    /// <summary>POST /auth/reset-password — Complete password reset using verified reset token or 6-digit code.</summary>
    [AllowAnonymous]
    [HttpPost("reset-password")]
    public async Task<IActionResult> ResetPassword([FromBody] ResetPasswordRequest request)
    {
        await _authService.ResetPasswordAsync(request, HttpContext.RequestAborted);
        return Ok(new
        {
            success = true,
            message = "Password has been reset successfully. You can now sign in with your new password."
        });
    }

    /// <summary>POST /auth/device-reset-request — Request an administrator-reviewed device change.</summary>
    [Authorize]
    [HttpPost("device-reset-request")]
    public async Task<IActionResult> DeviceResetRequest([FromBody] DeviceChangeRequest request)
    {
        await _authService.RequestDeviceResetAsync(CurrentUserId(), request);
        return Ok(new { success = true, message = "Device change request submitted for administrator review." });
    }

    [Authorize]
    [HttpGet("totp/status")]
    public async Task<IActionResult> TotpStatus()
    {
        var enabled = await _db.Users.AsNoTracking().Where(x => x.Id == CurrentUserId()).Select(x => x.TotpEnabled).FirstAsync();
        return Ok(new { data = new { enabled } });
    }

    [Authorize]
    [HttpPost("totp/enroll")]
    public async Task<IActionResult> BeginTotpEnrollment() => Ok(new { data = await _authService.BeginTotpEnrollmentAsync(CurrentUserId()) });

    [Authorize]
    [HttpPost("totp/confirm")]
    public async Task<IActionResult> ConfirmTotpEnrollment([FromBody] TotpCodeRequest request) => Ok(new { data = new { recoveryCodes = await _authService.ConfirmTotpEnrollmentAsync(CurrentUserId(), request.Code) } });

    [Authorize]
    [HttpPost("totp/step-up")]
    public async Task<IActionResult> VerifyStepUp([FromBody] TotpStepUpRequest request)
    {
        var verifiedAt = await _authService.VerifyTotpStepUpAsync(CurrentUserId(), request.Code);
        await _audit.LogAsync(CurrentUserId(), Mindtag.Core.Enums.AuditAction.StepUpVerified);
        return Ok(new { data = new { verifiedAtUtc = verifiedAt, expiresAtUtc = verifiedAt.AddMinutes(5) } });
    }

    [Authorize]
    [HttpPost("totp/disable")]
    public async Task<IActionResult> DisableTotp([FromBody] TotpCodeRequest request) { await _authService.DisableTotpAsync(CurrentUserId(), request.Code); return Ok(new { success = true }); }

    private Guid CurrentUserId() => Guid.Parse(User.FindFirstValue(ClaimTypes.NameIdentifier)!);
}
