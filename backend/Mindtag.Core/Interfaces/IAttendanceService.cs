using Mindtag.Core.DTOs.Attendance;

namespace Mindtag.Core.Interfaces;

/// <summary>
/// Domain logic for student attendance scanning, overrides, and summaries.
/// </summary>
public interface IAttendanceService
{
    Task<AttendanceRecordDTO> ScanAttendanceAsync(Guid studentId, ScanAttendanceRequest request);
    Task<IReadOnlyCollection<AttendanceSummaryItemDTO>> GetSummaryAsync(Guid studentId);
    
    // Doctor & Admin viewing
    Task<CourseArchiveDTO> GetCourseArchiveAsync(Guid courseId, Guid userId, string role);

    // Admin, Doctor, and TA (own section sessions) manual attendance toggle
    Task AdminToggleAttendanceAsync(Guid actorId, AdminToggleAttendanceRequest request, string actorRole = "Admin");

    // Doctor / TA / Admin actions
    Task OverrideAttendanceAsync(Guid actorId, Guid recordId, OverrideAttendanceRequest request, string actorRole = "Doctor");
    Task ManualAddAttendanceAsync(Guid actorId, Guid sessionId, ManualAttendanceRequest request, string actorRole = "Doctor");
}
