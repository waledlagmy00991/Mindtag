using System.Reflection;
using System.Text.RegularExpressions;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.DataProtection;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Caching.Memory;
using Microsoft.Extensions.FileProviders;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Logging.Abstractions;
using Microsoft.Extensions.Options;
using Mindtag.API.Controllers;
using Mindtag.Core.DTOs.Auth;
using Mindtag.Core.Entities;
using Mindtag.Core.Enums;
using Mindtag.Core.Exceptions;
using Mindtag.Core.Interfaces;
using Mindtag.Core.Settings;
using Mindtag.Infrastructure.Data;
using Mindtag.Infrastructure.Services;
using Mindtag.Infrastructure.Services.Email;
using Xunit;

namespace Mindtag.Tests;

public sealed class PasswordResetEmailTests
{
    [Fact]
    public async Task Forgot_verify_and_reset_password_full_flow_updates_hash_revokes_tokens_clears_lockout_and_sends_confirmation()
    {
        await using var db = CreateDb();
        var redis = CreateRedis();
        var emailSink = new RecordingEmailService();
        var audit = new RecordingAuditLogService();
        var user = new User
        {
            Id = Guid.NewGuid(),
            Email = "student@nmu.edu.eg",
            FullName = "أحمد محمد",
            PasswordHash = BCrypt.Net.BCrypt.HashPassword("OldPass123", workFactor: 4),
            Role = UserRole.Student,
            IsActive = true,
            MustChangePassword = true
        };
        db.Users.Add(user);
        db.RefreshTokens.Add(new RefreshToken
        {
            Id = Guid.NewGuid(),
            UserId = user.Id,
            Token = "existing-session-hash",
            ExpiresAt = DateTime.UtcNow.AddDays(5),
            CreatedAt = DateTime.UtcNow
        });
        await db.SaveChangesAsync();

        // Simulate prior login lockout before forgot-password recovery
        await redis.SetAsync($"lockout:{user.Email}", "1", TimeSpan.FromMinutes(15));
        await redis.SetAsync($"loginfail:{user.Email}", "9", TimeSpan.FromMinutes(15));

        var service = CreateAuthService(db, redis, emailSink, audit);

        // 1. Request reset code
        await service.ForgotPasswordAsync(new ForgotPasswordRequest("  STUDENT@nmu.edu.eg ", "ar"));

        var otpEmail = Assert.Single(emailSink.Messages);
        Assert.Equal("student@nmu.edu.eg", otpEmail.ToEmail);
        Assert.Equal("password-reset-otp", otpEmail.Category);
        Assert.Contains("dir=\"rtl\"", otpEmail.HtmlBody);
        Assert.Contains("أحمد محمد", otpEmail.HtmlBody);

        var codeMatch = Regex.Match(otpEmail.TextBody, @"\b(\d{6})\b");
        Assert.True(codeMatch.Success, "Expected a 6-digit verification code in email body.");
        var code = codeMatch.Groups[1].Value;

        // 2. Verify code -> returns single-use reset token
        var verifyResult = await service.VerifyPasswordResetCodeAsync(new VerifyResetCodeRequest(user.Email, code));
        Assert.False(string.IsNullOrWhiteSpace(verifyResult.ResetToken));
        Assert.True(verifyResult.ExpiresAtUtc > DateTime.UtcNow);

        // OTP cannot be replayed after verification
        var replayError = await Assert.ThrowsAsync<AppException>(() =>
            service.VerifyPasswordResetCodeAsync(new VerifyResetCodeRequest(user.Email, code)));
        Assert.Equal("RESET_CODE_INVALID", replayError.ErrorCode);

        // 3. Complete password reset
        await service.ResetPasswordAsync(new ResetPasswordRequest(user.Email, "NewStrong99", ResetToken: verifyResult.ResetToken, Language: "ar"));

        // Verify password updated, MustChangePassword cleared, refresh tokens revoked, lockout cleared
        var reloaded = await db.Users.AsNoTracking().SingleAsync(u => u.Id == user.Id);
        Assert.True(BCrypt.Net.BCrypt.Verify("NewStrong99", reloaded.PasswordHash));
        Assert.False(reloaded.MustChangePassword);
        Assert.Empty(await db.RefreshTokens.ToListAsync());
        Assert.Null(await redis.GetAsync($"lockout:{user.Email}"));
        Assert.Null(await redis.GetAsync($"loginfail:{user.Email}"));

        // Confirmation email sent
        Assert.Equal(2, emailSink.Messages.Count);
        Assert.Equal("password-changed-confirmation", emailSink.Messages[1].Category);

        // Reset token cannot be replayed
        var tokenReplay = await Assert.ThrowsAsync<AppException>(() =>
            service.ResetPasswordAsync(new ResetPasswordRequest(user.Email, "AnotherPass99", ResetToken: verifyResult.ResetToken)));
        Assert.Equal("RESET_CODE_INVALID", tokenReplay.ErrorCode);

        // Audit trail captured
        Assert.Contains(audit.Actions, a => a.Action == AuditAction.PasswordResetRequested && a.UserId == user.Id);
        Assert.Contains(audit.Actions, a => a.Action == AuditAction.PasswordResetCompleted && a.UserId == user.Id);
    }

    [Fact]
    public async Task Reset_password_direct_two_step_with_code_succeeds_and_is_single_use()
    {
        await using var db = CreateDb();
        var redis = CreateRedis();
        var emailSink = new RecordingEmailService();
        var user = new User
        {
            Id = Guid.NewGuid(),
            Email = "direct@university.edu",
            FullName = "Sara Ali",
            PasswordHash = BCrypt.Net.BCrypt.HashPassword("OldPass123", workFactor: 4),
            Role = UserRole.Student,
            IsActive = true
        };
        db.Users.Add(user);
        await db.SaveChangesAsync();

        var service = CreateAuthService(db, redis, emailSink, new RecordingAuditLogService());
        await service.ForgotPasswordAsync(new ForgotPasswordRequest(user.Email, "en"));

        var code = Regex.Match(emailSink.Messages[0].TextBody, @"\b(\d{6})\b").Groups[1].Value;
        await service.ResetPasswordAsync(new ResetPasswordRequest(user.Email, "DirectReset1", Code: code, Language: "en"));

        var updated = await db.Users.AsNoTracking().SingleAsync(u => u.Id == user.Id);
        Assert.True(BCrypt.Net.BCrypt.Verify("DirectReset1", updated.PasswordHash));

        // Second attempt with the same code fails
        var replay = await Assert.ThrowsAsync<AppException>(() =>
            service.ResetPasswordAsync(new ResetPasswordRequest(user.Email, "DirectReset2", Code: code)));
        Assert.Equal("RESET_CODE_INVALID", replay.ErrorCode);
    }

    [Fact]
    public async Task Forgot_password_does_not_enumerate_unknown_or_inactive_or_suspended_accounts()
    {
        await using var db = CreateDb();
        db.Users.AddRange(
            new User { Id = Guid.NewGuid(), Email = "inactive@university.edu", FullName = "Inactive", PasswordHash = "x", Role = UserRole.Student, IsActive = false },
            new User { Id = Guid.NewGuid(), Email = "suspended@university.edu", FullName = "Suspended", PasswordHash = "x", Role = UserRole.Student, IsActive = true, SecurityReviewSuspended = true }
        );
        await db.SaveChangesAsync();

        var emailSink = new RecordingEmailService();
        var service = CreateAuthService(db, CreateRedis(), emailSink, new RecordingAuditLogService());

        await service.ForgotPasswordAsync(new ForgotPasswordRequest("nobody@university.edu", "ar"));
        await service.ForgotPasswordAsync(new ForgotPasswordRequest("inactive@university.edu", "ar"));
        await service.ForgotPasswordAsync(new ForgotPasswordRequest("suspended@university.edu", "ar"));

        Assert.Empty(emailSink.Messages);
    }

    [Fact]
    public async Task Forgot_password_enforces_resend_cooldown_even_for_unknown_email()
    {
        await using var db = CreateDb();
        var redis = CreateRedis();
        var service = CreateAuthService(db, redis, new RecordingEmailService(), new RecordingAuditLogService());

        await service.ForgotPasswordAsync(new ForgotPasswordRequest("ghost@university.edu", "en"));
        var ex = await Assert.ThrowsAsync<AppException>(() =>
            service.ForgotPasswordAsync(new ForgotPasswordRequest("ghost@university.edu", "en")));

        Assert.Equal("RESET_RATE_LIMITED", ex.ErrorCode);
    }

    [Fact]
    public async Task Verify_code_invalidates_otp_after_max_failed_attempts()
    {
        await using var db = CreateDb();
        var redis = CreateRedis();
        var emailSink = new RecordingEmailService();
        var user = new User
        {
            Id = Guid.NewGuid(),
            Email = "brute@university.edu",
            FullName = "Brute Test",
            PasswordHash = "unused",
            Role = UserRole.Student,
            IsActive = true
        };
        db.Users.Add(user);
        await db.SaveChangesAsync();

        var service = CreateAuthService(db, redis, emailSink, new RecordingAuditLogService());
        await service.ForgotPasswordAsync(new ForgotPasswordRequest(user.Email, "en"));
        var validCode = Regex.Match(emailSink.Messages[0].TextBody, @"\b(\d{6})\b").Groups[1].Value;
        var wrongCode = validCode == "000000" ? "111111" : "000000";

        for (var i = 0; i < 5; i++)
        {
            var err = await Assert.ThrowsAsync<AppException>(() =>
                service.VerifyPasswordResetCodeAsync(new VerifyResetCodeRequest(user.Email, wrongCode)));
            Assert.Equal("RESET_CODE_INVALID", err.ErrorCode);
        }

        // Now even the original valid code must be rejected because the OTP was invalidated
        var afterLock = await Assert.ThrowsAsync<AppException>(() =>
            service.VerifyPasswordResetCodeAsync(new VerifyResetCodeRequest(user.Email, validCode)));
        Assert.Equal("RESET_CODE_INVALID", afterLock.ErrorCode);
    }

    [Fact]
    public async Task Reset_password_rejects_weak_password_without_consuming_valid_reset_token()
    {
        await using var db = CreateDb();
        var redis = CreateRedis();
        var emailSink = new RecordingEmailService();
        var user = new User
        {
            Id = Guid.NewGuid(),
            Email = "weak@university.edu",
            FullName = "Weak Check",
            PasswordHash = BCrypt.Net.BCrypt.HashPassword("Initial123", workFactor: 4),
            Role = UserRole.Student,
            IsActive = true
        };
        db.Users.Add(user);
        await db.SaveChangesAsync();

        var service = CreateAuthService(db, redis, emailSink, new RecordingAuditLogService());
        await service.ForgotPasswordAsync(new ForgotPasswordRequest(user.Email, "en"));
        var code = Regex.Match(emailSink.Messages[0].TextBody, @"\b(\d{6})\b").Groups[1].Value;
        var verified = await service.VerifyPasswordResetCodeAsync(new VerifyResetCodeRequest(user.Email, code));

        // Weak password fails validation
        var weakErr = await Assert.ThrowsAsync<AppException>(() =>
            service.ResetPasswordAsync(new ResetPasswordRequest(user.Email, "lowercaseonly", ResetToken: verified.ResetToken)));
        Assert.Equal("VALIDATION_ERROR", weakErr.ErrorCode);

        // Same reset token still works with a valid password
        await service.ResetPasswordAsync(new ResetPasswordRequest(user.Email, "ValidPass9", ResetToken: verified.ResetToken));
        var updated = await db.Users.AsNoTracking().SingleAsync(u => u.Id == user.Id);
        Assert.True(BCrypt.Net.BCrypt.Verify("ValidPass9", updated.PasswordHash));
    }

    [Fact]
    public async Task Forgot_password_fails_closed_when_email_service_is_unconfigured()
    {
        await using var db = CreateDb();
        var unconfiguredEmail = new RecordingEmailService { IsConfigured = false };
        var service = CreateAuthService(db, CreateRedis(), unconfiguredEmail, new RecordingAuditLogService());

        var ex = await Assert.ThrowsAsync<AppException>(() =>
            service.ForgotPasswordAsync(new ForgotPasswordRequest("student@university.edu", "ar")));

        Assert.Equal("EMAIL_DELIVERY_UNAVAILABLE", ex.ErrorCode);
    }

    [Fact]
    public async Task Email_service_fails_closed_in_production_when_only_dev_preview_is_configured()
    {
        var settings = Options.Create(new EmailSettings { Provider = "DevelopmentPreview" });
        var prodEnv = new FakeHostEnvironment { EnvironmentName = Environments.Production };
        var emailService = new EmailService(settings, new DummyHttpClientFactory(), prodEnv, NullLogger<EmailService>.Instance);

        Assert.False(emailService.IsConfigured);
        var ex = await Assert.ThrowsAsync<AppException>(() =>
            emailService.SendAsync(new EmailMessage("student@university.edu", "Student", "Code", "<p>123456</p>", "123456")));
        Assert.Equal("EMAIL_DELIVERY_UNAVAILABLE", ex.ErrorCode);
    }

    [Fact]
    public void Email_template_renderer_escapes_html_and_renders_bilingual_rtl_and_ltr_templates()
    {
        var renderer = new EmailTemplateRenderer(Options.Create(new EmailSettings
        {
            SupportEmail = "support@mindtag.edu",
            BrandSubtitleAr = "منصة الحضور الذكي والخدمات الجامعية",
            BrandSubtitleEn = "University Smart Attendance & Academic Platform"
        }));

        var arEmail = renderer.RenderPasswordResetCode(new PasswordResetEmailModel(
            RecipientName: "<script>alert(1)</script> طارق",
            RecipientEmail: "tarek@nmu.edu.eg",
            VerificationCode: "482915",
            ExpiryMinutes: 10,
            RequestedAtUtc: new DateTime(2026, 12, 10, 10, 30, 0, DateTimeKind.Utc),
            Language: "ar"));

        Assert.Contains("dir=\"rtl\"", arEmail.HtmlBody);
        Assert.Contains("482915", arEmail.HtmlBody);
        Assert.Contains("482915", arEmail.TextBody);
        Assert.Contains("cid:mindtag-logo-light", arEmail.HtmlBody);
        Assert.Contains("cid:mindtag-logo-dark", arEmail.HtmlBody);
        Assert.DoesNotContain("<script>", arEmail.HtmlBody);
        Assert.Contains("&lt;script&gt;", arEmail.HtmlBody);
        Assert.DoesNotContain("&#9201;", arEmail.HtmlBody);
        Assert.DoesNotContain("&#128274;", arEmail.HtmlBody);
        Assert.DoesNotContain("&#9888;", arEmail.HtmlBody);
        Assert.NotNull(arEmail.InlineImages);
        Assert.Equal(2, arEmail.InlineImages!.Count);
        Assert.All(arEmail.InlineImages, img =>
        {
            Assert.True(img.Content.Length > 1000);
            Assert.Equal(0x89, img.Content[0]);
            Assert.Equal((byte)'P', img.Content[1]);
            Assert.Equal((byte)'N', img.Content[2]);
            Assert.Equal((byte)'G', img.Content[3]);
        });

        var enEmail = renderer.RenderPasswordResetCode(new PasswordResetEmailModel(
            RecipientName: "Nour Hassan",
            RecipientEmail: "nour@university.edu",
            VerificationCode: "917304",
            ExpiryMinutes: 10,
            RequestedAtUtc: new DateTime(2026, 12, 10, 10, 30, 0, DateTimeKind.Utc),
            Language: "en"));

        Assert.Contains("dir=\"ltr\"", enEmail.HtmlBody);
        Assert.Contains("917304", enEmail.HtmlBody);
        Assert.Contains("Reset your password", enEmail.HtmlBody);

        var confirmAr = renderer.RenderPasswordChangedConfirmation(new PasswordChangedEmailModel(
            RecipientName: "طارق",
            RecipientEmail: "tarek@nmu.edu.eg",
            ChangedAtUtc: new DateTime(2026, 12, 10, 10, 35, 0, DateTimeKind.Utc),
            Language: "ar"));
        Assert.Contains("تم تحديث كلمة المرور بنجاح", confirmAr.HtmlBody);
    }

    [Theory]
    [InlineData(nameof(AuthController.ForgotPassword))]
    [InlineData(nameof(AuthController.VerifyResetCode))]
    [InlineData(nameof(AuthController.ResetPassword))]
    public void Auth_password_reset_endpoints_are_explicitly_allow_anonymous(string actionName)
    {
        var method = typeof(AuthController).GetMethod(actionName)!;
        Assert.NotEmpty(method.GetCustomAttributes<AllowAnonymousAttribute>(inherit: true));
    }

    private static AppDbContext CreateDb() => new(new DbContextOptionsBuilder<AppDbContext>()
        .UseInMemoryDatabase(Guid.NewGuid().ToString()).Options);

    private static MemoryCacheRedisService CreateRedis() => new(new MemoryCache(new MemoryCacheOptions()));

    private static AuthService CreateAuthService(
        AppDbContext db,
        IRedisService redis,
        IEmailService emailService,
        IAuditLogService audit)
    {
        var settings = Options.Create(new EmailSettings());
        var renderer = new EmailTemplateRenderer(settings);
        return new AuthService(
            db,
            null!,
            redis,
            audit,
            null!,
            DataProtectionProvider.Create("Mindtag.Tests"),
            NullLogger<AuthService>.Instance,
            emailService,
            renderer,
            settings);
    }

    private sealed class RecordingEmailService : IEmailService
    {
        public bool IsConfigured { get; set; } = true;
        public List<EmailMessage> Messages { get; } = new();

        public Task SendAsync(EmailMessage message, CancellationToken cancellationToken = default)
        {
            Messages.Add(message);
            return Task.CompletedTask;
        }
    }

    private sealed class RecordingAuditLogService : IAuditLogService
    {
        public List<(Guid? UserId, AuditAction Action, bool IsSuccess)> Actions { get; } = new();

        public Task LogAsync(Guid? userId, AuditAction action, string? targetId = null, string? metadata = null, bool isSuccess = true)
        {
            Actions.Add((userId, action, isSuccess));
            return Task.CompletedTask;
        }
    }

    private sealed class DummyHttpClientFactory : IHttpClientFactory
    {
        public HttpClient CreateClient(string name) => new();
    }

    private sealed class FakeHostEnvironment : IHostEnvironment
    {
        public string EnvironmentName { get; set; } = Environments.Development;
        public string ApplicationName { get; set; } = "Mindtag.Tests";
        public string ContentRootPath { get; set; } = Path.GetTempPath();
        public IFileProvider ContentRootFileProvider { get; set; } = new NullFileProvider();
    }
}
