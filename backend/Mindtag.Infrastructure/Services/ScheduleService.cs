using Microsoft.EntityFrameworkCore;
using Mindtag.Core.DTOs.Schedule;
using Mindtag.Core.Entities;
using Mindtag.Core.Enums;
using Mindtag.Core.Exceptions;
using Mindtag.Core.Interfaces;
using Mindtag.Infrastructure.Data;
using DayOfWeek = Mindtag.Core.Enums.DayOfWeek;

namespace Mindtag.Infrastructure.Services;

public sealed class ScheduleService : IScheduleService
{
    private readonly IScheduleRepository _scheduleRepo;
    private readonly ISessionRepository _sessionRepo;
    private readonly AppDbContext _db;

    public ScheduleService(IScheduleRepository scheduleRepo, ISessionRepository sessionRepo, AppDbContext db)
    {
        _scheduleRepo = scheduleRepo;
        _sessionRepo = sessionRepo;
        _db = db;
    }

    public async Task<Dictionary<string, List<ScheduleSlotDTO>>> GetWeeklyAsync(Guid studentId)
    {
        var slots = await _scheduleRepo.GetByStudentIdAsync(studentId);
        var grouped = new Dictionary<string, List<ScheduleSlotDTO>>();

        foreach (DayOfWeek day in Enum.GetValues<DayOfWeek>())
        {
            grouped[day.ToString()] = slots
                .Where(s => s.DayOfWeek == day)
                .Select(MapToDto)
                .ToList();
        }

        return grouped;
    }

    public async Task<List<ScheduleSlotDTO>> GetTodayAsync(Guid studentId)
    {
        var today = GetCurrentDayOfWeek();
        var slots = await _scheduleRepo.GetByStudentAndDayAsync(studentId, today);
        return slots.Select(MapToDto).ToList();
    }

    public async Task<NextLectureDTO?> GetNextLectureAsync(Guid studentId)
    {
        var localNow = GetCairoLocalTime();
        var today = MapDay(localNow.DayOfWeek);
        var now = localNow.TimeOfDay;

        var todaySlots = await _scheduleRepo.GetByStudentAndDayAsync(studentId, today);
        var nextSlot = todaySlots.FirstOrDefault(s => s.StartTime > now);
        
        if (nextSlot is null) return null;

        var minutesUntil = (int)(nextSlot.StartTime - now).TotalMinutes;
        if (minutesUntil < 0) minutesUntil = 0;

        // Check if there's an active session for this course
        bool hasActiveSession = false;
        if (nextSlot.CourseId.HasValue)
        {
            var activeSession = await _sessionRepo.GetActiveSessionByCourseAsync(nextSlot.CourseId.Value);
            hasActiveSession = activeSession is not null;
        }

        return new NextLectureDTO(
            nextSlot.CourseId,
            nextSlot.SubjectName,
            nextSlot.StartTime.ToString(@"hh\:mm"),
            nextSlot.EndTime.ToString(@"hh\:mm"),
            nextSlot.Location,
            nextSlot.InstructorName,
            minutesUntil,
            hasActiveSession);
    }

    public async Task<ScheduleSlotDTO> CreateSlotAsync(Guid studentId, CreateSlotRequest request)
    {
        var sessionKind = request.SessionKind?.Trim();
        if (sessionKind is not ("Lecture" or "Section"))
            throw new AppException("VALIDATION_ERROR", "Select either a lecture or a section.");

        var courseSchedule = await ResolveAuthorizedCourseScheduleAsync(
            studentId,
            request.CourseScheduleId,
            request.CourseId,
            request.DayOfWeek,
            request.StartTime,
            request.EndTime);

        var alreadyAdded = await _db.StudentScheduleSlots.AnyAsync(s =>
            s.StudentId == studentId &&
            s.CourseId == courseSchedule.CourseId &&
            s.DayOfWeek == courseSchedule.DayOfWeek &&
            s.StartTime == courseSchedule.StartTime);

        if (alreadyAdded)
            throw new AppException("DUPLICATE_SCHEDULE_SLOT", "You have already added this time slot to your schedule.");

        if (await _db.StudentScheduleSlots.AnyAsync(s =>
            s.StudentId == studentId && s.CourseId == courseSchedule.CourseId && s.SessionKind == sessionKind))
            throw new AppException("DUPLICATE_SCHEDULE_SLOT", $"You have already selected a weekly {sessionKind.ToLowerInvariant()} time for this course.");

        if (await _scheduleRepo.HasOverlapAsync(studentId, courseSchedule.DayOfWeek, courseSchedule.StartTime, courseSchedule.EndTime))
            throw new AppException("DUPLICATE_SCHEDULE_SLOT", "This time slot overlaps with an existing lecture in your schedule.");

        var slot = new StudentScheduleSlot
        {
            Id = Guid.NewGuid(),
            StudentId = studentId,
            SubjectName = courseSchedule.Course.Name,
            DayOfWeek = courseSchedule.DayOfWeek,
            StartTime = courseSchedule.StartTime,
            EndTime = courseSchedule.EndTime,
            Location = courseSchedule.Room,
            InstructorName = FormatInstructorName(courseSchedule.Course),
            CourseId = courseSchedule.CourseId,
            SessionKind = sessionKind,
            CreatedAt = DateTime.UtcNow
        };

        await _scheduleRepo.CreateAsync(slot);
        return MapToDto(slot);
    }

    public async Task<ScheduleSlotDTO> UpdateSlotAsync(Guid studentId, Guid slotId, UpdateSlotRequest request)
    {
        var slot = await _scheduleRepo.GetByIdAsync(slotId)
            ?? throw new AppException("NOT_FOUND", "Schedule slot not found.");

        if (slot.StudentId != studentId)
            throw new AppException("FORBIDDEN", "You do not own this schedule slot.");

        if (!request.CourseScheduleId.HasValue)
            throw new AppException("VALIDATION_ERROR", "Schedule slots can only be changed to another slot offered by the course instructor.");

        var courseSchedule = await ResolveAuthorizedCourseScheduleAsync(
            studentId,
            request.CourseScheduleId,
            courseId: null,
            dayOfWeek: null,
            startTime: null,
            endTime: null);

        if (await _scheduleRepo.HasOverlapAsync(studentId, courseSchedule.DayOfWeek, courseSchedule.StartTime, courseSchedule.EndTime, slotId))
            throw new AppException("DUPLICATE_SCHEDULE_SLOT", "This time slot overlaps with an existing lecture in your schedule.");

        slot.CourseId = courseSchedule.CourseId;
        slot.SubjectName = courseSchedule.Course.Name;
        slot.DayOfWeek = courseSchedule.DayOfWeek;
        slot.StartTime = courseSchedule.StartTime;
        slot.EndTime = courseSchedule.EndTime;
        slot.Location = courseSchedule.Room;
        slot.InstructorName = FormatInstructorName(courseSchedule.Course);

        await _scheduleRepo.UpdateAsync(slot);
        return MapToDto(slot);
    }

    public async Task DeleteSlotAsync(Guid studentId, Guid slotId)
    {
        var slot = await _scheduleRepo.GetByIdAsync(slotId)
            ?? throw new AppException("NOT_FOUND", "Schedule slot not found.");

        if (slot.StudentId != studentId)
            throw new AppException("FORBIDDEN", "You do not own this schedule slot.");

        await _scheduleRepo.DeleteAsync(slotId);
    }

    // ─── Helpers ──────────────────────────────────────────────────────────────

    private async Task<CourseSchedule> ResolveAuthorizedCourseScheduleAsync(
        Guid studentId,
        Guid? courseScheduleId,
        Guid? courseId,
        DayOfWeek? dayOfWeek,
        string? startTime,
        string? endTime)
    {
        CourseSchedule? courseSchedule = null;

        if (courseScheduleId.HasValue)
        {
            courseSchedule = await _db.CourseSchedules
                .Include(cs => cs.Course)
                    .ThenInclude(c => c.Doctor)
                        .ThenInclude(d => d.DoctorProfile)
                .AsNoTracking()
                .FirstOrDefaultAsync(cs => cs.Id == courseScheduleId.Value);
        }
        else if (
            courseId.HasValue &&
            dayOfWeek.HasValue &&
            TimeSpan.TryParse(startTime, out var parsedStart) &&
            TimeSpan.TryParse(endTime, out var parsedEnd))
        {
            courseSchedule = await _db.CourseSchedules
                .Include(cs => cs.Course)
                    .ThenInclude(c => c.Doctor)
                        .ThenInclude(d => d.DoctorProfile)
                .AsNoTracking()
                .FirstOrDefaultAsync(cs =>
                    cs.CourseId == courseId.Value &&
                    cs.DayOfWeek == dayOfWeek.Value &&
                    cs.StartTime == parsedStart &&
                    cs.EndTime == parsedEnd);
        }
        else
        {
            throw new AppException(
                "VALIDATION_ERROR",
                "Please select an available time slot provided by the course instructor.");
        }

        if (courseSchedule is null || !courseSchedule.Course.IsActive)
            throw new AppException("INVALID_SCHEDULE_SLOT", "This time slot is not available for the course.");

        var isEnrolled = await _db.Enrollments.AnyAsync(e =>
            e.StudentId == studentId && e.CourseId == courseSchedule.CourseId);

        if (!isEnrolled)
            throw new AppException("FORBIDDEN", "You must be enrolled in this course to add one of its lecture times.");

        return courseSchedule;
    }

    private static string? FormatInstructorName(Course course)
    {
        if (course.Doctor is null) return null;
        var title = course.Doctor.DoctorProfile?.Title;
        return string.IsNullOrWhiteSpace(title)
            ? course.Doctor.FullName
            : $"{title} {course.Doctor.FullName}";
    }

    private static ScheduleSlotDTO MapToDto(StudentScheduleSlot s) => new(
        s.Id, s.SubjectName, s.DayOfWeek,
        s.StartTime.ToString(@"hh\:mm"),
        s.EndTime.ToString(@"hh\:mm"),
        s.Location, s.InstructorName, s.CourseId, s.SessionKind);

    private static DateTime GetCairoLocalTime()
    {
        try
        {
            var tz = TimeZoneInfo.FindSystemTimeZoneById("Egypt Standard Time");
            return TimeZoneInfo.ConvertTimeFromUtc(DateTime.UtcNow, tz);
        }
        catch
        {
            return DateTime.UtcNow.AddHours(2);
        }
    }

    private static DayOfWeek GetCurrentDayOfWeek() => MapDay(GetCairoLocalTime().DayOfWeek);

    private static DayOfWeek MapDay(System.DayOfWeek d) => d switch
    {
        System.DayOfWeek.Monday => DayOfWeek.Monday,
        System.DayOfWeek.Tuesday => DayOfWeek.Tuesday,
        System.DayOfWeek.Wednesday => DayOfWeek.Wednesday,
        System.DayOfWeek.Thursday => DayOfWeek.Thursday,
        System.DayOfWeek.Friday => DayOfWeek.Friday,
        System.DayOfWeek.Saturday => DayOfWeek.Saturday,
        System.DayOfWeek.Sunday => DayOfWeek.Sunday,
        _ => DayOfWeek.Monday
    };
}
