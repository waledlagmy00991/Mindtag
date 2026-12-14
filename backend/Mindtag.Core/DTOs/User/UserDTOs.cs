namespace Mindtag.Core.DTOs.User;

public sealed record UpdateProfileRequest(
    string? FullName,
    string? AvatarUrl,
    // Student fields
    string? StudentId,
    string? Department,
    int? Year,
    // Doctor fields
    string? Title,
    // Academic Hierarchy fields
    string? FacultyName = null,
    string? SectionGroup = null,
    Guid? FacultyId = null,
    Guid? AcademicYearId = null,
    Guid? AcademicDepartmentId = null,
    Guid? StudentGroupId = null);

public sealed record ChangePasswordRequest(
    string CurrentPassword,
    string NewPassword);

public sealed record UpdateUserStatusRequest(
    bool IsActive);

public sealed record UserProfileDTO(
    Guid Id,
    string Email,
    string FullName,
    string Role,
    string? AvatarUrl,
    bool IsActive,
    DateTime CreatedAt,
    DateTime UpdatedAt,
    
    // Student-specific
    string? StudentId,
    string? Department,
    int? Year,
    
    // Doctor-specific
    string? Title,

    // Academic Hierarchy
    string? FacultyName = null,
    string? SectionGroup = null,
    bool IsUniversityAccount = true,
    string AccountType = "University"
);
