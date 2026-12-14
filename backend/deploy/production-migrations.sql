IF OBJECT_ID(N'[__EFMigrationsHistory]') IS NULL
BEGIN
    CREATE TABLE [__EFMigrationsHistory] (
        [MigrationId] nvarchar(150) NOT NULL,
        [ProductVersion] nvarchar(32) NOT NULL,
        CONSTRAINT [PK___EFMigrationsHistory] PRIMARY KEY ([MigrationId])
    );
END;
GO

BEGIN TRANSACTION;
IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20260501184500_InitialCreate'
)
BEGIN
    CREATE TABLE [Users] (
        [Id] uniqueidentifier NOT NULL,
        [Email] nvarchar(256) NOT NULL,
        [PasswordHash] nvarchar(200) NOT NULL,
        [FullName] nvarchar(200) NOT NULL,
        [Role] nvarchar(20) NOT NULL,
        [FcmToken] nvarchar(max) NULL,
        [AvatarUrl] nvarchar(max) NULL,
        [IsActive] bit NOT NULL DEFAULT CAST(1 AS bit),
        [CreatedAt] datetime2 NOT NULL,
        [UpdatedAt] datetime2 NOT NULL,
        CONSTRAINT [PK_Users] PRIMARY KEY ([Id])
    );
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20260501184500_InitialCreate'
)
BEGIN
    CREATE UNIQUE INDEX [IX_Users_Email] ON [Users] ([Email]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20260501184500_InitialCreate'
)
BEGIN
    CREATE TABLE [StudentProfiles] (
        [Id] uniqueidentifier NOT NULL,
        [UserId] uniqueidentifier NOT NULL,
        [StudentId] nvarchar(50) NOT NULL,
        [Department] nvarchar(200) NOT NULL,
        [Year] int NOT NULL,
        CONSTRAINT [PK_StudentProfiles] PRIMARY KEY ([Id]),
        CONSTRAINT [FK_StudentProfiles_Users_UserId] FOREIGN KEY ([UserId]) REFERENCES [Users] ([Id]) ON DELETE CASCADE
    );
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20260501184500_InitialCreate'
)
BEGIN
    CREATE UNIQUE INDEX [IX_StudentProfiles_UserId] ON [StudentProfiles] ([UserId]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20260501184500_InitialCreate'
)
BEGIN
    CREATE UNIQUE INDEX [IX_StudentProfiles_StudentId] ON [StudentProfiles] ([StudentId]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20260501184500_InitialCreate'
)
BEGIN
    CREATE TABLE [DoctorProfiles] (
        [Id] uniqueidentifier NOT NULL,
        [UserId] uniqueidentifier NOT NULL,
        [Department] nvarchar(200) NOT NULL,
        [Title] nvarchar(50) NOT NULL DEFAULT N'Dr.',
        CONSTRAINT [PK_DoctorProfiles] PRIMARY KEY ([Id]),
        CONSTRAINT [FK_DoctorProfiles_Users_UserId] FOREIGN KEY ([UserId]) REFERENCES [Users] ([Id]) ON DELETE CASCADE
    );
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20260501184500_InitialCreate'
)
BEGIN
    CREATE UNIQUE INDEX [IX_DoctorProfiles_UserId] ON [DoctorProfiles] ([UserId]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20260501184500_InitialCreate'
)
BEGIN
    CREATE TABLE [Courses] (
        [Id] uniqueidentifier NOT NULL,
        [Name] nvarchar(200) NOT NULL,
        [Code] nvarchar(20) NOT NULL,
        [Description] nvarchar(max) NULL,
        [CreditHours] int NOT NULL DEFAULT 3,
        [DoctorId] uniqueidentifier NOT NULL,
        [DefaultLocationLat] float NULL,
        [DefaultLocationLng] float NULL,
        [LocationName] nvarchar(200) NULL,
        [AbsenceLimit] int NOT NULL DEFAULT 5,
        [CountLateAsAbsence] bit NOT NULL DEFAULT CAST(0 AS bit),
        [IsActive] bit NOT NULL DEFAULT CAST(1 AS bit),
        [CreatedAt] datetime2 NOT NULL,
        [UpdatedAt] datetime2 NOT NULL,
        CONSTRAINT [PK_Courses] PRIMARY KEY ([Id]),
        CONSTRAINT [FK_Courses_Users_DoctorId] FOREIGN KEY ([DoctorId]) REFERENCES [Users] ([Id]) ON DELETE NO ACTION
    );
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20260501184500_InitialCreate'
)
BEGIN
    CREATE UNIQUE INDEX [IX_Courses_Code] ON [Courses] ([Code]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20260501184500_InitialCreate'
)
BEGIN
    CREATE INDEX [IX_Courses_DoctorId] ON [Courses] ([DoctorId]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20260501184500_InitialCreate'
)
BEGIN
    CREATE TABLE [CourseSchedules] (
        [Id] uniqueidentifier NOT NULL,
        [CourseId] uniqueidentifier NOT NULL,
        [DayOfWeek] nvarchar(20) NOT NULL,
        [StartTime] time NOT NULL,
        [EndTime] time NOT NULL,
        [Room] nvarchar(100) NULL,
        CONSTRAINT [PK_CourseSchedules] PRIMARY KEY ([Id]),
        CONSTRAINT [FK_CourseSchedules_Courses_CourseId] FOREIGN KEY ([CourseId]) REFERENCES [Courses] ([Id]) ON DELETE CASCADE
    );
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20260501184500_InitialCreate'
)
BEGIN
    CREATE UNIQUE INDEX [IX_CourseSchedules_CourseId_DayOfWeek_StartTime] ON [CourseSchedules] ([CourseId], [DayOfWeek], [StartTime]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20260501184500_InitialCreate'
)
BEGIN
    CREATE TABLE [Enrollments] (
        [Id] uniqueidentifier NOT NULL,
        [StudentId] uniqueidentifier NOT NULL,
        [CourseId] uniqueidentifier NOT NULL,
        [EnrolledAt] datetime2 NOT NULL,
        [RiskStatus] nvarchar(20) NOT NULL DEFAULT N'Safe',
        [RiskStatusUpdatedAt] datetime2 NOT NULL,
        CONSTRAINT [PK_Enrollments] PRIMARY KEY ([Id]),
        CONSTRAINT [FK_Enrollments_Users_StudentId] FOREIGN KEY ([StudentId]) REFERENCES [Users] ([Id]) ON DELETE CASCADE,
        CONSTRAINT [FK_Enrollments_Courses_CourseId] FOREIGN KEY ([CourseId]) REFERENCES [Courses] ([Id]) ON DELETE CASCADE
    );
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20260501184500_InitialCreate'
)
BEGIN
    CREATE UNIQUE INDEX [IX_Enrollments_StudentId_CourseId] ON [Enrollments] ([StudentId], [CourseId]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20260501184500_InitialCreate'
)
BEGIN
    CREATE INDEX [IX_Enrollments_CourseId] ON [Enrollments] ([CourseId]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20260501184500_InitialCreate'
)
BEGIN
    CREATE TABLE [StudentScheduleSlots] (
        [Id] uniqueidentifier NOT NULL,
        [StudentId] uniqueidentifier NOT NULL,
        [SubjectName] nvarchar(200) NOT NULL,
        [DayOfWeek] nvarchar(20) NOT NULL,
        [StartTime] time NOT NULL,
        [EndTime] time NOT NULL,
        [Location] nvarchar(200) NULL,
        [InstructorName] nvarchar(200) NULL,
        [CourseId] uniqueidentifier NULL,
        [CreatedAt] datetime2 NOT NULL,
        CONSTRAINT [PK_StudentScheduleSlots] PRIMARY KEY ([Id]),
        CONSTRAINT [FK_StudentScheduleSlots_Users_StudentId] FOREIGN KEY ([StudentId]) REFERENCES [Users] ([Id]) ON DELETE CASCADE,
        CONSTRAINT [FK_StudentScheduleSlots_Courses_CourseId] FOREIGN KEY ([CourseId]) REFERENCES [Courses] ([Id]) ON DELETE SET NULL
    );
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20260501184500_InitialCreate'
)
BEGIN
    CREATE INDEX [IX_StudentScheduleSlots_StudentId] ON [StudentScheduleSlots] ([StudentId]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20260501184500_InitialCreate'
)
BEGIN
    CREATE INDEX [IX_StudentScheduleSlots_CourseId] ON [StudentScheduleSlots] ([CourseId]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20260501184500_InitialCreate'
)
BEGIN
    CREATE TABLE [Sessions] (
        [Id] uniqueidentifier NOT NULL,
        [CourseId] uniqueidentifier NOT NULL,
        [DoctorId] uniqueidentifier NOT NULL,
        [Status] nvarchar(20) NOT NULL DEFAULT N'Active',
        [LocationLat] float NOT NULL,
        [LocationLng] float NOT NULL,
        [CurrentQrToken] nvarchar(128) NOT NULL,
        [QrExpiresAt] datetime2 NOT NULL,
        [StartedAt] datetime2 NOT NULL,
        [EndedAt] datetime2 NULL,
        [TotalPresent] int NOT NULL DEFAULT 0,
        CONSTRAINT [PK_Sessions] PRIMARY KEY ([Id]),
        CONSTRAINT [FK_Sessions_Courses_CourseId] FOREIGN KEY ([CourseId]) REFERENCES [Courses] ([Id]) ON DELETE CASCADE,
        CONSTRAINT [FK_Sessions_Users_DoctorId] FOREIGN KEY ([DoctorId]) REFERENCES [Users] ([Id]) ON DELETE NO ACTION
    );
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20260501184500_InitialCreate'
)
BEGIN
    CREATE INDEX [IX_Sessions_CourseId_Status] ON [Sessions] ([CourseId], [Status]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20260501184500_InitialCreate'
)
BEGIN
    CREATE INDEX [IX_Sessions_DoctorId] ON [Sessions] ([DoctorId]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20260501184500_InitialCreate'
)
BEGIN
    CREATE TABLE [AttendanceRecords] (
        [Id] uniqueidentifier NOT NULL,
        [SessionId] uniqueidentifier NOT NULL,
        [StudentId] uniqueidentifier NOT NULL,
        [Status] nvarchar(20) NOT NULL DEFAULT N'Present',
        [ScannedAt] datetime2 NOT NULL,
        [StudentLat] float NOT NULL,
        [StudentLng] float NOT NULL,
        [Distance] float NOT NULL,
        [IsSuspicious] bit NOT NULL DEFAULT CAST(0 AS bit),
        [SuspiciousReason] nvarchar(100) NULL,
        CONSTRAINT [PK_AttendanceRecords] PRIMARY KEY ([Id]),
        CONSTRAINT [FK_AttendanceRecords_Sessions_SessionId] FOREIGN KEY ([SessionId]) REFERENCES [Sessions] ([Id]) ON DELETE CASCADE,
        CONSTRAINT [FK_AttendanceRecords_Users_StudentId] FOREIGN KEY ([StudentId]) REFERENCES [Users] ([Id]) ON DELETE NO ACTION
    );
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20260501184500_InitialCreate'
)
BEGIN
    CREATE UNIQUE INDEX [IX_AttendanceRecords_SessionId_StudentId] ON [AttendanceRecords] ([SessionId], [StudentId]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20260501184500_InitialCreate'
)
BEGIN
    CREATE INDEX [IX_AttendanceRecords_StudentId] ON [AttendanceRecords] ([StudentId]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20260501184500_InitialCreate'
)
BEGIN
    CREATE TABLE [Announcements] (
        [Id] uniqueidentifier NOT NULL,
        [CourseId] uniqueidentifier NULL,
        [AuthorId] uniqueidentifier NOT NULL,
        [Title] nvarchar(300) NOT NULL,
        [Body] nvarchar(max) NOT NULL,
        [CreatedAt] datetime2 NOT NULL,
        CONSTRAINT [PK_Announcements] PRIMARY KEY ([Id]),
        CONSTRAINT [FK_Announcements_Courses_CourseId] FOREIGN KEY ([CourseId]) REFERENCES [Courses] ([Id]) ON DELETE CASCADE,
        CONSTRAINT [FK_Announcements_Users_AuthorId] FOREIGN KEY ([AuthorId]) REFERENCES [Users] ([Id]) ON DELETE NO ACTION
    );
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20260501184500_InitialCreate'
)
BEGIN
    CREATE INDEX [IX_Announcements_CourseId] ON [Announcements] ([CourseId]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20260501184500_InitialCreate'
)
BEGIN
    CREATE INDEX [IX_Announcements_AuthorId] ON [Announcements] ([AuthorId]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20260501184500_InitialCreate'
)
BEGIN
    CREATE TABLE [Notifications] (
        [Id] uniqueidentifier NOT NULL,
        [UserId] uniqueidentifier NOT NULL,
        [Type] nvarchar(30) NOT NULL,
        [Title] nvarchar(300) NOT NULL,
        [Body] nvarchar(max) NOT NULL,
        [Data] nvarchar(max) NULL,
        [IsRead] bit NOT NULL DEFAULT CAST(0 AS bit),
        [ExpiresAt] datetime2 NOT NULL,
        [CreatedAt] datetime2 NOT NULL,
        CONSTRAINT [PK_Notifications] PRIMARY KEY ([Id]),
        CONSTRAINT [FK_Notifications_Users_UserId] FOREIGN KEY ([UserId]) REFERENCES [Users] ([Id]) ON DELETE CASCADE
    );
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20260501184500_InitialCreate'
)
BEGIN
    CREATE INDEX [IX_Notifications_UserId_IsRead] ON [Notifications] ([UserId], [IsRead]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20260501184500_InitialCreate'
)
BEGIN
    CREATE TABLE [RefreshTokens] (
        [Id] uniqueidentifier NOT NULL,
        [UserId] uniqueidentifier NOT NULL,
        [Token] nvarchar(128) NOT NULL,
        [ExpiresAt] datetime2 NOT NULL,
        [CreatedAt] datetime2 NOT NULL,
        CONSTRAINT [PK_RefreshTokens] PRIMARY KEY ([Id]),
        CONSTRAINT [FK_RefreshTokens_Users_UserId] FOREIGN KEY ([UserId]) REFERENCES [Users] ([Id]) ON DELETE CASCADE
    );
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20260501184500_InitialCreate'
)
BEGIN
    CREATE UNIQUE INDEX [IX_RefreshTokens_Token] ON [RefreshTokens] ([Token]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20260501184500_InitialCreate'
)
BEGIN
    CREATE INDEX [IX_RefreshTokens_UserId] ON [RefreshTokens] ([UserId]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20260501184500_InitialCreate'
)
BEGIN
    CREATE TABLE [DeviceBindings] (
        [Id] uniqueidentifier NOT NULL,
        [UserId] uniqueidentifier NOT NULL,
        [DeviceId] nvarchar(256) NOT NULL,
        [DeviceFingerprint] nvarchar(max) NOT NULL,
        [Platform] nvarchar(100) NOT NULL,
        [IsActive] bit NOT NULL DEFAULT CAST(1 AS bit),
        [BoundAt] datetime2 NOT NULL,
        [LastSeenAt] datetime2 NOT NULL,
        CONSTRAINT [PK_DeviceBindings] PRIMARY KEY ([Id]),
        CONSTRAINT [FK_DeviceBindings_Users_UserId] FOREIGN KEY ([UserId]) REFERENCES [Users] ([Id]) ON DELETE CASCADE
    );
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20260501184500_InitialCreate'
)
BEGIN
    CREATE INDEX [IX_DeviceBindings_UserId_IsActive] ON [DeviceBindings] ([UserId], [IsActive]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20260501184500_InitialCreate'
)
BEGIN
    CREATE TABLE [AuditLogs] (
        [Id] uniqueidentifier NOT NULL,
        [UserId] uniqueidentifier NULL,
        [Action] nvarchar(40) NOT NULL,
        [TargetId] nvarchar(100) NULL,
        [IpAddress] nvarchar(45) NULL,
        [UserAgent] nvarchar(200) NULL,
        [Metadata] nvarchar(max) NULL,
        [IsSuccess] bit NOT NULL,
        [CreatedAt] datetime2 NOT NULL,
        CONSTRAINT [PK_AuditLogs] PRIMARY KEY ([Id]),
        CONSTRAINT [FK_AuditLogs_Users_UserId] FOREIGN KEY ([UserId]) REFERENCES [Users] ([Id]) ON DELETE SET NULL
    );
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20260501184500_InitialCreate'
)
BEGIN
    CREATE INDEX [IX_AuditLogs_UserId_Action_CreatedAt] ON [AuditLogs] ([UserId], [Action], [CreatedAt]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20260501184500_InitialCreate'
)
BEGIN
    CREATE INDEX [IX_AuditLogs_Action_CreatedAt] ON [AuditLogs] ([Action], [CreatedAt]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20260501184500_InitialCreate'
)
BEGIN
    INSERT INTO [__EFMigrationsHistory] ([MigrationId], [ProductVersion])
    VALUES (N'20260501184500_InitialCreate', N'10.0.15');
END;

COMMIT;
GO

BEGIN TRANSACTION;
IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261204163957_SyncCurrentModel'
)
BEGIN
    ALTER TABLE [StudentProfiles] ADD [AcademicDepartmentId] uniqueidentifier NULL;
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261204163957_SyncCurrentModel'
)
BEGIN
    ALTER TABLE [StudentProfiles] ADD [AcademicYearId] uniqueidentifier NULL;
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261204163957_SyncCurrentModel'
)
BEGIN
    ALTER TABLE [StudentProfiles] ADD [FacultyId] uniqueidentifier NULL;
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261204163957_SyncCurrentModel'
)
BEGIN
    ALTER TABLE [StudentProfiles] ADD [FacultyName] nvarchar(200) NULL;
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261204163957_SyncCurrentModel'
)
BEGIN
    ALTER TABLE [StudentProfiles] ADD [SectionGroup] nvarchar(120) NULL;
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261204163957_SyncCurrentModel'
)
BEGIN
    ALTER TABLE [StudentProfiles] ADD [StudentGroupId] uniqueidentifier NULL;
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261204163957_SyncCurrentModel'
)
BEGIN
    ALTER TABLE [Announcements] ADD [AuthorRoleLabel] nvarchar(100) NOT NULL DEFAULT N'';
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261204163957_SyncCurrentModel'
)
BEGIN
    ALTER TABLE [Announcements] ADD [Category] nvarchar(30) NOT NULL DEFAULT N'';
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261204163957_SyncCurrentModel'
)
BEGIN
    ALTER TABLE [Announcements] ADD [IsGlobal] bit NOT NULL DEFAULT CAST(0 AS bit);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261204163957_SyncCurrentModel'
)
BEGIN
    ALTER TABLE [Announcements] ADD [IsPinned] bit NOT NULL DEFAULT CAST(0 AS bit);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261204163957_SyncCurrentModel'
)
BEGIN
    ALTER TABLE [Announcements] ADD [IsPublished] bit NOT NULL DEFAULT CAST(0 AS bit);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261204163957_SyncCurrentModel'
)
BEGIN
    ALTER TABLE [Announcements] ADD [ShowAuthorInfo] bit NOT NULL DEFAULT CAST(0 AS bit);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261204163957_SyncCurrentModel'
)
BEGIN
    ALTER TABLE [Announcements] ADD [SortOrder] int NOT NULL DEFAULT 0;
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261204163957_SyncCurrentModel'
)
BEGIN
    ALTER TABLE [Announcements] ADD [TargetDepartment] nvarchar(120) NULL;
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261204163957_SyncCurrentModel'
)
BEGIN
    ALTER TABLE [Announcements] ADD [TargetFaculty] nvarchar(max) NULL;
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261204163957_SyncCurrentModel'
)
BEGIN
    ALTER TABLE [Announcements] ADD [TargetGroupLabel] nvarchar(120) NULL;
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261204163957_SyncCurrentModel'
)
BEGIN
    ALTER TABLE [Announcements] ADD [TargetYear] int NULL;
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261204163957_SyncCurrentModel'
)
BEGIN
    ALTER TABLE [Announcements] ADD [UpdatedAt] datetime2 NOT NULL DEFAULT '0001-01-01T00:00:00.0000000';
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261204163957_SyncCurrentModel'
)
BEGIN
    CREATE TABLE [AnnouncementLinks] (
        [Id] uniqueidentifier NOT NULL,
        [AnnouncementId] uniqueidentifier NOT NULL,
        [OrderIndex] int NOT NULL,
        [Label] nvarchar(150) NOT NULL,
        [Url] nvarchar(2000) NOT NULL,
        CONSTRAINT [PK_AnnouncementLinks] PRIMARY KEY ([Id]),
        CONSTRAINT [FK_AnnouncementLinks_Announcements_AnnouncementId] FOREIGN KEY ([AnnouncementId]) REFERENCES [Announcements] ([Id]) ON DELETE CASCADE
    );
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261204163957_SyncCurrentModel'
)
BEGIN
    CREATE TABLE [AnnouncementMedia] (
        [Id] uniqueidentifier NOT NULL,
        [AnnouncementId] uniqueidentifier NOT NULL,
        [OrderIndex] int NOT NULL,
        [Url] nvarchar(max) NOT NULL,
        [FileName] nvarchar(300) NOT NULL,
        [ContentType] nvarchar(100) NOT NULL,
        [FileSizeBytes] bigint NOT NULL,
        [Width] int NULL,
        [Height] int NULL,
        CONSTRAINT [PK_AnnouncementMedia] PRIMARY KEY ([Id]),
        CONSTRAINT [FK_AnnouncementMedia_Announcements_AnnouncementId] FOREIGN KEY ([AnnouncementId]) REFERENCES [Announcements] ([Id]) ON DELETE CASCADE
    );
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261204163957_SyncCurrentModel'
)
BEGIN
    CREATE TABLE [AnnouncementTargetCourses] (
        [Id] uniqueidentifier NOT NULL,
        [AnnouncementId] uniqueidentifier NOT NULL,
        [CourseId] uniqueidentifier NOT NULL,
        CONSTRAINT [PK_AnnouncementTargetCourses] PRIMARY KEY ([Id]),
        CONSTRAINT [FK_AnnouncementTargetCourses_Announcements_AnnouncementId] FOREIGN KEY ([AnnouncementId]) REFERENCES [Announcements] ([Id]) ON DELETE CASCADE,
        CONSTRAINT [FK_AnnouncementTargetCourses_Courses_CourseId] FOREIGN KEY ([CourseId]) REFERENCES [Courses] ([Id])
    );
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261204163957_SyncCurrentModel'
)
BEGIN
    CREATE TABLE [AssistantConversations] (
        [Id] uniqueidentifier NOT NULL,
        [OwnerUserId] uniqueidentifier NOT NULL,
        [OwnerRole] nvarchar(30) NOT NULL,
        [Title] nvarchar(200) NOT NULL,
        [CreatedAt] datetime2 NOT NULL,
        [UpdatedAt] datetime2 NOT NULL,
        CONSTRAINT [PK_AssistantConversations] PRIMARY KEY ([Id]),
        CONSTRAINT [FK_AssistantConversations_Users_OwnerUserId] FOREIGN KEY ([OwnerUserId]) REFERENCES [Users] ([Id]) ON DELETE CASCADE
    );
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261204163957_SyncCurrentModel'
)
BEGIN
    CREATE TABLE [AssistantUserMemories] (
        [Id] uniqueidentifier NOT NULL,
        [OwnerUserId] uniqueidentifier NOT NULL,
        [PreferredName] nvarchar(120) NULL,
        [CustomNotesJson] nvarchar(max) NULL,
        [UpdatedAt] datetime2 NOT NULL,
        CONSTRAINT [PK_AssistantUserMemories] PRIMARY KEY ([Id]),
        CONSTRAINT [FK_AssistantUserMemories_Users_OwnerUserId] FOREIGN KEY ([OwnerUserId]) REFERENCES [Users] ([Id]) ON DELETE CASCADE
    );
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261204163957_SyncCurrentModel'
)
BEGIN
    CREATE TABLE [CourseFolders] (
        [Id] uniqueidentifier NOT NULL,
        [CourseId] uniqueidentifier NOT NULL,
        [ParentFolderId] uniqueidentifier NULL,
        [Name] nvarchar(200) NOT NULL,
        [FolderType] nvarchar(40) NOT NULL,
        [Description] nvarchar(max) NULL,
        [SortOrder] int NOT NULL,
        [IsVisibleToStudents] bit NOT NULL,
        [CreatedByUserId] uniqueidentifier NOT NULL,
        [CreatedAt] datetime2 NOT NULL,
        [UpdatedAt] datetime2 NOT NULL,
        CONSTRAINT [PK_CourseFolders] PRIMARY KEY ([Id]),
        CONSTRAINT [FK_CourseFolders_CourseFolders_ParentFolderId] FOREIGN KEY ([ParentFolderId]) REFERENCES [CourseFolders] ([Id]) ON DELETE NO ACTION,
        CONSTRAINT [FK_CourseFolders_Courses_CourseId] FOREIGN KEY ([CourseId]) REFERENCES [Courses] ([Id]) ON DELETE CASCADE
    );
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261204163957_SyncCurrentModel'
)
BEGIN
    CREATE TABLE [CourseStaff] (
        [Id] uniqueidentifier NOT NULL,
        [CourseId] uniqueidentifier NOT NULL,
        [UserId] uniqueidentifier NOT NULL,
        [AssignedAt] datetime2 NOT NULL,
        CONSTRAINT [PK_CourseStaff] PRIMARY KEY ([Id]),
        CONSTRAINT [FK_CourseStaff_Courses_CourseId] FOREIGN KEY ([CourseId]) REFERENCES [Courses] ([Id]) ON DELETE CASCADE,
        CONSTRAINT [FK_CourseStaff_Users_UserId] FOREIGN KEY ([UserId]) REFERENCES [Users] ([Id]) ON DELETE CASCADE
    );
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261204163957_SyncCurrentModel'
)
BEGIN
    CREATE TABLE [Faculties] (
        [Id] uniqueidentifier NOT NULL,
        [Name] nvarchar(200) NOT NULL,
        [Code] nvarchar(30) NOT NULL,
        [CreatedAt] datetime2 NOT NULL,
        CONSTRAINT [PK_Faculties] PRIMARY KEY ([Id])
    );
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261204163957_SyncCurrentModel'
)
BEGIN
    CREATE TABLE [StudentSavedAnnouncements] (
        [Id] uniqueidentifier NOT NULL,
        [StudentId] uniqueidentifier NOT NULL,
        [AnnouncementId] uniqueidentifier NOT NULL,
        [SavedAt] datetime2 NOT NULL,
        CONSTRAINT [PK_StudentSavedAnnouncements] PRIMARY KEY ([Id]),
        CONSTRAINT [FK_StudentSavedAnnouncements_Announcements_AnnouncementId] FOREIGN KEY ([AnnouncementId]) REFERENCES [Announcements] ([Id]) ON DELETE CASCADE,
        CONSTRAINT [FK_StudentSavedAnnouncements_Users_StudentId] FOREIGN KEY ([StudentId]) REFERENCES [Users] ([Id]) ON DELETE CASCADE
    );
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261204163957_SyncCurrentModel'
)
BEGIN
    CREATE TABLE [AssistantMessages] (
        [Id] uniqueidentifier NOT NULL,
        [ConversationId] uniqueidentifier NOT NULL,
        [Role] nvarchar(20) NOT NULL,
        [Content] nvarchar(max) NOT NULL,
        [AttachmentsJson] nvarchar(max) NULL,
        [RichBlocksJson] nvarchar(max) NULL,
        [PendingActionId] uniqueidentifier NULL,
        [CreatedAt] datetime2 NOT NULL,
        CONSTRAINT [PK_AssistantMessages] PRIMARY KEY ([Id]),
        CONSTRAINT [FK_AssistantMessages_AssistantConversations_ConversationId] FOREIGN KEY ([ConversationId]) REFERENCES [AssistantConversations] ([Id]) ON DELETE CASCADE
    );
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261204163957_SyncCurrentModel'
)
BEGIN
    CREATE TABLE [AssistantPendingActions] (
        [Id] uniqueidentifier NOT NULL,
        [ConversationId] uniqueidentifier NOT NULL,
        [OwnerUserId] uniqueidentifier NOT NULL,
        [ToolName] nvarchar(100) NOT NULL,
        [SummaryTitle] nvarchar(max) NOT NULL,
        [SummaryDetailsJson] nvarchar(max) NOT NULL,
        [ArgumentsJson] nvarchar(max) NOT NULL,
        [Status] nvarchar(20) NOT NULL,
        [ResultMessage] nvarchar(max) NULL,
        [CreatedAt] datetime2 NOT NULL,
        [ExpiresAt] datetime2 NOT NULL,
        [ResolvedAt] datetime2 NULL,
        CONSTRAINT [PK_AssistantPendingActions] PRIMARY KEY ([Id]),
        CONSTRAINT [FK_AssistantPendingActions_AssistantConversations_ConversationId] FOREIGN KEY ([ConversationId]) REFERENCES [AssistantConversations] ([Id]) ON DELETE CASCADE
    );
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261204163957_SyncCurrentModel'
)
BEGIN
    CREATE TABLE [CourseMaterials] (
        [Id] uniqueidentifier NOT NULL,
        [FolderId] uniqueidentifier NOT NULL,
        [CourseId] uniqueidentifier NOT NULL,
        [Title] nvarchar(300) NOT NULL,
        [Description] nvarchar(max) NULL,
        [FileName] nvarchar(300) NULL,
        [FileUrl] nvarchar(max) NULL,
        [ContentType] nvarchar(150) NULL,
        [FileSizeBytes] bigint NOT NULL,
        [ExternalUrl] nvarchar(max) NULL,
        [IsVisibleToStudents] bit NOT NULL,
        [UploadedByUserId] uniqueidentifier NOT NULL,
        [CreatedAt] datetime2 NOT NULL,
        CONSTRAINT [PK_CourseMaterials] PRIMARY KEY ([Id]),
        CONSTRAINT [FK_CourseMaterials_CourseFolders_FolderId] FOREIGN KEY ([FolderId]) REFERENCES [CourseFolders] ([Id]) ON DELETE CASCADE,
        CONSTRAINT [FK_CourseMaterials_Courses_CourseId] FOREIGN KEY ([CourseId]) REFERENCES [Courses] ([Id]) ON DELETE NO ACTION
    );
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261204163957_SyncCurrentModel'
)
BEGIN
    CREATE TABLE [StudentLectureNotes] (
        [Id] uniqueidentifier NOT NULL,
        [StudentId] uniqueidentifier NOT NULL,
        [CourseId] uniqueidentifier NOT NULL,
        [FolderId] uniqueidentifier NOT NULL,
        [Title] nvarchar(300) NOT NULL,
        [Content] nvarchar(max) NOT NULL,
        [ScheduledDay] nvarchar(20) NULL,
        [StartTime] nvarchar(max) NULL,
        [EndTime] nvarchar(max) NULL,
        [Room] nvarchar(max) NULL,
        [SessionKind] nvarchar(max) NULL,
        [VideoLinksJson] nvarchar(max) NOT NULL,
        [CreatedAt] datetime2 NOT NULL,
        [UpdatedAt] datetime2 NOT NULL,
        CONSTRAINT [PK_StudentLectureNotes] PRIMARY KEY ([Id]),
        CONSTRAINT [FK_StudentLectureNotes_CourseFolders_FolderId] FOREIGN KEY ([FolderId]) REFERENCES [CourseFolders] ([Id]) ON DELETE CASCADE,
        CONSTRAINT [FK_StudentLectureNotes_Courses_CourseId] FOREIGN KEY ([CourseId]) REFERENCES [Courses] ([Id]) ON DELETE NO ACTION,
        CONSTRAINT [FK_StudentLectureNotes_Users_StudentId] FOREIGN KEY ([StudentId]) REFERENCES [Users] ([Id]) ON DELETE CASCADE
    );
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261204163957_SyncCurrentModel'
)
BEGIN
    CREATE TABLE [AcademicYears] (
        [Id] uniqueidentifier NOT NULL,
        [FacultyId] uniqueidentifier NOT NULL,
        [YearNumber] int NOT NULL,
        [Name] nvarchar(120) NOT NULL,
        [CreatedAt] datetime2 NOT NULL,
        CONSTRAINT [PK_AcademicYears] PRIMARY KEY ([Id]),
        CONSTRAINT [FK_AcademicYears_Faculties_FacultyId] FOREIGN KEY ([FacultyId]) REFERENCES [Faculties] ([Id]) ON DELETE CASCADE
    );
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261204163957_SyncCurrentModel'
)
BEGIN
    CREATE TABLE [StudentNoteAttachments] (
        [Id] uniqueidentifier NOT NULL,
        [NoteId] uniqueidentifier NOT NULL,
        [StudentId] uniqueidentifier NOT NULL,
        [Type] nvarchar(20) NOT NULL,
        [FileName] nvarchar(300) NOT NULL,
        [FileUrl] nvarchar(max) NOT NULL,
        [ContentType] nvarchar(max) NULL,
        [FileSizeBytes] bigint NOT NULL,
        [DurationSeconds] int NULL,
        [Caption] nvarchar(max) NULL,
        [CreatedAt] datetime2 NOT NULL,
        CONSTRAINT [PK_StudentNoteAttachments] PRIMARY KEY ([Id]),
        CONSTRAINT [FK_StudentNoteAttachments_StudentLectureNotes_NoteId] FOREIGN KEY ([NoteId]) REFERENCES [StudentLectureNotes] ([Id]) ON DELETE CASCADE
    );
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261204163957_SyncCurrentModel'
)
BEGIN
    CREATE TABLE [AcademicDepartments] (
        [Id] uniqueidentifier NOT NULL,
        [AcademicYearId] uniqueidentifier NOT NULL,
        [Name] nvarchar(200) NOT NULL,
        [Code] nvarchar(30) NOT NULL,
        [CreatedAt] datetime2 NOT NULL,
        CONSTRAINT [PK_AcademicDepartments] PRIMARY KEY ([Id]),
        CONSTRAINT [FK_AcademicDepartments_AcademicYears_AcademicYearId] FOREIGN KEY ([AcademicYearId]) REFERENCES [AcademicYears] ([Id]) ON DELETE CASCADE
    );
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261204163957_SyncCurrentModel'
)
BEGIN
    CREATE TABLE [StudentGroups] (
        [Id] uniqueidentifier NOT NULL,
        [AcademicDepartmentId] uniqueidentifier NOT NULL,
        [Name] nvarchar(120) NOT NULL,
        [CreatedAt] datetime2 NOT NULL,
        CONSTRAINT [PK_StudentGroups] PRIMARY KEY ([Id]),
        CONSTRAINT [FK_StudentGroups_AcademicDepartments_AcademicDepartmentId] FOREIGN KEY ([AcademicDepartmentId]) REFERENCES [AcademicDepartments] ([Id]) ON DELETE CASCADE
    );
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261204163957_SyncCurrentModel'
)
BEGIN
    CREATE INDEX [IX_StudentProfiles_AcademicDepartmentId] ON [StudentProfiles] ([AcademicDepartmentId]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261204163957_SyncCurrentModel'
)
BEGIN
    CREATE INDEX [IX_StudentProfiles_AcademicYearId] ON [StudentProfiles] ([AcademicYearId]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261204163957_SyncCurrentModel'
)
BEGIN
    CREATE INDEX [IX_StudentProfiles_FacultyId_AcademicYearId_AcademicDepartmentId_StudentGroupId] ON [StudentProfiles] ([FacultyId], [AcademicYearId], [AcademicDepartmentId], [StudentGroupId]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261204163957_SyncCurrentModel'
)
BEGIN
    CREATE INDEX [IX_StudentProfiles_StudentGroupId] ON [StudentProfiles] ([StudentGroupId]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261204163957_SyncCurrentModel'
)
BEGIN
    CREATE INDEX [IX_Announcements_IsPublished_IsGlobal_Category_IsPinned_SortOrder_CreatedAt_Id] ON [Announcements] ([IsPublished], [IsGlobal], [Category], [IsPinned], [SortOrder], [CreatedAt], [Id]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261204163957_SyncCurrentModel'
)
BEGIN
    CREATE UNIQUE INDEX [IX_AcademicDepartments_AcademicYearId_Name] ON [AcademicDepartments] ([AcademicYearId], [Name]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261204163957_SyncCurrentModel'
)
BEGIN
    CREATE UNIQUE INDEX [IX_AcademicYears_FacultyId_YearNumber] ON [AcademicYears] ([FacultyId], [YearNumber]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261204163957_SyncCurrentModel'
)
BEGIN
    CREATE INDEX [IX_AnnouncementLinks_AnnouncementId_OrderIndex] ON [AnnouncementLinks] ([AnnouncementId], [OrderIndex]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261204163957_SyncCurrentModel'
)
BEGIN
    CREATE INDEX [IX_AnnouncementMedia_AnnouncementId_OrderIndex] ON [AnnouncementMedia] ([AnnouncementId], [OrderIndex]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261204163957_SyncCurrentModel'
)
BEGIN
    CREATE UNIQUE INDEX [IX_AnnouncementTargetCourses_AnnouncementId_CourseId] ON [AnnouncementTargetCourses] ([AnnouncementId], [CourseId]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261204163957_SyncCurrentModel'
)
BEGIN
    CREATE INDEX [IX_AnnouncementTargetCourses_CourseId] ON [AnnouncementTargetCourses] ([CourseId]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261204163957_SyncCurrentModel'
)
BEGIN
    CREATE INDEX [IX_AssistantConversations_OwnerUserId_UpdatedAt] ON [AssistantConversations] ([OwnerUserId], [UpdatedAt]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261204163957_SyncCurrentModel'
)
BEGIN
    CREATE INDEX [IX_AssistantMessages_ConversationId_CreatedAt] ON [AssistantMessages] ([ConversationId], [CreatedAt]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261204163957_SyncCurrentModel'
)
BEGIN
    CREATE INDEX [IX_AssistantPendingActions_ConversationId] ON [AssistantPendingActions] ([ConversationId]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261204163957_SyncCurrentModel'
)
BEGIN
    CREATE INDEX [IX_AssistantPendingActions_OwnerUserId_Status] ON [AssistantPendingActions] ([OwnerUserId], [Status]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261204163957_SyncCurrentModel'
)
BEGIN
    CREATE UNIQUE INDEX [IX_AssistantUserMemories_OwnerUserId] ON [AssistantUserMemories] ([OwnerUserId]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261204163957_SyncCurrentModel'
)
BEGIN
    CREATE INDEX [IX_CourseFolders_CourseId_SortOrder] ON [CourseFolders] ([CourseId], [SortOrder]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261204163957_SyncCurrentModel'
)
BEGIN
    CREATE INDEX [IX_CourseFolders_ParentFolderId] ON [CourseFolders] ([ParentFolderId]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261204163957_SyncCurrentModel'
)
BEGIN
    CREATE INDEX [IX_CourseMaterials_CourseId] ON [CourseMaterials] ([CourseId]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261204163957_SyncCurrentModel'
)
BEGIN
    CREATE INDEX [IX_CourseMaterials_FolderId_CreatedAt] ON [CourseMaterials] ([FolderId], [CreatedAt]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261204163957_SyncCurrentModel'
)
BEGIN
    CREATE UNIQUE INDEX [IX_CourseStaff_CourseId_UserId] ON [CourseStaff] ([CourseId], [UserId]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261204163957_SyncCurrentModel'
)
BEGIN
    CREATE INDEX [IX_CourseStaff_UserId] ON [CourseStaff] ([UserId]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261204163957_SyncCurrentModel'
)
BEGIN
    CREATE UNIQUE INDEX [IX_Faculties_Code] ON [Faculties] ([Code]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261204163957_SyncCurrentModel'
)
BEGIN
    CREATE UNIQUE INDEX [IX_StudentGroups_AcademicDepartmentId_Name] ON [StudentGroups] ([AcademicDepartmentId], [Name]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261204163957_SyncCurrentModel'
)
BEGIN
    CREATE INDEX [IX_StudentLectureNotes_CourseId] ON [StudentLectureNotes] ([CourseId]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261204163957_SyncCurrentModel'
)
BEGIN
    CREATE INDEX [IX_StudentLectureNotes_FolderId] ON [StudentLectureNotes] ([FolderId]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261204163957_SyncCurrentModel'
)
BEGIN
    CREATE UNIQUE INDEX [IX_StudentLectureNotes_StudentId_FolderId] ON [StudentLectureNotes] ([StudentId], [FolderId]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261204163957_SyncCurrentModel'
)
BEGIN
    CREATE INDEX [IX_StudentNoteAttachments_NoteId_CreatedAt] ON [StudentNoteAttachments] ([NoteId], [CreatedAt]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261204163957_SyncCurrentModel'
)
BEGIN
    CREATE INDEX [IX_StudentSavedAnnouncements_AnnouncementId] ON [StudentSavedAnnouncements] ([AnnouncementId]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261204163957_SyncCurrentModel'
)
BEGIN
    CREATE UNIQUE INDEX [IX_StudentSavedAnnouncements_StudentId_AnnouncementId] ON [StudentSavedAnnouncements] ([StudentId], [AnnouncementId]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261204163957_SyncCurrentModel'
)
BEGIN
    CREATE INDEX [IX_StudentSavedAnnouncements_StudentId_SavedAt] ON [StudentSavedAnnouncements] ([StudentId], [SavedAt]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261204163957_SyncCurrentModel'
)
BEGIN
    ALTER TABLE [StudentProfiles] ADD CONSTRAINT [FK_StudentProfiles_AcademicDepartments_AcademicDepartmentId] FOREIGN KEY ([AcademicDepartmentId]) REFERENCES [AcademicDepartments] ([Id]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261204163957_SyncCurrentModel'
)
BEGIN
    ALTER TABLE [StudentProfiles] ADD CONSTRAINT [FK_StudentProfiles_AcademicYears_AcademicYearId] FOREIGN KEY ([AcademicYearId]) REFERENCES [AcademicYears] ([Id]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261204163957_SyncCurrentModel'
)
BEGIN
    ALTER TABLE [StudentProfiles] ADD CONSTRAINT [FK_StudentProfiles_Faculties_FacultyId] FOREIGN KEY ([FacultyId]) REFERENCES [Faculties] ([Id]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261204163957_SyncCurrentModel'
)
BEGIN
    ALTER TABLE [StudentProfiles] ADD CONSTRAINT [FK_StudentProfiles_StudentGroups_StudentGroupId] FOREIGN KEY ([StudentGroupId]) REFERENCES [StudentGroups] ([Id]) ON DELETE SET NULL;
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261204163957_SyncCurrentModel'
)
BEGIN
    INSERT INTO [__EFMigrationsHistory] ([MigrationId], [ProductVersion])
    VALUES (N'20261204163957_SyncCurrentModel', N'10.0.15');
END;

COMMIT;
GO

BEGIN TRANSACTION;
IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261204165834_RequirePasswordChange'
)
BEGIN
    ALTER TABLE [Users] ADD [MustChangePassword] bit NOT NULL DEFAULT CAST(1 AS bit);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261204165834_RequirePasswordChange'
)
BEGIN
    DECLARE @var nvarchar(max);
    SELECT @var = QUOTENAME([d].[name])
    FROM [sys].[default_constraints] [d]
    INNER JOIN [sys].[columns] [c] ON [d].[parent_column_id] = [c].[column_id] AND [d].[parent_object_id] = [c].[object_id]
    WHERE ([d].[parent_object_id] = OBJECT_ID(N'[Users]') AND [c].[name] = N'MustChangePassword');
    IF @var IS NOT NULL EXEC(N'ALTER TABLE [Users] DROP CONSTRAINT ' + @var + ';');
    ALTER TABLE [Users] ADD DEFAULT CAST(0 AS bit) FOR [MustChangePassword];
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261204165834_RequirePasswordChange'
)
BEGIN
    INSERT INTO [__EFMigrationsHistory] ([MigrationId], [ProductVersion])
    VALUES (N'20261204165834_RequirePasswordChange', N'10.0.15');
END;

COMMIT;
GO

BEGIN TRANSACTION;
IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261204171525_AddOperationalIndexes'
)
BEGIN
    DROP INDEX [IX_AttendanceRecords_StudentId] ON [AttendanceRecords];
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261204171525_AddOperationalIndexes'
)
BEGIN
    CREATE INDEX [IX_Sessions_CourseId_EndedAt] ON [Sessions] ([CourseId], [EndedAt]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261204171525_AddOperationalIndexes'
)
BEGIN
    CREATE INDEX [IX_Notifications_ExpiresAt] ON [Notifications] ([ExpiresAt]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261204171525_AddOperationalIndexes'
)
BEGIN
    CREATE INDEX [IX_AuditLogs_CreatedAt] ON [AuditLogs] ([CreatedAt]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261204171525_AddOperationalIndexes'
)
BEGIN
    CREATE INDEX [IX_AttendanceRecords_StudentId_SessionId] ON [AttendanceRecords] ([StudentId], [SessionId]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261204171525_AddOperationalIndexes'
)
BEGIN
    INSERT INTO [__EFMigrationsHistory] ([MigrationId], [ProductVersion])
    VALUES (N'20261204171525_AddOperationalIndexes', N'10.0.15');
END;

COMMIT;
GO

BEGIN TRANSACTION;
IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261205080157_EnforceSqlServerCascadeSafety'
)
BEGIN
    ALTER TABLE [AnnouncementTargetCourses] DROP CONSTRAINT [FK_AnnouncementTargetCourses_Courses_CourseId];
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261205080157_EnforceSqlServerCascadeSafety'
)
BEGIN
    ALTER TABLE [AnnouncementTargetCourses] ADD CONSTRAINT [FK_AnnouncementTargetCourses_Courses_CourseId] FOREIGN KEY ([CourseId]) REFERENCES [Courses] ([Id]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261205080157_EnforceSqlServerCascadeSafety'
)
BEGIN
    INSERT INTO [__EFMigrationsHistory] ([MigrationId], [ProductVersion])
    VALUES (N'20261205080157_EnforceSqlServerCascadeSafety', N'10.0.15');
END;

COMMIT;
GO

BEGIN TRANSACTION;
IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261205091317_SecurityAlertsTotpAndBackupCatalog'
)
BEGIN
    ALTER TABLE [Users] ADD [StepUpVerifiedAtUtc] datetime2 NULL;
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261205091317_SecurityAlertsTotpAndBackupCatalog'
)
BEGIN
    ALTER TABLE [Users] ADD [TotpEnabled] bit NOT NULL DEFAULT CAST(0 AS bit);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261205091317_SecurityAlertsTotpAndBackupCatalog'
)
BEGIN
    ALTER TABLE [Users] ADD [TotpLastAcceptedCounter] bigint NOT NULL DEFAULT CAST(0 AS bigint);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261205091317_SecurityAlertsTotpAndBackupCatalog'
)
BEGIN
    ALTER TABLE [Users] ADD [TotpRecoveryCodeHashes] nvarchar(max) NULL;
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261205091317_SecurityAlertsTotpAndBackupCatalog'
)
BEGIN
    ALTER TABLE [Users] ADD [TotpSecretProtected] nvarchar(max) NULL;
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261205091317_SecurityAlertsTotpAndBackupCatalog'
)
BEGIN
    ALTER TABLE [RefreshTokens] ADD [AuthenticatedAtUtc] datetime2 NOT NULL DEFAULT '0001-01-01T00:00:00.0000000';
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261205091317_SecurityAlertsTotpAndBackupCatalog'
)
BEGIN
    UPDATE [RefreshTokens] SET [AuthenticatedAtUtc] = [CreatedAt]
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261205091317_SecurityAlertsTotpAndBackupCatalog'
)
BEGIN
    ALTER TABLE [AuditLogs] ADD [ActorRole] nvarchar(30) NULL;
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261205091317_SecurityAlertsTotpAndBackupCatalog'
)
BEGIN
    ALTER TABLE [AuditLogs] ADD [CorrelationId] nvarchar(100) NULL;
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261205091317_SecurityAlertsTotpAndBackupCatalog'
)
BEGIN
    ALTER TABLE [AuditLogs] ADD [HttpMethod] nvarchar(10) NULL;
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261205091317_SecurityAlertsTotpAndBackupCatalog'
)
BEGIN
    ALTER TABLE [AuditLogs] ADD [IpProvenance] nvarchar(20) NULL;
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261205091317_SecurityAlertsTotpAndBackupCatalog'
)
BEGIN
    ALTER TABLE [AuditLogs] ADD [Route] nvarchar(200) NULL;
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261205091317_SecurityAlertsTotpAndBackupCatalog'
)
BEGIN
    ALTER TABLE [AuditLogs] ADD [StatusCode] int NULL;
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261205091317_SecurityAlertsTotpAndBackupCatalog'
)
BEGIN
    CREATE TABLE [SecurityAlertDeliveries] (
        [Id] uniqueidentifier NOT NULL,
        [AlertId] uniqueidentifier NOT NULL,
        [AttemptCount] int NOT NULL,
        [NextAttemptAtUtc] datetime2 NOT NULL,
        [DeliveredAtUtc] datetime2 NULL,
        [State] nvarchar(16) NOT NULL,
        [FailureCode] nvarchar(80) NULL,
        CONSTRAINT [PK_SecurityAlertDeliveries] PRIMARY KEY ([Id])
    );
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261205091317_SecurityAlertsTotpAndBackupCatalog'
)
BEGIN
    CREATE TABLE [SecurityAlertEvents] (
        [Id] uniqueidentifier NOT NULL,
        [AlertId] uniqueidentifier NOT NULL,
        [AuditLogId] uniqueidentifier NULL,
        [OccurredAtUtc] datetime2 NOT NULL,
        [SafeCorrelationId] nvarchar(100) NULL,
        CONSTRAINT [PK_SecurityAlertEvents] PRIMARY KEY ([Id])
    );
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261205091317_SecurityAlertsTotpAndBackupCatalog'
)
BEGIN
    CREATE TABLE [SecurityAlerts] (
        [Id] uniqueidentifier NOT NULL,
        [Rule] nvarchar(80) NOT NULL,
        [DeduplicationKey] nvarchar(160) NOT NULL,
        [Severity] nvarchar(16) NOT NULL,
        [State] nvarchar(16) NOT NULL,
        [Guidance] nvarchar(500) NOT NULL,
        [OccurrenceCount] int NOT NULL,
        [FirstOccurredAtUtc] datetime2 NOT NULL,
        [LastOccurredAtUtc] datetime2 NOT NULL,
        [OwnerUserId] uniqueidentifier NULL,
        [AcknowledgedByUserId] uniqueidentifier NULL,
        [AcknowledgedAtUtc] datetime2 NULL,
        [ResolvedByUserId] uniqueidentifier NULL,
        [ResolvedAtUtc] datetime2 NULL,
        [Note] nvarchar(1000) NULL,
        [UpdatedAtUtc] datetime2 NOT NULL,
        CONSTRAINT [PK_SecurityAlerts] PRIMARY KEY ([Id])
    );
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261205091317_SecurityAlertsTotpAndBackupCatalog'
)
BEGIN
    CREATE INDEX [IX_AuditLogs_IsSuccess_CreatedAt] ON [AuditLogs] ([IsSuccess], [CreatedAt]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261205091317_SecurityAlertsTotpAndBackupCatalog'
)
BEGIN
    CREATE INDEX [IX_SecurityAlertDeliveries_State_NextAttemptAtUtc] ON [SecurityAlertDeliveries] ([State], [NextAttemptAtUtc]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261205091317_SecurityAlertsTotpAndBackupCatalog'
)
BEGIN
    CREATE INDEX [IX_SecurityAlertEvents_AlertId_OccurredAtUtc] ON [SecurityAlertEvents] ([AlertId], [OccurredAtUtc]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261205091317_SecurityAlertsTotpAndBackupCatalog'
)
BEGIN
    CREATE INDEX [IX_SecurityAlerts_DeduplicationKey_State_LastOccurredAtUtc] ON [SecurityAlerts] ([DeduplicationKey], [State], [LastOccurredAtUtc]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261205091317_SecurityAlertsTotpAndBackupCatalog'
)
BEGIN
    INSERT INTO [__EFMigrationsHistory] ([MigrationId], [ProductVersion])
    VALUES (N'20261205091317_SecurityAlertsTotpAndBackupCatalog', N'10.0.15');
END;

COMMIT;
GO

BEGIN TRANSACTION;
IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261205092100_SecurityAlertsTotpBackupCatalogV2'
)
BEGIN
    DECLARE @var1 nvarchar(max);
    SELECT @var1 = QUOTENAME([d].[name])
    FROM [sys].[default_constraints] [d]
    INNER JOIN [sys].[columns] [c] ON [d].[parent_column_id] = [c].[column_id] AND [d].[parent_object_id] = [c].[object_id]
    WHERE ([d].[parent_object_id] = OBJECT_ID(N'[Users]') AND [c].[name] = N'TotpSecretProtected');
    IF @var1 IS NOT NULL EXEC(N'ALTER TABLE [Users] DROP CONSTRAINT ' + @var1 + ';');
    ALTER TABLE [Users] ALTER COLUMN [TotpSecretProtected] nvarchar(max) NULL;
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261205092100_SecurityAlertsTotpBackupCatalogV2'
)
BEGIN
    DECLARE @var2 nvarchar(max);
    SELECT @var2 = QUOTENAME([d].[name])
    FROM [sys].[default_constraints] [d]
    INNER JOIN [sys].[columns] [c] ON [d].[parent_column_id] = [c].[column_id] AND [d].[parent_object_id] = [c].[object_id]
    WHERE ([d].[parent_object_id] = OBJECT_ID(N'[Users]') AND [c].[name] = N'TotpRecoveryCodeHashes');
    IF @var2 IS NOT NULL EXEC(N'ALTER TABLE [Users] DROP CONSTRAINT ' + @var2 + ';');
    ALTER TABLE [Users] ALTER COLUMN [TotpRecoveryCodeHashes] nvarchar(max) NULL;
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261205092100_SecurityAlertsTotpBackupCatalogV2'
)
BEGIN
    CREATE TABLE [BackupRecords] (
        [Id] uniqueidentifier NOT NULL,
        [State] nvarchar(20) NOT NULL,
        [Provider] nvarchar(80) NOT NULL,
        [ArtifactId] nvarchar(300) NULL,
        [Sha256] nvarchar(64) NULL,
        [FailureCode] nvarchar(100) NULL,
        [StartedAtUtc] datetime2 NOT NULL,
        [CompletedAtUtc] datetime2 NULL,
        CONSTRAINT [PK_BackupRecords] PRIMARY KEY ([Id])
    );
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261205092100_SecurityAlertsTotpBackupCatalogV2'
)
BEGIN
    CREATE INDEX [IX_BackupRecords_State_StartedAtUtc] ON [BackupRecords] ([State], [StartedAtUtc]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261205092100_SecurityAlertsTotpBackupCatalogV2'
)
BEGIN
    INSERT INTO [__EFMigrationsHistory] ([MigrationId], [ProductVersion])
    VALUES (N'20261205092100_SecurityAlertsTotpBackupCatalogV2', N'10.0.15');
END;

COMMIT;
GO

BEGIN TRANSACTION;
IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261205104445_AddSecurityAlertActionHistory'
)
BEGIN
    CREATE TABLE [SecurityAlertActions] (
        [Id] uniqueidentifier NOT NULL,
        [AlertId] uniqueidentifier NOT NULL,
        [ActorUserId] uniqueidentifier NULL,
        [Action] nvarchar(20) NOT NULL,
        [OwnerUserId] uniqueidentifier NULL,
        [Note] nvarchar(1000) NULL,
        [CreatedAtUtc] datetime2 NOT NULL,
        CONSTRAINT [PK_SecurityAlertActions] PRIMARY KEY ([Id])
    );
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261205104445_AddSecurityAlertActionHistory'
)
BEGIN
    CREATE INDEX [IX_SecurityAlertActions_AlertId_CreatedAtUtc] ON [SecurityAlertActions] ([AlertId], [CreatedAtUtc]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261205104445_AddSecurityAlertActionHistory'
)
BEGIN
    INSERT INTO [__EFMigrationsHistory] ([MigrationId], [ProductVersion])
    VALUES (N'20261205104445_AddSecurityAlertActionHistory', N'10.0.15');
END;

COMMIT;
GO

BEGIN TRANSACTION;
IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261205105219_EnforceOpenAlertDeduplication'
)
BEGIN
    EXEC(N'CREATE UNIQUE INDEX [IX_SecurityAlerts_DeduplicationKey] ON [SecurityAlerts] ([DeduplicationKey]) WHERE [State] <> N''Resolved''');
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261205105219_EnforceOpenAlertDeduplication'
)
BEGIN
    INSERT INTO [__EFMigrationsHistory] ([MigrationId], [ProductVersion])
    VALUES (N'20261205105219_EnforceOpenAlertDeduplication', N'10.0.15');
END;

COMMIT;
GO

