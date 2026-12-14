using Microsoft.Extensions.Logging.Abstractions;
using Microsoft.Extensions.Options;
using Mindtag.Core.DTOs.Attendance;
using Mindtag.Core.Enums;
using Mindtag.Core.Exceptions;
using Mindtag.Core.Interfaces;
using Mindtag.Core.Settings;
using Mindtag.Infrastructure.Data;
using Mindtag.Infrastructure.Services;
using Xunit;

namespace Mindtag.Tests;

public sealed class AttendanceInputValidationTests
{
    [Fact]
    public async Task Override_rejects_undefined_status_before_repository_access()
    {
        var service = CreateService();

        var error = await Assert.ThrowsAsync<AppException>(() => service.OverrideAttendanceAsync(
            Guid.NewGuid(), Guid.NewGuid(), new OverrideAttendanceRequest((AttendanceStatus)999, "reviewed")));

        Assert.Equal("VALIDATION_ERROR", error.ErrorCode);
    }

    [Theory]
    [InlineData("")]
    [InlineData("   ")]
    [InlineData("x")]
    public async Task Manual_add_rejects_short_reason_before_repository_access(string reason)
    {
        var service = CreateService();

        var error = await Assert.ThrowsAsync<AppException>(() => service.ManualAddAttendanceAsync(
            Guid.NewGuid(), Guid.NewGuid(), new ManualAttendanceRequest(Guid.NewGuid(), AttendanceStatus.Present, reason)));

        Assert.Equal("VALIDATION_ERROR", error.ErrorCode);
    }

    private static AttendanceService CreateService() => new(
        null!, null!, null!, null!, null!, null!,
        Options.Create(new QrSecuritySettings()),
        Options.Create(new AttendanceRulesSettings()),
        NullLogger<AttendanceService>.Instance,
        null!);
}
