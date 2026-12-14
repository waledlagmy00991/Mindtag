using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Mindtag.Core.DTOs.Announcement;
using Mindtag.Core.DTOs.Assistant;
using Mindtag.Core.Enums;
using Mindtag.Core.Exceptions;
using Mindtag.Core.Interfaces;
using Mindtag.Infrastructure.Data;

namespace Mindtag.Infrastructure.Services.Assistant.Tools;

public sealed class DraftCreateAnnouncementTool : IAssistantTool
{
    private readonly AppDbContext _db;
    private readonly IAnnouncementService _announcementService;
    private readonly IAuditLogService _audit;

    public DraftCreateAnnouncementTool(AppDbContext db, IAnnouncementService announcementService, IAuditLogService audit)
    {
        _db = db;
        _announcementService = announcementService;
        _audit = audit;
    }

    public AssistantToolDefinition Definition { get; } = new(
        Name: "draft_create_announcement",
        Description: "Collect required fields and stage an official announcement draft for confirmation before publishing. Only Admins may create Global (university-wide) announcements; Doctors/TAs must target one of their own assigned courses.",
        AllowedRoles: new[] { "Admin", "Doctor", "TeachingAssistant" },
        IsMutating: true,
        ParametersSchema: new
        {
            type = "object",
            properties = new
            {
                title = new { type = "string", description = "Short clear announcement title." },
                body = new { type = "string", description = "Full announcement content." },
                category = new { type = "string", description = "General, Exams, Schedules, Academic, Activities, or Urgent." },
                courseCode = new { type = "string", description = "Target course code e.g. CS101 (required for Doctors/TAs)." },
                isGlobal = new { type = "boolean", description = "True only when an Admin targets the entire university." },
                isPinned = new { type = "boolean", description = "Whether to pin the post at top of feed." },
                targetFaculty = new { type = "string", description = "Optional faculty name filter (Admin)." },
                targetDepartment = new { type = "string", description = "Optional department filter." },
                targetYear = new { type = "integer", description = "Optional academic year filter (1-6)." },
                targetGroupLabel = new { type = "string", description = "Optional section/group filter." }
            }
        });

    public async Task<AssistantToolExecutionResult> InvokeAsync(
        AssistantExecutionContext context,
        JsonElement arguments,
        CancellationToken ct = default)
    {
        var title = AssistantToolHelpers.ReadString(arguments, "title");
        var body = AssistantToolHelpers.ReadString(arguments, "body", "content", "message");
        var category = AssistantToolHelpers.ReadString(arguments, "category") ?? "General";
        var courseCode = AssistantToolHelpers.ReadString(arguments, "courseCode");
        var isGlobal = AssistantToolHelpers.ReadBool(arguments, "isGlobal") ?? false;
        var isPinned = AssistantToolHelpers.ReadBool(arguments, "isPinned") ?? false;
        var targetFaculty = AssistantToolHelpers.ReadString(arguments, "targetFaculty");
        var targetDepartment = AssistantToolHelpers.ReadString(arguments, "targetDepartment");
        var targetYear = AssistantToolHelpers.ReadInt(arguments, "targetYear");
        var targetGroupLabel = AssistantToolHelpers.ReadString(arguments, "targetGroupLabel");

        if (isGlobal && !context.IsAdmin)
        {
            return new AssistantToolExecutionResult(
                false,
                Definition.Name,
                new { error = "FORBIDDEN: Only Admins can publish global university-wide announcements." },
                DirectUserPrompt: context.PreferredLanguage == "ar"
                    ? "عذراً، الإعلانات العامة على مستوى الجامعة متاحة للأدمن فقط. كدكتور/معيد يمكنك توجيه الإعلان لإحدى موادك — أي مادة تريد النشر لها؟"
                    : "Only Admins can publish university-wide announcements. As teaching staff, please choose one of your assigned courses.");
        }

        var missing = new List<string>();
        if (string.IsNullOrWhiteSpace(title))
            missing.Add(context.PreferredLanguage == "ar" ? "عنوان الإعلان" : "announcement title");
        if (string.IsNullOrWhiteSpace(body))
            missing.Add(context.PreferredLanguage == "ar" ? "نص وتفاصيل الإعلان" : "announcement body/details");
        if (!isGlobal && string.IsNullOrWhiteSpace(courseCode))
        {
            missing.Add(context.IsAdmin
                ? (context.PreferredLanguage == "ar" ? "هل الإعلان عام للجامعة أم موجه لمادة معينة؟" : "whether it is university-wide or for a specific course")
                : (context.PreferredLanguage == "ar" ? "كود المادة المستهدفة" : "target course code"));
        }

        if (missing.Count > 0)
        {
            var myCourseCodes = await AssistantToolHelpers.GetAuthorizedCoursesQuery(_db, context)
                .OrderBy(c => c.Code)
                .Select(c => $"{c.Code} ({c.Name})")
                .ToListAsync(ct);

            var coursesHint = myCourseCodes.Count > 0
                ? (context.PreferredLanguage == "ar"
                    ? $"\nالمواد المتاحة في نطاقك: {string.Join("، ", myCourseCodes)}"
                    : $"\nYour available courses: {string.Join(", ", myCourseCodes)}")
                : "";

            var prompt = context.PreferredLanguage == "ar"
                ? $"قبل ما أجهز الإعلان للنشر، محتاج منك: {string.Join("، و", missing)}.{coursesHint}"
                : $"Before I prepare the announcement draft, please provide: {string.Join(", ", missing)}.{coursesHint}";

            return new AssistantToolExecutionResult(
                false,
                Definition.Name,
                new { missingFields = missing, availableCourses = myCourseCodes },
                DirectUserPrompt: prompt);
        }

        Guid? targetCourseId = null;
        string audienceLabel;
        if (isGlobal)
        {
            audienceLabel = context.PreferredLanguage == "ar" ? "عام على مستوى الجامعة" : "University-Wide (Global)";
        }
        else
        {
            var course = await AssistantToolHelpers.ResolveAuthorizedCourseAsync(_db, context, null, courseCode, ct);
            targetCourseId = course.Id;
            audienceLabel = $"{course.Code} — {course.Name}";
        }

        var validCategories = new[] { "General", "Exams", "Schedules", "Academic", "Activities", "Urgent" };
        var resolvedCategory = validCategories.FirstOrDefault(c => c.Equals(category, StringComparison.OrdinalIgnoreCase)) ?? "General";

        var payload = new
        {
            courseId = targetCourseId,
            title,
            body,
            isGlobal,
            targetCourseIds = targetCourseId.HasValue ? new List<Guid> { targetCourseId.Value } : null,
            category = resolvedCategory,
            showAuthorInfo = true,
            targetFaculty,
            targetDepartment,
            targetYear,
            targetGroupLabel,
            isPinned
        };

        var details = new Dictionary<string, string>
        {
            [context.PreferredLanguage == "ar" ? "العنوان" : "Title"] = title!,
            [context.PreferredLanguage == "ar" ? "النص" : "Body"] = body!,
            [context.PreferredLanguage == "ar" ? "الفئة" : "Category"] = resolvedCategory,
            [context.PreferredLanguage == "ar" ? "الجمهور" : "Audience"] = audienceLabel,
            [context.PreferredLanguage == "ar" ? "تثبيت بالأعلى" : "Pinned"] = isPinned
                ? (context.PreferredLanguage == "ar" ? "نعم" : "Yes")
                : (context.PreferredLanguage == "ar" ? "لا" : "No")
        };

        if (!string.IsNullOrWhiteSpace(targetDepartment))
            details[context.PreferredLanguage == "ar" ? "القسم" : "Department"] = targetDepartment;
        if (targetYear.HasValue)
            details[context.PreferredLanguage == "ar" ? "الفرقة" : "Year"] = targetYear.Value.ToString();

        return new AssistantToolExecutionResult(
            true,
            Definition.Name,
            new { staged = true, details },
            StagedAction: new PendingActionStage(
                Definition.Name,
                context.PreferredLanguage == "ar" ? "معاينة وتأكيد نشر الإعلان" : "Preview & Confirm Announcement",
                details,
                JsonSerializer.Serialize(payload)));
    }

    public async Task<string> ExecuteConfirmedAsync(
        AssistantExecutionContext context,
        JsonElement arguments,
        CancellationToken ct = default)
    {
        var isGlobal = AssistantToolHelpers.ReadBool(arguments, "isGlobal") ?? false;
        if (isGlobal && !context.IsAdmin)
            throw new AppException("FORBIDDEN", "Only Admins can publish global announcements.");

        var courseId = AssistantToolHelpers.ReadGuid(arguments, "courseId");
        if (courseId.HasValue)
            await AssistantToolHelpers.ResolveAuthorizedCourseAsync(_db, context, courseId, null, ct);

        var title = AssistantToolHelpers.ReadString(arguments, "title")!;
        var body = AssistantToolHelpers.ReadString(arguments, "body")!;
        var category = AssistantToolHelpers.ReadString(arguments, "category") ?? "General";
        var isPinned = AssistantToolHelpers.ReadBool(arguments, "isPinned") ?? false;
        var targetFaculty = AssistantToolHelpers.ReadString(arguments, "targetFaculty");
        var targetDepartment = AssistantToolHelpers.ReadString(arguments, "targetDepartment");
        var targetYear = AssistantToolHelpers.ReadInt(arguments, "targetYear");
        var targetGroupLabel = AssistantToolHelpers.ReadString(arguments, "targetGroupLabel");

        var created = await _announcementService.CreateAndNotifyAsync(
            context.UserId,
            new CreateAnnouncementRequest(
                CourseId: courseId,
                Title: title,
                Body: body,
                IsGlobal: isGlobal,
                TargetCourseIds: courseId.HasValue ? new List<Guid> { courseId.Value } : null,
                Category: category,
                ShowAuthorInfo: true,
                TargetDepartment: targetDepartment,
                TargetYear: targetYear,
                TargetGroupLabel: targetGroupLabel,
                IsPinned: isPinned,
                SortOrder: isPinned ? 1 : 10,
                IsPublished: true,
                SendPushNotification: true,
                TargetFaculty: targetFaculty));

        await _audit.LogAsync(context.UserId, AuditAction.AiActionExecuted, $"PublishAnnouncement:{created.Id}");

        return context.PreferredLanguage == "ar"
            ? $"تم نشر الإعلان «{created.Title}» وإرسال الإشعارات بنجاح."
            : $"Published announcement '{created.Title}' and notified targeted students.";
    }
}

public sealed class ListManageableAnnouncementsTool : IAssistantTool
{
    private readonly IAnnouncementService _announcementService;

    public ListManageableAnnouncementsTool(IAnnouncementService announcementService)
    {
        _announcementService = announcementService;
    }

    public AssistantToolDefinition Definition { get; } = new(
        Name: "list_announcements",
        Description: "List recent announcements visible/manageable by the current Doctor, TA, or Admin.",
        AllowedRoles: new[] { "Admin", "Doctor", "TeachingAssistant" },
        IsMutating: false,
        ParametersSchema: new
        {
            type = "object",
            properties = new
            {
                category = new { type = "string", description = "Optional category filter." }
            }
        });

    public async Task<AssistantToolExecutionResult> InvokeAsync(
        AssistantExecutionContext context,
        JsonElement arguments,
        CancellationToken ct = default)
    {
        var category = AssistantToolHelpers.ReadString(arguments, "category");
        var role = Enum.Parse<UserRole>(context.Role, true);
        var (items, total) = await _announcementService.GetManageableAsync(context.UserId, role, category, null, 1, 10);

        var summary = items.Select(a => new
        {
            id = a.Id,
            title = a.Title,
            category = a.Category,
            isGlobal = a.IsGlobal,
            isPinned = a.IsPinned,
            createdAt = a.CreatedAt,
            courseCode = a.CourseCode ?? (a.IsGlobal ? "GLOBAL" : "")
        }).ToList();

        var blocks = summary.Count > 0
            ? new List<AssistantRichBlockDTO>
            {
                new(
                    Type: "announcements_list",
                    Title: context.PreferredLanguage == "ar" ? $"آخر الإعلانات ({summary.Count})" : $"Recent Announcements ({summary.Count})",
                    Data: AssistantToolHelpers.ToJsonElement(summary))
            }
            : null;

        return new AssistantToolExecutionResult(true, Definition.Name, new { total, items = summary }, blocks);
    }
}
