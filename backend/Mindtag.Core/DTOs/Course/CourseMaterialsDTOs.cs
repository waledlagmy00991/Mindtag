using DayOfWeek = Mindtag.Core.Enums.DayOfWeek;

namespace Mindtag.Core.DTOs.Course;

// ─── Excel Student Import ──────────────────────────────────────────────────

public sealed record StudentImportRowDTO(
    string FullName,
    string StudentId,
    string Email,
    string? Department = null,
    int? Year = null,
    string? SectionGroup = null);

public sealed record ImportStudentsJsonRequest(
    List<StudentImportRowDTO> Students);

public sealed record ManualEnrollStudentRequest(
    string FullName,
    string StudentId,
    string Email,
    string? Department = null,
    int? Year = null,
    string? SectionGroup = null);

public sealed record EnrollExistingStudentsRequest(
    List<Guid> StudentIds);

public sealed record ImportRowErrorDTO(
    int RowNumber,
    string? Email,
    string? StudentId,
    string Message);

public sealed record TemporaryCredentialDTO(string Email, string Password);

public sealed record ImportedStudentItemDTO(
    Guid UserId,
    string FullName,
    string StudentId,
    string Email,
    string Action); // "CreatedAndEnrolled" | "LinkedAndEnrolled" | "AlreadyEnrolled"

public sealed record ImportStudentsResultDTO(
    int TotalRows,
    int CreatedCount,
    int LinkedExistingCount,
    int EnrolledCount,
    int AlreadyEnrolledCount,
    int FailedCount,
    List<TemporaryCredentialDTO> TemporaryCredentials,
    List<ImportedStudentItemDTO> ImportedStudents,
    List<ImportRowErrorDTO> Errors);

// ─── Course Folders & Materials ────────────────────────────────────────────

public sealed record CourseMaterialDTO(
    Guid Id,
    Guid FolderId,
    Guid CourseId,
    string Title,
    string? Description,
    string? FileName,
    string? FileUrl,
    string? ContentType,
    long FileSizeBytes,
    string? ExternalUrl,
    bool IsVisibleToStudents,
    DateTime CreatedAt,
    string? AudioSummaryText = null);

public sealed record CourseFolderDTO(
    Guid Id,
    Guid CourseId,
    Guid? ParentFolderId,
    string Name,
    string FolderType,
    string? Description,
    int SortOrder,
    bool IsVisibleToStudents,
    DateTime CreatedAt,
    List<CourseMaterialDTO> Materials,
    Guid? CreatedByUserId = null,
    bool CanManage = true);

public sealed record CreateFolderRequest(
    string Name,
    string FolderType = "Lecture",
    Guid? ParentFolderId = null,
    string? Description = null,
    int SortOrder = 0,
    bool IsVisibleToStudents = true);

public sealed record UpdateFolderRequest(
    string? Name = null,
    string? FolderType = null,
    string? Description = null,
    int? SortOrder = null,
    bool? IsVisibleToStudents = null);

public sealed record UpdateMaterialRequest(
    string? Title = null,
    string? Description = null,
    bool? IsVisibleToStudents = null,
    string? ExternalUrl = null);

// ─── Student Workspace (Notes, Schedule, Videos, Images, Recordings) ───────

public sealed record VideoLinkDTO(
    string Id,
    string Title,
    string Url);

public sealed record StudentNoteAttachmentDTO(
    Guid Id,
    Guid NoteId,
    string Type, // "Image" | "Audio"
    string FileName,
    string FileUrl,
    string? ContentType,
    long FileSizeBytes,
    int? DurationSeconds,
    string? Caption,
    DateTime CreatedAt);

public sealed record StudentLectureNoteDTO(
    Guid Id,
    Guid FolderId,
    Guid CourseId,
    string Title,
    string Content,
    DayOfWeek? ScheduledDay,
    string? StartTime,
    string? EndTime,
    string? Room,
    string? SessionKind,
    List<VideoLinkDTO> VideoLinks,
    List<StudentNoteAttachmentDTO> Attachments,
    DateTime UpdatedAt);

public sealed record UpsertStudentNoteRequest(
    string? Title,
    string Content,
    DayOfWeek? ScheduledDay,
    string? StartTime,
    string? EndTime,
    string? Room,
    string? SessionKind,
    List<VideoLinkDTO>? VideoLinks);

public sealed record StudentCourseOverviewDTO(
    Guid Id,
    string Code,
    string Name,
    string? Description,
    int CreditHours,
    string DoctorName,
    string? DoctorTitle,
    int FolderCount,
    int MaterialCount,
    int NotesCount,
    int TotalSessions,
    int AttendedSessions,
    int MissedSessions,
    double AttendancePercentage,
    int AbsenceLimit,
    string RiskStatus,
    List<ScheduleSlotDTO> Schedules);

public sealed record CourseWorkspaceFolderItemDTO(
    CourseFolderDTO Folder,
    StudentLectureNoteDTO? Note);

public sealed record CourseWorkspaceDTO(
    Guid CourseId,
    string CourseCode,
    string CourseName,
    string? Description,
    string DoctorName,
    string? DoctorTitle,
    int AbsenceLimit,
    List<ScheduleSlotDTO> Schedules,
    List<CourseWorkspaceFolderItemDTO> Folders);
