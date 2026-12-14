namespace Mindtag.Core.DTOs.Session;

/// <summary>Minimal data needed to rotate a session QR without materializing attendance/course graphs.</summary>
public sealed record ActiveSessionQrInfo(Guid SessionId, string CourseCode, string DoctorName, string? Room);
