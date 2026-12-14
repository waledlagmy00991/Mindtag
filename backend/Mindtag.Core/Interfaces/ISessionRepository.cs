using Mindtag.Core.Entities;
using Mindtag.Core.DTOs.Session;

namespace Mindtag.Core.Interfaces;

/// <summary>
/// Data access for lecture Sessions.
/// </summary>
public interface ISessionRepository
{
    Task<Session?> GetByIdAsync(Guid id);
    
    /// <summary>Fetch a bounded page of active sessions for QR rotation.</summary>
    Task<IReadOnlyCollection<ActiveSessionQrInfo>> GetActiveSessionsForQrRotationAsync(int skip, int take, CancellationToken cancellationToken = default);
    
    /// <summary>Find if a course currently has an active session (prevents duplicates).</summary>
    Task<Session?> GetActiveSessionByCourseAsync(Guid courseId);

    /// <summary>Find if a specific host (Doctor or TA) already has an active session for this course.</summary>
    Task<Session?> GetActiveSessionByCourseAndDoctorAsync(Guid courseId, Guid doctorId);
    
    Task<Session> CreateAsync(Session session);
    
    /// <summary>Optimized token update for background rotation jobs.</summary>
    Task UpdateQrTokenAsync(Guid sessionId, string newToken, DateTime expiresAt, CancellationToken cancellationToken = default);
    
    Task IncrementPresentCountAsync(Guid sessionId);

    /// <summary>Persist auto-calibrated hall GPS coordinates when the host opened from a device without GPS.</summary>
    Task UpdateLocationAsync(Guid sessionId, double latitude, double longitude);
    
    Task EndSessionAsync(Guid sessionId);
    
    Task<(IReadOnlyCollection<Session> items, int total)> GetByCourseAsync(Guid courseId, int page, int limit);
}
