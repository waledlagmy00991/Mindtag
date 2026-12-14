using AspNetCoreRateLimit;
using AspNetCoreRateLimit.Redis;
using Microsoft.AspNetCore.DataProtection;
using Microsoft.AspNetCore.Http.Features;
using Microsoft.AspNetCore.ResponseCompression;
using Microsoft.AspNetCore.HttpOverrides;
using Microsoft.Extensions.FileProviders;
using StackExchange.Redis;
using Hangfire;
using Hangfire.MemoryStorage;
using Microsoft.AspNetCore.Authentication.JwtBearer;
using Microsoft.EntityFrameworkCore;
using Microsoft.IdentityModel.Tokens;
using Mindtag.API.Middleware;
using Mindtag.Core.Interfaces;
using Mindtag.Core.Settings;
using Mindtag.Infrastructure.Data;
using Mindtag.Infrastructure.Jobs;
using Mindtag.Infrastructure.Services;
using Mindtag.Infrastructure.Utils;
using System.Text;

var builder = WebApplication.CreateBuilder(args);

// Allow connections from LAN devices (mobile app testing) — only in Development
if (builder.Environment.IsDevelopment())
{
    // Allow physical devices on the development LAN to reach the API.
    // Production URL binding remains controlled by the deployment host.
    builder.WebHost.UseUrls("http://0.0.0.0:5000");
}

// Fix Windows EventLog permission crash
builder.Logging.ClearProviders();
builder.Logging.AddConsole();

// ─── Strongly-typed configuration bindings ─────────────────────────────────
builder.Services.Configure<JwtSettings>(
    builder.Configuration.GetSection(JwtSettings.SectionName));
builder.Services.Configure<AttendanceRulesSettings>(
    builder.Configuration.GetSection(AttendanceRulesSettings.SectionName));
builder.Services.Configure<QrSecuritySettings>(
    builder.Configuration.GetSection(QrSecuritySettings.SectionName));
builder.Services.Configure<DeviceSecuritySettings>(
    builder.Configuration.GetSection(DeviceSecuritySettings.SectionName));
builder.Services.Configure<RateLimitingSettings>(
    builder.Configuration.GetSection(RateLimitingSettings.SectionName));
builder.Services.Configure<AuditLogSettings>(
    builder.Configuration.GetSection(AuditLogSettings.SectionName));
builder.Services.Configure<BackupSettings>(builder.Configuration.GetSection(BackupSettings.SectionName));
builder.Services.Configure<FirebaseSettings>(
    builder.Configuration.GetSection(FirebaseSettings.SectionName));
builder.Services.Configure<AzureSettings>(
    builder.Configuration.GetSection(AzureSettings.SectionName));
builder.Services.Configure<HangfireSettings>(
    builder.Configuration.GetSection(HangfireSettings.SectionName));
builder.Services.Configure<AiAssistantSettings>(
    builder.Configuration.GetSection(AiAssistantSettings.SectionName));
builder.Services.Configure<ObjectStorageSettings>(
    builder.Configuration.GetSection(ObjectStorageSettings.SectionName));
builder.Services.Configure<EmailSettings>(
    builder.Configuration.GetSection(EmailSettings.SectionName));
builder.Services.AddHttpClient("ObjectStorage", client => client.Timeout = TimeSpan.FromMinutes(2));
builder.Services.AddHttpClient("ResendEmail", client =>
{
    client.Timeout = TimeSpan.FromSeconds(15);
    client.MaxResponseContentBufferSize = 256 * 1024;
});
builder.Services.AddHttpClient("AiAssistant")
    .ConfigureHttpClient(client => client.MaxResponseContentBufferSize = 2 * 1024 * 1024)
    .ConfigurePrimaryHttpMessageHandler(() => new SocketsHttpHandler
    {
        AllowAutoRedirect = false,
        UseCookies = false,
        PooledConnectionLifetime = TimeSpan.FromMinutes(1),
        ConnectCallback = async (context, cancellationToken) =>
        {
            var addresses = await System.Net.Dns.GetHostAddressesAsync(context.DnsEndPoint.Host, cancellationToken);
            if (addresses.Length == 0 || addresses.Any(address => !PublicIpAddressPolicy.IsPublic(address)))
                throw new HttpRequestException("AI provider hostname resolved to a non-public or invalid address.");
            var address = addresses[0];
            var socket = new System.Net.Sockets.Socket(address.AddressFamily, System.Net.Sockets.SocketType.Stream, System.Net.Sockets.ProtocolType.Tcp);
            try
            {
                await socket.ConnectAsync(address, context.DnsEndPoint.Port, cancellationToken);
                return new System.Net.Sockets.NetworkStream(socket, ownsSocket: true);
            }
            catch
            {
                socket.Dispose();
                throw;
            }
        }
    });

// ─── Database (SQL Server → InMemory fallback) ───────────────────────────
var connectionString = builder.Configuration.GetConnectionString("DefaultConnection");
var useInMemory = string.IsNullOrEmpty(connectionString);
if (builder.Environment.IsProduction() && useInMemory)
    throw new InvalidOperationException("A SQL Server connection is required in Production.");

try
{
    if (!useInMemory)
    {
        // Test if SQL Server is reachable
        using var testConn = new Microsoft.Data.SqlClient.SqlConnection(connectionString);
        testConn.Open();
        testConn.Close();
        Console.WriteLine("✅ SQL Server connected successfully.");
    }
}
catch (Exception ex)
{
    throw new InvalidOperationException("SQL Server is unavailable. Refusing to start with unexpected in-memory storage.", ex);
}

if (useInMemory)
{
    builder.Services.AddDbContext<AppDbContext>(options =>
        options.UseInMemoryDatabase("Mindtag_DevDB"));
    Console.WriteLine("📦 Using InMemoryDatabase — data will NOT persist between restarts.");
}
else
{
    builder.Services.AddDbContext<AppDbContext>(options =>
        options.UseSqlServer(connectionString, sql =>
            sql.MigrationsAssembly("Mindtag.Infrastructure")));
    Console.WriteLine("🗄️  Using SQL Server — data persists.");
}

// ─── Redis (Real → MemoryCache fallback) ──────────────────────────────────
var redisConnStr = builder.Configuration.GetConnectionString("Redis");
var useRealRedis = false;

try
{
    if (!string.IsNullOrEmpty(redisConnStr))
    {
        var redis = ConnectionMultiplexer.Connect(redisConnStr);
        builder.Services.AddSingleton<IConnectionMultiplexer>(redis);
        builder.Services.AddSingleton<IRedisService, RedisService>();
        useRealRedis = true;
        Console.WriteLine("✅ Redis connected successfully.");
    }
}
catch (Exception ex)
{
    if (builder.Environment.IsProduction())
        throw new InvalidOperationException("Redis is unavailable. Refusing to start without shared production state.", ex);
    Console.WriteLine($"⚠️  Redis unavailable ({ex.Message}). Falling back to MemoryCache.");
}

if (!useRealRedis)
{
    if (builder.Environment.IsProduction())
        throw new InvalidOperationException("A Redis connection is required in Production.");
    builder.Services.AddSingleton<IRedisService, MemoryCacheRedisService>();
    Console.WriteLine("📦 Using MemoryCache as Redis fallback — no distributed caching.");
}

// ─── Hangfire ──────────────────────────────────────────────────────────────
builder.Services.AddHangfire(config =>
{
    config
    .SetDataCompatibilityLevel(CompatibilityLevel.Version_180)
    .UseSimpleAssemblyNameTypeSerializer()
    .UseRecommendedSerializerSettings();

    if (useInMemory)
        config.UseMemoryStorage();
    else
        config.UseSqlServerStorage(connectionString, new Hangfire.SqlServer.SqlServerStorageOptions
        {
            PrepareSchemaIfNecessary = true,
            CommandBatchMaxTimeout = TimeSpan.FromMinutes(5)
        });
});
builder.Services.AddHangfireServer();

// Register job classes for DI
builder.Services.AddTransient<QrRotationJob>();
builder.Services.AddTransient<LectureReminderJob>();
builder.Services.AddTransient<SessionAutoEndJob>();
builder.Services.AddTransient<NotificationCleanupJob>();
builder.Services.AddTransient<AuditCleanupJob>();
builder.Services.AddTransient<RiskDetectionJob>();
builder.Services.AddTransient<AnnouncementNotificationJob>();

// ─── Response Compression (Brotli + Gzip) ──────────────────────────────────
builder.Services.AddResponseCompression(options =>
{
    options.EnableForHttps = true;
    options.Providers.Add<BrotliCompressionProvider>();
    options.Providers.Add<GzipCompressionProvider>();
});

// ─── Rate Limiting ─────────────────────────────────────────────────────────
builder.Services.AddMemoryCache();
builder.Services.Configure<IpRateLimitOptions>(builder.Configuration.GetSection("IpRateLimiting"));
if (useRealRedis)
{
    builder.Services.AddDistributedRateLimiting<RedisProcessingStrategy>();
    builder.Services.AddRedisRateLimiting();
}
else
{
    builder.Services.AddInMemoryRateLimiting();
}
builder.Services.AddSingleton<IRateLimitConfiguration, RateLimitConfiguration>();

// ─── Authentication & Authorization ────────────────────────────────────────
var jwtSettings = builder.Configuration.GetSection(JwtSettings.SectionName).Get<JwtSettings>();
if (jwtSettings is null || string.IsNullOrWhiteSpace(jwtSettings.AccessSecret) || Encoding.UTF8.GetByteCount(jwtSettings.AccessSecret) < 32)
    throw new InvalidOperationException("Jwt:AccessSecret must be configured with at least 32 bytes.");
var qrSigningSecret = builder.Configuration[$"{QrSecuritySettings.SectionName}:HmacSecret"];
if (string.IsNullOrWhiteSpace(qrSigningSecret) || Encoding.UTF8.GetByteCount(qrSigningSecret) < 32)
    throw new InvalidOperationException("QrSecurity:HmacSecret must be configured with at least 32 bytes.");
if (builder.Environment.IsProduction())
{
    if (jwtSettings.AccessSecret.StartsWith("dev-only-", StringComparison.Ordinal) ||
        qrSigningSecret.StartsWith("dev-only-", StringComparison.Ordinal))
        throw new InvalidOperationException("Production signing secrets must be independently generated and supplied through a secret provider.");
}
var key = Encoding.UTF8.GetBytes(jwtSettings!.AccessSecret);

builder.Services.AddAuthentication(JwtBearerDefaults.AuthenticationScheme)
    .AddJwtBearer(options =>
    {
        options.TokenValidationParameters = new TokenValidationParameters
        {
            ValidateIssuerSigningKey = true,
            IssuerSigningKey = new SymmetricSecurityKey(key),
            ValidateIssuer = true,
            ValidIssuer = string.IsNullOrWhiteSpace(jwtSettings.Issuer) ? "mindtag-api" : jwtSettings.Issuer,
            ValidateAudience = true,
            ValidAudience = string.IsNullOrWhiteSpace(jwtSettings.Audience) ? "mindtag-clients" : jwtSettings.Audience,
            ValidateLifetime = true,
            ClockSkew = TimeSpan.Zero
        };

        // Extract token from query string for SignalR WebSockets
        options.Events = new JwtBearerEvents
        {
            OnMessageReceived = context =>
            {
                var accessToken = context.Request.Query["access_token"];
                var path = context.HttpContext.Request.Path;
                if (!string.IsNullOrEmpty(accessToken) && path.StartsWithSegments("/hubs"))
                {
                    context.Token = accessToken;
                }
                return Task.CompletedTask;
            }
        };
    });
builder.Services.AddAuthorization();

// ─── Firebase Initialization ───────────────────────────────────────────────
var firebasePath = builder.Configuration["Firebase:CredentialsPath"];
if (!string.IsNullOrEmpty(firebasePath) && System.IO.File.Exists(firebasePath))
{
    FirebaseAdmin.FirebaseApp.Create(new FirebaseAdmin.AppOptions
    {
        Credential = Google.Apis.Auth.OAuth2.CredentialFactory
            .FromFile<Google.Apis.Auth.OAuth2.ServiceAccountCredential>(firebasePath)
            .ToGoogleCredential()
    });
}

// ─── Services ──────────────────────────────────────────────────────────────
builder.Services.AddHttpContextAccessor();
builder.Services.AddScoped<IAuditLogService, AuditLogService>();
builder.Services.AddScoped<ISecurityAlertService, SecurityAlertService>();
builder.Services.AddSingleton<IBackupProvider, DisabledBackupProvider>();
var storageSettings = builder.Configuration.GetSection(ObjectStorageSettings.SectionName).Get<ObjectStorageSettings>() ?? new ObjectStorageSettings();
if (string.Equals(storageSettings.Provider, "CloudflareR2", StringComparison.OrdinalIgnoreCase)
    && !string.IsNullOrWhiteSpace(storageSettings.AccessKeyId)
    && !string.IsNullOrWhiteSpace(storageSettings.SecretAccessKey)
    && (!string.IsNullOrWhiteSpace(storageSettings.AccountId) || !string.IsNullOrWhiteSpace(storageSettings.EndpointUrl)))
{
    builder.Services.AddSingleton<IObjectStorageService, CloudflareR2StorageService>();
    Console.WriteLine("☁️  Using Cloudflare R2 Object Storage (0$ egress).");
}
else
{
    var privateUploadsRoot = Path.Combine(builder.Environment.ContentRootPath, "private-uploads");
    builder.Services.AddSingleton<IObjectStorageService>(_ => new LocalObjectStorageService(privateUploadsRoot));
}
builder.Services.AddScoped<IUserRepository, Mindtag.Infrastructure.Repositories.UserRepository>();
builder.Services.AddScoped<IUserService, UserService>();
builder.Services.AddScoped<ICourseRepository, Mindtag.Infrastructure.Repositories.CourseRepository>();
builder.Services.AddScoped<IEnrollmentRepository, Mindtag.Infrastructure.Repositories.EnrollmentRepository>();
builder.Services.AddScoped<ICourseService, CourseService>();
builder.Services.AddScoped<ISessionRepository, Mindtag.Infrastructure.Repositories.SessionRepository>();
builder.Services.AddScoped<ISessionService, SessionService>();
builder.Services.AddScoped<IAttendanceRepository, Mindtag.Infrastructure.Repositories.AttendanceRepository>();
builder.Services.AddScoped<IAttendanceService, Mindtag.Infrastructure.Services.AttendanceService>();
builder.Services.AddScoped<IWebSocketNotifier, Mindtag.API.Services.WebSocketNotifier>();
builder.Services.AddSingleton<IEmailTemplateRenderer, Mindtag.Infrastructure.Services.Email.EmailTemplateRenderer>();
builder.Services.AddSingleton<IEmailService, Mindtag.Infrastructure.Services.Email.EmailService>();
builder.Services.AddScoped<IAuthService, AuthService>();
builder.Services.AddScoped<IFcmService, FcmService>();
builder.Services.AddScoped<INotificationRepository, Mindtag.Infrastructure.Repositories.NotificationRepository>();
builder.Services.AddScoped<INotificationService, Mindtag.Infrastructure.Services.NotificationService>();
builder.Services.AddScoped<IScheduleRepository, Mindtag.Infrastructure.Repositories.ScheduleRepository>();
builder.Services.AddScoped<IScheduleService, Mindtag.Infrastructure.Services.ScheduleService>();
builder.Services.AddScoped<IAnnouncementRepository, Mindtag.Infrastructure.Repositories.AnnouncementRepository>();
builder.Services.AddScoped<AnnouncementCacheService>();
builder.Services.AddScoped<IAnnouncementService, Mindtag.Infrastructure.Services.AnnouncementService>();

// ─── AI Assistant (3-Gate RBAC Tools + Hybrid Free Providers) ─────────────
builder.Services.AddScoped<Mindtag.Infrastructure.Services.Assistant.Providers.OpenAiCompatibleAiClient>();
builder.Services.AddScoped<Mindtag.Infrastructure.Services.Assistant.Providers.GeminiAiClient>();
builder.Services.AddScoped<Mindtag.Infrastructure.Services.Assistant.Providers.LocalDeterministicAiEngine>();
builder.Services.AddScoped<IAiProviderClient, Mindtag.Infrastructure.Services.Assistant.Providers.HybridAiProviderRouter>();
builder.Services.AddScoped<IAssistantTool, Mindtag.Infrastructure.Services.Assistant.Tools.SearchStudentsTool>();
builder.Services.AddScoped<IAssistantTool, Mindtag.Infrastructure.Services.Assistant.Tools.GetStudentAttendanceReportTool>();
builder.Services.AddScoped<IAssistantTool, Mindtag.Infrastructure.Services.Assistant.Tools.GetAtRiskStudentsTool>();
builder.Services.AddScoped<IAssistantTool, Mindtag.Infrastructure.Services.Assistant.Tools.ListCoursesAndSchedulesTool>();
builder.Services.AddScoped<IAssistantTool, Mindtag.Infrastructure.Services.Assistant.Tools.ManageCourseScheduleTool>();
builder.Services.AddScoped<IAssistantTool, Mindtag.Infrastructure.Services.Assistant.Tools.ManageSessionTool>();
builder.Services.AddScoped<IAssistantTool, Mindtag.Infrastructure.Services.Assistant.Tools.DraftCreateAnnouncementTool>();
builder.Services.AddScoped<IAssistantTool, Mindtag.Infrastructure.Services.Assistant.Tools.ListManageableAnnouncementsTool>();
builder.Services.AddScoped<IAssistantTool, Mindtag.Infrastructure.Services.Assistant.Tools.OverrideOrManualAttendanceTool>();
builder.Services.AddScoped<IAssistantTool, Mindtag.Infrastructure.Services.Assistant.Tools.GetPlatformStatsTool>();
builder.Services.AddScoped<IAssistantTool, Mindtag.Infrastructure.Services.Assistant.Tools.AdminResetStudentDeviceTool>();
builder.Services.AddScoped<IAssistantTool, Mindtag.Infrastructure.Services.Assistant.Tools.GetCourseDeepAnalyticsTool>();
builder.Services.AddScoped<IAssistantTool, Mindtag.Infrastructure.Services.Assistant.Tools.AdminDirectoryAndStructureTool>();
builder.Services.AddScoped<IAssistantTool, Mindtag.Infrastructure.Services.Assistant.Tools.SaveUserMemoryTool>();
builder.Services.AddScoped<IAssistantTool, Mindtag.Infrastructure.Services.Assistant.Tools.StudentProfileAndCoursesTool>();
builder.Services.AddScoped<IAssistantTool, Mindtag.Infrastructure.Services.Assistant.Tools.StudentScheduleAndNextClassTool>();
builder.Services.AddScoped<IAssistantTool, Mindtag.Infrastructure.Services.Assistant.Tools.StudentAttendanceSelfTool>();
builder.Services.AddScoped<IAssistantTool, Mindtag.Infrastructure.Services.Assistant.Tools.StudentPostsAndImportantTool>();
builder.Services.AddScoped<IAssistantTool, Mindtag.Infrastructure.Services.Assistant.Tools.StudentCourseMaterialsTool>();
builder.Services.AddScoped<IAssistantTool, Mindtag.Infrastructure.Services.Assistant.Tools.StudentNotificationsTool>();
builder.Services.AddScoped<IAssistantTool, Mindtag.Infrastructure.Services.Assistant.Tools.StudentStageAddScheduleTool>();
builder.Services.AddScoped<IAssistantService, Mindtag.Infrastructure.Services.Assistant.AssistantService>();

builder.Services.AddSingleton<JwtHelper>();

builder.Services.AddControllers();
builder.Services.Configure<ForwardedHeadersOptions>(options =>
{
    options.ForwardedHeaders = ForwardedHeaders.XForwardedFor | ForwardedHeaders.XForwardedProto;
    options.ForwardLimit = 1;
    options.KnownIPNetworks.Clear();
    options.KnownProxies.Clear();
    foreach (var proxy in builder.Configuration.GetSection("Proxy:KnownProxies").Get<string[]>() ?? [])
    {
        if (!System.Net.IPAddress.TryParse(proxy, out var address))
            throw new InvalidOperationException($"Proxy:KnownProxies contains an invalid IP address: {proxy}");
        options.KnownProxies.Add(address);
    }
});
builder.Services.Configure<FormOptions>(options =>
{
    options.MultipartBodyLengthLimit = 100 * 1024 * 1024; // 100 MB
});
builder.WebHost.ConfigureKestrel(options =>
{
    // Keep global body limit tight (10 MB) to mitigate DoS; explicit upload actions use [RequestSizeLimit].
    options.Limits.MaxRequestBodySize = 10 * 1024 * 1024;
});
var dpKeysDir = Path.Combine(builder.Environment.ContentRootPath, ".dp-keys");
Directory.CreateDirectory(dpKeysDir);
builder.Services.AddDataProtection().PersistKeysToFileSystem(new DirectoryInfo(dpKeysDir));
builder.Services.AddSignalR();
builder.Services.AddCors(options =>
{
    var configuredOrigins = builder.Configuration.GetSection("Cors:AllowedOrigins").Get<string[]>() ?? [];
    var allowedOrigins = builder.Environment.IsDevelopment()
        ? configuredOrigins.Concat(["http://localhost:5173", "http://localhost:4173"]).Distinct().ToArray()
        : configuredOrigins;
    options.AddPolicy("SignalRCors", policy =>
    {
        policy.WithOrigins(allowedOrigins)
              .AllowAnyHeader()
              .AllowAnyMethod()
              .AllowCredentials();
    });
});
builder.Services.AddEndpointsApiExplorer();
builder.Services.AddSwaggerGen();

var app = builder.Build();

// ─── Safe Database Initialization ──────────────────────────────────────────
string? startupError = null;
try
{
    using var scope = app.Services.CreateScope();
    var dbContext = scope.ServiceProvider.GetRequiredService<AppDbContext>();

    if (dbContext.Database.IsInMemory())
    {
        dbContext.Database.EnsureCreated();
    }
    else
    {
        if (app.Environment.IsDevelopment())
        {
            // Relational schemas are created and upgraded only through reviewed migrations.
            var pendingMigrations = dbContext.Database.GetPendingMigrations().ToArray();
            if (pendingMigrations.Length > 0)
                throw new InvalidOperationException(
                    $"Database schema is not ready. Apply migrations before starting the API. Pending: {string.Join(", ", pendingMigrations)}");
            Console.WriteLine("✅ Development database migration state is current.");
        }
        else
        {
            // Production schema changes must be applied by a reviewed deployment step.
            // Never create a partial schema with EnsureCreated or mutate a live database on app startup.
            var pendingMigrations = dbContext.Database.GetPendingMigrations().ToArray();
            if (pendingMigrations.Length > 0)
            {
                throw new InvalidOperationException(
                    $"Database schema is not ready. Apply the reviewed migrations before starting the API. Pending: {string.Join(", ", pendingMigrations)}");
            }

            Console.WriteLine("✅ Production database migration state is current.");
        }
    }

    // Seed test data if the database is empty (first run or InMemory)
    if (!dbContext.Users.Any() && app.Environment.IsDevelopment())
    {
        // 1. Seed Doctor
        var doctorId = Guid.NewGuid();
        dbContext.Users.Add(new Mindtag.Core.Entities.User
        {
            Id = doctorId,
            FullName = "Dr. Test",
            Email = "doctor@university.edu",
            PasswordHash = BCrypt.Net.BCrypt.HashPassword("Password123!"),
            Role = Mindtag.Core.Enums.UserRole.Doctor,
            CreatedAt = DateTime.UtcNow
        });

        dbContext.DoctorProfiles.Add(new Mindtag.Core.Entities.DoctorProfile
        {
            Id = Guid.NewGuid(),
            UserId = doctorId,
            Department = "Computer Science",
            Title = "Prof."
        });
        
        var course = new Mindtag.Core.Entities.Course
        {
            Id = Guid.NewGuid(),
            Code = "CS101",
            Name = "Intro to Testing",
            Description = "A test course for the dashboard",
            CreditHours = 3,
            DoctorId = doctorId
        };
        dbContext.Courses.Add(course);
        dbContext.CourseSchedules.AddRange(
            new Mindtag.Core.Entities.CourseSchedule
            {
                Id = Guid.NewGuid(),
                CourseId = course.Id,
                DayOfWeek = Mindtag.Core.Enums.DayOfWeek.Monday,
                StartTime = new TimeSpan(10, 0, 0),
                EndTime = new TimeSpan(12, 0, 0),
                Room = "Hall B"
            },
            new Mindtag.Core.Entities.CourseSchedule
            {
                Id = Guid.NewGuid(),
                CourseId = course.Id,
                DayOfWeek = Mindtag.Core.Enums.DayOfWeek.Wednesday,
                StartTime = new TimeSpan(12, 0, 0),
                EndTime = new TimeSpan(14, 0, 0),
                Room = "Lab 3"
            }
        );

        // 2. Seed Admin
        var adminId = Guid.NewGuid();
        dbContext.Users.Add(new Mindtag.Core.Entities.User
        {
            Id = adminId,
            FullName = "System Admin",
            Email = "admin@mindtag.edu",
            PasswordHash = BCrypt.Net.BCrypt.HashPassword("Admin123!"),
            Role = Mindtag.Core.Enums.UserRole.Admin,
            IsActive = true,
            CreatedAt = DateTime.UtcNow,
            UpdatedAt = DateTime.UtcNow
        });

        // 2b. Seed Teaching Assistant assigned to CS101
        var taId = Guid.NewGuid();
        dbContext.Users.Add(new Mindtag.Core.Entities.User
        {
            Id = taId,
            FullName = "Eng. Karim Adel",
            Email = "ta@university.edu",
            PasswordHash = BCrypt.Net.BCrypt.HashPassword("Password123!"),
            Role = Mindtag.Core.Enums.UserRole.TeachingAssistant,
            IsActive = true,
            CreatedAt = DateTime.UtcNow,
            UpdatedAt = DateTime.UtcNow
        });
        dbContext.DoctorProfiles.Add(new Mindtag.Core.Entities.DoctorProfile
        {
            Id = Guid.NewGuid(),
            UserId = taId,
            Department = "Computer Science",
            Title = "Eng."
        });
        dbContext.CourseStaff.Add(new Mindtag.Core.Entities.CourseStaff
        {
            Id = Guid.NewGuid(),
            CourseId = course.Id,
            UserId = taId,
            AssignedAt = DateTime.UtcNow
        });

        // 2c. Seed Academic Hierarchy (Multiple Faculties -> Years -> Departments -> Groups)
        var nowUtc = DateTime.UtcNow;
        var facultyId = Guid.NewGuid();
        var faculty = new Mindtag.Core.Entities.Faculty
        {
            Id = facultyId,
            Name = "كلية علوم الحاسب والذكاء الاصطناعي (Computer Science)",
            Code = "FCAI",
            CreatedAt = nowUtc
        };
        var medFacultyId = Guid.NewGuid();
        var medFaculty = new Mindtag.Core.Entities.Faculty
        {
            Id = medFacultyId,
            Name = "كلية الطب البشري (Medicine)",
            Code = "MED",
            CreatedAt = nowUtc
        };
        var engFacultyId = Guid.NewGuid();
        var engFaculty = new Mindtag.Core.Entities.Faculty
        {
            Id = engFacultyId,
            Name = "كلية الهندسة (Engineering)",
            Code = "ENG",
            CreatedAt = nowUtc
        };
        var phmFacultyId = Guid.NewGuid();
        var phmFaculty = new Mindtag.Core.Entities.Faculty
        {
            Id = phmFacultyId,
            Name = "كلية الصيدلة (Pharmacy)",
            Code = "PHM",
            CreatedAt = nowUtc
        };
        dbContext.Faculties.AddRange(faculty, medFaculty, engFaculty, phmFaculty);

        var yr1Id = Guid.NewGuid();
        var yr2Id = Guid.NewGuid();
        var yr3Id = Guid.NewGuid();
        var yr4Id = Guid.NewGuid();
        var medYr1Id = Guid.NewGuid();
        var engYr1Id = Guid.NewGuid();
        var engYr2Id = Guid.NewGuid();
        var phmYr1Id = Guid.NewGuid();

        dbContext.AcademicYears.AddRange(
            // Computer Science (4 years)
            new Mindtag.Core.Entities.AcademicYear { Id = yr1Id, FacultyId = facultyId, YearNumber = 1, Name = "الفرقة الأولى / Year 1", CreatedAt = nowUtc },
            new Mindtag.Core.Entities.AcademicYear { Id = yr2Id, FacultyId = facultyId, YearNumber = 2, Name = "الفرقة الثانية / Year 2", CreatedAt = nowUtc },
            new Mindtag.Core.Entities.AcademicYear { Id = yr3Id, FacultyId = facultyId, YearNumber = 3, Name = "الفرقة الثالثة / Year 3", CreatedAt = nowUtc },
            new Mindtag.Core.Entities.AcademicYear { Id = yr4Id, FacultyId = facultyId, YearNumber = 4, Name = "الفرقة الرابعة / Year 4", CreatedAt = nowUtc },
            // Medicine (5 years)
            new Mindtag.Core.Entities.AcademicYear { Id = medYr1Id, FacultyId = medFacultyId, YearNumber = 1, Name = "الفرقة الأولى / Year 1", CreatedAt = nowUtc },
            new Mindtag.Core.Entities.AcademicYear { Id = Guid.NewGuid(), FacultyId = medFacultyId, YearNumber = 2, Name = "الفرقة الثانية / Year 2", CreatedAt = nowUtc },
            new Mindtag.Core.Entities.AcademicYear { Id = Guid.NewGuid(), FacultyId = medFacultyId, YearNumber = 3, Name = "الفرقة الثالثة / Year 3", CreatedAt = nowUtc },
            new Mindtag.Core.Entities.AcademicYear { Id = Guid.NewGuid(), FacultyId = medFacultyId, YearNumber = 4, Name = "الفرقة الرابعة / Year 4", CreatedAt = nowUtc },
            new Mindtag.Core.Entities.AcademicYear { Id = Guid.NewGuid(), FacultyId = medFacultyId, YearNumber = 5, Name = "الفرقة الخامسة / Year 5", CreatedAt = nowUtc },
            // Engineering (5 years)
            new Mindtag.Core.Entities.AcademicYear { Id = engYr1Id, FacultyId = engFacultyId, YearNumber = 1, Name = "الفرقة الأولى (إعدادي) / Year 1", CreatedAt = nowUtc },
            new Mindtag.Core.Entities.AcademicYear { Id = engYr2Id, FacultyId = engFacultyId, YearNumber = 2, Name = "الفرقة الثانية / Year 2", CreatedAt = nowUtc },
            new Mindtag.Core.Entities.AcademicYear { Id = Guid.NewGuid(), FacultyId = engFacultyId, YearNumber = 3, Name = "الفرقة الثالثة / Year 3", CreatedAt = nowUtc },
            new Mindtag.Core.Entities.AcademicYear { Id = Guid.NewGuid(), FacultyId = engFacultyId, YearNumber = 4, Name = "الفرقة الرابعة / Year 4", CreatedAt = nowUtc },
            new Mindtag.Core.Entities.AcademicYear { Id = Guid.NewGuid(), FacultyId = engFacultyId, YearNumber = 5, Name = "الفرقة الخامسة / Year 5", CreatedAt = nowUtc },
            // Pharmacy (5 years)
            new Mindtag.Core.Entities.AcademicYear { Id = phmYr1Id, FacultyId = phmFacultyId, YearNumber = 1, Name = "الفرقة الأولى / Year 1", CreatedAt = nowUtc },
            new Mindtag.Core.Entities.AcademicYear { Id = Guid.NewGuid(), FacultyId = phmFacultyId, YearNumber = 2, Name = "الفرقة الثانية / Year 2", CreatedAt = nowUtc },
            new Mindtag.Core.Entities.AcademicYear { Id = Guid.NewGuid(), FacultyId = phmFacultyId, YearNumber = 3, Name = "الفرقة الثالثة / Year 3", CreatedAt = nowUtc },
            new Mindtag.Core.Entities.AcademicYear { Id = Guid.NewGuid(), FacultyId = phmFacultyId, YearNumber = 4, Name = "الفرقة الرابعة / Year 4", CreatedAt = nowUtc },
            new Mindtag.Core.Entities.AcademicYear { Id = Guid.NewGuid(), FacultyId = phmFacultyId, YearNumber = 5, Name = "الفرقة الخامسة / Year 5", CreatedAt = nowUtc }
        );

        var csDept2Id = Guid.NewGuid();
        var aiDept2Id = Guid.NewGuid();
        var isDept3Id = Guid.NewGuid();
        var medGenDeptId = Guid.NewGuid();
        var engCivilDeptId = Guid.NewGuid();
        var engElecDeptId = Guid.NewGuid();
        var phmClinDeptId = Guid.NewGuid();
        dbContext.AcademicDepartments.AddRange(
            new Mindtag.Core.Entities.AcademicDepartment { Id = csDept2Id, AcademicYearId = yr2Id, Name = "Computer Science", Code = "CS", CreatedAt = nowUtc },
            new Mindtag.Core.Entities.AcademicDepartment { Id = aiDept2Id, AcademicYearId = yr2Id, Name = "Artificial Intelligence", Code = "AI", CreatedAt = nowUtc },
            new Mindtag.Core.Entities.AcademicDepartment { Id = isDept3Id, AcademicYearId = yr3Id, Name = "Information Systems", Code = "IS", CreatedAt = nowUtc },
            new Mindtag.Core.Entities.AcademicDepartment { Id = medGenDeptId, AcademicYearId = medYr1Id, Name = "General Medicine", Code = "GM", CreatedAt = nowUtc },
            new Mindtag.Core.Entities.AcademicDepartment { Id = engCivilDeptId, AcademicYearId = engYr2Id, Name = "Civil Engineering", Code = "CIV", CreatedAt = nowUtc },
            new Mindtag.Core.Entities.AcademicDepartment { Id = engElecDeptId, AcademicYearId = engYr2Id, Name = "Electrical Engineering", Code = "ELEC", CreatedAt = nowUtc },
            new Mindtag.Core.Entities.AcademicDepartment { Id = phmClinDeptId, AcademicYearId = phmYr1Id, Name = "Clinical Pharmacy", Code = "CPHM", CreatedAt = nowUtc }
        );

        var grpAId = Guid.NewGuid();
        var grpBId = Guid.NewGuid();
        dbContext.StudentGroups.AddRange(
            new Mindtag.Core.Entities.StudentGroup { Id = grpAId, AcademicDepartmentId = csDept2Id, Name = "Group A", CreatedAt = nowUtc },
            new Mindtag.Core.Entities.StudentGroup { Id = Guid.NewGuid(), AcademicDepartmentId = csDept2Id, Name = "Group B", CreatedAt = nowUtc },
            new Mindtag.Core.Entities.StudentGroup { Id = Guid.NewGuid(), AcademicDepartmentId = aiDept2Id, Name = "Group 1", CreatedAt = nowUtc },
            new Mindtag.Core.Entities.StudentGroup { Id = grpBId, AcademicDepartmentId = isDept3Id, Name = "Group B", CreatedAt = nowUtc },
            new Mindtag.Core.Entities.StudentGroup { Id = Guid.NewGuid(), AcademicDepartmentId = medGenDeptId, Name = "Group 1", CreatedAt = nowUtc },
            new Mindtag.Core.Entities.StudentGroup { Id = Guid.NewGuid(), AcademicDepartmentId = engCivilDeptId, Name = "Section 1", CreatedAt = nowUtc },
            new Mindtag.Core.Entities.StudentGroup { Id = Guid.NewGuid(), AcademicDepartmentId = phmClinDeptId, Name = "Group 1", CreatedAt = nowUtc }
        );

        // 3. Seed Sample Student enrolled in CS101
        var studentId = Guid.NewGuid();
        dbContext.Users.Add(new Mindtag.Core.Entities.User
        {
            Id = studentId,
            FullName = "Ahmed Mohamed",
            Email = "student@university.edu",
            PasswordHash = BCrypt.Net.BCrypt.HashPassword("Password123!"),
            Role = Mindtag.Core.Enums.UserRole.Student,
            IsActive = true,
            CreatedAt = DateTime.UtcNow,
            UpdatedAt = DateTime.UtcNow
        });
        dbContext.StudentProfiles.Add(new Mindtag.Core.Entities.StudentProfile
        {
            Id = Guid.NewGuid(),
            UserId = studentId,
            StudentId = "2024001",
            FacultyId = facultyId,
            FacultyName = faculty.Name,
            AcademicYearId = yr2Id,
            Year = 2,
            AcademicDepartmentId = csDept2Id,
            Department = "Computer Science",
            StudentGroupId = grpAId,
            SectionGroup = "Group A"
        });
        dbContext.Enrollments.Add(new Mindtag.Core.Entities.Enrollment
        {
            Id = Guid.NewGuid(),
            StudentId = studentId,
            CourseId = course.Id,
            EnrolledAt = DateTime.UtcNow
        });

        // 3b. Seed second student in CS101 with different dept/year/group for cohort targeting tests
        var student2Id = Guid.NewGuid();
        dbContext.Users.Add(new Mindtag.Core.Entities.User
        {
            Id = student2Id,
            FullName = "Sara Khaled",
            Email = "student2@university.edu",
            PasswordHash = BCrypt.Net.BCrypt.HashPassword("Password123!"),
            Role = Mindtag.Core.Enums.UserRole.Student,
            IsActive = true,
            CreatedAt = DateTime.UtcNow,
            UpdatedAt = DateTime.UtcNow
        });
        dbContext.StudentProfiles.Add(new Mindtag.Core.Entities.StudentProfile
        {
            Id = Guid.NewGuid(),
            UserId = student2Id,
            StudentId = "2024002",
            FacultyId = facultyId,
            FacultyName = faculty.Name,
            AcademicYearId = yr3Id,
            Year = 3,
            AcademicDepartmentId = isDept3Id,
            Department = "Information Systems",
            StudentGroupId = grpBId,
            SectionGroup = "Group B"
        });
        dbContext.Enrollments.Add(new Mindtag.Core.Entities.Enrollment
        {
            Id = Guid.NewGuid(),
            StudentId = student2Id,
            CourseId = course.Id,
            EnrolledAt = DateTime.UtcNow
        });

        // 3c. Seed additional students across faculties/departments (not yet enrolled in CS101)
        // so doctors/admins can test the college student directory picker and cascading filters immediately.
        var extraStudents = new[]
        {
            (FullName: "Youssef Tarek", Email: "youssef.ai@university.edu", Sid: "2024003", FacId: facultyId, FacName: faculty.Name, YrId: yr2Id, Yr: 2, DeptId: aiDept2Id, Dept: "Artificial Intelligence", GrpName: "Group 1"),
            (FullName: "Mariam Hassan", Email: "mariam.cs@university.edu", Sid: "2024004", FacId: facultyId, FacName: faculty.Name, YrId: yr2Id, Yr: 2, DeptId: csDept2Id, Dept: "Computer Science", GrpName: "Group B"),
            (FullName: "Omar Adel", Email: "omar.eng@university.edu", Sid: "2024005", FacId: engFacultyId, FacName: engFaculty.Name, YrId: engYr2Id, Yr: 2, DeptId: engCivilDeptId, Dept: "Civil Engineering", GrpName: "Section 1"),
            (FullName: "Nourhan Sherif", Email: "nourhan.med@university.edu", Sid: "2024006", FacId: medFacultyId, FacName: medFaculty.Name, YrId: medYr1Id, Yr: 1, DeptId: medGenDeptId, Dept: "General Medicine", GrpName: "Group 1")
        };
        foreach (var st in extraStudents)
        {
            var uid = Guid.NewGuid();
            dbContext.Users.Add(new Mindtag.Core.Entities.User
            {
                Id = uid,
                FullName = st.FullName,
                Email = st.Email,
                PasswordHash = BCrypt.Net.BCrypt.HashPassword("Password123!"),
                Role = Mindtag.Core.Enums.UserRole.Student,
                IsActive = true,
                CreatedAt = DateTime.UtcNow,
                UpdatedAt = DateTime.UtcNow
            });
            dbContext.StudentProfiles.Add(new Mindtag.Core.Entities.StudentProfile
            {
                Id = Guid.NewGuid(),
                UserId = uid,
                StudentId = st.Sid,
                FacultyId = st.FacId,
                FacultyName = st.FacName,
                AcademicYearId = st.YrId,
                Year = st.Yr,
                AcademicDepartmentId = st.DeptId,
                Department = st.Dept,
                SectionGroup = st.GrpName
            });
        }

        // 4. Seed Sample Course Folders (Lectures & Labs)
        var lec1Id = Guid.NewGuid();
        var lec2Id = Guid.NewGuid();
        var lab1Id = Guid.NewGuid();
        dbContext.CourseFolders.AddRange(
            new Mindtag.Core.Entities.CourseFolder
            {
                Id = lec1Id,
                CourseId = course.Id,
                Name = "Lecture 1: Introduction & Core Concepts",
                FolderType = "Lecture",
                Description = "Course syllabus, grading policy, and foundational overview.",
                SortOrder = 1,
                IsVisibleToStudents = true,
                CreatedByUserId = doctorId,
                CreatedAt = DateTime.UtcNow,
                UpdatedAt = DateTime.UtcNow
            },
            new Mindtag.Core.Entities.CourseFolder
            {
                Id = lec2Id,
                CourseId = course.Id,
                Name = "Lecture 2: Architecture & Security",
                FolderType = "Lecture",
                Description = "Deep dive into system design and real-time protocols.",
                SortOrder = 2,
                IsVisibleToStudents = true,
                CreatedByUserId = doctorId,
                CreatedAt = DateTime.UtcNow,
                UpdatedAt = DateTime.UtcNow
            },
            new Mindtag.Core.Entities.CourseFolder
            {
                Id = lab1Id,
                CourseId = course.Id,
                Name = "Lab 1: Practical Environment Setup",
                FolderType = "Lab",
                Description = "Hands-on lab guide and starter exercises.",
                SortOrder = 3,
                IsVisibleToStudents = true,
                CreatedByUserId = doctorId,
                CreatedAt = DateTime.UtcNow,
                UpdatedAt = DateTime.UtcNow
            }
        );

        // 5. Seed Curated Demo Posts with Editorial Photos
        var seedNow = DateTime.UtcNow;
        var post1Id = Guid.NewGuid();
        var post2Id = Guid.NewGuid();
        var post3Id = Guid.NewGuid();
        var post4Id = Guid.NewGuid();
        dbContext.Announcements.AddRange(
            new Mindtag.Core.Entities.Announcement
            {
                Id = post1Id,
                CourseId = null,
                AuthorId = adminId,
                IsGlobal = true,
                Category = Mindtag.Core.Enums.AnnouncementCategory.Exams,
                ShowAuthorInfo = true,
                AuthorRoleLabel = "إدارة شؤون الطلاب",
                IsPinned = true,
                SortOrder = 1,
                IsPublished = true,
                Title = "توزيع قاعات وإرشادات امتحانات منتصف الفصل الدراسي",
                Body = "تم اعتماد خريطة توزيع المدرجات وقاعات اللجان لجميع الفرق الدراسية. يرجى التأكد من إحضار البطاقة الجامعية والحضور قبل موعد اللجنة بـ 20 دقيقة، والالتزام بتعليمات المراقبين داخل القاعات.",
                CreatedAt = seedNow.AddMinutes(-15),
                UpdatedAt = seedNow.AddMinutes(-15),
                MediaItems = new List<Mindtag.Core.Entities.AnnouncementMedia>
                {
                    new() { Id = Guid.NewGuid(), OrderIndex = 0, Url = "/uploads/demo/lecture-hall.jpg", FileName = "lecture-hall.jpg", ContentType = "image/jpeg", FileSizeBytes = 150000 },
                    new() { Id = Guid.NewGuid(), OrderIndex = 1, Url = "/uploads/demo/campus-library.jpg", FileName = "campus-library.jpg", ContentType = "image/jpeg", FileSizeBytes = 150000 }
                },
                Links = new List<Mindtag.Core.Entities.AnnouncementLink>
                {
                    new() { Id = Guid.NewGuid(), OrderIndex = 0, Label = "بوابة الجداول والقاعات", Url = "https://mindtag.edu/exams" }
                }
            },
            new Mindtag.Core.Entities.Announcement
            {
                Id = post2Id,
                CourseId = null,
                AuthorId = doctorId,
                IsGlobal = true,
                Category = Mindtag.Core.Enums.AnnouncementCategory.Academic,
                ShowAuthorInfo = true,
                AuthorRoleLabel = "أستاذ المادة",
                IsPinned = false,
                SortOrder = 2,
                IsPublished = true,
                Title = "افتتاح معامل هندسة البرمجيات والذكاء الاصطناعي للتدريب العملي",
                Body = "تتاح معامل الدور الثالث يومياً من الساعة 9 صباحاً وحتى 4 عصراً لطلاب مشاريع التخرج والسكاشن العملية، مع توفير أجهزة مزدوجة الشاشات وبيئة تطوير متكاملة لمتابعة معامل الأسبوع.",
                CreatedAt = seedNow.AddHours(-2),
                UpdatedAt = seedNow.AddHours(-2),
                MediaItems = new List<Mindtag.Core.Entities.AnnouncementMedia>
                {
                    new() { Id = Guid.NewGuid(), OrderIndex = 0, Url = "/uploads/demo/ai-lab.jpg", FileName = "ai-lab.jpg", ContentType = "image/jpeg", FileSizeBytes = 150000 }
                }
            },
            new Mindtag.Core.Entities.Announcement
            {
                Id = post3Id,
                CourseId = null,
                AuthorId = adminId,
                IsGlobal = true,
                Category = Mindtag.Core.Enums.AnnouncementCategory.Activities,
                ShowAuthorInfo = true,
                AuthorRoleLabel = "رعاية الشباب والابتكار",
                IsPinned = false,
                SortOrder = 3,
                IsPublished = true,
                Title = "فتح باب التسجيل في هاكاثون الابتكار الجامعي 2026",
                Body = "انضم مع فريقك من 3 إلى 5 طلاب للمشاركة في مسار الحلول الذكية للحرم الجامعي. تشمل الفعالية ورش عمل تقنية، إرشاد مباشر من مهندسي الصناعة، وجوائز لأفضل 3 مشاريع تطبيقية.",
                CreatedAt = seedNow.AddHours(-5),
                UpdatedAt = seedNow.AddHours(-5),
                MediaItems = new List<Mindtag.Core.Entities.AnnouncementMedia>
                {
                    new() { Id = Guid.NewGuid(), OrderIndex = 0, Url = "/uploads/demo/hackathon.jpg", FileName = "hackathon.jpg", ContentType = "image/jpeg", FileSizeBytes = 150000 }
                },
                Links = new List<Mindtag.Core.Entities.AnnouncementLink>
                {
                    new() { Id = Guid.NewGuid(), OrderIndex = 0, Label = "استمارة تسجيل الفرق", Url = "https://mindtag.edu/hackathon" }
                }
            },
            new Mindtag.Core.Entities.Announcement
            {
                Id = post4Id,
                CourseId = null,
                AuthorId = adminId,
                IsGlobal = true,
                Category = Mindtag.Core.Enums.AnnouncementCategory.Schedules,
                ShowAuthorInfo = true,
                AuthorRoleLabel = "المكتبة المركزية",
                IsPinned = false,
                SortOrder = 4,
                IsPublished = true,
                Title = "تمديد ساعات عمل المكتبة وقاعات المذاكرة الهادئة",
                Body = "استعداداً لفترة المراجعة، تم تمديد ساعات استقبال الطلاب في المكتبة المركزية وقاعات العمل الجماعي يومياً حتى الساعة 9 مساءً طوال أيام الأسبوع.",
                CreatedAt = seedNow.AddDays(-1),
                UpdatedAt = seedNow.AddDays(-1),
                MediaItems = new List<Mindtag.Core.Entities.AnnouncementMedia>
                {
                    new() { Id = Guid.NewGuid(), OrderIndex = 0, Url = "/uploads/demo/campus-library.jpg", FileName = "campus-library.jpg", ContentType = "image/jpeg", FileSizeBytes = 150000 }
                }
            }
        );

        dbContext.SaveChanges();
        Console.WriteLine("🌱 Seed data created (Doctor + TA + Admin + Student + Course + Folders + Posts).");
    }
}
catch (Exception ex)
{
    startupError = $"Database init failed: {ex.GetType().Name}: {ex.Message}";
    Console.WriteLine($"❌ {startupError}");
    if (ex.InnerException != null)
    {
        startupError += $" | Inner: {ex.InnerException.Message}";
        Console.WriteLine($"   Inner: {ex.InnerException.Message}");
    }
    throw new InvalidOperationException("Database initialization failed; refusing to serve requests.", ex);
}

// ─── Middleware pipeline ───────────────────────────────────────────────────
app.UseMiddleware<ErrorHandlingMiddleware>();
app.UseForwardedHeaders();
app.UseResponseCompression();
app.UseIpRateLimiting();

if (app.Environment.IsDevelopment())
{
    app.UseSwagger();
    app.UseSwaggerUI();
}
else
{
    app.UseHsts();
    app.UseHttpsRedirection();
}

// Baseline API security response headers
app.Use(async (context, next) =>
{
    context.Response.OnStarting(() =>
    {
        context.Response.Headers.TryAdd("X-Frame-Options", "DENY");
        context.Response.Headers.TryAdd("X-Content-Type-Options", "nosniff");
        context.Response.Headers.TryAdd("Referrer-Policy", "strict-origin-when-cross-origin");
        context.Response.Headers.TryAdd("Permissions-Policy", "camera=(), microphone=(), geolocation=()");
        return Task.CompletedTask;
    });
    await next();
});
// Ensure wwwroot/uploads exists for uploaded course materials and student notes/recordings
var webRootPath = Path.Combine(app.Environment.ContentRootPath, "wwwroot");
var uploadsPath = Path.Combine(webRootPath, "uploads");
Directory.CreateDirectory(uploadsPath);

app.UseDefaultFiles(); // Added to serve index.html by default
app.Use(async (context, next) =>
{
    if (context.Request.Path.StartsWithSegments("/uploads/student-notes")
        || context.Request.Path.StartsWithSegments("/uploads/courses"))
    {
        context.Response.StatusCode = StatusCodes.Status404NotFound;
        return;
    }
    await next();
});
app.UseStaticFiles(new StaticFileOptions
{
    FileProvider = new PhysicalFileProvider(webRootPath),
    ServeUnknownFileTypes = false,
    OnPrepareResponse = ctx =>
    {
        ctx.Context.Response.Headers["X-Content-Type-Options"] = "nosniff";
        if (ctx.Context.Request.Path.StartsWithSegments("/uploads"))
        {
            ctx.Context.Response.Headers.CacheControl = "public, max-age=31536000, immutable";
            // Uploaded content is user-controlled; sandbox standalone documents and
            // prevent them from executing script in the application's origin.
            ctx.Context.Response.Headers.ContentSecurityPolicy = "sandbox; default-src 'none'; style-src 'unsafe-inline'; img-src data:; media-src data:";
        }
    }
});
app.UseCors("SignalRCors");
app.UseAuthentication();
app.UseMiddleware<SuspendedAccountMiddleware>();
app.Use(async (context, next) =>
{
    var mustChangePassword = context.User.FindFirst("must_change_password")?.Value == "true";
    var isPasswordChange = HttpMethods.IsPatch(context.Request.Method)
        && context.Request.Path.Equals("/users/me/password", StringComparison.OrdinalIgnoreCase);

    if (context.User.Identity?.IsAuthenticated == true && mustChangePassword && !isPasswordChange)
    {
        context.Response.StatusCode = StatusCodes.Status403Forbidden;
        await context.Response.WriteAsJsonAsync(new
        {
            success = false,
            error = new { code = "PASSWORD_CHANGE_REQUIRED", message = "Change your temporary password before continuing." }
        });
        return;
    }

    await next();
});
app.UseMiddleware<ApiRequestAuditMiddleware>();
app.UseAuthorization();
app.MapControllers();
app.MapHub<Mindtag.API.Hubs.SessionHub>("/hubs/session");
app.MapHub<Mindtag.API.Hubs.StudentHub>("/hubs/student");
app.MapFallbackToFile("index.html"); // Added to support React Router SPA routing

// ─── Diagnostics endpoints (Liveness + Deep Readiness) ──────────────────────
app.MapGet("/health", () => startupError is null
    ? Results.Ok(new { status = "healthy" })
    : Results.StatusCode(StatusCodes.Status503ServiceUnavailable));

app.MapGet("/health/ready", async (AppDbContext db, IRedisService redis, IObjectStorageService storage) =>
{
    if (startupError is not null)
        return Results.Json(new { status = "unhealthy", error = "startup_failed" }, statusCode: StatusCodes.Status503ServiceUnavailable);

    bool dbOk;
    try
    {
        dbOk = db.Database.IsInMemory()
            ? await db.Users.AsNoTracking().AnyAsync() || true
            : await db.Database.CanConnectAsync();
    }
    catch
    {
        dbOk = false;
    }

    bool redisOk;
    try
    {
        await redis.GetAsync("health:ping");
        redisOk = true;
    }
    catch
    {
        redisOk = false;
    }

    var ready = dbOk && redisOk;
    return Results.Json(
        new { status = ready ? "ready" : "degraded", db = dbOk, redis = redisOk, storage = storage.ProviderName },
        statusCode: ready ? StatusCodes.Status200OK : StatusCodes.Status503ServiceUnavailable);
});

// ─── Hangfire Dashboard ────────────────────────────────────────────────────
if (app.Environment.IsDevelopment())
    app.MapHangfireDashboard("/hangfire", new Hangfire.DashboardOptions
    {
        Authorization = [new Mindtag.API.Utilities.AdminDashboardAuthorizationFilter()]
    });

// ─── Register Recurring Jobs (PRD §10) ─────────────────────────────────────
try
{
    RecurringJob.AddOrUpdate<Mindtag.Infrastructure.Jobs.QrRotationJob>(
        "qr-rotation",
        job => job.ExecuteAsync(CancellationToken.None),
        "* * * * *"); // Minutely, the job itself loops for 60 seconds

    RecurringJob.AddOrUpdate<Mindtag.Infrastructure.Jobs.LectureReminderJob>(
        "lecture-reminders",
        job => job.ExecuteAsync(),
        Cron.Minutely);

    RecurringJob.AddOrUpdate<Mindtag.Infrastructure.Jobs.SessionAutoEndJob>(
        "session-auto-end",
        job => job.ExecuteAsync(),
        "*/5 * * * *"); // every 5 minutes

    RecurringJob.AddOrUpdate<NotificationCleanupJob>(
        "notification-cleanup",
        job => job.ExecuteAsync(),
        "0 2 * * *"); // 02:00 daily

    RecurringJob.AddOrUpdate<AuditCleanupJob>(
        "audit-cleanup",
        job => job.ExecuteAsync(),
        "0 3 * * *"); // 03:00 daily

    RecurringJob.AddOrUpdate<RiskDetectionJob>(
        "risk-detection",
        job => job.ExecuteAsync(),
        "0 23 * * *"); // 23:00 daily
}
catch (Exception ex)
{
    Console.WriteLine($"⚠️ Hangfire job registration failed: {ex.Message}");
}

app.Run();
