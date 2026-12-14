using Mindtag.Core.Entities;
using Mindtag.Core.Enums;
using Mindtag.Infrastructure.Services;
using Mindtag.Infrastructure.Data;
using Mindtag.Infrastructure.Repositories;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Options;
using Microsoft.Extensions.Logging.Abstractions;
using Mindtag.Core.DTOs.Attendance;
using Mindtag.Core.Settings;
using Mindtag.Core.Interfaces;
using Xunit;

namespace Mindtag.Tests;

public sealed class AttendancePresentCountTests
{
    [Fact]
    public async Task Override_persists_status_and_session_count_together()
    {
        var options = new DbContextOptionsBuilder<AppDbContext>()
            .UseInMemoryDatabase(Guid.NewGuid().ToString())
            .Options;
        await using var db = new AppDbContext(options);
        var doctor = new User { Id = Guid.NewGuid(), FullName = "Doctor", Email = "doctor@example.invalid", Role = UserRole.Doctor };
        var course = new Course { Id = Guid.NewGuid(), Name = "Course", Code = "TST", DoctorId = doctor.Id, Doctor = doctor };
        var session = new Session { Id = Guid.NewGuid(), CourseId = course.Id, Course = course, DoctorId = doctor.Id, TotalPresent = 2 };
        var record = new AttendanceRecord
        {
            Id = Guid.NewGuid(), SessionId = session.Id, Session = session, StudentId = Guid.NewGuid(),
            Status = AttendanceStatus.Absent, Student = new User { Id = Guid.NewGuid(), Email = "student@example.invalid" }
        };
        db.Sessions.Add(session);
        db.AttendanceRecords.Add(record);
        await db.SaveChangesAsync();
        var service = new AttendanceService(
            new AttendanceRepository(db), null!, null!, null!, new NoopNotifier(), new NoopAuditLogService(),
            Options.Create(new QrSecuritySettings()), Options.Create(new AttendanceRulesSettings()),
            NullLogger<AttendanceService>.Instance, db);

        await service.OverrideAttendanceAsync(doctor.Id, record.Id,
            new OverrideAttendanceRequest(AttendanceStatus.Present, "Reviewed attendance"));

        await using var verificationDb = new AppDbContext(options);
        Assert.Equal(AttendanceStatus.Present, (await verificationDb.AttendanceRecords.SingleAsync()).Status);
        Assert.Equal(3, (await verificationDb.Sessions.SingleAsync()).TotalPresent);
    }

    private sealed class NoopNotifier : IWebSocketNotifier
    {
        public Task SendToGroupAsync(string groupName, string method, object? data = null) => Task.CompletedTask;
        public Task SendToUserAsync(string userId, string method, object? data = null) => Task.CompletedTask;
    }

    private sealed class NoopAuditLogService : IAuditLogService
    {
        public Task LogAsync(Guid? userId, AuditAction action, string? targetId = null, string? metadata = null, bool isSuccess = true)
            => Task.CompletedTask;
    }

    [Theory]
    [InlineData(AttendanceStatus.Absent, AttendanceStatus.Present, 0, 1)]
    [InlineData(AttendanceStatus.Absent, AttendanceStatus.Late, 4, 5)]
    [InlineData(AttendanceStatus.Present, AttendanceStatus.Absent, 4, 3)]
    [InlineData(AttendanceStatus.Late, AttendanceStatus.Absent, 1, 0)]
    [InlineData(AttendanceStatus.Present, AttendanceStatus.Late, 4, 4)]
    [InlineData(AttendanceStatus.Late, AttendanceStatus.Present, 4, 4)]
    [InlineData(AttendanceStatus.Absent, AttendanceStatus.Absent, 4, 4)]
    public void Adjust_present_count_tracks_status_transitions(
        AttendanceStatus oldStatus, AttendanceStatus newStatus, int initialCount, int expectedCount)
    {
        var session = new Session { TotalPresent = initialCount };

        AttendanceService.AdjustPresentCount(session, oldStatus, newStatus);

        Assert.Equal(expectedCount, session.TotalPresent);
    }

    [Fact]
    public void Adjust_present_count_does_not_decrement_below_zero()
    {
        var session = new Session { TotalPresent = 0 };

        AttendanceService.AdjustPresentCount(session, AttendanceStatus.Present, AttendanceStatus.Absent);

        Assert.Equal(0, session.TotalPresent);
    }
}
