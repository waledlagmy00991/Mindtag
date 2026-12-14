using System.Net.Mail;
using System.Security.Cryptography;
using System.Data;
using System.Text;
using System.Text.RegularExpressions;
using Microsoft.EntityFrameworkCore;
using Microsoft.AspNetCore.DataProtection;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Options;
using Mindtag.Core.DTOs.Auth;
using Mindtag.Core.Entities;
using Mindtag.Core.Enums;
using Mindtag.Core.Exceptions;
using Mindtag.Core.Interfaces;
using Mindtag.Core.Settings;
using Mindtag.Infrastructure.Data;
using Mindtag.Infrastructure.Utils;
using System.Text.Json;

namespace Mindtag.Infrastructure.Services;

/// <summary>
/// Authentication service implementing all auth flows per PRD §5.1 + §14.
/// </summary>
public sealed class AuthService : IAuthService
{
    private const int TotpMaxAttempts = 5;
    private static readonly TimeSpan TotpAttemptWindow = TimeSpan.FromMinutes(15);
    private readonly AppDbContext _db;
    private readonly JwtHelper _jwt;
    private readonly IRedisService _redis;
    private readonly IAuditLogService _audit;
    private readonly IConfiguration _config;
    private readonly ILogger<AuthService> _logger;
    private readonly IDataProtector _totpProtector;
    private readonly IEmailService? _emailService;
    private readonly IEmailTemplateRenderer? _emailTemplateRenderer;
    private readonly EmailSettings _emailSettings;

    public AuthService(
        AppDbContext db,
        JwtHelper jwt,
        IRedisService redis,
        IAuditLogService audit,
        IConfiguration config,
        IDataProtectionProvider dataProtectionProvider,
        ILogger<AuthService> logger,
        IEmailService? emailService = null,
        IEmailTemplateRenderer? emailTemplateRenderer = null,
        IOptions<EmailSettings>? emailSettings = null)
    {
        _db = db;
        _jwt = jwt;
        _redis = redis;
        _audit = audit;
        _config = config;
        _totpProtector = dataProtectionProvider.CreateProtector("Mindtag.Auth.Totp.v1");
        _logger = logger;
        _emailService = emailService;
        _emailTemplateRenderer = emailTemplateRenderer;
        _emailSettings = emailSettings?.Value ?? new EmailSettings();
    }

    public async Task<object> BeginTotpEnrollmentAsync(Guid userId)
    {
        var user = await _db.Users.FirstAsync(x => x.Id == userId);
        var secret = TotpService.NewSecret();
        user.TotpSecretProtected = _totpProtector.Protect(secret);
        user.TotpEnabled = false;
        user.TotpRecoveryCodeHashes = null;
        await _db.SaveChangesAsync();
        return new { secret, issuer = "Mindtag", account = user.Email };
    }

    public async Task<IReadOnlyList<string>> ConfirmTotpEnrollmentAsync(Guid userId, string code)
    {
        var user = await _db.Users.FirstAsync(x => x.Id == userId);
        if (string.IsNullOrWhiteSpace(user.TotpSecretProtected)) throw new AppException("TOTP_NOT_STARTED", "TOTP enrollment is not pending.");
        await StartTotpAttemptAsync(userId);
        var secret = _totpProtector.Unprotect(user.TotpSecretProtected);
        if (!TotpService.TryVerify(secret, code, DateTime.UtcNow, out var counter) || counter <= user.TotpLastAcceptedCounter)
        {
            throw new AppException("INVALID_CODE", "The verification code is invalid.");
        }
        var recovery = Enumerable.Range(0, 10).Select(_ => Convert.ToHexString(RandomNumberGenerator.GetBytes(5))).ToArray();
        user.TotpRecoveryCodeHashes = JsonSerializer.Serialize(recovery.Select(HashRecoveryCode));
        user.TotpEnabled = true;
        user.TotpLastAcceptedCounter = counter;
        user.StepUpVerifiedAtUtc = DateTime.UtcNow;
        await _db.SaveChangesAsync();
        await _redis.DeleteAsync(TotpAttemptKey(userId));
        await _audit.LogAsync(userId, AuditAction.TotpEnabled);
        return recovery;
    }

    public async Task<DateTime> VerifyTotpStepUpAsync(Guid userId, string code)
    {
        var user = await _db.Users.FirstAsync(x => x.Id == userId);
        if (!user.TotpEnabled || string.IsNullOrWhiteSpace(user.TotpSecretProtected)) throw new AppException("STEP_UP_UNAVAILABLE", "A verified second factor is required.");
        await StartTotpAttemptAsync(userId);
        var now = DateTime.UtcNow;
        if (TotpService.TryVerify(_totpProtector.Unprotect(user.TotpSecretProtected), code, now, out var counter) && counter > user.TotpLastAcceptedCounter)
        {
            var accepted = await AcceptTotpCounterAsync(user, counter, now);
            if (accepted == 1)
            {
                await _redis.DeleteAsync(TotpAttemptKey(userId));
                return now;
            }
        }
        else if (await TryConsumeRecoveryCodeAsync(user, code, now))
        {
            await _redis.DeleteAsync(TotpAttemptKey(userId));
            return now;
        }
        throw new AppException("INVALID_CODE", "The verification code is invalid.");
    }

    public async Task DisableTotpAsync(Guid userId, string code)
    {
        await VerifyTotpStepUpAsync(userId, code);
        var user = await _db.Users.FirstAsync(x => x.Id == userId);
        user.TotpEnabled = false;
        user.TotpSecretProtected = null;
        user.TotpRecoveryCodeHashes = null;
        user.StepUpVerifiedAtUtc = null;
        await _db.SaveChangesAsync();
        await _audit.LogAsync(userId, AuditAction.TotpDisabled);
    }

    private static string HashRecoveryCode(string code) => Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(code))).ToLowerInvariant();

    private static string TotpAttemptKey(Guid userId) => $"auth:totp:attempts:{userId:N}";

    private async Task StartTotpAttemptAsync(Guid userId)
    {
        var key = TotpAttemptKey(userId);
        var attempts = await _redis.IncrementAsync(key);
        if (attempts == 1) await _redis.ExpireAsync(key, TotpAttemptWindow);
        if (attempts > TotpMaxAttempts)
            throw new AppException("TOTP_RATE_LIMITED", "Too many verification attempts. Try again later.");
    }

    private async Task<bool> TryConsumeRecoveryCodeAsync(User user, string code, DateTime now)
    {
        if (string.IsNullOrWhiteSpace(user.TotpRecoveryCodeHashes)) return false;
        var hashes = JsonSerializer.Deserialize<List<string>>(user.TotpRecoveryCodeHashes) ?? [];
        var digest = HashRecoveryCode(code.ToUpperInvariant());
        var index = hashes.FindIndex(hash => CryptographicOperations.FixedTimeEquals(Encoding.ASCII.GetBytes(hash), Encoding.ASCII.GetBytes(digest)));
        if (index < 0) return false;
        hashes.RemoveAt(index);
        var originalHashes = user.TotpRecoveryCodeHashes;
        var remainingHashes = JsonSerializer.Serialize(hashes);
        var updated = await TryUpdateRecoveryCodesAsync(user, originalHashes, remainingHashes, now);
        return updated == 1;
    }

    private async Task<int> AcceptTotpCounterAsync(User user, long counter, DateTime now)
    {
        if (!_db.Database.IsRelational())
        {
            if (counter <= user.TotpLastAcceptedCounter) return 0;
            user.TotpLastAcceptedCounter = counter;
            user.StepUpVerifiedAtUtc = now;
            await _db.SaveChangesAsync();
            return 1;
        }
        return await _db.Users
            .Where(x => x.Id == user.Id && x.TotpLastAcceptedCounter < counter)
            .ExecuteUpdateAsync(setters => setters
                .SetProperty(x => x.TotpLastAcceptedCounter, counter)
                .SetProperty(x => x.StepUpVerifiedAtUtc, now));
    }

    private async Task<int> TryUpdateRecoveryCodesAsync(User user, string originalHashes, string remainingHashes, DateTime now)
    {
        if (!_db.Database.IsRelational())
        {
            if (user.TotpRecoveryCodeHashes != originalHashes) return 0;
            user.TotpRecoveryCodeHashes = remainingHashes;
            user.StepUpVerifiedAtUtc = now;
            await _db.SaveChangesAsync();
            return 1;
        }
        return await _db.Users
            .Where(x => x.Id == user.Id && x.TotpRecoveryCodeHashes == originalHashes)
            .ExecuteUpdateAsync(setters => setters
                .SetProperty(x => x.TotpRecoveryCodeHashes, remainingHashes)
                .SetProperty(x => x.StepUpVerifiedAtUtc, now));
    }

    // ─── Register ──────────────────────────────────────────────────────────

    public async Task<AuthResponseDTO> RegisterAsync(RegisterRequest req)
    {
        // 1. Validate email format (public self-registration creates a Personal Account and accepts any valid email)
        var trimmedEmail = (req.Email ?? string.Empty).Trim();
        if (string.IsNullOrWhiteSpace(trimmedEmail) || trimmedEmail.Length > 254 ||
            !MailAddress.TryCreate(trimmedEmail, out var parsedMail) || parsedMail.Address != trimmedEmail)
            throw new AppException("VALIDATION_ERROR", "Please enter a valid email address.");

        // 2. Validate password strength
        if (req.Password.Length < 8 ||
            System.Text.Encoding.UTF8.GetByteCount(req.Password) > 72 ||
            !Regex.IsMatch(req.Password, @"[A-Z]") ||
            !Regex.IsMatch(req.Password, @"\d"))
            throw new AppException("VALIDATION_ERROR", "Password must be 8-72 UTF-8 bytes with 1 uppercase letter and 1 digit.");

        // 3. Check email uniqueness
        var normalizedEmail = trimmedEmail.ToLowerInvariant();
        if (await _db.Users.AnyAsync(u => u.Email.ToLower() == normalizedEmail))
            throw new AppException("VALIDATION_ERROR", "Email already registered.");

        // Public registration must never grant a privileged staff role or university enrollment.
        // University accounts are provisioned by the Admin or Doctor in the university system.
        if (!string.Equals(req.Role, nameof(UserRole.Student), StringComparison.OrdinalIgnoreCase))
            throw new AppException("VALIDATION_ERROR", "Public registration is available for personal accounts only.");
        var role = UserRole.Student;

        // 5. Create Personal user (no StudentProfile until linked/provisioned by Admin or Doctor)
        var user = new User
        {
            Id = Guid.NewGuid(),
            Email = normalizedEmail,
            PasswordHash = BCrypt.Net.BCrypt.HashPassword(req.Password, workFactor: 12),
            FullName = (req.FullName ?? string.Empty).Trim(),
            Role = role,
            IsActive = true,
            CreatedAt = DateTime.UtcNow,
            UpdatedAt = DateTime.UtcNow
        };
        _db.Users.Add(user);

        // 7. Create device binding
        _db.DeviceBindings.Add(new DeviceBinding
        {
            Id = Guid.NewGuid(),
            UserId = user.Id,
            DeviceId = req.DeviceId,
            DeviceFingerprint = req.DeviceFingerprint,
            Platform = req.Platform,
            IsActive = true,
            BoundAt = DateTime.UtcNow,
            LastSeenAt = DateTime.UtcNow
        });

        // 8. Issue tokens
        var accessToken = _jwt.GenerateAccessToken(user.Id, role.ToString(), user.Email, user.MustChangePassword);
        var rawRefresh = JwtHelper.GenerateRefreshToken();

        _db.RefreshTokens.Add(new RefreshToken
        {
            Id = Guid.NewGuid(),
            UserId = user.Id,
            Token = HashToken(rawRefresh),
            ExpiresAt = DateTime.UtcNow.AddDays(7),
            CreatedAt = DateTime.UtcNow,
            AuthenticatedAtUtc = DateTime.UtcNow
        });

        await _db.SaveChangesAsync();

        // Reload navigation properties for response DTO
        var savedUser = await _db.Users
            .Include(u => u.StudentProfile)
            .Include(u => u.DoctorProfile)
            .FirstAsync(u => u.Id == user.Id);

        // 9. Audit log
        await _audit.LogAsync(user.Id, AuditAction.UserCreated, $"PersonalAccount:{user.Id}");

        return BuildResponse(savedUser, accessToken, rawRefresh, isUniversityAccount: false);
    }

    // ─── Login ─────────────────────────────────────────────────────────────

    public async Task<AuthResponseDTO> LoginAsync(LoginRequest req)
    {
        await using var loginTransaction = _db.Database.IsRelational()
            ? await _db.Database.BeginTransactionAsync(IsolationLevel.Serializable)
            : null;
        try
        {
            var email = req.Email.ToLowerInvariant();
            _logger.LogDebug("Login attempt for {Email}", email);

            // 1. Find user (include profiles so StudentId / Department / IsProfileComplete are populated)
            var user = await _db.Users
                .Include(u => u.StudentProfile)
                .Include(u => u.DoctorProfile)
                .FirstOrDefaultAsync(u => u.Email == email);
            if (user is null)
                throw new AppException("INVALID_CREDENTIALS", "Invalid email or password.");

            // 2. Check account lockout
            var lockoutKey = $"lockout:{email}";
            if (await _redis.GetAsync(lockoutKey) is not null)
                throw new AppException("ACCOUNT_LOCKED", "Account is temporarily locked. Try again later.");

            // 3. Verify password
            if (!BCrypt.Net.BCrypt.Verify(req.Password, user.PasswordHash))
            {
                var failKey = $"loginfail:{email}";
                var failCount = await _redis.IncrementAsync(failKey);
                await _redis.ExpireAsync(failKey, TimeSpan.FromMinutes(15));

                if (failCount >= 10)
                {
                    await _redis.SetAsync(lockoutKey, "1", TimeSpan.FromMinutes(15));
                    await _redis.DeleteAsync(failKey);
                    await _audit.LogAsync(user.Id, AuditAction.AccountLocked, user.Id.ToString(), isSuccess: false);
                }

                await _audit.LogAsync(user.Id, AuditAction.LoginFailure, user.Id.ToString(), isSuccess: false);
                throw new AppException("INVALID_CREDENTIALS", "Invalid email or password.");
            }

            // 4. Check active
            if (!user.IsActive)
                throw new AppException("FORBIDDEN", "Account is deactivated.");
            if (user.SecurityReviewSuspended)
                throw new AppException("ACCOUNT_REVIEW_SUSPENDED", "Account access is temporarily suspended pending administrator review.");

            // 5. Device binding check (anti-proxy attendance lock applies strictly to Students; Staff/Admins access from multiple browsers)
            if (user.Role == UserRole.Student)
            {
                var deviceClaim = await _db.DeviceBindings.FirstOrDefaultAsync(db => db.IsActive && db.DeviceId == req.DeviceId && db.UserId != user.Id);
                if (deviceClaim is not null)
                {
                    var firstUser = await _db.Users.FirstAsync(x => x.Id == deviceClaim.UserId);
                    if (firstUser.Role == UserRole.Student)
                    {
                        var existingCase = await _db.DeviceSecurityCases.FirstOrDefaultAsync(x => x.State == "Pending" &&
                            (x.FirstUserId == firstUser.Id && x.SecondUserId == user.Id || x.FirstUserId == user.Id && x.SecondUserId == firstUser.Id));
                        if (existingCase is null)
                        {
                            _db.DeviceSecurityCases.Add(new DeviceSecurityCase
                            {
                                Id = Guid.NewGuid(), FirstUserId = firstUser.Id, SecondUserId = user.Id,
                                FirstDeviceId = deviceClaim.DeviceId, SecondDeviceId = req.DeviceId,
                                FirstDeviceFingerprint = deviceClaim.DeviceFingerprint, SecondDeviceFingerprint = req.DeviceFingerprint,
                                FirstPlatform = deviceClaim.Platform, SecondPlatform = req.Platform, State = "Pending", CreatedAtUtc = DateTime.UtcNow
                            });
                        }
                        firstUser.SecurityReviewSuspended = true;
                        user.SecurityReviewSuspended = true;
                        firstUser.SecurityReviewSuspendedAtUtc = user.SecurityReviewSuspendedAtUtc = DateTime.UtcNow;
                        firstUser.SecurityReviewReason = user.SecurityReviewReason = "Device account conflict pending admin review";
                        _db.RefreshTokens.RemoveRange(_db.RefreshTokens.Where(x => x.UserId == firstUser.Id || x.UserId == user.Id));
                        await _db.SaveChangesAsync();
                        if (loginTransaction is not null) await loginTransaction.CommitAsync();
                        await _audit.LogAsync(user.Id, AuditAction.DeviceIdentityConflict, user.Id.ToString(),
                            System.Text.Json.JsonSerializer.Serialize(new { otherUserId = firstUser.Id, deviceId = req.DeviceId }), false);
                        await _audit.LogAsync(user.Id, AuditAction.LoginFromUnknownDevice, user.Id.ToString(), isSuccess: false);
                        throw new AppException("ACCOUNT_REVIEW_SUSPENDED", "This device is linked to another student account. Both accounts are temporarily suspended for administrator review.");
                    }
                }

                var activeBinding = await _db.DeviceBindings
                    .FirstOrDefaultAsync(db => db.UserId == user.Id && db.IsActive);

                if (activeBinding is null)
                {
                    _db.DeviceBindings.Add(new DeviceBinding
                    {
                        Id = Guid.NewGuid(),
                        UserId = user.Id,
                        DeviceId = req.DeviceId,
                        DeviceFingerprint = req.DeviceFingerprint,
                        Platform = req.Platform,
                        IsActive = true,
                        BoundAt = DateTime.UtcNow,
                        LastSeenAt = DateTime.UtcNow
                    });
                }
                else if (activeBinding.DeviceId == req.DeviceId)
                {
                    activeBinding.LastSeenAt = DateTime.UtcNow;
                }
                else
                {
                    await _audit.LogAsync(user.Id, AuditAction.LoginFromUnknownDevice, user.Id.ToString(), isSuccess: false);
                    throw new AppException("DEVICE_MISMATCH", "Login from unrecognized device. Request a device reset.");
                }
            }

            // 6. Prune old refresh tokens (keep max 5)
            var existingTokens = await _db.RefreshTokens
                .Where(rt => rt.UserId == user.Id)
                .OrderBy(rt => rt.CreatedAt)
                .ToListAsync();

            if (existingTokens.Count >= 5)
            {
                var toRemove = existingTokens.Take(existingTokens.Count - 4).ToList();
                _db.RefreshTokens.RemoveRange(toRemove);
            }

            // 7. Issue tokens
            var accessToken = _jwt.GenerateAccessToken(user.Id, user.Role.ToString(), user.Email, user.MustChangePassword);
            var rawRefresh = JwtHelper.GenerateRefreshToken();

            _db.RefreshTokens.Add(new RefreshToken
            {
                Id = Guid.NewGuid(),
                UserId = user.Id,
                Token = HashToken(rawRefresh),
                ExpiresAt = DateTime.UtcNow.AddDays(7),
                CreatedAt = DateTime.UtcNow,
                AuthenticatedAtUtc = DateTime.UtcNow
            });

            await _db.SaveChangesAsync();

            // 8. Clear fail counter on success
            await _redis.DeleteAsync($"loginfail:{email}");

            await _audit.LogAsync(user.Id, AuditAction.LoginSuccess, user.Id.ToString());

            var isUniversityAccount = user.Role != UserRole.Student
                || user.StudentProfile is not null
                || await _db.Enrollments.AnyAsync(e => e.StudentId == user.Id);

            if (loginTransaction is not null) await loginTransaction.CommitAsync();
            return BuildResponse(user, accessToken, rawRefresh, isUniversityAccount);
        }
        catch (Exception ex) when (ex is not AppException)
        {
            _logger.LogError(ex, "Unhandled error during Login for {Email}", req.Email);
            throw;
        }
    }

    // ─── Refresh ───────────────────────────────────────────────────────────

    public async Task<AuthResponseDTO> RefreshAsync(RefreshRequest req)
    {
        var hashedToken = HashToken(req.RefreshToken);

        var storedToken = await _db.RefreshTokens
            .Include(rt => rt.User)
                .ThenInclude(u => u.StudentProfile)
            .Include(rt => rt.User)
                .ThenInclude(u => u.DoctorProfile)
            .FirstOrDefaultAsync(rt => rt.Token == hashedToken);

        if (storedToken is null)
        {
            await _audit.LogAsync(null, AuditAction.RefreshTokenReuse, isSuccess: false);
            throw new AppException("TOKEN_INVALID", "Refresh token is invalid.");
        }

        if (storedToken.ExpiresAt < DateTime.UtcNow)
        {
            await _audit.LogAsync(storedToken.UserId, AuditAction.RefreshFailed, isSuccess: false);
            _db.RefreshTokens.Remove(storedToken);
            await _db.SaveChangesAsync();
            throw new AppException("TOKEN_EXPIRED", "Refresh token has expired.");
        }

        if (!storedToken.User.IsActive)
        {
            var userTokens = await _db.RefreshTokens
                .Where(rt => rt.UserId == storedToken.UserId)
                .ToListAsync();
            _db.RefreshTokens.RemoveRange(userTokens);
            await _db.SaveChangesAsync();
            throw new AppException("FORBIDDEN", "This account is inactive.");
        }

        var user = storedToken.User;
        var authenticatedAtUtc = storedToken.AuthenticatedAtUtc == default ? storedToken.CreatedAt : storedToken.AuthenticatedAtUtc;
        var accessToken = _jwt.GenerateAccessToken(user.Id, user.Role.ToString(), user.Email, user.MustChangePassword, authenticatedAtUtc);
        var rawRefresh = JwtHelper.GenerateRefreshToken();
        var replacement = new RefreshToken
        {
            Id = Guid.NewGuid(),
            UserId = user.Id,
            Token = HashToken(rawRefresh),
            ExpiresAt = DateTime.UtcNow.AddDays(7),
            CreatedAt = DateTime.UtcNow,
            AuthenticatedAtUtc = authenticatedAtUtc
        };

        if (_db.Database.IsRelational())
        {
            await using var transaction = await _db.Database.BeginTransactionAsync();
            var consumed = await _db.RefreshTokens
                .Where(rt => rt.Token == hashedToken && rt.ExpiresAt > DateTime.UtcNow)
                .ExecuteDeleteAsync();
            if (consumed != 1)
                throw new AppException("TOKEN_INVALID", "Refresh token is invalid or has already been used.");

            _db.Entry(storedToken).State = EntityState.Detached;
            _db.RefreshTokens.Add(replacement);
            await _db.SaveChangesAsync();
            await transaction.CommitAsync();
        }
        else
        {
            _db.RefreshTokens.Remove(storedToken);
            _db.RefreshTokens.Add(replacement);
            await _db.SaveChangesAsync();
        }

        await _audit.LogAsync(user.Id, AuditAction.RefreshSucceeded);
        return BuildResponse(user, accessToken, rawRefresh);
    }

    // ─── Logout ────────────────────────────────────────────────────────────

    public async Task LogoutAsync(Guid userId, LogoutRequest req)
    {
        var hashedToken = HashToken(req.RefreshToken);
        var token = await _db.RefreshTokens
            .FirstOrDefaultAsync(rt => rt.Token == hashedToken && rt.UserId == userId);

        if (token is not null)
            _db.RefreshTokens.Remove(token);

        // Clear FCM token
        var user = await _db.Users.FindAsync(userId);
        if (user is not null)
            user.FcmToken = null;

        await _db.SaveChangesAsync();
        await _audit.LogAsync(userId, AuditAction.Logout);
    }

    // ─── FCM Token ─────────────────────────────────────────────────────────

    public async Task UpdateFcmTokenAsync(Guid userId, string fcmToken)
    {
        var user = await _db.Users.FindAsync(userId)
            ?? throw new AppException("NOT_FOUND", "User not found.");

        user.FcmToken = fcmToken;
        await _db.SaveChangesAsync();
        await _audit.LogAsync(userId, AuditAction.AdminActionOnUser, metadata: "{\"action\":\"fcm_token_updated\"}");
    }

    // ─── Device Reset Request ──────────────────────────────────────────────

    public async Task RequestDeviceResetAsync(Guid userId, DeviceChangeRequest req)
    {
        if (req is null || string.IsNullOrWhiteSpace(req.NewDeviceId) || req.NewDeviceId.Length > 256 ||
            string.IsNullOrWhiteSpace(req.DeviceFingerprint) || req.DeviceFingerprint.Length > 2000 ||
            string.IsNullOrWhiteSpace(req.Platform) || req.Platform.Length > 100)
            throw new AppException("VALIDATION_ERROR", "Valid device details are required.");

        _ = await _db.Users.FirstOrDefaultAsync(x => x.Id == userId && x.Role == UserRole.Student && x.IsActive && !x.SecurityReviewSuspended)
            ?? throw new AppException("FORBIDDEN", "An active student account is required.");
        var binding = await _db.DeviceBindings.FirstOrDefaultAsync(x => x.UserId == userId && x.IsActive)
            ?? throw new AppException("NOT_FOUND", "No active device binding exists.");
        if (binding.DeviceId == req.NewDeviceId)
            throw new AppException("VALIDATION_ERROR", "The requested device is already bound to this account.");
        if (await _db.DeviceBindings.AnyAsync(x => x.IsActive && x.DeviceId == req.NewDeviceId && x.UserId != userId))
            throw new AppException("DEVICE_MISMATCH", "The requested device is already bound to another account.");
        if (await _db.DeviceResetRequests.AnyAsync(x => x.UserId == userId && x.State == "Pending"))
            throw new AppException("CONFLICT", "A device change request is already pending review.");

        var now = DateTime.UtcNow;
        _db.DeviceResetRequests.Add(new DeviceResetRequest
        {
            Id = Guid.NewGuid(), UserId = userId, CurrentDeviceId = binding.DeviceId,
            NewDeviceId = req.NewDeviceId, DeviceFingerprint = req.DeviceFingerprint,
            Platform = req.Platform, State = "Pending", CreatedAtUtc = now
        });
        await _db.SaveChangesAsync();
        await _audit.LogAsync(userId, AuditAction.DeviceResetRequested, userId.ToString(),
            System.Text.Json.JsonSerializer.Serialize(new { newDeviceId = req.NewDeviceId, platform = req.Platform }));
    }

    // ─── Password Reset (Email OTP) ────────────────────────────────────────

    public async Task ForgotPasswordAsync(ForgotPasswordRequest req, CancellationToken cancellationToken = default)
    {
        if (req is null || string.IsNullOrWhiteSpace(req.Email))
            throw new AppException("VALIDATION_ERROR", "A valid email address is required.");

        var email = req.Email.Trim().ToLowerInvariant();
        if (email.Length > 256 || !MailAddress.TryCreate(email, out var parsed) || !string.Equals(parsed.Address, email, StringComparison.OrdinalIgnoreCase))
            throw new AppException("VALIDATION_ERROR", "A valid email address is required.");

        if (_emailService is null || !_emailService.IsConfigured || _emailTemplateRenderer is null)
            throw new AppException("EMAIL_DELIVERY_UNAVAILABLE", "Password reset email service is not configured.");

        var policy = _emailSettings.PasswordReset ?? new PasswordResetEmailSettings();
        var cooldownSeconds = Math.Clamp(policy.ResendCooldownSeconds, 15, 600);
        var maxRequestsPerHour = Math.Clamp(policy.MaxRequestsPerHour, 1, 20);
        var expiryMinutes = Math.Clamp(policy.CodeExpiryMinutes, 3, 60);

        var emailKey = HashToken(email);
        var cooldownKey = PasswordResetCooldownKey(emailKey);
        var hourlyKey = PasswordResetHourlyKey(emailKey);
        var otpKey = PasswordResetOtpKey(emailKey);
        var tokenKey = PasswordResetTokenKey(emailKey);
        var now = DateTime.UtcNow;

        // Enforce cooldown and hourly caps BEFORE looking up the user to avoid account-enumeration oracles.
        var cooldownAcquired = await _redis.SetIfNotExistsAsync(cooldownKey, "1", TimeSpan.FromSeconds(cooldownSeconds));
        if (!cooldownAcquired)
            throw new AppException("RESET_RATE_LIMITED", $"Please wait {cooldownSeconds} seconds before requesting another verification code.");

        var hourlyRecord = await ReadJsonAsync<PasswordResetHourlyWindow>(hourlyKey);
        if (hourlyRecord is not null && now < hourlyRecord.WindowEndUtc)
        {
            if (hourlyRecord.Count >= maxRequestsPerHour)
            {
                await _redis.DeleteAsync(cooldownKey);
                throw new AppException("RESET_RATE_LIMITED", "Too many password reset requests. Please try again later.");
            }
            var updatedHourly = hourlyRecord with { Count = hourlyRecord.Count + 1 };
            var remaining = hourlyRecord.WindowEndUtc - now;
            await _redis.SetAsync(hourlyKey, JsonSerializer.Serialize(updatedHourly), remaining > TimeSpan.FromSeconds(1) ? remaining : TimeSpan.FromSeconds(1));
        }
        else
        {
            var freshHourly = new PasswordResetHourlyWindow(1, now.AddHours(1));
            await _redis.SetAsync(hourlyKey, JsonSerializer.Serialize(freshHourly), TimeSpan.FromHours(1));
        }

        // Anti-enumeration: silently succeed if account does not exist, is deactivated, or is under security hold.
        var user = await _db.Users.AsNoTracking().FirstOrDefaultAsync(u => u.Email == email, cancellationToken);
        if (user is null || !user.IsActive || user.SecurityReviewSuspended)
        {
            _logger.LogDebug("Password reset requested for non-eligible account; returning generic response.");
            return;
        }

        var code = RandomNumberGenerator.GetInt32(0, 1_000_000).ToString("D6");
        var salt = Convert.ToHexString(RandomNumberGenerator.GetBytes(16)).ToLowerInvariant();
        var codeHash = ComputeOtpHash(salt, email, code);
        var expiresAtUtc = now.AddMinutes(expiryMinutes);

        var otpRecord = new PasswordResetOtpRecord(user.Id, salt, codeHash, 0, expiresAtUtc);
        await _redis.SetAsync(otpKey, JsonSerializer.Serialize(otpRecord), TimeSpan.FromMinutes(expiryMinutes));
        await _redis.DeleteAsync(tokenKey);

        var rendered = _emailTemplateRenderer.RenderPasswordResetCode(new PasswordResetEmailModel(
            user.FullName,
            user.Email,
            code,
            expiryMinutes,
            now,
            NormalizeLanguage(req.Language)));

        try
        {
            await _emailService.SendAsync(new EmailMessage(
                user.Email,
                user.FullName,
                rendered.Subject,
                rendered.HtmlBody,
                rendered.TextBody,
                "password-reset-otp",
                rendered.InlineImages), cancellationToken);
        }
        catch
        {
            // Clean up un-delivered OTP and cooldown so the user can retry once mail recovers.
            await _redis.DeleteAsync(otpKey);
            await _redis.DeleteAsync(cooldownKey);
            throw;
        }

        await _audit.LogAsync(user.Id, AuditAction.PasswordResetRequested, user.Id.ToString());
    }

    public async Task<VerifyResetCodeResponse> VerifyPasswordResetCodeAsync(VerifyResetCodeRequest req, CancellationToken cancellationToken = default)
    {
        if (req is null || string.IsNullOrWhiteSpace(req.Email) || string.IsNullOrWhiteSpace(req.Code))
            throw new AppException("RESET_CODE_INVALID", "The verification code is invalid or expired.");

        var email = req.Email.Trim().ToLowerInvariant();
        var userId = await VerifyAndConsumeOtpAsync(email, req.Code);

        var policy = _emailSettings.PasswordReset ?? new PasswordResetEmailSettings();
        var tokenExpiryMinutes = Math.Clamp(policy.ResetTokenExpiryMinutes, 3, 30);
        var expiresAtUtc = DateTime.UtcNow.AddMinutes(tokenExpiryMinutes);
        var rawToken = Convert.ToHexString(RandomNumberGenerator.GetBytes(32)).ToLowerInvariant();

        var emailKey = HashToken(email);
        var tokenRecord = new PasswordResetTokenRecord(userId, HashToken(rawToken), expiresAtUtc);
        await _redis.SetAsync(PasswordResetTokenKey(emailKey), JsonSerializer.Serialize(tokenRecord), TimeSpan.FromMinutes(tokenExpiryMinutes));

        return new VerifyResetCodeResponse(rawToken, expiresAtUtc);
    }

    public async Task ResetPasswordAsync(ResetPasswordRequest req, CancellationToken cancellationToken = default)
    {
        if (req is null || string.IsNullOrWhiteSpace(req.Email) || string.IsNullOrWhiteSpace(req.NewPassword))
            throw new AppException("VALIDATION_ERROR", "Email and new password are required.");

        if (req.NewPassword.Length < 8 ||
            Encoding.UTF8.GetByteCount(req.NewPassword) > 72 ||
            !Regex.IsMatch(req.NewPassword, @"[A-Z]") ||
            !Regex.IsMatch(req.NewPassword, @"\d"))
        {
            throw new AppException("VALIDATION_ERROR", "Password must be 8-72 UTF-8 bytes with 1 uppercase letter and 1 digit.");
        }

        var email = req.Email.Trim().ToLowerInvariant();
        var emailKey = HashToken(email);
        Guid verifiedUserId;

        if (!string.IsNullOrWhiteSpace(req.ResetToken))
        {
            verifiedUserId = await VerifyAndConsumeResetTokenAsync(emailKey, req.ResetToken.Trim());
        }
        else if (!string.IsNullOrWhiteSpace(req.Code))
        {
            verifiedUserId = await VerifyAndConsumeOtpAsync(email, req.Code);
        }
        else
        {
            throw new AppException("VALIDATION_ERROR", "Verification code or reset token is required.");
        }

        var user = await _db.Users.FirstOrDefaultAsync(u => u.Id == verifiedUserId && u.Email == email, cancellationToken);
        if (user is null || !user.IsActive || user.SecurityReviewSuspended)
            throw new AppException("FORBIDDEN", "This account cannot reset its password right now.");

        user.PasswordHash = BCrypt.Net.BCrypt.HashPassword(req.NewPassword, workFactor: 12);
        user.MustChangePassword = false;
        user.UpdatedAt = DateTime.UtcNow;

        var existingTokens = await _db.RefreshTokens.Where(rt => rt.UserId == user.Id).ToListAsync(cancellationToken);
        if (existingTokens.Count > 0)
            _db.RefreshTokens.RemoveRange(existingTokens);

        await _db.SaveChangesAsync(cancellationToken);

        // Clear any prior login lockout / failure counters and any remaining reset state.
        await _redis.DeleteAsync($"lockout:{email}");
        await _redis.DeleteAsync($"loginfail:{email}");
        await _redis.DeleteAsync(PasswordResetOtpKey(emailKey));
        await _redis.DeleteAsync(PasswordResetTokenKey(emailKey));

        await _audit.LogAsync(user.Id, AuditAction.PasswordResetCompleted, user.Id.ToString());

        // Best-effort confirmation email (never roll back an already committed password reset).
        var policy = _emailSettings.PasswordReset ?? new PasswordResetEmailSettings();
        if (policy.SendConfirmationEmail && _emailService is { IsConfigured: true } && _emailTemplateRenderer is not null)
        {
            try
            {
                var confirmation = _emailTemplateRenderer.RenderPasswordChangedConfirmation(new PasswordChangedEmailModel(
                    user.FullName,
                    user.Email,
                    DateTime.UtcNow,
                    NormalizeLanguage(req.Language)));

                await _emailService.SendAsync(new EmailMessage(
                    user.Email,
                    user.FullName,
                    confirmation.Subject,
                    confirmation.HtmlBody,
                    confirmation.TextBody,
                    "password-changed-confirmation",
                    confirmation.InlineImages), cancellationToken);
            }
            catch (Exception ex)
            {
                _logger.LogWarning(ex, "Password was reset for user {UserId}, but confirmation email failed to send.", user.Id);
            }
        }
    }

    private async Task<Guid> VerifyAndConsumeOtpAsync(string normalizedEmail, string rawCode)
    {
        var code = rawCode.Trim();
        if (code.Length != 6 || !code.All(char.IsAsciiDigit))
            throw new AppException("RESET_CODE_INVALID", "The verification code is invalid or expired.");

        var emailKey = HashToken(normalizedEmail);
        var otpKey = PasswordResetOtpKey(emailKey);
        var record = await ReadJsonAsync<PasswordResetOtpRecord>(otpKey);
        var now = DateTime.UtcNow;

        if (record is null || now > record.ExpiresAtUtc)
            throw new AppException("RESET_CODE_INVALID", "The verification code is invalid or expired.");

        var expectedHash = ComputeOtpHash(record.Salt, normalizedEmail, code);
        var matched = CryptographicOperations.FixedTimeEquals(
            Encoding.ASCII.GetBytes(record.CodeHash),
            Encoding.ASCII.GetBytes(expectedHash));

        if (!matched)
        {
            var policy = _emailSettings.PasswordReset ?? new PasswordResetEmailSettings();
            var maxAttempts = Math.Clamp(policy.MaxVerifyAttempts, 3, 10);
            var attempts = record.Attempts + 1;

            if (attempts >= maxAttempts)
            {
                await _redis.DeleteAsync(otpKey);
                await _audit.LogAsync(record.UserId, AuditAction.PasswordResetFailed, record.UserId.ToString(), "{\"reason\":\"max_attempts_exceeded\"}", isSuccess: false);
                throw new AppException("RESET_CODE_INVALID", "Too many incorrect attempts. Please request a new verification code.");
            }

            var remaining = record.ExpiresAtUtc - now;
            var updated = record with { Attempts = attempts };
            await _redis.SetAsync(otpKey, JsonSerializer.Serialize(updated), remaining > TimeSpan.FromSeconds(1) ? remaining : TimeSpan.FromSeconds(1));
            await _audit.LogAsync(record.UserId, AuditAction.PasswordResetFailed, record.UserId.ToString(), "{\"reason\":\"invalid_code\"}", isSuccess: false);
            throw new AppException("RESET_CODE_INVALID", "The verification code is invalid or expired.");
        }

        // Single-use: consume OTP immediately upon verification.
        await _redis.DeleteAsync(otpKey);
        return record.UserId;
    }

    private async Task<Guid> VerifyAndConsumeResetTokenAsync(string emailKey, string rawToken)
    {
        var tokenKey = PasswordResetTokenKey(emailKey);
        var record = await ReadJsonAsync<PasswordResetTokenRecord>(tokenKey);
        var now = DateTime.UtcNow;

        if (record is null || now > record.ExpiresAtUtc)
            throw new AppException("RESET_CODE_INVALID", "The reset session has expired. Please request a new verification code.");

        var providedHash = HashToken(rawToken);
        var matched = CryptographicOperations.FixedTimeEquals(
            Encoding.ASCII.GetBytes(record.TokenHash),
            Encoding.ASCII.GetBytes(providedHash));

        if (!matched)
        {
            await _audit.LogAsync(record.UserId, AuditAction.PasswordResetFailed, record.UserId.ToString(), "{\"reason\":\"invalid_reset_token\"}", isSuccess: false);
            throw new AppException("RESET_CODE_INVALID", "The reset session is invalid or has expired.");
        }

        await _redis.DeleteAsync(tokenKey);
        return record.UserId;
    }

    private async Task<T?> ReadJsonAsync<T>(string key) where T : class
    {
        var json = await _redis.GetAsync(key);
        if (string.IsNullOrWhiteSpace(json)) return null;
        try { return JsonSerializer.Deserialize<T>(json); }
        catch { return null; }
    }

    private static string PasswordResetOtpKey(string emailKey) => $"auth:pwdreset:otp:{emailKey}";
    private static string PasswordResetTokenKey(string emailKey) => $"auth:pwdreset:token:{emailKey}";
    private static string PasswordResetCooldownKey(string emailKey) => $"auth:pwdreset:cooldown:{emailKey}";
    private static string PasswordResetHourlyKey(string emailKey) => $"auth:pwdreset:hourly:{emailKey}";

    private static string ComputeOtpHash(string salt, string normalizedEmail, string code)
        => HashToken($"{salt}:{normalizedEmail}:{code}");

    private static string NormalizeLanguage(string? language)
        => !string.IsNullOrWhiteSpace(language) && language.Trim().StartsWith("en", StringComparison.OrdinalIgnoreCase)
            ? "en"
            : "ar";

    private sealed record PasswordResetOtpRecord(Guid UserId, string Salt, string CodeHash, int Attempts, DateTime ExpiresAtUtc);
    private sealed record PasswordResetTokenRecord(Guid UserId, string TokenHash, DateTime ExpiresAtUtc);
    private sealed record PasswordResetHourlyWindow(int Count, DateTime WindowEndUtc);

    // ─── Helpers ───────────────────────────────────────────────────────────

    private static string HashToken(string rawToken)
    {
        var bytes = SHA256.HashData(Encoding.UTF8.GetBytes(rawToken));
        return Convert.ToHexString(bytes).ToLowerInvariant();
    }

    private static AuthResponseDTO BuildResponse(User user, string accessToken, string rawRefresh, bool isUniversityAccount = true)
    {
        var isProfileComplete = user.Role switch
        {
            // Personal accounts skip university faculty/course onboarding completely;
            // University accounts are provisioned by Admin/Doctor with StudentProfile.
            UserRole.Student => !isUniversityAccount || user.StudentProfile != null,
            UserRole.Doctor => user.DoctorProfile != null,
            UserRole.TeachingAssistant => user.DoctorProfile != null,
            _ => true
        };

        return new AuthResponseDTO(
            new UserDTO(
                user.Id,
                user.Email,
                user.FullName,
                user.Role.ToString(),
                user.AvatarUrl,
                isProfileComplete,
                user.CreatedAt,
                user.StudentProfile?.StudentId,
                user.StudentProfile?.Department ?? user.DoctorProfile?.Department,
                user.StudentProfile?.Year,
                user.DoctorProfile?.Title,
                user.StudentProfile?.FacultyName,
                user.StudentProfile?.SectionGroup,
                user.MustChangePassword,
                isUniversityAccount,
                isUniversityAccount ? "University" : "Personal"),
            accessToken,
            rawRefresh);
    }
}
