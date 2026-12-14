using System.Reflection;
using System.Security.Claims;
using System.Text.Json;
using Mindtag.API.Auth;
using Mindtag.API.Controllers;
using Mindtag.Core.Entities;
using Mindtag.Core.DTOs.Course;
using Mindtag.Core.Enums;
using Mindtag.Core.Interfaces;
using Mindtag.Infrastructure.Data;
using Microsoft.EntityFrameworkCore;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Microsoft.Extensions.Configuration;
using Xunit;
using CourseDayOfWeek = Mindtag.Core.Enums.DayOfWeek;

namespace Mindtag.Tests;

public sealed class ControllerSecurityRegressionTests
{
    [Fact]
    public void Start_session_requires_teaching_staff_role()
    {
        var method = typeof(SessionsController).GetMethod(nameof(SessionsController.StartSession))!;
        var roles = Assert.Single(method.GetCustomAttributes<AuthorizeRolesAttribute>(inherit: true));

        Assert.Equal("Doctor,TeachingAssistant", roles.Roles);
    }

    [Fact]
    public void Public_catalog_action_is_anonymous()
    {
        var method = typeof(CoursesController).GetMethod(nameof(CoursesController.GetPublicCatalog))!;

        Assert.NotEmpty(method.GetCustomAttributes<AllowAnonymousAttribute>(inherit: true));
    }

    [Fact]
    public void Public_catalog_projection_excludes_doctor_and_staff_details()
    {
        var course = new CourseDTO(
            Guid.NewGuid(), "SEC101", "Security", "Description", 3, true, DateTime.UtcNow,
            new CourseDoctorDTO(Guid.NewGuid(), "Private Doctor", "Professor"),
            [new ScheduleSlotDTO(Guid.NewGuid(), CourseDayOfWeek.Monday, TimeSpan.FromHours(9), TimeSpan.FromHours(10), "R1")],
            [new CourseStaffDTO(Guid.NewGuid(), "Private TA", "private@example.invalid", "TeachingAssistant", null)]);

        var projected = CoursesController.MapPublicCatalogItem(course);
        using var json = JsonDocument.Parse(JsonSerializer.Serialize(projected));
        var root = json.RootElement;

        Assert.Equal(course.Id, root.GetProperty("Id").GetGuid());
        Assert.False(root.TryGetProperty("Doctor", out _));
        Assert.False(root.TryGetProperty("StaffMembers", out _));
        Assert.Contains("Schedules", root.EnumerateObject().Select(property => property.Name));
    }

    [Theory]
    [InlineData("Connect")]
    [InlineData("Disconnect")]
    public async Task Drive_mutations_require_recent_totp_step_up(string methodName)
    {
        await using var db = CreateSecurityDb();
        var id = Guid.NewGuid();
        db.Users.Add(new User
        {
            Id = id,
            Email = "admin@university.edu",
            FullName = "Admin",
            PasswordHash = "unused",
            Role = UserRole.Admin,
            TotpEnabled = true,
            StepUpVerifiedAtUtc = DateTime.UtcNow.AddMinutes(-6)
        });
        await db.SaveChangesAsync();
        var controller = new AdminDriveController(new ConfigurationBuilder().Build(), db, new NoopAuditLogService())
        {
            ControllerContext = new ControllerContext
            {
                HttpContext = new DefaultHttpContext
                {
                    User = new ClaimsPrincipal(new ClaimsIdentity([new Claim(ClaimTypes.NameIdentifier, id.ToString())], "test"))
                }
            }
        };

        var result = methodName == "Connect"
            ? await controller.Connect()
            : await controller.Disconnect();

        Assert.IsType<UnauthorizedObjectResult>(result);
    }

    private static AppDbContext CreateSecurityDb() => new(new DbContextOptionsBuilder<AppDbContext>()
        .UseInMemoryDatabase(Guid.NewGuid().ToString()).Options);

    private sealed class NoopAuditLogService : IAuditLogService
    {
        public Task LogAsync(Guid? userId, AuditAction action, string? targetId = null, string? metadata = null, bool isSuccess = true)
            => Task.CompletedTask;
    }
}
