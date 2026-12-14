using System.Collections.Concurrent;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Mindtag.Core.Interfaces;
using Mindtag.Infrastructure.Data;

namespace Mindtag.Infrastructure.Services;

/// <summary>
/// High-scale multi-layer cache for announcements feeds, student cohort signatures,
/// and per-student bookmarks with O(1) versioned invalidation and singleflight stampede locks.
/// </summary>
public sealed class AnnouncementCacheService
{
    private const string FeedVersionKey = "announcements:feed:version";
    private static readonly ConcurrentDictionary<string, SemaphoreSlim> Locks = new();
    private static readonly ConcurrentQueue<string> LockOrder = new();
    private static readonly JsonSerializerOptions JsonOptions = new(JsonSerializerDefaults.Web);

    private readonly IRedisService _redis;
    private readonly AppDbContext _db;

    public AnnouncementCacheService(IRedisService redis, AppDbContext db)
    {
        _redis = redis;
        _db = db;
    }

    public async Task<long> GetFeedVersionAsync()
    {
        var raw = await _redis.GetAsync(FeedVersionKey);
        if (long.TryParse(raw, out var ver) && ver > 0)
            return ver;

        await _redis.SetAsync(FeedVersionKey, "1");
        return 1;
    }

    public async Task<long> BumpFeedVersionAsync()
    {
        return await _redis.IncrementAsync(FeedVersionKey);
    }

    public async Task<T> GetOrBuildAsync<T>(string key, TimeSpan ttl, Func<Task<T>> factory)
    {
        var cachedJson = await _redis.GetAsync(key);
        if (!string.IsNullOrEmpty(cachedJson))
        {
            var deserialized = JsonSerializer.Deserialize<T>(cachedJson, JsonOptions);
            if (deserialized is not null)
                return deserialized;
        }

        // In-process singleflight stampede protection: only 1 caller executes the DB query per key.
        var gate = Locks.GetOrAdd(key, _ =>
        {
            LockOrder.Enqueue(key);
            return new SemaphoreSlim(1, 1);
        });
        await gate.WaitAsync();
        try
        {
            cachedJson = await _redis.GetAsync(key);
            if (!string.IsNullOrEmpty(cachedJson))
            {
                var deserialized = JsonSerializer.Deserialize<T>(cachedJson, JsonOptions);
                if (deserialized is not null)
                    return deserialized;
            }

            var value = await factory();
            var serialized = JsonSerializer.Serialize(value, JsonOptions);
            await _redis.SetAsync(key, serialized, ttl);
            return value;
        }
        finally
        {
            gate.Release();
            while (Locks.Count > 4096 && LockOrder.TryDequeue(out var staleKey))
            {
                if (Locks.TryGetValue(staleKey, out var staleGate) && staleGate.CurrentCount == 1 &&
                    Locks.TryRemove(staleKey, out var removedGate))
                    removedGate.Dispose();
            }
        }
    }

    /// <summary>
    /// Computes & caches a student's isolated visibility context (enrolled courses + dept + year + SHA256 cohort hash)
    /// so classmates sharing the exact same enrollments & cohort safely reuse shared cached feeds.
    /// </summary>
    public async Task<StudentCohortContext> GetStudentCohortContextAsync(Guid studentId)
    {
        var cacheKey = $"announcements:cohort:{studentId}";
        return await GetOrBuildAsync(cacheKey, TimeSpan.FromMinutes(10), async () =>
        {
            var enrolledIds = await _db.Enrollments
                .Where(e => e.StudentId == studentId)
                .OrderBy(e => e.CourseId)
                .Select(e => e.CourseId)
                .ToListAsync();

            var profile = await _db.StudentProfiles
                .AsNoTracking()
                .Where(sp => sp.UserId == studentId)
                .Select(sp => new { sp.FacultyName, sp.Department, sp.Year, sp.SectionGroup })
                .FirstOrDefaultAsync();

            var faculty = profile?.FacultyName?.Trim();
            var dept = profile?.Department?.Trim();
            var year = profile?.Year;
            var group = profile?.SectionGroup?.Trim();

            var signatureInput = string.Join(",", enrolledIds) +
                                 $"|{faculty?.ToLowerInvariant() ?? ""}|{dept?.ToLowerInvariant() ?? ""}|{year?.ToString() ?? ""}|{group?.ToLowerInvariant() ?? ""}";
            var hash = Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(signatureInput)))[..16].ToLowerInvariant();

            return new StudentCohortContext(enrolledIds, faculty, dept, year, group, hash);
        });
    }

    public async Task InvalidateStudentCohortAsync(Guid studentId)
    {
        await _redis.DeleteAsync($"announcements:cohort:{studentId}");
    }

    public async Task<List<Guid>> GetOrBuildBookmarkIdsAsync(Guid studentId, Func<Task<List<Guid>>> factory)
    {
        return await GetOrBuildAsync($"announcements:bookmarks:{studentId}", TimeSpan.FromMinutes(15), factory);
    }

    public async Task InvalidateBookmarkIdsAsync(Guid studentId)
    {
        await _redis.DeleteAsync($"announcements:bookmarks:{studentId}");
    }
}

public sealed record StudentCohortContext(
    List<Guid> EnrolledCourseIds,
    string? FacultyName,
    string? Department,
    int? Year,
    string? SectionGroup,
    string CohortHash);
