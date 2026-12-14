using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using Microsoft.AspNetCore.DataProtection;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Caching.Memory;
using Microsoft.Extensions.Logging.Abstractions;
using Mindtag.Core.Entities;
using Mindtag.Core.DTOs.Auth;
using Mindtag.Core.Exceptions;
using Mindtag.Core.Enums;
using Mindtag.Core.Interfaces;
using Mindtag.Infrastructure.Services;
using Mindtag.Infrastructure.Data;
using Xunit;

namespace Mindtag.Tests;

public sealed class SecurityCenterTests
{
    [Fact]
    public async Task Student_device_conflict_suspends_both_accounts_and_revokes_refresh_tokens()
    {
        await using var db = CreateDb();
        var first = new User { Id = Guid.NewGuid(), Email = "first@university.edu", FullName = "First", PasswordHash = BCrypt.Net.BCrypt.HashPassword("password"), Role = UserRole.Student };
        var second = new User { Id = Guid.NewGuid(), Email = "second@university.edu", FullName = "Second", PasswordHash = BCrypt.Net.BCrypt.HashPassword("password"), Role = UserRole.Student };
        db.Users.AddRange(first, second);
        db.DeviceBindings.Add(new DeviceBinding { Id = Guid.NewGuid(), UserId = first.Id, DeviceId = "shared-device", DeviceFingerprint = "{}", Platform = "web", IsActive = true });
        db.RefreshTokens.AddRange(
            new RefreshToken { Id = Guid.NewGuid(), UserId = first.Id, Token = "first-token", ExpiresAt = DateTime.UtcNow.AddDays(1), CreatedAt = DateTime.UtcNow },
            new RefreshToken { Id = Guid.NewGuid(), UserId = second.Id, Token = "second-token", ExpiresAt = DateTime.UtcNow.AddDays(1), CreatedAt = DateTime.UtcNow });
        await db.SaveChangesAsync();
        var service = CreateAuthService(db, CreateRedis());

        var error = await Assert.ThrowsAsync<AppException>(() => service.LoginAsync(new LoginRequest(second.Email, "password", "shared-device", "{}", "web")));

        Assert.Equal("ACCOUNT_REVIEW_SUSPENDED", error.ErrorCode);
        Assert.True(first.SecurityReviewSuspended);
        Assert.True(second.SecurityReviewSuspended);
        Assert.Empty(await db.RefreshTokens.ToListAsync());
        var item = Assert.Single(await db.DeviceSecurityCases.ToListAsync());
        Assert.Equal("Pending", item.State);
        Assert.Equal(first.Id, item.FirstUserId);
        Assert.Equal(second.Id, item.SecondUserId);
    }

    [Fact]
    public async Task Device_change_request_is_pending_and_does_not_change_active_binding()
    {
        await using var db = CreateDb();
        var student = new User { Id = Guid.NewGuid(), Email = "change@university.edu", FullName = "Student", PasswordHash = "unused", Role = UserRole.Student };
        var binding = new DeviceBinding { Id = Guid.NewGuid(), UserId = student.Id, DeviceId = "old-device", DeviceFingerprint = "old", Platform = "android", IsActive = true };
        db.Users.Add(student);
        db.DeviceBindings.Add(binding);
        await db.SaveChangesAsync();
        var service = CreateAuthService(db, CreateRedis());

        await service.RequestDeviceResetAsync(student.Id, new DeviceChangeRequest("new-device", "{\"model\":\"test\"}", "android"));

        var request = Assert.Single(await db.DeviceResetRequests.ToListAsync());
        Assert.Equal("Pending", request.State);
        Assert.Equal("old-device", binding.DeviceId);
        Assert.Equal("new-device", request.NewDeviceId);
    }

    [Fact]
    public void Totp_rejects_malformed_codes()
    {
        Assert.False(TotpService.Verify(TotpService.NewSecret(), "12345", DateTime.UtcNow));
        Assert.False(TotpService.Verify(TotpService.NewSecret(), "12x456", DateTime.UtcNow));
    }

    [Fact]
    public void Totp_matches_current_counter_and_rejects_replayed_counter()
    {
        var secret = TotpService.NewSecret();
        var now = DateTime.UtcNow;
        var counter = new DateTimeOffset(now).ToUnixTimeSeconds() / 30;
        var code = TotpService.GenerateCode(secret, counter);
        Assert.False(TotpService.TryVerify(secret, "", now, out _));
        Assert.True(TotpService.TryVerify(secret, code, now, out var matchedCounter));
        Assert.Equal(counter, matchedCounter);
        Assert.True(TotpService.TryVerify(secret, code, now, out var replayedCounter));
        Assert.False(replayedCounter > matchedCounter);
    }

    [Fact]
    public void Totp_secret_is_a_32_character_base32_value()
    {
        var secret = TotpService.NewSecret();
        Assert.Equal(32, secret.Length);
        Assert.All(secret, character => Assert.Contains(character, "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567"));
        var counter = DateTimeOffset.UtcNow.ToUnixTimeSeconds() / 30;
        Assert.True(TotpService.TryVerify(secret, TotpService.GenerateCode(secret, counter), DateTime.UtcNow, out _));
    }

    [Fact]
    public async Task Step_up_accepts_a_totp_counter_only_once()
    {
        await using var db = CreateDb();
        var redis = CreateRedis();
        var user = await SeedTotpUser(db);
        var service = CreateAuthService(db, redis);
        var secret = "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA";
        var protector = DataProtectionProvider.Create("Mindtag.Tests").CreateProtector("Mindtag.Auth.Totp.v1");
        user.TotpSecretProtected = protector.Protect(secret);
        await db.SaveChangesAsync();
        var now = DateTime.UtcNow;
        var code = TotpService.GenerateCode(secret, new DateTimeOffset(now).ToUnixTimeSeconds() / 30);

        await service.VerifyTotpStepUpAsync(user.Id, code);
        var error = await Assert.ThrowsAsync<AppException>(() => service.VerifyTotpStepUpAsync(user.Id, code));

        Assert.Equal("INVALID_CODE", error.ErrorCode);
    }

    [Fact]
    public async Task Recovery_code_can_be_consumed_only_once()
    {
        await using var db = CreateDb();
        var userId = Guid.NewGuid();
        const string recoveryCode = "A1B2C3D4E5";
        var recoveryHash = Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(recoveryCode))).ToLowerInvariant();
        var user = new User
        {
            Id = userId,
            Email = "totp@university.edu",
            FullName = "TOTP Test",
            PasswordHash = "unused",
            Role = UserRole.Admin,
            TotpEnabled = true,
            TotpSecretProtected = DataProtectionProvider.Create("Mindtag.Tests").CreateProtector("Mindtag.Auth.Totp.v1").Protect(TotpService.NewSecret()),
            TotpRecoveryCodeHashes = JsonSerializer.Serialize(new[] { recoveryHash })
        };
        db.Users.Add(user);
        await db.SaveChangesAsync();
        var service = CreateAuthService(db, CreateRedis());

        await service.VerifyTotpStepUpAsync(userId, recoveryCode);
        var error = await Assert.ThrowsAsync<AppException>(() => service.VerifyTotpStepUpAsync(userId, recoveryCode));

        Assert.Equal("INVALID_CODE", error.ErrorCode);
        var persisted = await db.Users.AsNoTracking().SingleAsync(x => x.Id == userId);
        Assert.Empty(JsonSerializer.Deserialize<string[]>(persisted.TotpRecoveryCodeHashes!)!);
    }

    [Fact]
    public async Task Step_up_is_rate_limited_after_five_attempts()
    {
        await using var db = CreateDb();
        var user = await SeedTotpUser(db);
        var service = CreateAuthService(db, CreateRedis());

        for (var attempt = 0; attempt < 5; attempt++)
            await Assert.ThrowsAsync<AppException>(() => service.VerifyTotpStepUpAsync(user.Id, "000000"));
        var error = await Assert.ThrowsAsync<AppException>(() => service.VerifyTotpStepUpAsync(user.Id, "000000"));

        Assert.Equal("TOTP_RATE_LIMITED", error.ErrorCode);
    }

    [Fact]
    public void Alert_rules_are_bounded_and_include_high_risk_events()
    {
        var rules = SecurityAlertService.GetRules();
        Assert.Contains(AuditAction.LoginFailure, rules.Keys);
        Assert.Contains(AuditAction.RefreshTokenReuse, rules.Keys);
        Assert.All(rules.Values, rule => Assert.InRange(rule.Threshold, 1, 100));
    }

    [Fact]
    public async Task Alert_events_deduplicate_and_append_each_occurrence()
    {
        await using var db = CreateDb();
        var userId = Guid.NewGuid();
        var now = DateTime.UtcNow;
        for (var index = 0; index < 4; index++)
            db.AuditLogs.Add(new AuditLog
            {
                Id = Guid.NewGuid(), UserId = userId, Action = AuditAction.LoginFailure,
                CreatedAt = now.AddSeconds(-5 + index), IsSuccess = false
            });
        await db.SaveChangesAsync();
        var service = new SecurityAlertService(db, NullLogger<SecurityAlertService>.Instance);

        var first = new AuditLog { Id = Guid.NewGuid(), UserId = userId, Action = AuditAction.LoginFailure, CreatedAt = now, IsSuccess = false };
        db.AuditLogs.Add(first);
        await db.SaveChangesAsync();
        await service.EvaluateAsync(first);
        var second = new AuditLog { Id = Guid.NewGuid(), UserId = userId, Action = AuditAction.LoginFailure, CreatedAt = now.AddSeconds(1), IsSuccess = false };
        db.AuditLogs.Add(second);
        await db.SaveChangesAsync();
        await service.EvaluateAsync(second);

        var alert = Assert.Single(await db.SecurityAlerts.ToListAsync());
        Assert.Equal(2, alert.OccurrenceCount);
        Assert.Equal(2, await db.SecurityAlertEvents.CountAsync(x => x.AlertId == alert.Id));
        Assert.Single(await db.SecurityAlertDeliveries.ToListAsync());
    }

    [Fact]
    public async Task Alert_action_history_rejects_tracked_update_and_delete()
    {
        await using var db = CreateDb();
        var action = new SecurityAlertAction
        {
            Id = Guid.NewGuid(), AlertId = Guid.NewGuid(), Action = "Acknowledged", CreatedAtUtc = DateTime.UtcNow
        };
        db.SecurityAlertActions.Add(action);
        await db.SaveChangesAsync();

        action.Note = "altered";
        await Assert.ThrowsAsync<InvalidOperationException>(() => db.SaveChangesAsync());
        db.Entry(action).State = EntityState.Unchanged;
        db.SecurityAlertActions.Remove(action);

        await Assert.ThrowsAsync<InvalidOperationException>(() => db.SaveChangesAsync());
    }

    private static AppDbContext CreateDb() => new(new DbContextOptionsBuilder<AppDbContext>()
        .UseInMemoryDatabase(Guid.NewGuid().ToString()).Options);

    private static MemoryCacheRedisService CreateRedis() => new(new MemoryCache(new MemoryCacheOptions()));

    private static async Task<User> SeedTotpUser(AppDbContext db)
    {
        var protector = DataProtectionProvider.Create("Mindtag.Tests").CreateProtector("Mindtag.Auth.Totp.v1");
        var user = new User
        {
            Id = Guid.NewGuid(),
            Email = "totp@university.edu",
            FullName = "TOTP Test",
            PasswordHash = "unused",
            Role = UserRole.Admin,
            TotpEnabled = true,
            TotpSecretProtected = protector.Protect(TotpService.NewSecret())
        };
        db.Users.Add(user);
        await db.SaveChangesAsync();
        return user;
    }

    private static AuthService CreateAuthService(AppDbContext db, IRedisService redis) => new(
        db, null!, redis, new NoopAuditLogService(), null!,
        DataProtectionProvider.Create("Mindtag.Tests"), NullLogger<AuthService>.Instance);

    private sealed class NoopAuditLogService : IAuditLogService
    {
        public Task LogAsync(Guid? userId, AuditAction action, string? targetId = null, string? metadata = null, bool isSuccess = true)
            => Task.CompletedTask;
    }
}
