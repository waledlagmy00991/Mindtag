using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Options;
using Microsoft.Extensions.Logging.Abstractions;
using Microsoft.AspNetCore.DataProtection;
using Mindtag.Core.DTOs.Assistant;
using Mindtag.Core.DTOs.Auth;
using Mindtag.Core.Entities;
using Mindtag.Core.Exceptions;
using Mindtag.Core.Interfaces;
using Mindtag.Core.Settings;
using Mindtag.Infrastructure.Data;
using Mindtag.Infrastructure.Services;
using Mindtag.Infrastructure.Services.Assistant;
using Mindtag.Infrastructure.Utils;
using Xunit;

namespace Mindtag.Tests;

public sealed class AssistantActionSafetyTests
{
    [Fact]
    public void Refresh_tokens_use_256_bits_of_random_entropy()
    {
        var tokens = Enumerable.Range(0, 4).Select(_ => JwtHelper.GenerateRefreshToken()).ToArray();

        Assert.All(tokens, token =>
        {
            Assert.Equal(64, token.Length);
            Assert.Matches("^[0-9a-f]{64}$", token);
        });
        Assert.Equal(tokens.Length, tokens.Distinct().Count());
    }

    [Fact]
    public async Task ConfirmAction_rejects_another_users_action_without_execution()
    {
        await using var db = CreateDb();
        var (actionId, ownerId) = await SeedAction(db);
        var tool = new CountingTool();
        var service = CreateService(db, tool);

        var error = await Assert.ThrowsAsync<AppException>(() => service.ConfirmActionAsync(Guid.NewGuid(), "Admin", actionId));

        Assert.Equal("FORBIDDEN", error.ErrorCode);
        Assert.Equal(0, tool.ExecutionCount);
        Assert.Equal("Pending", (await db.AssistantPendingActions.FindAsync(actionId))!.Status);
    }

    [Fact]
    public async Task ConfirmAction_rejects_expired_action_and_persists_expired_state()
    {
        await using var db = CreateDb();
        var (actionId, ownerId) = await SeedAction(db, expiresAt: DateTime.UtcNow.AddMinutes(-1));
        var tool = new CountingTool();
        var service = CreateService(db, tool);

        var error = await Assert.ThrowsAsync<AppException>(() => service.ConfirmActionAsync(ownerId, "Admin", actionId));

        Assert.Equal("VALIDATION_ERROR", error.ErrorCode);
        Assert.Equal(0, tool.ExecutionCount);
        Assert.Equal("Expired", (await db.AssistantPendingActions.FindAsync(actionId))!.Status);
    }

    [Theory]
    [InlineData("Confirmed")]
    [InlineData("Cancelled")]
    [InlineData("Executing")]
    [InlineData("Failed")]
    public async Task ConfirmAction_does_not_execute_non_pending_action(string status)
    {
        await using var db = CreateDb();
        var (actionId, ownerId) = await SeedAction(db, status: status);
        var tool = new CountingTool();
        var service = CreateService(db, tool);

        var error = await Assert.ThrowsAsync<AppException>(() => service.ConfirmActionAsync(ownerId, "Admin", actionId));

        Assert.Equal("VALIDATION_ERROR", error.ErrorCode);
        Assert.Equal(0, tool.ExecutionCount);
    }

    [Fact]
    public async Task Device_recovery_request_validates_device_details()
    {
        var service = new AuthService(null!, null!, null!, null!, null!, DataProtectionProvider.Create("Mindtag.Tests"), NullLogger<AuthService>.Instance);

        var error = await Assert.ThrowsAsync<AppException>(() => service.RequestDeviceResetAsync(Guid.NewGuid(), null!));

        Assert.Equal("VALIDATION_ERROR", error.ErrorCode);
    }

    [Fact]
    public async Task Device_recovery_request_rejects_empty_device_fingerprint()
    {
        var service = new AuthService(null!, null!, null!, null!, null!, DataProtectionProvider.Create("Mindtag.Tests"), NullLogger<AuthService>.Instance);

        var error = await Assert.ThrowsAsync<AppException>(() => service.RequestDeviceResetAsync(Guid.NewGuid(), new DeviceChangeRequest("device", "", "web")));

        Assert.Equal("VALIDATION_ERROR", error.ErrorCode);
    }

    [Fact]
    public async Task Refresh_rotates_token_once_and_rejects_reuse()
    {
        await using var db = CreateDb();
        var userId = Guid.NewGuid();
        var rawToken = "test-refresh-token";
        var user = new User
        {
            Id = userId,
            Email = "refresh@university.edu",
            FullName = "Refresh Test",
            PasswordHash = "not-used",
            Role = Mindtag.Core.Enums.UserRole.Admin,
            IsActive = true
        };
        db.Users.Add(user);
        db.RefreshTokens.Add(new RefreshToken
        {
            Id = Guid.NewGuid(),
            UserId = userId,
            Token = Convert.ToHexString(System.Security.Cryptography.SHA256.HashData(System.Text.Encoding.UTF8.GetBytes(rawToken))).ToLowerInvariant(),
            ExpiresAt = DateTime.UtcNow.AddMinutes(5),
            CreatedAt = DateTime.UtcNow
        });
        await db.SaveChangesAsync();

        var jwt = new JwtHelper(Options.Create(new JwtSettings
        {
            AccessSecret = new string('x', 64),
            RefreshSecret = new string('y', 64)
        }));
        var service = new AuthService(db, jwt, null!, new NoopAuditLogService(), null!, DataProtectionProvider.Create("Mindtag.Tests"), NullLogger<AuthService>.Instance);
        var rotated = await service.RefreshAsync(new RefreshRequest(rawToken));

        Assert.NotEqual(rawToken, rotated.RefreshToken);
        Assert.Single(await db.RefreshTokens.ToListAsync());
        var error = await Assert.ThrowsAsync<AppException>(() => service.RefreshAsync(new RefreshRequest(rawToken)));
        Assert.Equal("TOKEN_INVALID", error.ErrorCode);
        Assert.Single(await db.RefreshTokens.ToListAsync());
    }

    private static AppDbContext CreateDb()
    {
        var options = new DbContextOptionsBuilder<AppDbContext>()
            .UseInMemoryDatabase(Guid.NewGuid().ToString())
            .Options;
        return new AppDbContext(options);
    }

    private static async Task<(Guid ActionId, Guid OwnerId)> SeedAction(
        AppDbContext db,
        string status = "Pending",
        DateTime? expiresAt = null)
    {
        var ownerId = Guid.NewGuid();
        var user = new User
        {
            Id = ownerId,
            Email = $"{ownerId:N}@university.edu",
            FullName = "Test Admin",
            PasswordHash = "not-used",
            Role = Mindtag.Core.Enums.UserRole.Admin,
            IsActive = true
        };
        var conversation = new AssistantConversation
        {
            Id = Guid.NewGuid(),
            OwnerUserId = ownerId,
            OwnerRole = "Admin",
            Title = "Test",
            CreatedAt = DateTime.UtcNow,
            UpdatedAt = DateTime.UtcNow
        };
        var action = new AssistantPendingAction
        {
            Id = Guid.NewGuid(),
            ConversationId = conversation.Id,
            OwnerUserId = ownerId,
            ToolName = "counting",
            ArgumentsJson = "{}",
            SummaryDetailsJson = "{}",
            Status = status,
            CreatedAt = DateTime.UtcNow,
            ExpiresAt = expiresAt ?? DateTime.UtcNow.AddMinutes(5)
        };
        db.Users.Add(user);
        db.AssistantConversations.Add(conversation);
        db.AssistantPendingActions.Add(action);
        await db.SaveChangesAsync();
        return (action.Id, ownerId);
    }

    private static AssistantService CreateService(AppDbContext db, CountingTool tool) =>
        new(db, [tool], null!, Options.Create(new AiAssistantSettings()));

    private sealed class CountingTool : IAssistantTool
    {
        public int ExecutionCount { get; private set; }
        public AssistantToolDefinition Definition { get; } = new(
            "counting", "Test tool", ["Admin"], true, new { type = "object" });

        public Task<AssistantToolExecutionResult> InvokeAsync(
            AssistantExecutionContext context,
            JsonElement arguments,
            CancellationToken ct = default) =>
            Task.FromResult(new AssistantToolExecutionResult(true, Definition.Name, null));

        public Task<string> ExecuteConfirmedAsync(
            AssistantExecutionContext context,
            JsonElement arguments,
            CancellationToken ct = default)
        {
            ExecutionCount++;
            return Task.FromResult("Executed");
        }
    }

    private sealed class NoopAuditLogService : IAuditLogService
    {
        public Task LogAsync(Guid? userId, Mindtag.Core.Enums.AuditAction action, string? targetId = null,
            string? metadata = null, bool isSuccess = true) => Task.CompletedTask;
    }
}
