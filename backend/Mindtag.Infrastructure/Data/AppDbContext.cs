using Microsoft.EntityFrameworkCore;
using Mindtag.Core.Entities;

namespace Mindtag.Infrastructure.Data;

/// <summary>
/// Application database context — single source of truth for all EF Core entity mappings.
/// </summary>
public class AppDbContext : DbContext
{
    public AppDbContext(DbContextOptions<AppDbContext> options) : base(options) { }

    // ─── Core Entities ─────────────────────────────────────────────────────
    public DbSet<User> Users => Set<User>();
    public DbSet<StudentProfile> StudentProfiles => Set<StudentProfile>();
    public DbSet<DoctorProfile> DoctorProfiles => Set<DoctorProfile>();
    public DbSet<Course> Courses => Set<Course>();
    public DbSet<CourseSchedule> CourseSchedules => Set<CourseSchedule>();
    public DbSet<Enrollment> Enrollments => Set<Enrollment>();
    public DbSet<StudentScheduleSlot> StudentScheduleSlots => Set<StudentScheduleSlot>();
    public DbSet<Session> Sessions => Set<Session>();
    public DbSet<AttendanceRecord> AttendanceRecords => Set<AttendanceRecord>();
    public DbSet<Announcement> Announcements => Set<Announcement>();
    public DbSet<Notification> Notifications => Set<Notification>();
    public DbSet<RefreshToken> RefreshTokens => Set<RefreshToken>();

    // ─── Security Entities (PRD §14) ───────────────────────────────────────
    public DbSet<DeviceBinding> DeviceBindings => Set<DeviceBinding>();
    public DbSet<DeviceSecurityCase> DeviceSecurityCases => Set<DeviceSecurityCase>();
    public DbSet<DeviceResetRequest> DeviceResetRequests => Set<DeviceResetRequest>();
    public DbSet<AuditLog> AuditLogs => Set<AuditLog>();
    public DbSet<SecurityAlert> SecurityAlerts => Set<SecurityAlert>();
    public DbSet<SecurityAlertEvent> SecurityAlertEvents => Set<SecurityAlertEvent>();
    public DbSet<SecurityAlertDelivery> SecurityAlertDeliveries => Set<SecurityAlertDelivery>();
    public DbSet<SecurityAlertAction> SecurityAlertActions => Set<SecurityAlertAction>();
    public DbSet<BackupRecord> BackupRecords => Set<BackupRecord>();

    // ─── Course Folders, Materials & Student Workspace ─────────────────────
    public DbSet<CourseFolder> CourseFolders => Set<CourseFolder>();
    public DbSet<CourseMaterial> CourseMaterials => Set<CourseMaterial>();
    public DbSet<StudentLectureNote> StudentLectureNotes => Set<StudentLectureNote>();
    public DbSet<StudentNoteAttachment> StudentNoteAttachments => Set<StudentNoteAttachment>();

    // ─── Teaching Staff & Official Posts Hub ───────────────────────────────
    public DbSet<CourseStaff> CourseStaff => Set<CourseStaff>();
    public DbSet<AnnouncementTargetCourse> AnnouncementTargetCourses => Set<AnnouncementTargetCourse>();
    public DbSet<AnnouncementMedia> AnnouncementMedia => Set<AnnouncementMedia>();
    public DbSet<AnnouncementLink> AnnouncementLinks => Set<AnnouncementLink>();
    public DbSet<StudentSavedAnnouncement> StudentSavedAnnouncements => Set<StudentSavedAnnouncement>();

    // ─── Academic Hierarchy (Faculty -> Year -> Department -> Group) ───────
    public DbSet<Faculty> Faculties => Set<Faculty>();
    public DbSet<AcademicYear> AcademicYears => Set<AcademicYear>();
    public DbSet<AcademicDepartment> AcademicDepartments => Set<AcademicDepartment>();
    public DbSet<StudentGroup> StudentGroups => Set<StudentGroup>();

    // ─── Portal AI Assistant ───────────────────────────────────────────────
    public DbSet<AssistantConversation> AssistantConversations => Set<AssistantConversation>();
    public DbSet<AssistantMessage> AssistantMessages => Set<AssistantMessage>();
    public DbSet<AssistantPendingAction> AssistantPendingActions => Set<AssistantPendingAction>();
    public DbSet<AssistantUserMemory> AssistantUserMemories => Set<AssistantUserMemory>();

    protected override void OnModelCreating(ModelBuilder modelBuilder)
    {
        base.OnModelCreating(modelBuilder);

        // ── User ───────────────────────────────────────────────────────────
        modelBuilder.Entity<User>(e =>
        {
            e.HasIndex(u => u.Email).IsUnique();
            e.Property(u => u.Email).HasMaxLength(256);
            e.Property(u => u.FullName).HasMaxLength(200);
            e.Property(u => u.PasswordHash).HasMaxLength(200);
            e.Property(u => u.MustChangePassword).HasDefaultValue(false);
            e.Property(u => u.SecurityReviewSuspended).HasDefaultValue(false);
            e.Property(u => u.SecurityReviewReason).HasMaxLength(200);
            e.Property(u => u.Role).HasConversion<string>().HasMaxLength(20);
        });

        // ── StudentProfile ─────────────────────────────────────────────────
        modelBuilder.Entity<StudentProfile>(e =>
        {
            e.HasIndex(sp => sp.UserId).IsUnique();
            e.HasIndex(sp => sp.StudentId).IsUnique();
            e.Property(sp => sp.StudentId).HasMaxLength(50);
            e.Property(sp => sp.Department).HasMaxLength(200);
            e.HasOne(sp => sp.User)
                .WithOne(u => u.StudentProfile)
                .HasForeignKey<StudentProfile>(sp => sp.UserId)
                .OnDelete(DeleteBehavior.Cascade);
        });

        // ── DoctorProfile ──────────────────────────────────────────────────
        modelBuilder.Entity<DoctorProfile>(e =>
        {
            e.HasIndex(dp => dp.UserId).IsUnique();
            e.Property(dp => dp.Department).HasMaxLength(200);
            e.Property(dp => dp.Title).HasMaxLength(50);
            e.HasOne(dp => dp.User)
                .WithOne(u => u.DoctorProfile)
                .HasForeignKey<DoctorProfile>(dp => dp.UserId)
                .OnDelete(DeleteBehavior.Cascade);
        });

        // ── Course ─────────────────────────────────────────────────────────
        modelBuilder.Entity<Course>(e =>
        {
            e.HasIndex(c => c.Code).IsUnique();
            e.Property(c => c.Name).HasMaxLength(200);
            e.Property(c => c.Code).HasMaxLength(20);
            e.Property(c => c.LocationName).HasMaxLength(200);
            e.HasOne(c => c.Doctor)
                .WithMany(u => u.TaughtCourses)
                .HasForeignKey(c => c.DoctorId)
                .OnDelete(DeleteBehavior.Restrict);
        });

        // ── CourseSchedule ─────────────────────────────────────────────────
        modelBuilder.Entity<CourseSchedule>(e =>
        {
            e.HasIndex(cs => new { cs.CourseId, cs.DayOfWeek, cs.StartTime }).IsUnique();
            e.Property(cs => cs.DayOfWeek).HasConversion<string>().HasMaxLength(20);
            e.Property(cs => cs.Room).HasMaxLength(100);
            e.HasOne(cs => cs.Course)
                .WithMany(c => c.Schedules)
                .HasForeignKey(cs => cs.CourseId)
                .OnDelete(DeleteBehavior.Cascade);
        });

        // ── Enrollment ─────────────────────────────────────────────────────
        modelBuilder.Entity<Enrollment>(e =>
        {
            e.HasIndex(en => new { en.StudentId, en.CourseId }).IsUnique();
            e.Property(en => en.RiskStatus).HasConversion<string>().HasMaxLength(20);
            e.HasOne(en => en.Student)
                .WithMany(u => u.Enrollments)
                .HasForeignKey(en => en.StudentId)
                .OnDelete(DeleteBehavior.Cascade);
            e.HasOne(en => en.Course)
                .WithMany(c => c.Enrollments)
                .HasForeignKey(en => en.CourseId)
                .OnDelete(DeleteBehavior.Cascade);
        });

        // ── StudentScheduleSlot ────────────────────────────────────────────
        modelBuilder.Entity<StudentScheduleSlot>(e =>
        {
            e.Property(s => s.SubjectName).HasMaxLength(200);
            e.Property(s => s.Location).HasMaxLength(200);
            e.Property(s => s.InstructorName).HasMaxLength(200);
            e.Property(s => s.SessionKind).HasMaxLength(20).HasDefaultValue("Lecture");
            e.Property(s => s.DayOfWeek).HasConversion<string>().HasMaxLength(20);
            e.HasOne(s => s.Student)
                .WithMany(u => u.ScheduleSlots)
                .HasForeignKey(s => s.StudentId)
                .OnDelete(DeleteBehavior.Cascade);
            e.HasOne(s => s.Course)
                .WithMany()
                .HasForeignKey(s => s.CourseId)
                .OnDelete(DeleteBehavior.SetNull);
        });

        // ── Session ────────────────────────────────────────────────────────
        modelBuilder.Entity<Session>(e =>
        {
            e.HasIndex(s => new { s.CourseId, s.Status });
            e.HasIndex(s => new { s.CourseId, s.EndedAt });
            e.Property(s => s.Status).HasConversion<string>().HasMaxLength(20);
            e.Property(s => s.CurrentQrToken).HasMaxLength(128);
            e.HasOne(s => s.Course)
                .WithMany(c => c.Sessions)
                .HasForeignKey(s => s.CourseId)
                .OnDelete(DeleteBehavior.Cascade);
            e.HasOne(s => s.Doctor)
                .WithMany(u => u.Sessions)
                .HasForeignKey(s => s.DoctorId)
                .OnDelete(DeleteBehavior.Restrict);
        });

        // ── AttendanceRecord ───────────────────────────────────────────────
        modelBuilder.Entity<AttendanceRecord>(e =>
        {
            e.HasIndex(ar => new { ar.SessionId, ar.StudentId }).IsUnique();
            e.HasIndex(ar => new { ar.StudentId, ar.SessionId });
            e.Property(ar => ar.Status).HasConversion<string>().HasMaxLength(20);
            e.Property(ar => ar.SuspiciousReason).HasMaxLength(100);
            e.HasOne(ar => ar.Session)
                .WithMany(s => s.AttendanceRecords)
                .HasForeignKey(ar => ar.SessionId)
                .OnDelete(DeleteBehavior.Cascade);
            e.HasOne(ar => ar.Student)
                .WithMany(u => u.AttendanceRecords)
                .HasForeignKey(ar => ar.StudentId)
                .OnDelete(DeleteBehavior.Restrict);
        });

        // ── Announcement ───────────────────────────────────────────────────
        modelBuilder.Entity<Announcement>(e =>
        {
            e.HasIndex(a => new { a.IsPublished, a.IsGlobal, a.Category, a.IsPinned, a.SortOrder, a.CreatedAt, a.Id });
            e.Property(a => a.Title).HasMaxLength(300);
            e.Property(a => a.Category).HasConversion<string>().HasMaxLength(30);
            e.Property(a => a.AuthorRoleLabel).HasMaxLength(100);
            e.Property(a => a.TargetDepartment).HasMaxLength(120);
            e.Property(a => a.TargetGroupLabel).HasMaxLength(120);
            e.HasOne(a => a.Course)
                .WithMany(c => c.Announcements)
                .HasForeignKey(a => a.CourseId)
                .OnDelete(DeleteBehavior.Cascade);
            e.HasOne(a => a.Author)
                .WithMany()
                .HasForeignKey(a => a.AuthorId)
                .OnDelete(DeleteBehavior.Restrict);
        });

        // ── CourseStaff ────────────────────────────────────────────────────
        modelBuilder.Entity<CourseStaff>(e =>
        {
            e.HasIndex(cs => new { cs.CourseId, cs.UserId }).IsUnique();
            e.HasOne(cs => cs.Course)
                .WithMany(c => c.StaffMembers)
                .HasForeignKey(cs => cs.CourseId)
                .OnDelete(DeleteBehavior.Cascade);
            e.HasOne(cs => cs.User)
                .WithMany()
                .HasForeignKey(cs => cs.UserId)
                .OnDelete(DeleteBehavior.Cascade);
        });

        // ── AnnouncementTargetCourse ───────────────────────────────────────
        modelBuilder.Entity<AnnouncementTargetCourse>(e =>
        {
            e.HasIndex(tc => new { tc.AnnouncementId, tc.CourseId }).IsUnique();
            e.HasIndex(tc => tc.CourseId);
            e.HasOne(tc => tc.Announcement)
                .WithMany(a => a.TargetCourses)
                .HasForeignKey(tc => tc.AnnouncementId)
                .OnDelete(DeleteBehavior.Cascade);
            e.HasOne(tc => tc.Course)
                .WithMany()
                .HasForeignKey(tc => tc.CourseId)
                .OnDelete(DeleteBehavior.NoAction);
        });

        // ── AnnouncementMedia ──────────────────────────────────────────────
        modelBuilder.Entity<AnnouncementMedia>(e =>
        {
            e.HasIndex(m => new { m.AnnouncementId, m.OrderIndex });
            e.Property(m => m.FileName).HasMaxLength(300);
            e.Property(m => m.ContentType).HasMaxLength(100);
            e.HasOne(m => m.Announcement)
                .WithMany(a => a.MediaItems)
                .HasForeignKey(m => m.AnnouncementId)
                .OnDelete(DeleteBehavior.Cascade);
        });

        // ── AnnouncementLink ───────────────────────────────────────────────
        modelBuilder.Entity<AnnouncementLink>(e =>
        {
            e.HasIndex(l => new { l.AnnouncementId, l.OrderIndex });
            e.Property(l => l.Label).HasMaxLength(150);
            e.Property(l => l.Url).HasMaxLength(2000);
            e.HasOne(l => l.Announcement)
                .WithMany(a => a.Links)
                .HasForeignKey(l => l.AnnouncementId)
                .OnDelete(DeleteBehavior.Cascade);
        });

        // ── StudentSavedAnnouncement ───────────────────────────────────────
        modelBuilder.Entity<StudentSavedAnnouncement>(e =>
        {
            e.HasIndex(s => new { s.StudentId, s.AnnouncementId }).IsUnique();
            e.HasIndex(s => new { s.StudentId, s.SavedAt });
            e.HasOne(s => s.Student)
                .WithMany()
                .HasForeignKey(s => s.StudentId)
                .OnDelete(DeleteBehavior.Cascade);
            e.HasOne(s => s.Announcement)
                .WithMany(a => a.SavedByStudents)
                .HasForeignKey(s => s.AnnouncementId)
                .OnDelete(DeleteBehavior.Cascade);
        });

        // ── Academic Hierarchy ─────────────────────────────────────────────
        modelBuilder.Entity<Faculty>(e =>
        {
            e.HasIndex(f => f.Code).IsUnique();
            e.Property(f => f.Name).HasMaxLength(200);
            e.Property(f => f.Code).HasMaxLength(30);
        });

        modelBuilder.Entity<AcademicYear>(e =>
        {
            e.HasIndex(y => new { y.FacultyId, y.YearNumber }).IsUnique();
            e.Property(y => y.Name).HasMaxLength(120);
            e.HasOne(y => y.Faculty)
                .WithMany(f => f.AcademicYears)
                .HasForeignKey(y => y.FacultyId)
                .OnDelete(DeleteBehavior.Cascade);
        });

        modelBuilder.Entity<AcademicDepartment>(e =>
        {
            e.HasIndex(d => new { d.AcademicYearId, d.Name }).IsUnique();
            e.Property(d => d.Name).HasMaxLength(200);
            e.Property(d => d.Code).HasMaxLength(30);
            e.HasOne(d => d.AcademicYear)
                .WithMany(y => y.Departments)
                .HasForeignKey(d => d.AcademicYearId)
                .OnDelete(DeleteBehavior.Cascade);
        });

        modelBuilder.Entity<StudentGroup>(e =>
        {
            e.HasIndex(g => new { g.AcademicDepartmentId, g.Name }).IsUnique();
            e.Property(g => g.Name).HasMaxLength(120);
            e.HasOne(g => g.AcademicDepartment)
                .WithMany(d => d.Groups)
                .HasForeignKey(g => g.AcademicDepartmentId)
                .OnDelete(DeleteBehavior.Cascade);
        });

        modelBuilder.Entity<StudentProfile>(e =>
        {
            e.HasIndex(sp => new { sp.FacultyId, sp.AcademicYearId, sp.AcademicDepartmentId, sp.StudentGroupId });
            e.Property(sp => sp.FacultyName).HasMaxLength(200);
            e.Property(sp => sp.SectionGroup).HasMaxLength(120);
            e.HasOne(sp => sp.StudentGroup)
                .WithMany(g => g.Students)
                .HasForeignKey(sp => sp.StudentGroupId)
                .OnDelete(DeleteBehavior.SetNull);
        });

        // ── Notification ───────────────────────────────────────────────────
        modelBuilder.Entity<Notification>(e =>
        {
            e.HasIndex(n => new { n.UserId, n.IsRead });
            e.HasIndex(n => n.ExpiresAt);
            e.Property(n => n.Type).HasConversion<string>().HasMaxLength(30);
            e.Property(n => n.Title).HasMaxLength(300);
            e.HasOne(n => n.User)
                .WithMany(u => u.Notifications)
                .HasForeignKey(n => n.UserId)
                .OnDelete(DeleteBehavior.Cascade);
        });

        // ── RefreshToken ───────────────────────────────────────────────────
        modelBuilder.Entity<RefreshToken>(e =>
        {
            e.HasIndex(rt => rt.Token).IsUnique();
            e.Property(rt => rt.Token).HasMaxLength(128);
            e.HasOne(rt => rt.User)
                .WithMany(u => u.RefreshTokens)
                .HasForeignKey(rt => rt.UserId)
                .OnDelete(DeleteBehavior.Cascade);
        });

        // ── DeviceBinding (§14.3) ──────────────────────────────────────────
        modelBuilder.Entity<DeviceBinding>(e =>
        {
            e.HasIndex(db => new { db.UserId, db.IsActive });
            e.Property(db => db.DeviceId).HasMaxLength(256);
            e.Property(db => db.Platform).HasMaxLength(100);
            e.HasOne(db => db.User)
                .WithMany()
                .HasForeignKey(db => db.UserId)
                .OnDelete(DeleteBehavior.Cascade);
        });

        modelBuilder.Entity<DeviceSecurityCase>(e =>
        {
            e.HasIndex(x => new { x.State, x.CreatedAtUtc });
            e.Property(x => x.State).HasMaxLength(20);
            e.Property(x => x.FirstDeviceId).HasMaxLength(256);
            e.Property(x => x.SecondDeviceId).HasMaxLength(256);
            e.Property(x => x.FirstDeviceFingerprint).HasMaxLength(2000);
            e.Property(x => x.SecondDeviceFingerprint).HasMaxLength(2000);
            e.Property(x => x.FirstPlatform).HasMaxLength(100);
            e.Property(x => x.SecondPlatform).HasMaxLength(100);
            e.Property(x => x.ReviewNote).HasMaxLength(1000);
        });

        modelBuilder.Entity<DeviceResetRequest>(e =>
        {
            e.HasIndex(x => new { x.State, x.CreatedAtUtc });
            e.HasIndex(x => new { x.UserId, x.State });
            e.HasIndex(x => x.UserId).IsUnique().HasFilter("[State] = N'Pending'");
            e.Property(x => x.CurrentDeviceId).HasMaxLength(256);
            e.Property(x => x.NewDeviceId).HasMaxLength(256);
            e.Property(x => x.DeviceFingerprint).HasMaxLength(2000);
            e.Property(x => x.Platform).HasMaxLength(100);
            e.Property(x => x.State).HasMaxLength(20);
            e.Property(x => x.ReviewNote).HasMaxLength(1000);
        });

        // ── AuditLog (§14.9) ──────────────────────────────────────────────
        modelBuilder.Entity<AuditLog>(e =>
        {
            e.HasIndex(al => new { al.UserId, al.Action, al.CreatedAt });
            e.HasIndex(al => new { al.Action, al.CreatedAt });
            e.HasIndex(al => al.CreatedAt);
            e.HasIndex(al => new { al.IsSuccess, al.CreatedAt });
            e.Property(al => al.Action).HasConversion<string>().HasMaxLength(40);
            e.Property(al => al.TargetId).HasMaxLength(100);
            e.Property(al => al.IpAddress).HasMaxLength(45);
            e.Property(al => al.UserAgent).HasMaxLength(200);
            e.Property(al => al.CorrelationId).HasMaxLength(100);
            e.Property(al => al.Route).HasMaxLength(200);
            e.Property(al => al.HttpMethod).HasMaxLength(10);
            e.Property(al => al.ActorRole).HasMaxLength(30);
            e.Property(al => al.IpProvenance).HasMaxLength(20);
            e.Property(al => al.ActorRole).HasMaxLength(30);
            e.HasOne(al => al.User)
                .WithMany()
                .HasForeignKey(al => al.UserId)
                .OnDelete(DeleteBehavior.SetNull);
        });

        modelBuilder.Entity<SecurityAlert>(e =>
        {
            e.HasIndex(x => new { x.DeduplicationKey, x.State, x.LastOccurredAtUtc });
            e.HasIndex(x => x.DeduplicationKey).IsUnique().HasFilter("[State] <> N'Resolved'");
            e.Property(x => x.Rule).HasMaxLength(80);
            e.Property(x => x.DeduplicationKey).HasMaxLength(160);
            e.Property(x => x.Severity).HasMaxLength(16);
            e.Property(x => x.State).HasMaxLength(16);
            e.Property(x => x.Guidance).HasMaxLength(500);
            e.Property(x => x.Note).HasMaxLength(1000);
        });
        modelBuilder.Entity<SecurityAlertEvent>(e =>
        {
            e.HasIndex(x => new { x.AlertId, x.OccurredAtUtc });
            e.Property(x => x.SafeCorrelationId).HasMaxLength(100);
        });
        modelBuilder.Entity<SecurityAlertDelivery>(e =>
        {
            e.HasIndex(x => new { x.State, x.NextAttemptAtUtc });
            e.Property(x => x.State).HasMaxLength(16);
            e.Property(x => x.FailureCode).HasMaxLength(80);
        });
        modelBuilder.Entity<SecurityAlertAction>(e =>
        {
            e.HasIndex(x => new { x.AlertId, x.CreatedAtUtc });
            e.Property(x => x.Action).HasMaxLength(20);
            e.Property(x => x.Note).HasMaxLength(1000);
        });
        modelBuilder.Entity<BackupRecord>(e =>
        {
            e.HasIndex(x => new { x.State, x.StartedAtUtc });
            e.Property(x => x.State).HasMaxLength(20);
            e.Property(x => x.Provider).HasMaxLength(80);
            e.Property(x => x.ArtifactId).HasMaxLength(300);
            e.Property(x => x.Sha256).HasMaxLength(64);
            e.Property(x => x.FailureCode).HasMaxLength(100);
        });

        // ── CourseFolder ───────────────────────────────────────────────────
        modelBuilder.Entity<CourseFolder>(e =>
        {
            e.HasIndex(f => new { f.CourseId, f.SortOrder });
            e.Property(f => f.Name).HasMaxLength(200);
            e.Property(f => f.FolderType).HasMaxLength(40);
            e.HasOne(f => f.Course)
                .WithMany(c => c.Folders)
                .HasForeignKey(f => f.CourseId)
                .OnDelete(DeleteBehavior.Cascade);
            e.HasOne(f => f.ParentFolder)
                .WithMany(pf => pf.SubFolders)
                .HasForeignKey(f => f.ParentFolderId)
                .OnDelete(DeleteBehavior.Restrict);
        });

        // ── CourseMaterial ─────────────────────────────────────────────────
        modelBuilder.Entity<CourseMaterial>(e =>
        {
            e.HasIndex(m => new { m.FolderId, m.CreatedAt });
            e.Property(m => m.Title).HasMaxLength(300);
            e.Property(m => m.FileName).HasMaxLength(300);
            e.Property(m => m.ContentType).HasMaxLength(150);
            e.HasOne(m => m.Folder)
                .WithMany(f => f.Materials)
                .HasForeignKey(m => m.FolderId)
                .OnDelete(DeleteBehavior.Cascade);
            e.HasOne(m => m.Course)
                .WithMany()
                .HasForeignKey(m => m.CourseId)
                .OnDelete(DeleteBehavior.Restrict);
        });

        // ── StudentLectureNote ─────────────────────────────────────────────
        modelBuilder.Entity<StudentLectureNote>(e =>
        {
            e.HasIndex(n => new { n.StudentId, n.FolderId }).IsUnique();
            e.Property(n => n.Title).HasMaxLength(300);
            e.Property(n => n.ScheduledDay).HasConversion<string>().HasMaxLength(20);
            e.HasOne(n => n.Student)
                .WithMany()
                .HasForeignKey(n => n.StudentId)
                .OnDelete(DeleteBehavior.Cascade);
            e.HasOne(n => n.Course)
                .WithMany()
                .HasForeignKey(n => n.CourseId)
                .OnDelete(DeleteBehavior.Restrict);
            e.HasOne(n => n.Folder)
                .WithMany()
                .HasForeignKey(n => n.FolderId)
                .OnDelete(DeleteBehavior.Cascade);
        });

        // ── StudentNoteAttachment ──────────────────────────────────────────
        modelBuilder.Entity<StudentNoteAttachment>(e =>
        {
            e.HasIndex(a => new { a.NoteId, a.CreatedAt });
            e.Property(a => a.Type).HasMaxLength(20);
            e.Property(a => a.FileName).HasMaxLength(300);
            e.HasOne(a => a.Note)
                .WithMany(n => n.Attachments)
                .HasForeignKey(a => a.NoteId)
                .OnDelete(DeleteBehavior.Cascade);
        });

        // ── AssistantConversation / Message / PendingAction ────────────────
        modelBuilder.Entity<AssistantConversation>(e =>
        {
            e.HasIndex(c => new { c.OwnerUserId, c.UpdatedAt });
            e.Property(c => c.OwnerRole).HasMaxLength(30);
            e.Property(c => c.Title).HasMaxLength(200);
            e.HasOne(c => c.OwnerUser)
                .WithMany()
                .HasForeignKey(c => c.OwnerUserId)
                .OnDelete(DeleteBehavior.Cascade);
        });

        modelBuilder.Entity<AssistantMessage>(e =>
        {
            e.HasIndex(m => new { m.ConversationId, m.CreatedAt });
            e.Property(m => m.Role).HasMaxLength(20);
            e.HasOne(m => m.Conversation)
                .WithMany(c => c.Messages)
                .HasForeignKey(m => m.ConversationId)
                .OnDelete(DeleteBehavior.Cascade);
        });

        modelBuilder.Entity<AssistantPendingAction>(e =>
        {
            e.HasIndex(a => new { a.OwnerUserId, a.Status });
            e.Property(a => a.ToolName).HasMaxLength(100);
            e.Property(a => a.Status).HasMaxLength(20);
            e.HasOne(a => a.Conversation)
                .WithMany(c => c.PendingActions)
                .HasForeignKey(a => a.ConversationId)
                .OnDelete(DeleteBehavior.Cascade);
        });

        modelBuilder.Entity<AssistantUserMemory>(e =>
        {
            e.HasIndex(m => m.OwnerUserId).IsUnique();
            e.Property(m => m.PreferredName).HasMaxLength(120);
            e.HasOne(m => m.OwnerUser)
                .WithMany()
                .HasForeignKey(m => m.OwnerUserId)
                .OnDelete(DeleteBehavior.Cascade);
        });
    }

    public override int SaveChanges()
    {
        PreventAuditMutation();
        return base.SaveChanges();
    }

    public override Task<int> SaveChangesAsync(CancellationToken cancellationToken = default)
    {
        PreventAuditMutation();
        return base.SaveChangesAsync(cancellationToken);
    }

    private void PreventAuditMutation()
    {
        if (ChangeTracker.Entries<AuditLog>().Any(entry => entry.State is EntityState.Modified or EntityState.Deleted))
            throw new InvalidOperationException("Audit records cannot be updated or deleted by application operations.");
        if (ChangeTracker.Entries<SecurityAlertAction>().Any(entry => entry.State is EntityState.Modified or EntityState.Deleted))
            throw new InvalidOperationException("Security alert action history cannot be updated or deleted by application operations.");
    }
}
