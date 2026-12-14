namespace Mindtag.Core.DTOs.Auth;

// ─── Requests ──────────────────────────────────────────────────────────────

public sealed record RegisterRequest(
    string Email,
    string Password,
    string FullName,
    string Role,
    string? StudentId,
    string? Department,
    int? Year,
    string? Title,
    List<Guid>? CourseIds,
    string DeviceId,
    string DeviceFingerprint,
    string Platform,
    string? FacultyName = null,
    string? SectionGroup = null,
    Guid? FacultyId = null,
    Guid? AcademicYearId = null,
    Guid? AcademicDepartmentId = null,
    Guid? StudentGroupId = null);

public sealed record LoginRequest(
    string Email,
    string Password,
    string DeviceId,
    string DeviceFingerprint,
    string Platform);

public sealed record RefreshRequest(string RefreshToken);

public sealed record LogoutRequest(string RefreshToken);

public sealed record FcmTokenRequest(string FcmToken);

public sealed record TotpCodeRequest(string Code);

public sealed record TotpStepUpRequest(string Code);

public sealed record DeviceChangeRequest(
    string NewDeviceId,
    string DeviceFingerprint,
    string Platform);

public sealed record ForgotPasswordRequest(
    string Email,
    string? Language = "ar");

public sealed record VerifyResetCodeRequest(
    string Email,
    string Code);

public sealed record VerifyResetCodeResponse(
    string ResetToken,
    DateTime ExpiresAtUtc);

public sealed record ResetPasswordRequest(
    string Email,
    string NewPassword,
    string? ResetToken = null,
    string? Code = null,
    string? Language = "ar");

// ─── Responses ─────────────────────────────────────────────────────────────

public sealed record UserDTO(
    Guid Id,
    string Email,
    string FullName,
    string Role,
    string? AvatarUrl,
    bool IsProfileComplete,
    DateTime CreatedAt,
    string? StudentId = null,
    string? Department = null,
    int? Year = null,
    string? Title = null,
    string? FacultyName = null,
    string? SectionGroup = null,
    bool MustChangePassword = false,
    bool IsUniversityAccount = true,
    string AccountType = "University");

public sealed record AuthResponseDTO(
    UserDTO User,
    string AccessToken,
    string RefreshToken);
