using Mindtag.Core.DTOs.Auth;

namespace Mindtag.Core.Interfaces;

/// <summary>
/// Authentication service interface — covers register, login, refresh, logout,
/// FCM token, and device reset flows.
/// </summary>
public interface IAuthService
{
    Task<AuthResponseDTO> RegisterAsync(RegisterRequest request);
    Task<AuthResponseDTO> LoginAsync(LoginRequest request);
    Task<AuthResponseDTO> RefreshAsync(RefreshRequest request);
    Task LogoutAsync(Guid userId, LogoutRequest request);
    Task UpdateFcmTokenAsync(Guid userId, string fcmToken);
    Task RequestDeviceResetAsync(Guid userId, DeviceChangeRequest request);
    Task<object> BeginTotpEnrollmentAsync(Guid userId);
    Task<IReadOnlyList<string>> ConfirmTotpEnrollmentAsync(Guid userId, string code);
    Task DisableTotpAsync(Guid userId, string code);
    Task<DateTime> VerifyTotpStepUpAsync(Guid userId, string code);
    Task ForgotPasswordAsync(ForgotPasswordRequest request, CancellationToken cancellationToken = default);
    Task<VerifyResetCodeResponse> VerifyPasswordResetCodeAsync(VerifyResetCodeRequest request, CancellationToken cancellationToken = default);
    Task ResetPasswordAsync(ResetPasswordRequest request, CancellationToken cancellationToken = default);
}
