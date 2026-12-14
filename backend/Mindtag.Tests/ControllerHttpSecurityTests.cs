using System.Security.Claims;
using System.Net.Http.Json;
using System.Text.Encodings.Web;
using System.Reflection;
using Microsoft.AspNetCore.Builder;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.TestHost;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Options;
using Mindtag.API.Controllers;
using Mindtag.Core.Entities;
using Mindtag.Core.DTOs;
using Mindtag.Core.DTOs.Course;
using Mindtag.Core.Enums;
using Mindtag.Core.Exceptions;
using Mindtag.Core.Interfaces;
using Mindtag.Core.Settings;
using Mindtag.Infrastructure.Data;
using Xunit;

namespace Mindtag.Tests;

public sealed class ControllerHttpSecurityTests
{
    private static readonly string TestSigningSecret = Convert.ToHexString(System.Security.Cryptography.RandomNumberGenerator.GetBytes(32));
    [Fact]
    public async Task Start_session_rejects_student_and_admin_over_http()
    {
        using var client = await CreateClientAsync();
        client.DefaultRequestHeaders.Add("X-Test-Role", "Student");

        var studentResp = await client.PostAsJsonAsync("/sessions", new { courseId = Guid.NewGuid(), locationLat = 1, locationLng = 1 });
        Assert.Equal(System.Net.HttpStatusCode.Forbidden, studentResp.StatusCode);

        client.DefaultRequestHeaders.Remove("X-Test-Role");
        client.DefaultRequestHeaders.Add("X-Test-Role", "Admin");

        var adminResp = await client.PostAsJsonAsync("/sessions", new { courseId = Guid.NewGuid(), locationLat = 1, locationLng = 1 });
        Assert.Equal(System.Net.HttpStatusCode.Forbidden, adminResp.StatusCode);
    }

    [Fact]
    public async Task Public_catalog_returns_only_allowlisted_course_fields_over_http()
    {
        using var client = await CreateClientAsync();

        var response = await client.GetAsync("/courses/public");
        var json = await response.Content.ReadAsStringAsync();

        Assert.Equal(System.Net.HttpStatusCode.OK, response.StatusCode);
        Assert.Contains("Public course", json);
        Assert.DoesNotContain("Private Doctor", json);
        Assert.DoesNotContain("private@example.invalid", json);
        Assert.DoesNotContain("StaffMembers", json);
    }

    [Fact]
    public async Task Admin_security_endpoints_reject_non_admin_over_http()
    {
        using var client = await CreateClientAsync();
        client.DefaultRequestHeaders.Add("X-Test-Role", "Student");

        var response = await client.GetAsync("/admin/security/audit");

        Assert.Equal(System.Net.HttpStatusCode.Forbidden, response.StatusCode);
    }

    [Fact]
    public async Task Admin_security_search_rejects_missing_step_up_over_http()
    {
        using var client = await CreateClientAsync();
        client.DefaultRequestHeaders.Add("X-Test-Role", "Admin");

        var response = await client.GetAsync("/admin/security/audit");

        Assert.Equal(System.Net.HttpStatusCode.Unauthorized, response.StatusCode);
    }

    [Fact]
    public async Task Admin_security_export_rejects_missing_step_up_over_http()
    {
        using var client = await CreateClientAsync();
        client.DefaultRequestHeaders.Add("X-Test-Role", "Admin");

        var response = await client.GetAsync("/admin/security/audit/export?fromUtc=2026-12-01T00:00:00Z&toUtc=2026-12-02T00:00:00Z");

        Assert.Equal(System.Net.HttpStatusCode.Unauthorized, response.StatusCode);
    }

    [Fact]
    public async Task Admin_security_alert_mutation_rejects_missing_step_up_over_http()
    {
        using var client = await CreateClientAsync();
        client.DefaultRequestHeaders.Add("X-Test-Role", "Admin");

        var response = await client.PostAsJsonAsync($"/admin/security/alerts/{Guid.NewGuid()}/resolve", new { note = "test" });

        Assert.Equal(System.Net.HttpStatusCode.Unauthorized, response.StatusCode);
    }

    [Fact]
    public async Task Admin_device_change_request_list_does_not_require_totp()
    {
        using var client = await CreateClientAsync();
        client.DefaultRequestHeaders.Add("X-Test-Role", "Admin");

        var response = await client.GetAsync("/admin/security/device-reset-requests?state=Pending");

        Assert.Equal(System.Net.HttpStatusCode.OK, response.StatusCode);
    }

    [Fact]
    public async Task Admin_device_change_review_does_not_require_totp()
    {
        var requestId = Guid.NewGuid();
        using var client = await CreateClientAsync(db => db.DeviceResetRequests.Add(new DeviceResetRequest
        {
            Id = requestId, UserId = Guid.Parse("20000000-0000-0000-0000-000000000002"),
            CurrentDeviceId = "old-device", NewDeviceId = "new-device", DeviceFingerprint = "{}",
            Platform = "android", State = "Pending", CreatedAtUtc = DateTime.UtcNow
        }));
        client.DefaultRequestHeaders.Add("X-Test-Role", "Admin");

        var response = await client.PostAsJsonAsync($"/admin/security/device-reset-requests/{requestId}/review", new { decision = "Reject", note = "Verified with student" });

        Assert.Equal(System.Net.HttpStatusCode.OK, response.StatusCode);
    }

    [Fact]
    public async Task Admin_alert_mutation_is_recorded_in_history()
    {
        var alertId = Guid.NewGuid();
        using var client = await CreateClientAsync(db => db.SecurityAlerts.Add(new SecurityAlert
        {
            Id = alertId,
            Rule = "LoginFailure",
            DeduplicationKey = "LoginFailure:test",
            Severity = "High",
            State = "Open",
            Guidance = "Review activity",
            FirstOccurredAtUtc = DateTime.UtcNow,
            LastOccurredAtUtc = DateTime.UtcNow,
            UpdatedAtUtc = DateTime.UtcNow
        }), adminStepUpValid: true);
        client.DefaultRequestHeaders.Add("X-Test-Role", "Admin");

        var mutation = await client.PostAsJsonAsync($"/admin/security/alerts/{alertId}/assign", new { ownerUserId = Guid.NewGuid(), note = "Reviewed" });
        var history = await client.GetAsync($"/admin/security/alerts/{alertId}/history?limit=200");
        var json = await history.Content.ReadAsStringAsync();

        Assert.Equal(System.Net.HttpStatusCode.OK, mutation.StatusCode);
        Assert.Equal(System.Net.HttpStatusCode.OK, history.StatusCode);
        Assert.Contains("Assigned", json);
        Assert.Contains("Reviewed", json);
        Assert.Contains("10000000-0000-0000-0000-000000000001", json);
    }

    [Fact]
    public async Task Admin_security_export_rejects_ranges_over_seven_days()
    {
        using var client = await CreateClientAsync(seed: null, adminStepUpValid: true);
        client.DefaultRequestHeaders.Add("X-Test-Role", "Admin");

        var from = DateTimeOffset.UtcNow.AddDays(-8).ToString("O");
        var to = DateTimeOffset.UtcNow.ToString("O");
        var response = await client.GetAsync($"/admin/security/audit/export?fromUtc={Uri.EscapeDataString(from)}&toUtc={Uri.EscapeDataString(to)}");

        Assert.Equal(System.Net.HttpStatusCode.BadRequest, response.StatusCode);
    }

    [Fact]
    public async Task Admin_security_export_protects_csv_cells_from_formulas()
    {
        using var client = await CreateClientAsync(db =>
        {
            db.AuditLogs.Add(new AuditLog
            {
                Id = Guid.NewGuid(),
                Action = AuditAction.AdminActionOnUser,
                CreatedAt = DateTime.UtcNow,
                IsSuccess = true,
                TargetId = "=cmd|calc"
            });
        }, adminStepUpValid: true);
        client.DefaultRequestHeaders.Add("X-Test-Role", "Admin");

        var from = DateTimeOffset.UtcNow.AddDays(-1).ToString("O");
        var to = DateTimeOffset.UtcNow.AddSeconds(1).ToString("O");
        var response = await client.GetAsync($"/admin/security/audit/export?fromUtc={Uri.EscapeDataString(from)}&toUtc={Uri.EscapeDataString(to)}");
        var csv = await response.Content.ReadAsStringAsync();

        Assert.Equal(System.Net.HttpStatusCode.OK, response.StatusCode);
        Assert.Contains("'=cmd|calc", csv);
    }

    [Fact]
    public async Task Course_material_download_rejects_invalid_or_expired_signature_over_http()
    {
        using var client = await CreateClientAsync();
        var courseId = Guid.NewGuid();
        var materialId = Guid.NewGuid();
        var expired = DateTimeOffset.UtcNow.ToUnixTimeSeconds() - 1;

        var invalid = await client.GetAsync($"/courses/{courseId}/materials/{materialId}/download?expires={expired + 3600}&signature=invalid");
        var expiredResponse = await client.GetAsync($"/courses/{courseId}/materials/{materialId}/download?expires={expired}&signature=invalid");

        Assert.Equal(System.Net.HttpStatusCode.NotFound, invalid.StatusCode);
        Assert.Equal(System.Net.HttpStatusCode.NotFound, expiredResponse.StatusCode);
    }

    [Fact]
    public async Task Course_material_download_rechecks_visibility_over_http()
    {
        var courseId = Guid.NewGuid();
        var folderId = Guid.NewGuid();
        var materialId = Guid.NewGuid();
        using var client = await CreateClientAsync(db =>
        {
            db.CourseFolders.Add(new CourseFolder
            {
                Id = folderId,
                CourseId = courseId,
                Name = "Hidden folder",
                FolderType = "Other",
                IsVisibleToStudents = false
            });
            db.CourseMaterials.Add(new CourseMaterial
            {
                Id = materialId,
                CourseId = courseId,
                FolderId = folderId,
                Title = "Hidden material",
                FileUrl = "hidden.pdf",
                FileName = "hidden.pdf",
                IsVisibleToStudents = true
            });
        });
        var expires = DateTimeOffset.UtcNow.ToUnixTimeSeconds() + 60;
        var signature = CreateDownloadSignature(courseId, materialId, expires);

        var response = await client.GetAsync($"/courses/{courseId}/materials/{materialId}/download?expires={expires}&signature={signature}");

        Assert.Equal(System.Net.HttpStatusCode.NotFound, response.StatusCode);
    }

    [Fact]
    public async Task Signed_course_material_link_rejects_authenticated_student_not_enrolled_in_course()
    {
        var courseId = Guid.NewGuid();
        var doctorId = Guid.NewGuid();
        var folderId = Guid.NewGuid();
        var materialId = Guid.NewGuid();
        using var client = await CreateClientAsync(db =>
        {
            db.Courses.Add(new Course { Id = courseId, Code = "SEC1", Name = "Security", DoctorId = doctorId, IsActive = true });
            db.CourseFolders.Add(new CourseFolder
            {
                Id = folderId,
                CourseId = courseId,
                Name = "Visible folder",
                FolderType = "Lecture",
                IsVisibleToStudents = true
            });
            db.CourseMaterials.Add(new CourseMaterial
            {
                Id = materialId,
                CourseId = courseId,
                FolderId = folderId,
                Title = "Visible material",
                FileUrl = "visible.pdf",
                FileName = "visible.pdf",
                IsVisibleToStudents = true
            });
        });
        client.DefaultRequestHeaders.Add("X-Test-Role", "Student");
        var expires = DateTimeOffset.UtcNow.ToUnixTimeSeconds() + 60;
        var signature = CreateDownloadSignature(courseId, materialId, expires);

        var response = await client.GetAsync($"/courses/{courseId}/materials/{materialId}/download?expires={expires}&signature={signature}");

        Assert.Equal(System.Net.HttpStatusCode.NotFound, response.StatusCode);
    }

    [Fact]
    public async Task Enrolled_student_can_download_visible_material_with_signed_link()
    {
        var courseId = Guid.NewGuid();
        var studentId = Guid.Parse("20000000-0000-0000-0000-000000000002");
        var doctorId = Guid.NewGuid();
        var folderId = Guid.NewGuid();
        var materialId = Guid.NewGuid();
        var contentRoot = Path.Combine(Path.GetTempPath(), "mindtag-download-test-" + Guid.NewGuid().ToString("N"));
        var fileDirectory = Path.Combine(contentRoot, "private-uploads", "courses", courseId.ToString("N"));
        Directory.CreateDirectory(fileDirectory);
        await File.WriteAllTextAsync(Path.Combine(fileDirectory, "visible.pdf"), "test material");

        try
        {
            using var client = await CreateClientAsync(db =>
            {
                db.Courses.Add(new Course { Id = courseId, Code = "SEC2", Name = "Security", DoctorId = doctorId, IsActive = true });
                db.Enrollments.Add(new Enrollment { Id = Guid.NewGuid(), CourseId = courseId, StudentId = studentId });
                db.CourseFolders.Add(new CourseFolder
                {
                    Id = folderId,
                    CourseId = courseId,
                    Name = "Visible folder",
                    FolderType = "Lecture",
                    IsVisibleToStudents = true
                });
                db.CourseMaterials.Add(new CourseMaterial
                {
                    Id = materialId,
                    CourseId = courseId,
                    FolderId = folderId,
                    Title = "Visible material",
                    FileUrl = "visible.pdf",
                    FileName = "visible.pdf",
                    IsVisibleToStudents = true
                });
            }, contentRoot: contentRoot);
            client.DefaultRequestHeaders.Add("X-Test-Role", "Student");
            client.DefaultRequestHeaders.Add("X-Test-UserId", studentId.ToString());
            var expires = DateTimeOffset.UtcNow.ToUnixTimeSeconds() + 60;
            var signature = CreateDownloadSignature(courseId, materialId, expires);

            using var response = await client.GetAsync($"/courses/{courseId}/materials/{materialId}/download?expires={expires}&signature={signature}");
            var body = await response.Content.ReadAsStringAsync();

            Assert.Equal(System.Net.HttpStatusCode.OK, response.StatusCode);
            Assert.Equal("test material", body);
            Assert.True(response.Headers.CacheControl?.Private);
            Assert.True(response.Headers.CacheControl?.NoStore);
            Assert.Equal("no-referrer", response.Headers.GetValues("Referrer-Policy").Single());
            Assert.Equal("nosniff", response.Headers.GetValues("X-Content-Type-Options").Single());
            Assert.Equal("sandbox; default-src 'none'", response.Headers.GetValues("Content-Security-Policy").Single());
        }
        finally
        {
            Directory.Delete(contentRoot, recursive: true);
        }
    }

    private static async Task<HttpClient> CreateClientAsync(
        Action<AppDbContext>? seed = null,
        bool adminStepUpValid = false,
        string? contentRoot = null)
    {
        var builder = WebApplication.CreateBuilder(new WebApplicationOptions
        {
            ContentRootPath = contentRoot ?? AppContext.BaseDirectory
        });
        builder.WebHost.UseTestServer();
        builder.Services.AddControllers().AddApplicationPart(typeof(CoursesController).Assembly);
        builder.Services.AddSingleton<IAuditLogService, NoopAuditLogService>();
        builder.Services.AddSingleton<ISecurityAlertService, NoopSecurityAlertService>();
        builder.Services.AddAuthentication("Test")
            .AddScheme<AuthenticationSchemeOptions, HeaderAuthenticationHandler>("Test", _ => { });
        builder.Services.AddAuthorization();
        var databaseName = Guid.NewGuid().ToString();
        builder.Services.AddDbContext<AppDbContext>(options => options.UseInMemoryDatabase(databaseName));
        using (var seedContext = new AppDbContext(new DbContextOptionsBuilder<AppDbContext>().UseInMemoryDatabase(databaseName).Options))
        {
            var db = seedContext;
            var adminId = Guid.Parse("10000000-0000-0000-0000-000000000001");
            db.Users.Add(new User
            {
                Id = adminId,
                Email = "admin@university.edu",
                FullName = "Test Admin",
                PasswordHash = "unused",
                Role = UserRole.Admin,
                TotpEnabled = true,
                StepUpVerifiedAtUtc = adminStepUpValid ? DateTime.UtcNow : null
            });
            if (seed is not null)
            {
                db.Users.Add(new User
                {
                    Id = Guid.Parse("20000000-0000-0000-0000-000000000002"),
                    Email = "student@university.edu",
                    FullName = "Test Student",
                    PasswordHash = "unused",
                    Role = UserRole.Student
                });
            }
            seed?.Invoke(db);
            db.SaveChanges();
        }
        builder.Services.AddSingleton(MockServices.Create<ICourseService>(method => method.Name == nameof(ICourseService.GetAllAsync)
            ? Task.FromResult(new PaginatedList<CourseDTO>(
                [new CourseDTO(Guid.NewGuid(), "PUB1", "Public course", null, 3, true, DateTime.UtcNow,
                    new CourseDoctorDTO(Guid.NewGuid(), "Private Doctor", "Professor"), [],
                    [new CourseStaffDTO(Guid.NewGuid(), "Private TA", "private@example.invalid", "TeachingAssistant", null)])], 1, 1, 100))
            : null));
        builder.Services.AddSingleton(MockServices.Create<IAttendanceService>(_ => null));
        builder.Services.AddSingleton(MockServices.Create<ISessionService>(_ => Task.FromResult("started")));
        builder.Services.AddSingleton(MockServices.Create<ISessionRepository>(_ => null));
        builder.Services.AddSingleton(MockServices.Create<IAttendanceRepository>(_ => null));
        builder.Services.AddSingleton(MockServices.Create<IRedisService>(_ => null));
        builder.Services.Configure<QrSecuritySettings>(_ => { });
        builder.Services.Configure<JwtSettings>(settings => settings.AccessSecret = TestSigningSecret);
        builder.Services.AddSingleton<Mindtag.Infrastructure.Services.AnnouncementCacheService>(sp =>
            new Mindtag.Infrastructure.Services.AnnouncementCacheService(
                sp.GetRequiredService<IRedisService>(), sp.GetRequiredService<AppDbContext>()));
        var app = builder.Build();
        app.UseAuthentication();
        app.UseAuthorization();
        app.MapControllers();
        await app.StartAsync();
        return new TestHostHttpClient(app);
    }


    private static string CreateDownloadSignature(Guid courseId, Guid materialId, long expires)
    {
        var secret = TestSigningSecret;
        var payload = $"{courseId:N}:{materialId:N}:{expires}";
        var key = System.Security.Cryptography.HMACSHA256.HashData(
            System.Text.Encoding.UTF8.GetBytes(secret),
            System.Text.Encoding.UTF8.GetBytes("mindtag-course-material-download-v1"));
        return Convert.ToHexString(System.Security.Cryptography.HMACSHA256.HashData(
            key, System.Text.Encoding.UTF8.GetBytes(payload))).ToLowerInvariant();
    }

    private sealed class HeaderAuthenticationHandler(
        IOptionsMonitor<AuthenticationSchemeOptions> options,
        ILoggerFactory logger,
        UrlEncoder encoder) : AuthenticationHandler<AuthenticationSchemeOptions>(options, logger, encoder)
    {
        protected override Task<AuthenticateResult> HandleAuthenticateAsync()
        {
            var role = Request.Headers["X-Test-Role"].FirstOrDefault();
            if (string.IsNullOrEmpty(role)) return Task.FromResult(AuthenticateResult.NoResult());
            var userId = role == "Admin"
                ? "10000000-0000-0000-0000-000000000001"
                : Request.Headers["X-Test-UserId"].FirstOrDefault() ?? Guid.NewGuid().ToString();
            var identity = new ClaimsIdentity([new Claim(ClaimTypes.NameIdentifier, userId), new Claim(ClaimTypes.Role, role)], Scheme.Name);
            return Task.FromResult(AuthenticateResult.Success(new AuthenticationTicket(new ClaimsPrincipal(identity), Scheme.Name)));
        }
    }

    private sealed class TestHostHttpClient : HttpClient
    {
        private readonly WebApplication _app;

        public TestHostHttpClient(WebApplication app)
            : base(app.GetTestServer().CreateHandler(), disposeHandler: true)
        {
            _app = app;
            BaseAddress = new Uri("http://localhost");
        }

        protected override void Dispose(bool disposing)
        {
            base.Dispose(disposing);
            if (disposing) _app.DisposeAsync().AsTask().GetAwaiter().GetResult();
        }
    }

    private sealed class NoopAuditLogService : IAuditLogService
    {
        public Task LogAsync(Guid? userId, Mindtag.Core.Enums.AuditAction action, string? targetId = null, string? metadata = null, bool isSuccess = true)
            => Task.CompletedTask;
    }

    private sealed class NoopSecurityAlertService : ISecurityAlertService
    {
        public Task EvaluateAsync(Mindtag.Core.Entities.AuditLog entry, CancellationToken cancellationToken = default) => Task.CompletedTask;
        public Task<IReadOnlyList<Mindtag.Core.Entities.SecurityAlert>> ListAsync(int page, int limit, string? state, CancellationToken cancellationToken = default)
            => Task.FromResult<IReadOnlyList<Mindtag.Core.Entities.SecurityAlert>>([]);
    }

    private static class MockServices
    {
        public static T Create<T>(Func<MethodInfo, object?> result) where T : class
        {
            var proxy = DispatchProxy.Create<T, ServiceProxy<T>>();
            ((ServiceProxy<T>)(object)proxy).Result = result;
            return proxy;
        }

        public class ServiceProxy<T> : DispatchProxy
        {
            public Func<System.Reflection.MethodInfo, object?> Result { get; set; } = _ => null;
            protected override object? Invoke(MethodInfo? targetMethod, object?[]? args)
            {
                if (targetMethod!.ReturnType.IsGenericType && targetMethod.ReturnType.GetGenericTypeDefinition() == typeof(Task<>))
                    return Result(targetMethod) ?? Task.FromException(new AppException("TEST_UNCONFIGURED", "Unexpected service call."));
                return Result(targetMethod);
            }
        }
    }
}
