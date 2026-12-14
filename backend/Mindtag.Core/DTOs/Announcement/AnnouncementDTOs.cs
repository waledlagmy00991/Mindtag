namespace Mindtag.Core.DTOs.Announcement;

public sealed record AnnouncementTargetCourseDTO(
    Guid CourseId,
    string Code,
    string Name);

public sealed record AnnouncementMediaDTO(
    Guid Id,
    int OrderIndex,
    string Url,
    string FileName,
    string ContentType,
    long FileSizeBytes,
    int? Width,
    int? Height);

public sealed record AnnouncementLinkDTO(
    Guid Id,
    int OrderIndex,
    string Label,
    string Url);

public sealed record AnnouncementDTO(
    Guid Id,
    Guid? CourseId,
    string? CourseCode,
    string? CourseName,
    bool IsGlobal,
    string Category,
    bool ShowAuthorInfo,
    Guid? AuthorId,
    string? AuthorName,
    string? AuthorRoleLabel,
    string? TargetDepartment,
    int? TargetYear,
    string? TargetGroupLabel,
    bool IsPinned,
    int SortOrder,
    bool IsPublished,
    string Title,
    string Body,
    DateTime CreatedAt,
    DateTime UpdatedAt,
    IReadOnlyList<AnnouncementTargetCourseDTO> TargetCourses,
    IReadOnlyList<AnnouncementMediaDTO> MediaItems,
    IReadOnlyList<AnnouncementLinkDTO> Links,
    string? TargetFaculty = null);

public sealed record CursorFeedResponseDTO<T>(
    IReadOnlyCollection<T> Items,
    string? NextCursor,
    bool HasMore,
    long FeedVersion);

public sealed record CreateMediaInputDTO(
    string Url,
    string? FileName = null,
    string? ContentType = null,
    long FileSizeBytes = 0,
    int? Width = null,
    int? Height = null);

public sealed record CreateLinkInputDTO(
    string Label,
    string Url);

public sealed record CreateAnnouncementRequest(
    Guid? CourseId,
    string Title,
    string Body,
    bool IsGlobal = false,
    List<Guid>? TargetCourseIds = null,
    string? Category = "General",
    bool ShowAuthorInfo = true,
    string? TargetDepartment = null,
    int? TargetYear = null,
    string? TargetGroupLabel = null,
    bool IsPinned = false,
    int SortOrder = 0,
    bool IsPublished = true,
    bool SendPushNotification = true,
    List<CreateMediaInputDTO>? MediaItems = null,
    List<CreateLinkInputDTO>? Links = null,
    string? TargetFaculty = null);

public sealed record UpdateAnnouncementRequest(
    string? Title = null,
    string? Body = null,
    string? Category = null,
    bool? ShowAuthorInfo = null,
    bool? IsGlobal = null,
    List<Guid>? TargetCourseIds = null,
    string? TargetDepartment = null,
    int? TargetYear = null,
    string? TargetGroupLabel = null,
    bool? IsPinned = null,
    int? SortOrder = null,
    bool? IsPublished = null,
    List<CreateMediaInputDTO>? MediaItems = null,
    List<CreateLinkInputDTO>? Links = null,
    string? TargetFaculty = null);

public sealed record PinAnnouncementRequest(bool IsPinned);

public sealed record AnnouncementOrderItemDTO(Guid Id, int SortOrder, bool? IsPinned = null);

public sealed record ReorderAnnouncementsRequest(List<AnnouncementOrderItemDTO> Items);

public sealed record UploadedMediaResultDTO(
    string Url,
    string FileName,
    string ContentType,
    long FileSizeBytes);

public sealed record AudienceOptionsDTO(
    IReadOnlyList<string> Departments,
    IReadOnlyList<int> Years,
    IReadOnlyList<string> Groups,
    int MatchingStudentCount,
    IReadOnlyList<string> Faculties);

public sealed record AudiencePreviewRequest(
    bool IsGlobal = false,
    List<Guid>? CourseIds = null,
    string? TargetDepartment = null,
    int? TargetYear = null,
    string? TargetGroupLabel = null,
    string? TargetFaculty = null);
