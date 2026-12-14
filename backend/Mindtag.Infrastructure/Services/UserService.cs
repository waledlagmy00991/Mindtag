using System.Text.RegularExpressions;
using Microsoft.EntityFrameworkCore;
using Mindtag.Core.DTOs.User;
using Mindtag.Core.Entities;
using Mindtag.Core.Enums;
using Mindtag.Core.Exceptions;
using Mindtag.Core.Interfaces;
using Mindtag.Infrastructure.Data;

namespace Mindtag.Infrastructure.Services;

/// <summary>
/// Implements user profile, password, and admin management logic (M3).
/// </summary>
public sealed class UserService : IUserService
{
    private readonly IUserRepository _userRepository;
    private readonly AppDbContext _db; // Needed just for deleting refresh tokens
    private readonly IAuditLogService _audit;
    private readonly AnnouncementCacheService _announcementCache;

    public UserService(
        IUserRepository userRepository,
        AppDbContext db,
        IAuditLogService audit,
        AnnouncementCacheService announcementCache)
    {
        _userRepository = userRepository;
        _db = db;
        _audit = audit;
        _announcementCache = announcementCache;
    }

    // ─── M3-T2: Get Me ─────────────────────────────────────────────────────────

    public async Task<UserProfileDTO> GetMeAsync(Guid userId)
    {
        var user = await _userRepository.GetByIdAsync(userId)
            ?? throw new AppException("NOT_FOUND", "User not found.");

        var isUniversity = await IsUniversityAccountAsync(user);
        return MapToDTO(user, isUniversity);
    }

    // ─── M3-T3: Update Profile ─────────────────────────────────────────────────

    public async Task<UserProfileDTO> UpdateProfileAsync(Guid userId, UpdateProfileRequest request)
    {
        var user = await _userRepository.GetByIdAsync(userId)
            ?? throw new AppException("NOT_FOUND", "User not found.");

        if (request.FullName is not null)
        {
            if (string.IsNullOrWhiteSpace(request.FullName))
                throw new AppException("VALIDATION_ERROR", "FullName cannot be empty.");
            user.FullName = request.FullName;
        }

        if (request.AvatarUrl is not null)
        {
            if (!Uri.TryCreate(request.AvatarUrl, UriKind.Absolute, out _))
                throw new AppException("VALIDATION_ERROR", "AvatarUrl must be a valid URL.");
            user.AvatarUrl = request.AvatarUrl;
        }

        // Role-specific profile updates
        // Personal accounts (user.StudentProfile == null) must NEVER self-create a University StudentProfile.
        bool studentCohortChanged = false;
        if (user.Role == UserRole.Student && user.StudentProfile is not null)
        {
            if (request.StudentId is not null && !string.IsNullOrWhiteSpace(request.StudentId))
            {
                user.StudentProfile.StudentId = request.StudentId.Trim();
            }

            var hasAssignedFaculty = !string.IsNullOrWhiteSpace(user.StudentProfile.FacultyName) || user.StudentProfile.FacultyId.HasValue;
            var hasAssignedYear = user.StudentProfile.Year > 0 || user.StudentProfile.AcademicYearId.HasValue;
            var hasAssignedDepartment = (!string.IsNullOrWhiteSpace(user.StudentProfile.Department) && !string.Equals(user.StudentProfile.Department, "General", StringComparison.OrdinalIgnoreCase) && !string.Equals(user.StudentProfile.Department, "Unassigned", StringComparison.OrdinalIgnoreCase)) || user.StudentProfile.AcademicDepartmentId.HasValue;
            var hasAssignedGroup = !string.IsNullOrWhiteSpace(user.StudentProfile.SectionGroup) || user.StudentProfile.StudentGroupId.HasValue;

            var effectiveFacultyId = hasAssignedFaculty ? user.StudentProfile.FacultyId : request.FacultyId;
            var effectiveFacultyName = hasAssignedFaculty ? user.StudentProfile.FacultyName : request.FacultyName;
            var effectiveYearId = hasAssignedYear ? user.StudentProfile.AcademicYearId : request.AcademicYearId;
            var effectiveYear = hasAssignedYear ? (int?)user.StudentProfile.Year : request.Year;
            var effectiveDeptId = hasAssignedDepartment ? user.StudentProfile.AcademicDepartmentId : request.AcademicDepartmentId;
            var effectiveDeptName = hasAssignedDepartment ? user.StudentProfile.Department : request.Department;
            var effectiveGroupId = hasAssignedGroup ? user.StudentProfile.StudentGroupId : request.StudentGroupId;
            var effectiveGroupName = hasAssignedGroup ? user.StudentProfile.SectionGroup : request.SectionGroup;

            if (request.FacultyId.HasValue || request.AcademicYearId.HasValue || request.AcademicDepartmentId.HasValue ||
                request.StudentGroupId.HasValue || request.FacultyName is not null || request.Department is not null ||
                request.Year is not null || request.SectionGroup is not null)
            {
                await Mindtag.Infrastructure.Utils.AcademicHierarchyResolver.ApplyToStudentProfileAsync(
                    _db, user.StudentProfile,
                    effectiveFacultyId, effectiveFacultyName,
                    effectiveYearId, effectiveYear,
                    effectiveDeptId, effectiveDeptName,
                    effectiveGroupId, effectiveGroupName);
                studentCohortChanged = true;
            }
        }
        else if (user.Role is UserRole.Doctor or UserRole.TeachingAssistant)
        {
            user.DoctorProfile ??= new DoctorProfile
            {
                Id = Guid.NewGuid(),
                UserId = user.Id,
                Title = user.Role == UserRole.TeachingAssistant ? "Eng." : "Dr.",
                Department = "General"
            };
            if (request.Title is not null) user.DoctorProfile.Title = request.Title;
            if (request.Department is not null) user.DoctorProfile.Department = request.Department;
        }

        await _userRepository.UpdateAsync(user);
        if (studentCohortChanged)
            await _announcementCache.InvalidateStudentCohortAsync(user.Id);

        var isUniversity = await IsUniversityAccountAsync(user);
        return MapToDTO(user, isUniversity);
    }

    // ─── M3-T4: Change Password ────────────────────────────────────────────────

    public async Task ChangePasswordAsync(Guid userId, ChangePasswordRequest request)
    {
        var user = await _userRepository.GetByIdAsync(userId)
            ?? throw new AppException("NOT_FOUND", "User not found.");

        // Verify current password
        if (!BCrypt.Net.BCrypt.Verify(request.CurrentPassword, user.PasswordHash))
        {
            await _audit.LogAsync(userId, AuditAction.PasswordChanged, user.Id.ToString(), "{\"reason\":\"invalid_current_password\"}", false);
            throw new AppException("INVALID_CREDENTIALS", "Invalid current password.");
        }

        // Validate new password rules
        if (request.NewPassword.Length < 8 ||
            System.Text.Encoding.UTF8.GetByteCount(request.NewPassword) > 72 ||
            !Regex.IsMatch(request.NewPassword, @"[A-Z]") ||
            !Regex.IsMatch(request.NewPassword, @"\d"))
        {
            throw new AppException("VALIDATION_ERROR", "New password must be 8-72 UTF-8 bytes with 1 uppercase letter and 1 digit.");
        }

        // Hash and update
        user.PasswordHash = BCrypt.Net.BCrypt.HashPassword(request.NewPassword, 12);
        user.MustChangePassword = false;
        await _userRepository.UpdateAsync(user);

        // Invalidate all refresh tokens to force re-login everywhere (PRD §14.3.4)
        var tokens = await _db.RefreshTokens.Where(rt => rt.UserId == userId).ToListAsync();
        if (tokens.Count != 0)
        {
            _db.RefreshTokens.RemoveRange(tokens);
            await _db.SaveChangesAsync();
        }

        await _audit.LogAsync(userId, AuditAction.PasswordChanged, user.Id.ToString());
    }

    // ─── M3-T5: Admin - Get User By Id ─────────────────────────────────────────

    public async Task<UserProfileDTO> GetUserByIdAsync(Guid id)
    {
        var user = await _userRepository.GetByIdAsync(id)
            ?? throw new AppException("NOT_FOUND", "User not found.");

        return MapToDTO(user);
    }

    // ─── M3-T5: Admin - Update User Status ─────────────────────────────────────

    public async Task<UserProfileDTO> UpdateUserStatusAsync(Guid id, UpdateUserStatusRequest request)
    {
        var user = await _userRepository.GetByIdAsync(id)
            ?? throw new AppException("NOT_FOUND", "User not found.");

        // If status changed from Active -> Inactive
        if (user.IsActive && !request.IsActive)
        {
            user.IsActive = false;
            
            // Invalidate all their sessions
            var tokens = await _db.RefreshTokens.Where(rt => rt.UserId == id).ToListAsync();
            if (tokens.Count != 0)
            {
                _db.RefreshTokens.RemoveRange(tokens);
                await _db.SaveChangesAsync();
            }

            await _audit.LogAsync(null, AuditAction.UserDeactivated, user.Id.ToString()); // system action
        }
        else if (!user.IsActive && request.IsActive)
        {
            user.IsActive = true;
            await _audit.LogAsync(null, AuditAction.UserCreated, user.Id.ToString(), "{\"action\":\"reactivated\"}");
        }

        await _userRepository.UpdateAsync(user);

        var isUniversity = await IsUniversityAccountAsync(user);
        return MapToDTO(user, isUniversity);
    }

    // ─── Private Mappers ───────────────────────────────────────────────────────

    private async Task<bool> IsUniversityAccountAsync(User user)
    {
        if (user.Role != UserRole.Student) return true;
        if (user.StudentProfile is not null) return true;
        return await _db.Enrollments.AsNoTracking().AnyAsync(e => e.StudentId == user.Id);
    }

    private static UserProfileDTO MapToDTO(User user, bool isUniversityAccount = true)
    {
        return new UserProfileDTO(
            Id: user.Id,
            Email: user.Email,
            FullName: user.FullName,
            Role: user.Role.ToString(),
            AvatarUrl: user.AvatarUrl,
            IsActive: user.IsActive,
            CreatedAt: user.CreatedAt,
            UpdatedAt: user.UpdatedAt,

            // Pull conditional fields (null if the user doesn't have the profile)
            StudentId: user.StudentProfile?.StudentId,
            Department: user.StudentProfile?.Department ?? user.DoctorProfile?.Department,
            Year: user.StudentProfile?.Year,
            Title: user.DoctorProfile?.Title,
            FacultyName: user.StudentProfile?.FacultyName,
            SectionGroup: user.StudentProfile?.SectionGroup,
            IsUniversityAccount: isUniversityAccount,
            AccountType: isUniversityAccount ? "University" : "Personal"
        );
    }
}
