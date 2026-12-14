using DayOfWeek = Mindtag.Core.Enums.DayOfWeek;

namespace Mindtag.Core.DTOs.Schedule;

public sealed record ScheduleSlotDTO(
    Guid Id,
    string SubjectName,
    DayOfWeek DayOfWeek,
    string StartTime,
    string EndTime,
    string? Location,
    string? InstructorName,
    Guid? CourseId,
    string SessionKind = "Lecture");

public sealed record NextLectureDTO(
    Guid? CourseId,
    string SubjectName,
    string StartTime,
    string EndTime,
    string? Room,
    string? InstructorName,
    int MinutesUntilStart,
    bool HasActiveSession);

public sealed record CreateSlotRequest(
    Guid? CourseScheduleId = null,
    Guid? CourseId = null,
    string? SubjectName = null,
    DayOfWeek? DayOfWeek = null,
    string? StartTime = null,
    string? EndTime = null,
    string? Location = null,
    string? InstructorName = null,
    string? SessionKind = null);

public sealed record UpdateSlotRequest(
    Guid? CourseScheduleId = null);
