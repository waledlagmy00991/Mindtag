using Hangfire;
using Microsoft.EntityFrameworkCore;
using Mindtag.Core.DTOs.Announcement;
using Mindtag.Core.Entities;
using Mindtag.Core.Enums;
using Mindtag.Core.Exceptions;
using Mindtag.Core.Interfaces;
using Mindtag.Infrastructure.Data;
using Mindtag.Infrastructure.Jobs;

namespace Mindtag.Infrastructure.Services;

public sealed class AnnouncementService : IAnnouncementService
{
    private const int MaxTitleLength = 250;
    private const int MaxBodyLength = 8000;
    private const int MaxMediaCount = 10;
    private const int MaxLinkCount = 10;

    private readonly IAnnouncementRepository _announcementRepo;
    private readonly IUserRepository _userRepo;
    private readonly IAuditLogService _audit;
    private readonly AppDbContext _db;
    private readonly AnnouncementCacheService _cache;

    public AnnouncementService(
        IAnnouncementRepository announcementRepo,
        IUserRepository userRepo,
        IAuditLogService audit,
        AppDbContext db,
        AnnouncementCacheService cache)
    {
        _announcementRepo = announcementRepo;
        _userRepo = userRepo;
        _audit = audit;
        _db = db;
        _cache = cache;
    }

    public async Task<AnnouncementDTO> CreateAndNotifyAsync(Guid authorId, CreateAnnouncementRequest request)
    {
        var author = await _db.Users
            .Include(u => u.DoctorProfile)
            .FirstOrDefaultAsync(u => u.Id == authorId)
            ?? throw new AppException("NOT_FOUND", "Author not found.");

        if (author.Role is not (UserRole.Admin or UserRole.Doctor or UserRole.TeachingAssistant))
            throw new AppException("FORBIDDEN", "Only university staff or admins can publish posts.");

        var title = (request.Title ?? string.Empty).Trim();
        var body = (request.Body ?? string.Empty).Trim();
        if (string.IsNullOrWhiteSpace(title) || title.Length > MaxTitleLength)
            throw new AppException("VALIDATION_ERROR", $"Title is required and must be <= {MaxTitleLength} characters.");
        if (string.IsNullOrWhiteSpace(body) || body.Length > MaxBodyLength)
            throw new AppException("VALIDATION_ERROR", $"Post body is required and must be <= {MaxBodyLength} characters.");
        if (request.TargetYear is < 0 or > 20)
            throw new AppException("VALIDATION_ERROR", "Target year must be between 1 and 20.");

        if (!Enum.TryParse<AnnouncementCategory>(request.Category ?? "General", true, out var category) || !Enum.IsDefined(category))
            throw new AppException("VALIDATION_ERROR", "Invalid announcement category.");

        var resolvedCourseIds = await ResolveAndAuthorizeTargetCoursesAsync(
            authorId, author.Role, request.IsGlobal, request.CourseId, request.TargetCourseIds);

        var validatedLinks = ValidateLinks(request.Links);
        var validatedMedia = ValidateMedia(request.MediaItems);

        var now = DateTime.UtcNow;
        var primaryCourseId = resolvedCourseIds.Count == 1 ? resolvedCourseIds[0] : request.CourseId;
        if (request.IsGlobal) primaryCourseId = null;

        var announcement = new Announcement
        {
            Id = Guid.NewGuid(),
            CourseId = primaryCourseId,
            AuthorId = authorId,
            IsGlobal = request.IsGlobal,
            Category = category,
            ShowAuthorInfo = request.ShowAuthorInfo,
            AuthorRoleLabel = BuildAuthorRoleLabel(author),
            TargetFaculty = string.IsNullOrWhiteSpace(request.TargetFaculty) ? null : request.TargetFaculty.Trim(),
            TargetDepartment = string.IsNullOrWhiteSpace(request.TargetDepartment) ? null : request.TargetDepartment.Trim(),
            TargetYear = request.TargetYear is >= 1 and <= 20 ? request.TargetYear : null,
            TargetGroupLabel = string.IsNullOrWhiteSpace(request.TargetGroupLabel) ? null : request.TargetGroupLabel.Trim(),
            IsPinned = request.IsPinned,
            SortOrder = request.SortOrder,
            IsPublished = request.IsPublished,
            Title = title,
            Body = body,
            CreatedAt = now,
            UpdatedAt = now,
            TargetCourses = resolvedCourseIds.Select(cid => new AnnouncementTargetCourse
            {
                Id = Guid.NewGuid(),
                CourseId = cid
            }).ToList(),
            MediaItems = validatedMedia.Select((m, idx) => new AnnouncementMedia
            {
                Id = Guid.NewGuid(),
                OrderIndex = idx,
                Url = m.Url,
                FileName = m.FileName ?? Path.GetFileName(m.Url),
                ContentType = m.ContentType ?? "image/jpeg",
                FileSizeBytes = m.FileSizeBytes,
                Width = m.Width,
                Height = m.Height
            }).ToList(),
            Links = validatedLinks.Select((l, idx) => new AnnouncementLink
            {
                Id = Guid.NewGuid(),
                OrderIndex = idx,
                Label = l.Label,
                Url = l.Url
            }).ToList()
        };

        await _announcementRepo.CreateAsync(announcement);
        await _cache.BumpFeedVersionAsync();
        await _audit.LogAsync(authorId, AuditAction.AnnouncementCreated, announcement.Id.ToString());

        if (request.SendPushNotification && request.IsPublished)
        {
            BackgroundJob.Enqueue<AnnouncementNotificationJob>(job => job.ExecuteAsync(announcement.Id));
        }

        var full = await _announcementRepo.GetByIdWithDetailsAsync(announcement.Id) ?? announcement;
        return MapToDto(full, hidePrivateAuthorWhenAnonymous: false);
    }

    public async Task<(IReadOnlyCollection<AnnouncementDTO> items, int total)> GetAsync(Guid? courseId, int page, int limit)
    {
        page = Math.Clamp(page, 1, 10_000);
        limit = Math.Clamp(limit, 1, 50);

        var (items, total) = await _announcementRepo.GetAsync(courseId, page, limit);
        var dtos = items.Select(a => MapToDto(a, hidePrivateAuthorWhenAnonymous: true)).ToList();
        return (dtos, total);
    }

    public async Task<(CursorFeedResponseDTO<AnnouncementDTO>? feed, string etag, bool notModified)> GetFeedForUserAsync(
        Guid userId,
        UserRole role,
        string? category,
        Guid? courseId,
        string? cursor,
        int limit,
        string? ifNoneMatch)
    {
        limit = Math.Clamp(limit, 1, 40);

        AnnouncementCategory? parsedCategory = null;
        if (!string.IsNullOrWhiteSpace(category) && !string.Equals(category, "All", StringComparison.OrdinalIgnoreCase))
        {
            if (!Enum.TryParse<AnnouncementCategory>(category, true, out var cat))
                throw new AppException("VALIDATION_ERROR", "Invalid category filter.");
            parsedCategory = cat;
        }

        var feedVersion = await _cache.GetFeedVersionAsync();

        if (role == UserRole.Student)
        {
            var cohort = await _cache.GetStudentCohortContextAsync(userId);
            if (courseId.HasValue && !cohort.EnrolledCourseIds.Contains(courseId.Value))
                throw new AppException("FORBIDDEN", "You are not enrolled in the requested course.");

            var catTag = parsedCategory?.ToString() ?? "all";
            var courseTag = courseId?.ToString("N") ?? "all";
            var cursorTag = string.IsNullOrEmpty(cursor) ? "head" : cursor;
            var etag = $"W/\"v{feedVersion}-{cohort.CohortHash}-{catTag}-{courseTag}-{cursorTag}-{limit}\"";

            if (IsEtagMatch(ifNoneMatch, etag))
                return (null, etag, true);

            var cacheKey = $"announcements:feed:v{feedVersion}:{cohort.CohortHash}:{catTag}:{courseTag}:{cursorTag}:{limit}";
            var feed = await _cache.GetOrBuildAsync(cacheKey, TimeSpan.FromMinutes(10), async () =>
            {
                var (items, nextCursor, hasMore) = await _announcementRepo.GetStudentFeedCursorAsync(
                    cohort.EnrolledCourseIds,
                    cohort.FacultyName,
                    cohort.Department,
                    cohort.Year,
                    cohort.SectionGroup,
                    parsedCategory,
                    courseId,
                    cursor,
                    limit);

                var dtos = items.Select(a => MapToDto(a, hidePrivateAuthorWhenAnonymous: true)).ToList();
                return new CursorFeedResponseDTO<AnnouncementDTO>(dtos, nextCursor, hasMore, feedVersion);
            });

            return (feed, etag, false);
        }
        else
        {
            // Staff / Admin feed view (filtered by manageable courses unless Admin)
            var authorizedCourses = await GetAuthorizedCourseIdsAsync(userId, role);
            var staffTag = role == UserRole.Admin ? "admin" : userId.ToString("N")[..12];
            var catTag = parsedCategory?.ToString() ?? "all";
            var courseTag = courseId?.ToString("N") ?? "all";
            var cursorTag = string.IsNullOrEmpty(cursor) ? "head" : cursor;
            var etag = $"W/\"v{feedVersion}-staff-{staffTag}-{catTag}-{courseTag}-{cursorTag}-{limit}\"";

            if (IsEtagMatch(ifNoneMatch, etag))
                return (null, etag, true);

            var page = int.TryParse(cursor, out var p) && p > 0 ? p : 1;
            var (items, total) = await _announcementRepo.GetManageableAsync(
                userId, role, authorizedCourses, parsedCategory, courseId, page, limit);

            var hasMore = page * limit < total;
            var dtos = items.Select(a => MapToDto(a, hidePrivateAuthorWhenAnonymous: true)).ToList();
            var feed = new CursorFeedResponseDTO<AnnouncementDTO>(dtos, hasMore ? (page + 1).ToString() : null, hasMore, feedVersion);
            return (feed, etag, false);
        }
    }

    public async Task<(AnnouncementDTO? post, string etag, bool notModified)> GetByIdForUserAsync(
        Guid announcementId,
        Guid userId,
        UserRole role,
        string? ifNoneMatch)
    {
        var post = await _announcementRepo.GetByIdWithDetailsAsync(announcementId)
            ?? throw new AppException("NOT_FOUND", "Announcement not found.");

        await EnsureCanViewAsync(post, userId, role);

        var feedVersion = await _cache.GetFeedVersionAsync();
        var etag = $"W/\"post-{announcementId:N}-v{feedVersion}\"";
        if (IsEtagMatch(ifNoneMatch, etag))
            return (null, etag, true);

        return (MapToDto(post, hidePrivateAuthorWhenAnonymous: role == UserRole.Student), etag, false);
    }

    public async Task<(IReadOnlyCollection<AnnouncementDTO> items, int total)> GetManageableAsync(
        Guid userId,
        UserRole role,
        string? category,
        Guid? courseId,
        int page,
        int limit)
    {
        page = Math.Clamp(page, 1, 10_000);
        limit = Math.Clamp(limit, 1, 100);

        AnnouncementCategory? parsedCategory = null;
        if (!string.IsNullOrWhiteSpace(category) && !string.Equals(category, "All", StringComparison.OrdinalIgnoreCase))
        {
            if (!Enum.TryParse<AnnouncementCategory>(category, true, out var cat))
                throw new AppException("VALIDATION_ERROR", "Invalid category.");
            parsedCategory = cat;
        }

        var authorizedCourses = await GetAuthorizedCourseIdsAsync(userId, role);
        if (courseId.HasValue && role != UserRole.Admin && !authorizedCourses.Contains(courseId.Value))
            throw new AppException("FORBIDDEN", "You are not assigned to this course.");

        var (items, total) = await _announcementRepo.GetManageableAsync(
            userId, role, authorizedCourses, parsedCategory, courseId, page, limit);

        var dtos = items.Select(a => MapToDto(a, hidePrivateAuthorWhenAnonymous: false)).ToList();
        return (dtos, total);
    }

    public async Task<AnnouncementDTO> UpdateAsync(Guid announcementId, Guid actorId, UserRole actorRole, UpdateAnnouncementRequest request)
    {
        var post = await _announcementRepo.GetByIdWithDetailsAsync(announcementId)
            ?? throw new AppException("NOT_FOUND", "Announcement not found.");

        await EnsureCanManagePostAsync(post, actorId, actorRole);

        if (request.Title is not null)
        {
            var title = request.Title.Trim();
            if (string.IsNullOrWhiteSpace(title) || title.Length > MaxTitleLength)
                throw new AppException("VALIDATION_ERROR", $"Title must be 1..{MaxTitleLength} characters.");
            post.Title = title;
        }

        if (request.Body is not null)
        {
            var body = request.Body.Trim();
            if (string.IsNullOrWhiteSpace(body) || body.Length > MaxBodyLength)
                throw new AppException("VALIDATION_ERROR", $"Body must be 1..{MaxBodyLength} characters.");
            post.Body = body;
        }

        if (request.Category is not null)
        {
            if (!Enum.TryParse<AnnouncementCategory>(request.Category, true, out var category) || !Enum.IsDefined(category))
                throw new AppException("VALIDATION_ERROR", "Invalid category.");
            post.Category = category;
        }

        if (request.ShowAuthorInfo.HasValue) post.ShowAuthorInfo = request.ShowAuthorInfo.Value;
        if (request.IsPinned.HasValue) post.IsPinned = request.IsPinned.Value;
        if (request.SortOrder.HasValue) post.SortOrder = request.SortOrder.Value;
        if (request.IsPublished.HasValue) post.IsPublished = request.IsPublished.Value;
        if (request.TargetFaculty is not null) post.TargetFaculty = string.IsNullOrWhiteSpace(request.TargetFaculty) ? null : request.TargetFaculty.Trim();
        if (request.TargetDepartment is not null) post.TargetDepartment = string.IsNullOrWhiteSpace(request.TargetDepartment) ? null : request.TargetDepartment.Trim();
        if (request.TargetYear.HasValue)
        {
            if (request.TargetYear.Value is < 0 or > 20)
                throw new AppException("VALIDATION_ERROR", "Target year must be between 1 and 20.");
            post.TargetYear = request.TargetYear.Value == 0 ? null : request.TargetYear.Value;
        }
        if (request.TargetGroupLabel is not null) post.TargetGroupLabel = string.IsNullOrWhiteSpace(request.TargetGroupLabel) ? null : request.TargetGroupLabel.Trim();

        if (request.IsGlobal.HasValue || request.TargetCourseIds is not null)
        {
            var nextIsGlobal = request.IsGlobal ?? post.IsGlobal;
            var nextCourseIds = request.TargetCourseIds ?? post.TargetCourses.Select(tc => tc.CourseId).ToList();
            var resolved = await ResolveAndAuthorizeTargetCoursesAsync(actorId, actorRole, nextIsGlobal, null, nextCourseIds);

            post.IsGlobal = nextIsGlobal;
            post.CourseId = nextIsGlobal ? null : (resolved.Count == 1 ? resolved[0] : null);

            _db.AnnouncementTargetCourses.RemoveRange(post.TargetCourses);
            foreach (var cid in resolved)
            {
                _db.AnnouncementTargetCourses.Add(new AnnouncementTargetCourse
                {
                    Id = Guid.NewGuid(),
                    AnnouncementId = post.Id,
                    CourseId = cid
                });
            }
        }

        if (request.MediaItems is not null)
        {
            var validatedMedia = ValidateMedia(request.MediaItems);
            _db.AnnouncementMedia.RemoveRange(post.MediaItems);
            for (int i = 0; i < validatedMedia.Count; i++)
            {
                var m = validatedMedia[i];
                _db.AnnouncementMedia.Add(new AnnouncementMedia
                {
                    Id = Guid.NewGuid(),
                    AnnouncementId = post.Id,
                    OrderIndex = i,
                    Url = m.Url,
                    FileName = m.FileName ?? Path.GetFileName(m.Url),
                    ContentType = m.ContentType ?? "image/jpeg",
                    FileSizeBytes = m.FileSizeBytes,
                    Width = m.Width,
                    Height = m.Height
                });
            }
        }

        if (request.Links is not null)
        {
            var validatedLinks = ValidateLinks(request.Links);
            _db.AnnouncementLinks.RemoveRange(post.Links);
            for (int i = 0; i < validatedLinks.Count; i++)
            {
                var l = validatedLinks[i];
                _db.AnnouncementLinks.Add(new AnnouncementLink
                {
                    Id = Guid.NewGuid(),
                    AnnouncementId = post.Id,
                    OrderIndex = i,
                    Label = l.Label,
                    Url = l.Url
                });
            }
        }

        await _announcementRepo.UpdateAsync(post);
        await _cache.BumpFeedVersionAsync();
        await _audit.LogAsync(actorId, AuditAction.AnnouncementUpdated, post.Id.ToString());

        var refreshed = await _announcementRepo.GetByIdWithDetailsAsync(post.Id) ?? post;
        return MapToDto(refreshed, hidePrivateAuthorWhenAnonymous: false);
    }

    public async Task<AnnouncementDTO> SetPinnedAsync(Guid announcementId, Guid actorId, UserRole actorRole, bool isPinned)
    {
        var post = await _announcementRepo.GetByIdWithDetailsAsync(announcementId)
            ?? throw new AppException("NOT_FOUND", "Announcement not found.");

        await EnsureCanManagePostAsync(post, actorId, actorRole);

        post.IsPinned = isPinned;
        await _announcementRepo.UpdateAsync(post);
        await _cache.BumpFeedVersionAsync();
        await _audit.LogAsync(actorId, AuditAction.AnnouncementPinned, post.Id.ToString());

        return MapToDto(post, hidePrivateAuthorWhenAnonymous: false);
    }

    public async Task ReorderAsync(Guid actorId, UserRole actorRole, ReorderAnnouncementsRequest request)
    {
        if (request.Items == null || request.Items.Count == 0)
            return;
        if (request.Items.Count > 100 || request.Items.Select(item => item.Id).Distinct().Count() != request.Items.Count)
            throw new AppException("VALIDATION_ERROR", "Reorder requests must contain at most 100 unique announcements.");

        var posts = await _announcementRepo.GetByIdsAsync(request.Items.Select(i => i.Id));
        var map = posts.ToDictionary(p => p.Id);

        foreach (var item in request.Items)
        {
            if (!map.TryGetValue(item.Id, out var post))
                continue;

            await EnsureCanManagePostAsync(post, actorId, actorRole);
            post.SortOrder = item.SortOrder;
            if (item.IsPinned.HasValue) post.IsPinned = item.IsPinned.Value;
            post.UpdatedAt = DateTime.UtcNow;
        }

        await _db.SaveChangesAsync();
        await _cache.BumpFeedVersionAsync();
        await _audit.LogAsync(actorId, AuditAction.AnnouncementPinned, "reorder");
    }

    public async Task DeleteAsync(Guid announcementId, Guid actorId, UserRole actorRole)
    {
        var post = await _announcementRepo.GetByIdWithDetailsAsync(announcementId)
            ?? throw new AppException("NOT_FOUND", "Announcement not found.");

        await EnsureCanManagePostAsync(post, actorId, actorRole);

        await _announcementRepo.DeleteAsync(post);
        await _cache.BumpFeedVersionAsync();
        await _audit.LogAsync(actorId, AuditAction.AnnouncementDeleted, announcementId.ToString());
    }

    public async Task<(IReadOnlyCollection<Guid> ids, string etag, bool notModified)> GetBookmarkIdsAsync(Guid studentId, string? ifNoneMatch)
    {
        var ids = await _cache.GetOrBuildBookmarkIdsAsync(studentId, () => _announcementRepo.GetBookmarkedIdsAsync(studentId));
        var signature = ids.Count == 0 ? "empty" : $"{ids.Count}-{ids[0]:N}";
        var etag = $"W/\"bm-{studentId:N}-{signature}\"";

        if (IsEtagMatch(ifNoneMatch, etag))
            return (Array.Empty<Guid>(), etag, true);

        return (ids, etag, false);
    }

    public async Task<(IReadOnlyCollection<AnnouncementDTO> items, int total)> GetBookmarksAsync(Guid studentId, int page, int limit)
    {
        page = Math.Clamp(page, 1, 10_000);
        limit = Math.Clamp(limit, 1, 50);

        var cohort = await _cache.GetStudentCohortContextAsync(studentId);
        var (items, total) = await _announcementRepo.GetBookmarkedAnnouncementsAsync(
            studentId, cohort.EnrolledCourseIds, cohort.FacultyName, cohort.Department, cohort.Year, cohort.SectionGroup, page, limit);

        var dtos = items.Select(a => MapToDto(a, hidePrivateAuthorWhenAnonymous: true)).ToList();
        return (dtos, total);
    }

    public async Task AddBookmarkAsync(Guid studentId, Guid announcementId)
    {
        var post = await _announcementRepo.GetByIdWithDetailsAsync(announcementId)
            ?? throw new AppException("NOT_FOUND", "Announcement not found.");

        await EnsureCanViewAsync(post, studentId, UserRole.Student);

        await _announcementRepo.AddBookmarkAsync(studentId, announcementId);
        await _cache.InvalidateBookmarkIdsAsync(studentId);
    }

    public async Task RemoveBookmarkAsync(Guid studentId, Guid announcementId)
    {
        await _announcementRepo.RemoveBookmarkAsync(studentId, announcementId);
        await _cache.InvalidateBookmarkIdsAsync(studentId);
    }

    // ─── Authorization & Isolation Guards ──────────────────────────────────

    private async Task<List<Guid>> GetAuthorizedCourseIdsAsync(Guid userId, UserRole role)
    {
        if (role == UserRole.Admin)
        {
            return await _db.Courses.Where(c => c.IsActive).Select(c => c.Id).ToListAsync();
        }

        var owned = await _db.Courses
            .Where(c => c.IsActive && c.DoctorId == userId)
            .Select(c => c.Id)
            .ToListAsync();

        var staff = await _db.CourseStaff
            .Where(cs => cs.UserId == userId && cs.Course.IsActive)
            .Select(cs => cs.CourseId)
            .ToListAsync();

        return owned.Concat(staff).Distinct().ToList();
    }

    private async Task<List<Guid>> ResolveAndAuthorizeTargetCoursesAsync(
        Guid actorId,
        UserRole actorRole,
        bool isGlobal,
        Guid? singleCourseId,
        List<Guid>? targetCourseIds)
    {
        if (isGlobal)
        {
            if (actorRole != UserRole.Admin)
                throw new AppException("FORBIDDEN", "Only administrators can publish global university-wide posts.");
            return new List<Guid>();
        }

        var ids = new HashSet<Guid>();
        if (singleCourseId.HasValue && singleCourseId.Value != Guid.Empty)
            ids.Add(singleCourseId.Value);
        if (targetCourseIds != null)
        {
            foreach (var cid in targetCourseIds.Where(x => x != Guid.Empty))
                ids.Add(cid);
        }

        if (ids.Count == 0)
            throw new AppException("VALIDATION_ERROR", "Select at least one target course (or choose University-Wide if Admin).");

        var validExistingCourses = await _db.Courses
            .Where(c => c.IsActive && ids.Contains(c.Id))
            .Select(c => c.Id)
            .ToListAsync();

        if (validExistingCourses.Count != ids.Count)
            throw new AppException("NOT_FOUND", "One or more selected courses do not exist or are inactive.");

        if (actorRole != UserRole.Admin)
        {
            var authorizedCourses = (await GetAuthorizedCourseIdsAsync(actorId, actorRole)).ToHashSet();
            if (ids.Any(cid => !authorizedCourses.Contains(cid)))
                throw new AppException("FORBIDDEN", "You can only publish to courses you are assigned to.");
        }

        return ids.ToList();
    }

    private async Task EnsureCanManagePostAsync(Announcement post, Guid actorId, UserRole actorRole)
    {
        if (actorRole == UserRole.Admin) return;
        if (actorRole is not (UserRole.Doctor or UserRole.TeachingAssistant))
            throw new AppException("FORBIDDEN", "Insufficient permissions.");

        var postCourses = post.TargetCourses.Select(tc => tc.CourseId).ToList();
        if (post.CourseId.HasValue) postCourses.Add(post.CourseId.Value);

        // Management follows current course assignment, so revoked staff lose access immediately.
        var authorizedCourses = (await GetAuthorizedCourseIdsAsync(actorId, actorRole)).ToHashSet();
        if (postCourses.Any(authorizedCourses.Contains))
            return;

        throw new AppException("FORBIDDEN", "You do not have permission to modify this post.");
    }

    private async Task EnsureCanViewAsync(Announcement post, Guid userId, UserRole role)
    {
        if (role == UserRole.Admin) return;

        if (role is UserRole.Doctor or UserRole.TeachingAssistant)
        {
            if (post.IsGlobal) return;
            var authorized = (await GetAuthorizedCourseIdsAsync(userId, role)).ToHashSet();
            var targetIds = post.TargetCourses.Select(tc => tc.CourseId).ToList();
            if (post.CourseId.HasValue) targetIds.Add(post.CourseId.Value);
            if (targetIds.Any(id => authorized.Contains(id))) return;
            throw new AppException("FORBIDDEN", "You do not have access to this course announcement.");
        }

        // Strict fail-closed student visibility check
        if (!post.IsPublished)
            throw new AppException("NOT_FOUND", "Announcement is not published.");

        var cohort = await _cache.GetStudentCohortContextAsync(userId);
        var enrolledSet = cohort.EnrolledCourseIds.ToHashSet();

        if (!post.IsGlobal)
        {
            var postCourseIds = post.TargetCourses.Select(tc => tc.CourseId).ToList();
            if (post.CourseId.HasValue) postCourseIds.Add(post.CourseId.Value);

            if (!postCourseIds.Any(enrolledSet.Contains))
                throw new AppException("FORBIDDEN", "You cannot access posts from courses you are not enrolled in.");
        }

        if (!string.IsNullOrWhiteSpace(post.TargetFaculty) &&
            !string.Equals(post.TargetFaculty.Trim(), cohort.FacultyName?.Trim(), StringComparison.OrdinalIgnoreCase))
        {
            throw new AppException("FORBIDDEN", "This announcement targets a different faculty.");
        }

        if (!string.IsNullOrWhiteSpace(post.TargetDepartment) &&
            !string.Equals(post.TargetDepartment.Trim(), cohort.Department?.Trim(), StringComparison.OrdinalIgnoreCase))
        {
            throw new AppException("FORBIDDEN", "This announcement targets a different department.");
        }

        if (post.TargetYear.HasValue && post.TargetYear.Value != cohort.Year)
        {
            throw new AppException("FORBIDDEN", "This announcement targets a different academic year.");
        }

        if (!string.IsNullOrWhiteSpace(post.TargetGroupLabel) &&
            !string.Equals(post.TargetGroupLabel.Trim(), cohort.SectionGroup?.Trim(), StringComparison.OrdinalIgnoreCase))
        {
            throw new AppException("FORBIDDEN", "This announcement targets a different student group/section.");
        }
    }

    // ─── Validation & Privacy-Safe Serialization ───────────────────────────

    private static List<CreateLinkInputDTO> ValidateLinks(List<CreateLinkInputDTO>? links)
    {
        var result = new List<CreateLinkInputDTO>();
        if (links == null) return result;
        if (links.Count > MaxLinkCount)
            throw new AppException("VALIDATION_ERROR", $"Maximum {MaxLinkCount} links allowed per post.");

        foreach (var l in links)
        {
            var rawUrl = (l.Url ?? string.Empty).Trim();
            if (string.IsNullOrWhiteSpace(rawUrl)) continue;

            if (!Uri.TryCreate(rawUrl, UriKind.Absolute, out var uri) ||
                (uri.Scheme != Uri.UriSchemeHttp && uri.Scheme != Uri.UriSchemeHttps))
            {
                throw new AppException("VALIDATION_ERROR", $"Invalid or unsafe link URL: '{rawUrl}'. Only http/https links are allowed.");
            }

            var label = string.IsNullOrWhiteSpace(l.Label) ? uri.Host : l.Label.Trim();
            if (label.Length > 150) label = label[..150];
            result.Add(new CreateLinkInputDTO(label, uri.ToString()));
        }
        return result;
    }

    private static List<CreateMediaInputDTO> ValidateMedia(List<CreateMediaInputDTO>? media)
    {
        var result = new List<CreateMediaInputDTO>();
        if (media == null) return result;
        if (media.Count > MaxMediaCount)
            throw new AppException("VALIDATION_ERROR", $"Maximum {MaxMediaCount} images allowed per post.");

        foreach (var m in media)
        {
            var rawUrl = (m.Url ?? string.Empty).Trim();
            if (string.IsNullOrWhiteSpace(rawUrl)) continue;

            var isLocalUpload = rawUrl.StartsWith("/uploads/announcements/", StringComparison.Ordinal);
            var isSafeRemote = Uri.TryCreate(rawUrl, UriKind.Absolute, out var uri) &&
                               (uri.Scheme == Uri.UriSchemeHttp || uri.Scheme == Uri.UriSchemeHttps);

            if (!isLocalUpload && !isSafeRemote)
                throw new AppException("VALIDATION_ERROR", "Invalid media URL.");

            result.Add(m with { Url = rawUrl });
        }
        return result;
    }

    private static string BuildAuthorRoleLabel(User author)
    {
        return author.Role switch
        {
            UserRole.Admin => "University Administration",
            UserRole.TeachingAssistant => string.IsNullOrWhiteSpace(author.DoctorProfile?.Title)
                ? "Teaching Assistant"
                : $"{author.DoctorProfile.Title} • TA",
            UserRole.Doctor => string.IsNullOrWhiteSpace(author.DoctorProfile?.Title)
                ? "Doctor"
                : author.DoctorProfile.Title,
            _ => author.Role.ToString()
        };
    }

    private static bool IsEtagMatch(string? ifNoneMatch, string currentEtag)
    {
        if (string.IsNullOrWhiteSpace(ifNoneMatch)) return false;
        return string.Equals(ifNoneMatch.Trim(), currentEtag, StringComparison.Ordinal);
    }

    private static AnnouncementDTO MapToDto(Announcement a, bool hidePrivateAuthorWhenAnonymous)
    {
        var stripAuthor = hidePrivateAuthorWhenAnonymous && !a.ShowAuthorInfo;

        var targetCourses = a.TargetCourses
            .Where(tc => tc.Course != null)
            .Select(tc => new AnnouncementTargetCourseDTO(tc.CourseId, tc.Course.Code, tc.Course.Name))
            .ToList();

        if (targetCourses.Count == 0 && a.Course != null && a.CourseId.HasValue)
        {
            targetCourses.Add(new AnnouncementTargetCourseDTO(a.CourseId.Value, a.Course.Code, a.Course.Name));
        }

        var mediaItems = a.MediaItems
            .OrderBy(m => m.OrderIndex)
            .Select(m => new AnnouncementMediaDTO(m.Id, m.OrderIndex, m.Url, m.FileName, m.ContentType, m.FileSizeBytes, m.Width, m.Height))
            .ToList();

        var links = a.Links
            .OrderBy(l => l.OrderIndex)
            .Select(l => new AnnouncementLinkDTO(l.Id, l.OrderIndex, l.Label, l.Url))
            .ToList();

        return new AnnouncementDTO(
            Id: a.Id,
            CourseId: a.CourseId ?? targetCourses.FirstOrDefault()?.CourseId,
            CourseCode: a.Course?.Code ?? targetCourses.FirstOrDefault()?.Code,
            CourseName: a.Course?.Name ?? targetCourses.FirstOrDefault()?.Name,
            IsGlobal: a.IsGlobal,
            Category: a.Category.ToString(),
            ShowAuthorInfo: a.ShowAuthorInfo,
            AuthorId: stripAuthor ? null : a.AuthorId,
            AuthorName: stripAuthor ? null : (a.Author?.FullName ?? "Staff"),
            AuthorRoleLabel: stripAuthor ? null : (string.IsNullOrWhiteSpace(a.AuthorRoleLabel) ? null : a.AuthorRoleLabel),
            TargetDepartment: a.TargetDepartment,
            TargetYear: a.TargetYear,
            TargetGroupLabel: a.TargetGroupLabel,
            IsPinned: a.IsPinned,
            SortOrder: a.SortOrder,
            IsPublished: a.IsPublished,
            Title: a.Title,
            Body: a.Body,
            CreatedAt: a.CreatedAt,
            UpdatedAt: a.UpdatedAt,
            TargetCourses: targetCourses,
            MediaItems: mediaItems,
            Links: links,
            TargetFaculty: a.TargetFaculty);
    }
}
