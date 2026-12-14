using Microsoft.EntityFrameworkCore;
using Mindtag.Core.Entities;
using Mindtag.Core.Enums;
using Mindtag.Core.DTOs.Session;
using Mindtag.Core.Interfaces;
using Mindtag.Infrastructure.Data;

namespace Mindtag.Infrastructure.Repositories;

public sealed class SessionRepository : ISessionRepository
{
    private readonly AppDbContext _db;

    public SessionRepository(AppDbContext db)
    {
        _db = db;
    }

    public async Task<Session?> GetByIdAsync(Guid id)
    {
        return await _db.Sessions
            .Include(s => s.Doctor)
            .Include(s => s.Course)
                .ThenInclude(c => c.Doctor)
            .Include(s => s.Course)
                .ThenInclude(c => c.Schedules)
            .Include(s => s.Course)
                .ThenInclude(c => c.StaffMembers)
            .FirstOrDefaultAsync(s => s.Id == id);
    }

    public async Task<IReadOnlyCollection<ActiveSessionQrInfo>> GetActiveSessionsForQrRotationAsync(int skip, int take, CancellationToken cancellationToken = default)
    {
        return await _db.Sessions
            .AsNoTracking()
            .Where(s => s.Status == SessionStatus.Active)
            .OrderBy(s => s.Id)
            .Skip(Math.Max(skip, 0))
            .Take(Math.Clamp(take, 1, 500))
            .Select(s => new ActiveSessionQrInfo(
                s.Id,
                s.Course.Code,
                s.Doctor != null ? s.Doctor.FullName : s.Course.Doctor.FullName,
                s.Course.Schedules.OrderBy(schedule => schedule.Id).Select(schedule => schedule.Room).FirstOrDefault()))
            .ToListAsync(cancellationToken);
    }

    public async Task<Session?> GetActiveSessionByCourseAsync(Guid courseId)
    {
        return await _db.Sessions
            .FirstOrDefaultAsync(s => s.CourseId == courseId && s.Status == SessionStatus.Active);
    }

    public async Task<Session?> GetActiveSessionByCourseAndDoctorAsync(Guid courseId, Guid doctorId)
    {
        return await _db.Sessions
            .FirstOrDefaultAsync(s => s.CourseId == courseId && s.DoctorId == doctorId && s.Status == SessionStatus.Active);
    }

    public async Task<Session> CreateAsync(Session session)
    {
        _db.Sessions.Add(session);
        await _db.SaveChangesAsync();
        return session;
    }

    public async Task UpdateQrTokenAsync(Guid sessionId, string newToken, DateTime expiresAt, CancellationToken cancellationToken = default)
    {
        await _db.Sessions
            .Where(session => session.Id == sessionId && session.Status == SessionStatus.Active)
            .ExecuteUpdateAsync(update => update
                .SetProperty(session => session.CurrentQrToken, newToken)
                .SetProperty(session => session.QrExpiresAt, expiresAt), cancellationToken);
    }

    public async Task IncrementPresentCountAsync(Guid sessionId)
    {
        var session = await _db.Sessions.FindAsync(sessionId);
        if (session is not null)
        {
            session.TotalPresent += 1;
            await _db.SaveChangesAsync();
        }
    }

    public async Task UpdateLocationAsync(Guid sessionId, double latitude, double longitude)
    {
        var session = await _db.Sessions.FindAsync(sessionId);
        if (session is not null)
        {
            session.LocationLat = latitude;
            session.LocationLng = longitude;
            await _db.SaveChangesAsync();
        }
    }

    public async Task EndSessionAsync(Guid sessionId)
    {
        var session = await _db.Sessions.FindAsync(sessionId);
        if (session is not null)
        {
            session.Status = SessionStatus.Ended;
            session.EndedAt = DateTime.UtcNow;
            await _db.SaveChangesAsync();
        }
    }

    public async Task<(IReadOnlyCollection<Session>, int)> GetByCourseAsync(Guid courseId, int page, int limit)
    {
        var query = _db.Sessions.Where(s => s.CourseId == courseId);
        
        var total = await query.CountAsync();
        
        var items = await query
            .OrderByDescending(s => s.StartedAt)
            .Skip((page - 1) * limit)
            .Take(limit)
            .AsNoTracking()
            .ToListAsync();

        return (items, total);
    }
}
