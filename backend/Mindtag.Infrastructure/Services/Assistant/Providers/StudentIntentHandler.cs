using System.Text.Json;
using System.Text.RegularExpressions;
using Mindtag.Core.DTOs.Assistant;
using Mindtag.Core.Interfaces;

namespace Mindtag.Infrastructure.Services.Assistant.Providers;

/// <summary>
/// Dedicated intelligent router for Student role conversations:
/// strictly self-scoped to the student's profile, timetable, next lecture & hall,
/// attendance/absence margin, visible campus/pinned posts, course materials, notifications,
/// and doctor-offered schedule slot selection.
/// </summary>
internal static class StudentIntentHandler
{
    public static async Task<AiProviderResult> HandleAsync(
        AssistantExecutionContext context,
        IReadOnlyList<AiProviderTurnMessage> history,
        string userMessage,
        Func<string, JsonElement, Task<AssistantToolExecutionResult>> executeToolAsync)
    {
        var isAr = context.PreferredLanguage != "en";
        var q = userMessage.Trim();
        var lower = q.ToLowerInvariant();
        var caller = context.DisplayName;
        var richBlocks = new List<AssistantRichBlockDTO>();

        // 1. Strict Student Security Guard: never answer about other students or staff/admin ops
        if (ContainsAny(lower,
            "طالب تاني", "باقي الطلبة", "كل الطلبة", "احصائيات المنصة", "تصفير جهاز",
            "اعمل اعلان", "انشر اعلان", "نشر منشور", "other student", "all students", "platform stats", "create announcement"))
        {
            var denied = isAr
                ? $"عذراً يا **{caller}**، بصفتك طالب يمكنك الاستعلام عن بياناتك الشخصية، جدولك، حضورك، وموادك ومنشورات الكلية المتاحة لك فقط."
                : $"Sorry **{caller}**, student accounts can only query your own profile, schedule, attendance, course materials, and visible campus posts.";
            return new AiProviderResult("Mindtag Student Copilot", denied, richBlocks, null);
        }

        // 2. Add a doctor-provided lecture slot to personal timetable
        if (ContainsAny(lower, "ضفلي ميعاد", "ضيف ميعاد", "اضف ميعاد", "أضف ميعاد", "عاوز اضيف محاضرة", "add class", "add slot"))
        {
            var courseCode = ExtractCourseCode(q);
            var res = await executeToolAsync("student_add_doctor_schedule_slot", JsonSerializer.SerializeToElement(new { courseCode }));
            if (res.StagedAction != null)
            {
                return new AiProviderResult(
                    "Mindtag Student Copilot",
                    isAr ? $"جهزت لك الميعاد المتاح من الدكتور يا **{caller}**. اضغط تأكيد لإضافته لجدولك." : "Found an available doctor-provided slot below. Confirm to add it to your schedule.",
                    richBlocks,
                    res.StagedAction);
            }
            return new AiProviderResult("Mindtag Student Copilot", res.DirectUserPrompt ?? (isAr ? "لا توجد مواعيد متاحة حالياً." : "No slots available."), richBlocks, null);
        }

        // 3. Next Lecture / Today / Tomorrow / Weekly Schedule & Room
        if (ContainsAny(lower, "الجاية", "القادمة", "امتى", "قاعة", "مدرج", "جدول", "جدولي", "محاضرة", "محاضرات", "النهارده", "بكره", "next class", "next lecture", "schedule", "timetable", "room", "hall"))
        {
            var scope = ContainsAny(lower, "بكره", "غدا", "غداً", "tomorrow")
                ? "tomorrow"
                : ContainsAny(lower, "اسبوع", "أسبوع", "كله", "week")
                    ? "week"
                    : ContainsAny(lower, "النهارده", "اليوم", "today")
                        ? "today"
                        : "next";

            var res = await executeToolAsync("student_get_schedule_and_next_class", JsonSerializer.SerializeToElement(new { scope }));
            if (res.RichBlocks != null) richBlocks.AddRange(res.RichBlocks);

            var data = JsonSerializer.SerializeToElement(res.OutputForModel);
            var hasNext = data.TryGetProperty("nextLecture", out var nextEl) && nextEl.ValueKind == JsonValueKind.Object;
            var activeCount = data.GetProperty("activeLiveSessions").GetArrayLength();
            var totalWeekly = data.GetProperty("totalWeeklyClasses").GetInt32();
            var docSlotsCount = data.GetProperty("availableDoctorSchedules").GetArrayLength();

            var lines = new List<string>();
            if (activeCount > 0)
            {
                var live = data.GetProperty("activeLiveSessions")[0];
                lines.Add(isAr
                    ? $"**تنبيه حضور مباشر:** توجد جلسة QR مفتوحة الآن لمادة **{live.GetProperty("courseCode").GetString()} — {live.GetProperty("courseName").GetString()}**!"
                    : $"**Live QR Open Now:** Active session for **{live.GetProperty("courseCode").GetString()} — {live.GetProperty("courseName").GetString()}**!");
            }

            if (hasNext)
            {
                var subj = nextEl.GetProperty("subjectName").GetString();
                var st = nextEl.GetProperty("startTime").GetString();
                var et = nextEl.GetProperty("endTime").GetString();
                var room = nextEl.TryGetProperty("room", out var rEl) && rEl.ValueKind == JsonValueKind.String ? rEl.GetString() : (isAr ? "غير محددة" : "TBA");
                var mins = nextEl.GetProperty("minutesUntilStart").GetInt32();
                lines.Add(isAr
                    ? $"محاضرتك القادمة اليوم هي **{subj}** الساعة **{st} – {et}** في قاعة **{room}** (متبقي **{mins} دقيقة**)."
                    : $"Your next lecture today is **{subj}** at **{st} – {et}** in **{room}** (in **{mins} min**).");
            }
            else if (scope == "tomorrow")
            {
                var tmrCount = data.GetProperty("tomorrowClasses").GetArrayLength();
                var tmrDay = data.GetProperty("tomorrowDay").GetString();
                lines.Add(isAr
                    ? $"لديك **{tmrCount}** محاضرة في جدول غداً (**{tmrDay}**)."
                    : $"You have **{tmrCount}** scheduled class(es) tomorrow (**{tmrDay}**).");
            }
            else if (totalWeekly == 0 && docSlotsCount > 0)
            {
                lines.Add(isAr
                    ? $"جدولك الشخصي فارغ حالياً يا {caller}، لكن دكاترة موادك موفرين **{docSlotsCount}** موعد متاح تقدر تختار منهم وتضيفهم لجدولك."
                    : $"Your personal timetable is empty, {caller}, and your instructors published **{docSlotsCount}** available slot(s) you can add.");
            }
            else
            {
                var todayCount = data.GetProperty("todayClasses").GetArrayLength();
                lines.Add(isAr
                    ? $"لا توجد محاضرات قادمة متبقية اليوم يا {caller} (إجمالي حصص اليوم: **{todayCount}**، وإجمالي جدول الأسبوع: **{totalWeekly}**)."
                    : $"No more upcoming lectures left today, {caller} (today: **{todayCount}**, weekly total: **{totalWeekly}**).");
            }

            return new AiProviderResult("Mindtag Student Copilot", string.Join("\n\n", lines), richBlocks, null);
        }

        // 4. Student Attendance & Absence Limit
        if (ContainsAny(lower, "حضر", "حضور", "غاب", "غبت", "غياب", "نسبتي", "نسبة", "انذار", "إنذار", "حرمان", "attend", "missed", "absent", "rate"))
        {
            var courseCode = ExtractCourseCode(q);
            var res = await executeToolAsync("student_get_attendance_report", JsonSerializer.SerializeToElement(new { courseCode }));
            if (res.RichBlocks != null) richBlocks.AddRange(res.RichBlocks);

            var d = JsonSerializer.SerializeToElement(res.OutputForModel);
            var rate = d.GetProperty("overallRate").GetDouble();
            var att = d.GetProperty("totalAttended").GetInt32();
            var tot = d.GetProperty("totalSessions").GetInt32();
            var missed = d.GetProperty("totalMissed").GetInt32();

            var reply = isAr
                ? $"ملخص حضورك يا **{caller}**:\n• نسبة الحضور الإجمالية: **{rate}%**\n• حضرت **{att}** من أصل **{tot}** جلسة (إجمالي الغياب: **{missed}**).\nراجع تفاصيل كل مادة والحد المسموح للغياب أدناه."
                : $"Your attendance overview, **{caller}**:\n• Overall rate: **{rate}%**\n• Attended **{att}/{tot}** sessions (total missed: **{missed}**). See per-course limits below.";
            return new AiProviderResult("Mindtag Student Copilot", reply, richBlocks, null);
        }

        // 5. Latest / Important / Pinned / Saved Posts
        if (ContainsAny(lower, "منشور", "منشورات", "بوست", "اعلان", "إعلان", "اخبار", "أخبار", "مثبت", "اهم", "أهم", "محفوظ", "امتحان", "post", "announcement", "pinned", "important", "saved", "bookmark", "exam"))
        {
            var mode = ContainsAny(lower, "محفوظ", "حفظت", "saved", "bookmark")
                ? "saved"
                : ContainsAny(lower, "اهم", "أهم", "مثبت", "عاجل", "important", "pinned", "urgent")
                    ? "important"
                    : "latest";
            string? category = ContainsAny(lower, "امتحان", "ميدترم", "exam", "midterm") ? "Exams" : null;

            var res = await executeToolAsync("student_get_posts_and_important", JsonSerializer.SerializeToElement(new { mode, category }));
            if (res.RichBlocks != null) richBlocks.AddRange(res.RichBlocks);

            var d = JsonSerializer.SerializeToElement(res.OutputForModel);
            var posts = d.GetProperty("posts");
            var count = posts.GetArrayLength();

            if (count == 0)
            {
                return new AiProviderResult(
                    "Mindtag Student Copilot",
                    isAr ? "لا توجد منشورات مطابقة في صفحتك حالياً." : "No matching posts found right now.",
                    richBlocks,
                    null);
            }

            var top = posts[0];
            var topTitle = top.GetProperty("title").GetString();
            var topCat = top.GetProperty("category").GetString();
            var pinned = top.GetProperty("isPinned").GetBoolean();

            var reply = mode == "saved"
                ? (isAr ? $"لديك **{count}** منشور في قائمة المحفوظات، أحدثها: «{topTitle}»." : $"You have **{count}** saved post(s). Latest: \"{topTitle}\".")
                : mode == "important"
                    ? (isAr ? $"أهم منشور {(pinned ? "مثبت " : "")}حالياً ({topCat}): **«{topTitle}»**.\nتقدر تفتح أي منشور مباشرة من الكروت بالأسفل." : $"Top important{(pinned ? " pinned" : "")} post ({topCat}): **\"{topTitle}\"**. Tap any card below to open.")
                    : (isAr ? $"أحدث منشور على صفحتك ({topCat}): **«{topTitle}»** (إجمالي المعروض: {count})." : $"Latest post ({topCat}): **\"{topTitle}\"** ({count} shown).");

            return new AiProviderResult("Mindtag Student Copilot", reply, richBlocks, null);
        }

        // 6. Course Folders & Materials
        if (ContainsAny(lower, "ملف", "ملفات", "مجلد", "ملازم", "سلايد", "محاضرات المادة", "محتوى", "material", "folder", "slides", "pdf"))
        {
            var courseCode = ExtractCourseCode(q);
            var res = await executeToolAsync("student_get_course_materials", JsonSerializer.SerializeToElement(new { courseCode }));
            if (res.RichBlocks != null) richBlocks.AddRange(res.RichBlocks);

            var count = JsonSerializer.SerializeToElement(res.OutputForModel).GetProperty("count").GetInt32();
            var msg = count > 0
                ? (isAr ? $"وجدت لك **{count}** مجلد/محاضرة متاحة في موادك:" : $"Found **{count}** visible folder(s) across your courses:")
                : (isAr ? "لم يرفع الدكاترة ملفات متاحة في المجلدات حتى الآن." : "No visible course materials uploaded yet.");
            return new AiProviderResult("Mindtag Student Copilot", msg, richBlocks, null);
        }

        // 7. Notifications
        if (ContainsAny(lower, "اشعار", "إشعار", "تنبيه", "notification", "alert"))
        {
            var res = await executeToolAsync("student_get_notifications", JsonSerializer.Deserialize<JsonElement>("{}"));
            var d = JsonSerializer.SerializeToElement(res.OutputForModel);
            var unread = d.GetProperty("unreadCount").GetInt32();
            var items = d.GetProperty("items");
            if (items.GetArrayLength() == 0)
            {
                return new AiProviderResult("Mindtag Student Copilot", isAr ? "لا توجد إشعارات جديدة لديك حالياً." : "No notifications yet.", richBlocks, null);
            }
            var lines = new List<string>
            {
                isAr ? $"لديك **{unread}** إشعار غير مقروء. أحدث التنبيهات:" : $"You have **{unread}** unread notification(s). Recent:"
            };
            for (int i = 0; i < Math.Min(4, items.GetArrayLength()); i++)
            {
                lines.Add($"• **{items[i].GetProperty("title").GetString()}** — {items[i].GetProperty("body").GetString()}");
            }
            return new AiProviderResult("Mindtag Student Copilot", string.Join("\n", lines), richBlocks, null);
        }

        // 8. Student Identity / Profile / Enrolled Courses / Memory Recall
        if (ContainsAny(lower, "مين انا", "اسمي", "تفاصيلي", "ملفي", "كود الطالب", "الرقم الجامعي", "موادي", "مواد", "مسجل", "فاكرني", "profile", "my courses", "enrolled", "who am i"))
        {
            var res = await executeToolAsync("student_get_profile_overview", JsonSerializer.Deserialize<JsonElement>("{}"));
            if (res.RichBlocks != null) richBlocks.AddRange(res.RichBlocks);

            var d = JsonSerializer.SerializeToElement(res.OutputForModel);
            var sid = d.GetProperty("studentId").GetString();
            var dept = d.GetProperty("department").GetString();
            var yr = d.GetProperty("year").GetInt32();
            var grp = d.GetProperty("sectionGroup").GetString();
            var coursesCount = d.GetProperty("enrolledCourses").GetArrayLength();

            var reply = isAr
                ? $"أكيد عارفك يا **{caller}**!\n• الرقم الجامعي: `{sid}`\n• القسم والفرقة: {dept} — الفرقة {yr} ({grp})\n• المواد المسجل بها: **{coursesCount}** مادة."
                : $"Here is your profile, **{caller}**:\n• Student ID: `{sid}`\n• Dept & Year: {dept} · Year {yr} ({grp})\n• Enrolled courses: **{coursesCount}**.";
            return new AiProviderResult("Mindtag Student Copilot", reply, richBlocks, null);
        }

        // 9. Helpful Student Overview
        var overview = isAr
            ? $"أهلاً **{caller}**! أنا مساعدك الشخصي في Mindtag وعارف جدولك وحضورك ومنشوراتك.\nتقدر تسألني فوراً:\n• «المحاضرة الجاية امتى وفي قاعة ايه؟»\n• «حضرت كام مرة وغبت كام مرة؟»\n• «ايه آخر منشور وأهم منشور مثبت؟»\n• «اعرض ملفات ومجلدات موادي»"
            : $"Hi **{caller}**! I'm your personal Mindtag Copilot. Ask me:\n• \"When and where is my next lecture?\"\n• \"How many times did I attend or miss?\"\n• \"Show latest & important pinned posts\"\n• \"Show my course folders & materials\"";

        return new AiProviderResult("Mindtag Student Copilot", overview, richBlocks, null);
    }

    private static bool ContainsAny(string haystack, params string[] needles) =>
        needles.Any(n => haystack.Contains(n, StringComparison.OrdinalIgnoreCase));

    private static string? ExtractCourseCode(string text)
    {
        var match = Regex.Match(text, @"\b([A-Za-z]{2,5}\s?\d{2,4})\b");
        return match.Success ? match.Groups[1].Value.Replace(" ", "").ToUpperInvariant() : null;
    }
}
