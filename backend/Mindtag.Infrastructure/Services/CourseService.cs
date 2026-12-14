using Mindtag.Core.DTOs;
using Mindtag.Core.DTOs.Course;
using Mindtag.Core.DTOs.User;
using Mindtag.Core.Entities;
using Mindtag.Core.Exceptions;
using Mindtag.Core.Interfaces;
using Mindtag.Infrastructure.Data;
using Microsoft.EntityFrameworkCore;

namespace Mindtag.Infrastructure.Services;

public sealed class CourseService : ICourseService
{
    private readonly ICourseRepository _courseRepo;
    private readonly IEnrollmentRepository _enrollmentRepo;
    private readonly IAuditLogService _audit;
    private readonly AnnouncementCacheService _announcementCache;
    private readonly AppDbContext _db; // Needed for Schedule manipulation

    public CourseService(
        ICourseRepository courseRepo,
        IEnrollmentRepository enrollmentRepo,
        IAuditLogService audit,
        AnnouncementCacheService announcementCache,
        AppDbContext db)
    {
        _courseRepo = courseRepo;
        _enrollmentRepo = enrollmentRepo;
        _audit = audit;
        _announcementCache = announcementCache;
        _db = db;
    }

    // ─── CRUD ──────────────────────────────────────────────────────────────────

    public async Task<PaginatedList<CourseDTO>> GetAllAsync(string? search, string? department, int page, int limit)
    {
        page = Math.Clamp(page, 1, 10_000);
        limit = Math.Clamp(limit, 1, 100);

        var (items, total) = await _courseRepo.GetAllAsync(search, department, page, limit);

        var dtos = items.Select(MapToDTO).ToList();
        return new PaginatedList<CourseDTO>(dtos, total, page, limit);
    }

    public async Task<CourseDTO> GetByIdAsync(Guid id, Guid? viewerId = null, string? viewerRole = null)
    {
        var course = await _courseRepo.GetByIdAsync(id)
            ?? throw new AppException("NOT_FOUND", "Course not found.");

        var dto = MapToDTO(course);
        if (viewerRole == "Admin" ||
            (viewerId.HasValue && (course.DoctorId == viewerId.Value || course.StaffMembers.Any(sm => sm.UserId == viewerId.Value))))
            return dto;

        return dto with { StaffMembers = null };
    }

    public async Task<CourseDTO> CreateAsync(Guid userId, string userRole, CreateCourseRequest request)
    {
        if (userRole != "Admin" && userRole != "Doctor")
            throw new AppException("FORBIDDEN", "Only Doctors or Admins can create courses.");

        if (string.IsNullOrWhiteSpace(request.Code))
            throw new AppException("VALIDATION_ERROR", "Course code is required.");

        var existing = await _courseRepo.GetByCodeAsync(request.Code.ToUpperInvariant());
        if (existing is not null)
            throw new AppException("VALIDATION_ERROR", "A course with this code already exists.");

        Guid assignedDoctorId;
        if (userRole == "Admin")
        {
            if (request.DoctorId is null || request.DoctorId == Guid.Empty)
                throw new AppException("VALIDATION_ERROR", "Admins must select a Doctor when creating a course.");

            var docExists = await _db.Users.AnyAsync(u =>
                u.Id == request.DoctorId.Value &&
                u.IsActive &&
                u.Role == Core.Enums.UserRole.Doctor);
            if (!docExists)
                throw new AppException("VALIDATION_ERROR", "Selected doctor account was not found or is not an active Doctor.");

            assignedDoctorId = request.DoctorId.Value;
        }
        else
        {
            assignedDoctorId = userId;
        }

        var course = new Course
        {
            Id = Guid.NewGuid(),
            DoctorId = assignedDoctorId,
            Code = request.Code.ToUpperInvariant(),
            Name = request.Name,
            Description = request.Description,
            CreditHours = request.CreditHours,
            IsActive = true,
            CreatedAt = DateTime.UtcNow,
            UpdatedAt = DateTime.UtcNow
        };

        await _courseRepo.CreateAsync(course);

        if (request.Schedules != null && request.Schedules.Any())
        {
            var schedules = request.Schedules.Select(s => new CourseSchedule
            {
                Id = Guid.NewGuid(),
                CourseId = course.Id,
                DayOfWeek = s.DayOfWeek,
                StartTime = s.StartTime,
                EndTime = s.EndTime,
                Room = s.Room
            }).ToList();
            _db.CourseSchedules.AddRange(schedules);
            await _db.SaveChangesAsync();
        }

        if (request.TeachingAssistantIds != null && request.TeachingAssistantIds.Any())
        {
            await SyncCourseTeachingStaffAsync(course.Id, assignedDoctorId, request.TeachingAssistantIds);
        }

        await _audit.LogAsync(userId, Core.Enums.AuditAction.CourseCreated, course.Id.ToString());

        var created = await _courseRepo.GetByIdAsync(course.Id);
        return MapToDTO(created!);
    }

    public async Task<CourseDTO> UpdateAsync(Guid courseId, Guid userId, string userRole, PatchCourseRequest request)
    {
        var course = await _courseRepo.GetByIdAsync(courseId)
            ?? throw new AppException("NOT_FOUND", "Course not found.");

        // Strictly only the Admin or the primary Course Doctor (owner) may edit course definition or assigned TAs
        if (userRole != "Admin" && course.DoctorId != userId)
            throw new AppException("FORBIDDEN", "Only the course owner doctor or an admin can modify this course.");

        if (request.DoctorId.HasValue && request.DoctorId.Value != Guid.Empty && request.DoctorId.Value != course.DoctorId)
        {
            if (userRole != "Admin")
                throw new AppException("FORBIDDEN", "Only Admins can reassign a course's primary doctor.");

            var docExists = await _db.Users.AnyAsync(u =>
                u.Id == request.DoctorId.Value &&
                u.IsActive &&
                u.Role == Core.Enums.UserRole.Doctor);
            if (!docExists)
                throw new AppException("VALIDATION_ERROR", "Selected doctor account was not found or is not an active Doctor.");

            course.DoctorId = request.DoctorId.Value;

            // Remove new primary doctor from CourseStaff if they were previously co-staff
            var existingStaffEntry = await _db.CourseStaff.FirstOrDefaultAsync(cs =>
                cs.CourseId == course.Id && cs.UserId == course.DoctorId);
            if (existingStaffEntry is not null)
                _db.CourseStaff.Remove(existingStaffEntry);
        }

        if (request.Name is not null)
        {
            if (string.IsNullOrWhiteSpace(request.Name))
                throw new AppException("VALIDATION_ERROR", "Course name cannot be empty.");
            course.Name = request.Name;
        }

        if (request.Description is not null)
        {
            course.Description = request.Description;
        }

        if (request.CreditHours.HasValue)
        {
            course.CreditHours = request.CreditHours.Value;
        }

        if (request.Schedules != null)
        {
            var existingSchedules = await _db.CourseSchedules.Where(s => s.CourseId == course.Id).ToListAsync();
            _db.CourseSchedules.RemoveRange(existingSchedules);

            if (request.Schedules.Any())
            {
                var newSchedules = request.Schedules.Select(s => new CourseSchedule
                {
                    Id = Guid.NewGuid(),
                    CourseId = course.Id,
                    DayOfWeek = s.DayOfWeek,
                    StartTime = s.StartTime,
                    EndTime = s.EndTime,
                    Room = s.Room
                }).ToList();
                _db.CourseSchedules.AddRange(newSchedules);
            }
            await _db.SaveChangesAsync();
        }

        if (request.TeachingAssistantIds != null)
        {
            await SyncCourseTeachingStaffAsync(course.Id, course.DoctorId, request.TeachingAssistantIds);
        }

        course.UpdatedAt = DateTime.UtcNow;
        await _courseRepo.UpdateAsync(course);

        var updated = await _courseRepo.GetByIdAsync(course.Id);
        return MapToDTO(updated!);
    }

    private async Task SyncCourseTeachingStaffAsync(Guid courseId, Guid primaryDoctorId, IReadOnlyCollection<Guid> staffUserIds)
    {
        var distinctIds = staffUserIds
            .Where(id => id != Guid.Empty && id != primaryDoctorId)
            .Distinct()
            .ToList();

        var validStaffIds = await _db.Users
            .Where(u => distinctIds.Contains(u.Id) &&
                        u.IsActive &&
                        (u.Role == Core.Enums.UserRole.TeachingAssistant || u.Role == Core.Enums.UserRole.Doctor))
            .Select(u => u.Id)
            .ToListAsync();

        if (validStaffIds.Count != distinctIds.Count)
            throw new AppException("VALIDATION_ERROR", "One or more selected teaching assistants are invalid or inactive.");

        var current = await _db.CourseStaff.Where(cs => cs.CourseId == courseId).ToListAsync();
        _db.CourseStaff.RemoveRange(current);

        foreach (var staffId in validStaffIds)
        {
            _db.CourseStaff.Add(new CourseStaff
            {
                Id = Guid.NewGuid(),
                CourseId = courseId,
                UserId = staffId,
                AssignedAt = DateTime.UtcNow
            });
        }

        await _db.SaveChangesAsync();
    }

    public async Task SoftDeleteAsync(Guid courseId)
    {
        await _courseRepo.SoftDeleteAsync(courseId);
        await _audit.LogAsync(null, Core.Enums.AuditAction.CourseDeleted, courseId.ToString()); // Admin action
    }

    // ─── Enrollments ───────────────────────────────────────────────────────────

    public async Task EnrollStudentAsync(Guid courseId, Guid studentId)
    {
        var course = await _courseRepo.GetByIdAsync(courseId)
            ?? throw new AppException("NOT_FOUND", "Course not found.");

        var exists = await _enrollmentRepo.ExistsAsync(studentId, courseId);
        if (exists)
            throw new AppException("DUPLICATE_ENROLLMENT", "Student is already enrolled in this course.");

        var enrollment = new Enrollment
        {
            CourseId = courseId,
            StudentId = studentId,
            EnrolledAt = DateTime.UtcNow
        };

        await _enrollmentRepo.CreateAsync(enrollment);
        await _announcementCache.InvalidateStudentCohortAsync(studentId);
        await _audit.LogAsync(studentId, Core.Enums.AuditAction.StudentEnrolled, courseId.ToString());
    }

    public async Task UnenrollStudentAsync(Guid courseId, Guid studentId)
    {
        await _enrollmentRepo.DeleteAsync(studentId, courseId);
        await _announcementCache.InvalidateStudentCohortAsync(studentId);
        await _audit.LogAsync(studentId, Core.Enums.AuditAction.StudentUnenrolled, courseId.ToString());
    }

    public async Task<IReadOnlyCollection<UserProfileDTO>> GetEnrolledStudentsAsync(Guid courseId, Guid doctorId, string role)
    {
        var course = await _courseRepo.GetByIdAsync(courseId)
            ?? throw new AppException("NOT_FOUND", "Course not found.");

        if (role != "Admin" && course.DoctorId != doctorId && !course.StaffMembers.Any(sm => sm.UserId == doctorId))
            throw new AppException("FORBIDDEN", "Only the assigned teaching staff or an admin can view student lists.");

        var students = await _enrollmentRepo.GetStudentsByCourseIdAsync(courseId);
        
        return students.Select(u => new UserProfileDTO(
            u.Id, u.Email, u.FullName, u.Role.ToString(), u.AvatarUrl, u.IsActive, u.CreatedAt, u.UpdatedAt,
            u.StudentProfile?.StudentId, u.StudentProfile?.Department, u.StudentProfile?.Year, null,
            u.StudentProfile?.FacultyName, u.StudentProfile?.SectionGroup
        )).ToList();
    }

    // ─── Schedules ─────────────────────────────────────────────────────────────

    public async Task<ScheduleSlotDTO> AddScheduleSlotAsync(Guid courseId, Guid userId, string userRole, CreateScheduleRequest request)
    {
        if (request.StartTime >= request.EndTime)
            throw new AppException("VALIDATION_ERROR", "Start time must be before end time.");

        var course = await _courseRepo.GetByIdAsync(courseId)
            ?? throw new AppException("NOT_FOUND", "Course not found.");

        if (userRole != "Admin" && course.DoctorId != userId && !course.StaffMembers.Any(sm => sm.UserId == userId))
            throw new AppException("FORBIDDEN", "Only the assigned teaching staff or an admin can modify schedules.");

        var duplicateSlot = course.Schedules.FirstOrDefault(s => 
            s.DayOfWeek == request.DayOfWeek && 
            s.StartTime == request.StartTime);

        if (duplicateSlot is not null)
            throw new AppException("DUPLICATE_SCHEDULE_SLOT", "A schedule slot already exists for this day and time.");

        var slot = new CourseSchedule
        {
            Id = Guid.NewGuid(),
            CourseId = courseId,
            DayOfWeek = request.DayOfWeek,
            StartTime = request.StartTime,
            EndTime = request.EndTime,
            Room = request.Room
        };

        _db.CourseSchedules.Add(slot);
        await _db.SaveChangesAsync(); // direct save to avoid fetching entity again

        return new ScheduleSlotDTO(slot.Id, slot.DayOfWeek, slot.StartTime, slot.EndTime, slot.Room);
    }

    public async Task RemoveScheduleSlotAsync(Guid courseId, Guid slotId, Guid userId, string userRole)
    {
        var course = await _courseRepo.GetByIdAsync(courseId)
            ?? throw new AppException("NOT_FOUND", "Course not found.");

        if (userRole != "Admin" && course.DoctorId != userId && !course.StaffMembers.Any(sm => sm.UserId == userId))
            throw new AppException("FORBIDDEN", "Only the assigned teaching staff or an admin can modify schedules.");

        var slot = await _db.CourseSchedules.FirstOrDefaultAsync(s => s.Id == slotId && s.CourseId == courseId);
        if (slot is not null)
        {
            _db.CourseSchedules.Remove(slot);
            await _db.SaveChangesAsync();
        }
    }

    // ─── Mappers ───────────────────────────────────────────────────────────────

    private static CourseDTO MapToDTO(Course course)
    {
        var docName = course.Doctor?.FullName ?? "Unknown";
        var docTitle = course.Doctor?.DoctorProfile?.Title;

        var schedules = course.Schedules?
            .Select(s => new ScheduleSlotDTO(s.Id, s.DayOfWeek, s.StartTime, s.EndTime, s.Room))
            .ToList() ?? new List<ScheduleSlotDTO>();

        var staff = course.StaffMembers?
            .Where(sm => sm.User != null && sm.User.IsActive)
            .Select(sm => new CourseStaffDTO(
                sm.UserId,
                sm.User.FullName,
                sm.User.Email,
                sm.User.Role.ToString(),
                sm.User.DoctorProfile?.Title))
            .ToList() ?? new List<CourseStaffDTO>();

        return new CourseDTO(
            Id: course.Id,
            Code: course.Code,
            Name: course.Name,
            Description: course.Description,
            CreditHours: course.CreditHours,
            IsActive: course.IsActive,
            CreatedAt: course.CreatedAt,
            Doctor: new CourseDoctorDTO(course.DoctorId, docName, docTitle),
            Schedules: schedules,
            StaffMembers: staff
        );
    }
}
