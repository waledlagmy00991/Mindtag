using System.Data;
using System.Globalization;
using System.Text.Json;
using System.Text.RegularExpressions;
using Mindtag.Core.DTOs.Assistant;
using Mindtag.Core.Interfaces;

namespace Mindtag.Infrastructure.Services.Assistant.Providers;

/// <summary>
/// Context-aware, zero-limit Arabic/Egyptian & English tool router with persistent user memory,
/// cross-session topic recall, live date/time, math, attachment handling, and strict RBAC checks.
/// </summary>
public sealed class LocalDeterministicAiEngine
{
    public async Task<AiProviderResult> RunAsync(
        AssistantExecutionContext context,
        IReadOnlyList<AiProviderTurnMessage> history,
        string userMessage,
        IReadOnlyList<IAssistantTool> allowedTools,
        Func<string, JsonElement, Task<AssistantToolExecutionResult>> executeToolAsync)
    {
        var isAr = context.PreferredLanguage != "en";
        var q = userMessage.Trim();
        var lower = q.ToLowerInvariant();
        var richBlocks = new List<AssistantRichBlockDTO>();
        var callerName = context.DisplayName;

        var rememberedCourse = ExtractLastCourseFromHistory(history);
        var rememberedStudent = ExtractLastStudentFromHistory(history);

        // 1. Save Preferred Name ("سميني وليد" / "بعد كده سميني ..." / "call me ...")
        var nameMatch = Regex.Match(
            q,
            @"(?:بعد\s+كده\s+)?(?:سميني|ناديني|اسمي|قولي\s+يا|call\s+me|my\s+name\s+is)\s+([^\n.,!?؟]+)",
            RegexOptions.IgnoreCase);
        if (nameMatch.Success)
        {
            var newName = nameMatch.Groups[1].Value.Trim(' ', '"', '\'', '«', '»', '.', '!');
            if (newName.Length >= 2 && newName.Length <= 60)
            {
                await executeToolAsync("save_user_memory", JsonSerializer.SerializeToElement(new { preferredName = newName }));
                var reply = isAr
                    ? $"حاضر يا **{newName}**! حفظت اسمك في الذاكرة الدائمة عندي، وهناديك بيه دايماً في كل محادثاتنا الجاية حتى لو رجعت بعد فترة."
                    : $"Got it, **{newName}**! I saved your preferred name in persistent memory and will remember it across all future conversations.";
                return new AiProviderResult("Mindtag Smart Engine", reply, richBlocks, null);
            }
        }

        // 2. Save Persistent Note ("افتكر ان ..." / "احفظ ان ..." / "remember that ...")
        var noteMatch = Regex.Match(
            q,
            @"^(?:افتكر\s+ان|افتكر\s+إن|احفظ\s+ان|احفظ\s+المعلومة\s+دي|سجل\s+عندك|remember\s+that)\s+(.+)$",
            RegexOptions.IgnoreCase);
        if (noteMatch.Success)
        {
            var note = noteMatch.Groups[1].Value.Trim();
            await executeToolAsync("save_user_memory", JsonSerializer.SerializeToElement(new { note }));
            var reply = isAr
                ? $"تم يا **{callerName}** — حفظت الملاحظة دي في ذاكرتي الدائمة:\n• {note}"
                : $"Saved to your persistent memory, **{callerName}**:\n• {note}";
            return new AiProviderResult("Mindtag Smart Engine", reply, richBlocks, null);
        }

        // 3. Recall Memory / Identity / Past Conversations
        if (ContainsAny(lower, "اسمي ايه", "مين انا", "عارف اسمي", "فاكر اسمي", "فاكرني", "اتكلمنا في ايه", "اخر حاجة", "معلوماتك عني", "الذاكرة", "who am i", "my name", "what do you remember", "past conversations"))
        {
            var topicsBlock = context.PastConversationSummaries.Count > 0
                ? string.Join("\n", context.PastConversationSummaries.Select(t => $"• {t}"))
                : (isAr ? "• لم نبدأ مواضيع سابقة بعد." : "• No earlier topics recorded yet.");

            var notesBlock = context.RememberedNotes.Count > 0
                ? string.Join("\n", context.RememberedNotes.Select(n => $"• {n}"))
                : (isAr ? "• لا توجد ملاحظات إضافية محفوظة." : "• No custom notes saved yet.");

            var recall = isAr
                ? $"أكيد فاكرك يا **{callerName}**!\n\n**بيانات حسابك المؤكدة:**\n• الاسم في الحساب: `{context.FullName}`" +
                  (string.IsNullOrWhiteSpace(context.PreferredName) ? "" : $"\n• الاسم المفضل المحفوظ: **{context.PreferredName}**") +
                  $"\n• الصلاحية: **{context.Role}**" +
                  (context.IsAdmin ? " (وصول شامل لكل الكليات والمواد)" : $" (مقيد بـ {context.AuthorizedCourseIds.Count} مادة)") +
                  $"\n\n**آخر الموضوعات اللي اتكلمنا فيها:**\n{topicsBlock}\n\n**ملاحظات محفوظة لك:**\n{notesBlock}"
                : $"Of course I remember you, **{callerName}**!\n\n**Verified Profile:**\n• Account: `{context.FullName}` ({context.Role})\n\n**Recent Topics Across Sessions:**\n{topicsBlock}\n\n**Saved Notes:**\n{notesBlock}";

            return new AiProviderResult("Mindtag Smart Engine", recall, richBlocks, null);
        }

        // 4. Live Time & Date ("الساعة كام" / "التاريخ النهارده" / "what time")
        if (ContainsAny(lower, "الساعة كام", "الساعه كام", "الوقت كام", "الوقت دلوقتي", "التاريخ", "النهارده يوم ايه", "اليوم كام", "what time", "current time", "today's date", "what day is"))
        {
            var localNow = GetCairoLocalTime();
            var culture = new CultureInfo(isAr ? "ar-EG" : "en-US");
            var formattedDate = localNow.ToString("dddd، d MMMM yyyy", culture);
            var formattedTime = localNow.ToString("hh:mm tt", culture);
            var reply = isAr
                ? $"الساعة دلوقتي **{formattedTime}** بتوقيت القاهرة، والنهارده **{formattedDate}** يا {callerName}."
                : $"It is currently **{formattedTime}** (Cairo time) on **{formattedDate}**, {callerName}.";
            return new AiProviderResult("Mindtag Smart Engine", reply, richBlocks, null);
        }

        // 5. Image Attachment Awareness (when no external Vision LLM handled it)
        if (context.CurrentAttachments.Count > 0 && !ContainsAny(lower, "اعلان", "إعلان", "منشور", "announcement"))
        {
            var names = string.Join("، ", context.CurrentAttachments.Select(a => a.FileName ?? "صورة"));
            var reply = isAr
                ? $"استلمت الصورة بنجاح ({names}) يا **{callerName}**.\nتقدر تستخدمها مباشرة أو تطلب مني:\n• **إرفاقها في إعلان جديد** لطلاب مادة معينة أو للجامعة\n• أو لتحليل محتوى الصور وقراءة النصوص تلقائياً بالذكاء الاصطناعي البصري (Vision)، اربط مفتاح **Gemini** أو **Groq Vision** المجاني من أيقونة الإعدادات فوق."
                : $"Received your image attachment ({names}), **{callerName}**.\nYou can ask me to publish it inside an announcement, or connect a free **Gemini / Groq Vision** key from the settings icon above for automatic visual OCR & image analysis.";
            return new AiProviderResult("Mindtag Smart Engine", reply, richBlocks, null);
        }

        // 6. Route Student Role to Dedicated Self-Scoped Student Copilot Handler
        if (context.Role.Equals("Student", StringComparison.OrdinalIgnoreCase))
        {
            return await StudentIntentHandler.HandleAsync(context, history, q, executeToolAsync);
        }

        // 7. Strict RBAC refusal checks when Doctor/TA asks for Admin-only operations
        if (!context.IsAdmin)
        {
            if (ContainsAny(lower,
                "احصائيات المنصة", "إحصائيات المنصة", "احصائيات السيستم", "platform stats", "all users",
                "تصفير جهاز", "فك ارتباط", "reset device",
                "اعلان عام", "إعلان عام", "global announcement", "لكل الكليات", "لجميع الطلاب بالجامعة",
                "الدكاترة", "المعيدين", "الكليات", "الهيكل الاكاديمي", "الهيكل الأكاديمي"))
            {
                var denied = isAr
                    ? $"صلاحيتك الحالية يا {callerName} هي **{context.Role}** ومقيدة بالمواد المسندة لك فقط ({context.AuthorizedCourseIds.Count} مادة). هذا الإجراء يتطلب صلاحيات أدمن المنصة."
                    : $"Your current role ({context.Role}) is scoped strictly to your {context.AuthorizedCourseIds.Count} assigned course(s). This action requires Platform Admin permissions.";
                return new AiProviderResult("Mindtag Smart Engine", denied, richBlocks, null);
            }
        }

        // 7. Natural Greetings & Gratitude
        if (IsPureGreeting(lower))
        {
            var recentNote = context.PastConversationSummaries.FirstOrDefault();
            var continuity = !string.IsNullOrWhiteSpace(recentNote)
                ? (isAr ? $"\n(وبالمناسبة، فاكر إننا اتكلمنا قبل كده عن: «{recentNote}» لو تحب نكمل فيها)." : $"\n(I also remember our earlier thread: \"{recentNote}\" if you'd like to continue.)")
                : "";
            var greet = isAr
                ? $"وعليكم السلام وأهلاً بك يا **{callerName}**! تحت أمرك في أي وقت.{continuity}\nتحب نراجع طالب، نعرض تقرير مادة، ولا نجهز إعلان؟"
                : $"Hello **{callerName}**! Ready to assist.{continuity}\nWhat would you like to check or do?";
            return new AiProviderResult("Mindtag Smart Engine", greet, richBlocks, null);
        }

        if (IsGratitudeOrAck(lower))
        {
            var ack = isAr
                ? $"تحت أمرك يا **{callerName}**! لو احتجت أي استعلام أو إجراء تاني قول لي على طول."
                : $"You're welcome, **{callerName}**! Let me know whenever you need anything else.";
            return new AiProviderResult("Mindtag Smart Engine", ack, richBlocks, null);
        }

        if (ContainsAny(lower, "بتعمل ايه", "تقدر تعمل ايه", "مساعدة", "ساعدني", "what can you do", "capabilities", "help"))
        {
            var help = context.IsAdmin
                ? (isAr
                    ? $"بصلاحية **الأدمن** يا {callerName}، أقدر أعملك:\n• **الطلاب والحضور:** البحث عن أي طالب، تقرير حضوره التفصيلي، وكشف طلاب الخطر\n• **تحليلات المنصة:** إحصائيات حية، قائمة الدكاترة والمعيدين، والهيكل الأكاديمي\n• **الإعلانات والجدول:** تجهيز ونشر إعلان عام أو لمادة معينة، إدارة المواعيد والجلسات\n• **الذاكرة والصوت والصور:** تقدر تملي بالمايك أو ترفع صور، ولو قلت لي «سميني كذا» أو «افتكر ان...» بحفظها دايماً."
                    : $"With **Admin** access, {callerName}, I can search students, inspect attendance, view platform analytics, list faculty/structure, and draft/confirm announcements or device resets.")
                : (isAr
                    ? $"داخل موادك ({context.AuthorizedCourseIds.Count} مادة) يا {callerName}، أقدر أعملك:\n• **الطلاب:** البحث عن طلابك ومعرفة حضورهم وتأخيرهم وغيابهم\n• **التحليلات:** تقارير المواد التفصيلية وقائمة طلاب خطر الغياب\n• **الإجراءات المؤكدة:** تجهيز إعلان لطلاب مادتك، تعديل حضور طالب، إدارة مواعيد المادة أو جلسة QR\n• **الذاكرة والصوت:** تقدر تتكلم بالمايك أو تقولي «سميني كذا» وهحفظها لك."
                    : $"Within your {context.AuthorizedCourseIds.Count} course(s), {callerName}, I can check student attendance, flag at-risk students, analyze courses, and stage announcements or session actions.");
            return new AiProviderResult("Mindtag Smart Engine", help, richBlocks, null);
        }

        // 8. Multi-turn Announcement Drafting / Slot Filling
        var recentAssistant = history.LastOrDefault(h => h.Role == "assistant")?.Content ?? "";
        var continuingAnnouncement =
            ContainsAny(recentAssistant, "عنوان الإعلان", "قبل ما أجهز الإعلان", "announcement title", "before i prepare the announcement", "أي مادة تريد النشر لها");

        if (continuingAnnouncement || ContainsAny(lower, "اعلان", "إعلان", "منشور", "announcement", "publish post", "create post"))
        {
            if (ContainsAny(lower, "اخر الاعلانات", "آخر الإعلانات", "الاعلانات الحالية", "هات الاعلانات", "عرض الاعلانات", "list announcements", "recent announcements"))
            {
                var listRes = await executeToolAsync("list_announcements", EmptyArgs());
                if (listRes.RichBlocks != null) richBlocks.AddRange(listRes.RichBlocks);
                var msg = listRes.RichBlocks is { Count: > 0 }
                    ? (isAr ? $"إليك أحدث الإعلانات المنشورة حالياً يا {callerName}:" : "Here are the most recent published announcements:")
                    : (isAr ? "لا توجد إعلانات منشورة في نطاقك حالياً." : "No announcements found in your scope.");
                return new AiProviderResult("Mindtag Smart Engine", msg, richBlocks, null);
            }

            return await HandleAnnouncementIntentAsync(context, history, q, rememberedCourse, executeToolAsync, isAr, richBlocks);
        }

        // 9. Admin Directory (Doctors / TAs / Academic Structure)
        if (context.IsAdmin && ContainsAny(lower, "دكاترة", "الدكاترة", "دكتور", "معيد", "المعيدين", "كليات", "الكليات", "اقسام", "الأقسام", "جروبات", "الهيكل", "doctors", "faculty", "faculties", "structure", "departments"))
        {
            if (!ContainsAny(lower, "احصائيات", "إحصائيات", "مادة", "طالب"))
            {
                var target = ContainsAny(lower, "معيد", "المعيدين", "tas")
                    ? "tas"
                    : ContainsAny(lower, "دكاترة", "الدكاترة", "doctors")
                        ? "doctors"
                        : "structure";
                var dirRes = await executeToolAsync("admin_directory_and_structure", JsonSerializer.SerializeToElement(new { target }));
                if (dirRes.RichBlocks != null) richBlocks.AddRange(dirRes.RichBlocks);
                var msg = target switch
                {
                    "doctors" => isAr ? $"إليك قائمة الدكاترة المسجلين على المنصة يا {callerName}:" : "Here are the registered Doctors on Mindtag:",
                    "tas" => isAr ? $"إليك قائمة المعيدين المسجلين على المنصة يا {callerName}:" : "Here are the registered Teaching Assistants:",
                    _ => isAr ? $"إليك الهيكل الأكاديمي المعتمد (الكليات، الفرق، الأقسام، والمجموعات) يا {callerName}:" : "Here is the full Academic Hierarchy:"
                };
                return new AiProviderResult("Mindtag Smart Engine", msg, richBlocks, null);
            }
        }

        // 10. Admin Platform Analytics
        if (ContainsAny(lower, "احصائيات", "إحصائيات", "stats", "analytics", "overview", "اجمالي", "إجمالي", "النهارده", "المنصة") &&
            ExtractCourseCode(q) is null &&
            allowedTools.Any(t => t.Definition.Name == "get_platform_analytics"))
        {
            var res = await executeToolAsync("get_platform_analytics", EmptyArgs());
            if (res.RichBlocks != null) richBlocks.AddRange(res.RichBlocks);
            var msg = isAr
                ? $"إليك مؤشرات الأداء الحية للمنصة الآن يا {callerName}:"
                : "Here are the live platform analytics right now:";
            return new AiProviderResult("Mindtag Smart Engine", msg, richBlocks, null);
        }

        // 11. Admin Device Reset
        if (ContainsAny(lower, "تصفير", "جهاز", "فك ارتباط", "reset device") &&
            allowedTools.Any(t => t.Definition.Name == "admin_reset_student_device"))
        {
            var target = ExtractEntityAfterKeywords(q, "للطالب", "الطالب", "جهاز", "device", "for", "student");
            if (string.IsNullOrWhiteSpace(target) || target == q) target = rememberedStudent ?? target;
            var res = await executeToolAsync("admin_reset_student_device", JsonSerializer.SerializeToElement(new { studentQuery = target }));
            if (res.StagedAction != null)
            {
                return new AiProviderResult("Mindtag Smart Engine",
                    isAr ? "جهزت لك طلب فك ارتباط الجهاز. راجع بيانات الطالب واضغط «تأكيد وتنفيذ»." : "Staged the device reset preview below. Click Confirm to execute.",
                    richBlocks, res.StagedAction);
            }
            return new AiProviderResult("Mindtag Smart Engine", res.DirectUserPrompt ?? (isAr ? "حدد اسم أو إيميل الطالب المطلوب." : "Specify the student name or email."), richBlocks, null);
        }

        // 12. Manual Attendance Override
        if (ContainsAny(lower, "سجل حضور", "سجله حاضر", "سجلها حاضر", "حضر الطالب", "غياب الطالب", "عدل حضور", "تعديل حضور", "mark present", "mark absent", "override attendance"))
        {
            var courseCode = ExtractCourseCode(q) ?? rememberedCourse;
            var status = ContainsAny(lower, "تاخير", "تأخير", "متاخر", "متأخر", "late")
                ? "Late"
                : ContainsAny(lower, "غائب", "غياب", "absent")
                    ? "Absent"
                    : "Present";
            var studentQuery = ExtractStudentQuery(q, courseCode);
            if (string.IsNullOrWhiteSpace(studentQuery)) studentQuery = rememberedStudent ?? "";

            var res = await executeToolAsync("manual_attendance_mark", JsonSerializer.SerializeToElement(new { studentQuery, courseCode, status }));
            if (res.StagedAction != null)
            {
                return new AiProviderResult("Mindtag Smart Engine",
                    isAr ? "جهزت طلب تعديل الحضور للمراجعة. اضغط «تأكيد وتنفيذ» لاعتماده في السجل." : "Staged the attendance update below. Click Confirm to apply.",
                    richBlocks, res.StagedAction);
            }
            return new AiProviderResult("Mindtag Smart Engine", res.DirectUserPrompt ?? (isAr ? "حدد الطالب وكود المادة لتعديل الحضور." : "Specify the student and course code."), richBlocks, null);
        }

        // 13. At-Risk / Absence Warning Students
        if (ContainsAny(lower, "خطر", "انذار", "إنذار", "تجاوزوا الغياب", "قربوا", "at risk", "at-risk", "danger", "warning"))
        {
            var courseCode = ExtractCourseCode(q) ?? (ContainsAny(lower, "فيها", "بتاعتها", "المادة دي") ? rememberedCourse : null);
            var res = await executeToolAsync("get_at_risk_students", JsonSerializer.SerializeToElement(new { courseCode }));
            if (res.RichBlocks != null) richBlocks.AddRange(res.RichBlocks);
            var msg = res.RichBlocks is { Count: > 0 }
                ? (isAr ? $"هؤلاء الطلاب قريبون من حد الغياب المسموح أو تجاوزوه يا {callerName}:" : "These students are approaching or exceeding their absence limit:")
                : (isAr ? $"ممتاز يا {callerName} — لا يوجد حالياً طلاب في نطاق خطر الغياب داخل المواد المعنية." : "All clear — no students are currently flagged at absence risk.");
            return new AiProviderResult("Mindtag Smart Engine", msg, richBlocks, null);
        }

        // 14. Start / End Live Session
        if (ContainsAny(lower, "ابدا جلسة", "ابدأ جلسة", "افتح جلسة", "اقفل الجلسة", "انهي الجلسة", "أنهي الجلسة", "start session", "end session"))
        {
            var action = ContainsAny(lower, "اقفل", "انهي", "أنهي", "end", "stop") ? "end" : "start";
            var courseCode = ExtractCourseCode(q) ?? rememberedCourse;
            var res = await executeToolAsync("manage_session", JsonSerializer.SerializeToElement(new { action, courseCode }));
            if (res.StagedAction != null)
            {
                return new AiProviderResult("Mindtag Smart Engine",
                    isAr ? "جهزت طلب الجلسة المباشرة. اضغط «تأكيد وتنفيذ» للمتابعة." : "Prepared the session action below. Click Confirm to run.",
                    richBlocks, res.StagedAction);
            }
            return new AiProviderResult("Mindtag Smart Engine", res.DirectUserPrompt ?? (isAr ? "حدد كود المادة." : "Specify the course code."), richBlocks, null);
        }

        // 15. Deep Course Analytics
        var explicitCourse = ExtractCourseCode(q);
        if (!string.IsNullOrWhiteSpace(explicitCourse) &&
            !ContainsAny(lower, "طالب", "الطالب", "student", "حضر كام", "تقرير حضور") &&
            ContainsAny(lower, "تقرير", "تحليل", "تفاصيل", "احصائيات", "إحصائيات", "حالة", "عن", "report", "analytics", "details", "stats"))
        {
            var courseRes = await executeToolAsync("get_course_deep_analytics", JsonSerializer.SerializeToElement(new { courseCode = explicitCourse }));
            if (courseRes.RichBlocks != null) richBlocks.AddRange(courseRes.RichBlocks);
            var msg = courseRes.Success
                ? (isAr ? $"إليك التقرير التحليلي الكامل لمادة **{explicitCourse}** يا {callerName}:" : $"Here is the full analytics report for **{explicitCourse}**:")
                : (isAr ? $"تعذر الوصول لتقرير {explicitCourse} ضمن صلاحيتك." : $"Could not access analytics for {explicitCourse}.");
            return new AiProviderResult("Mindtag Smart Engine", msg, richBlocks, null);
        }

        // 16. Student Attendance Lookup / Student Search (with context continuity!)
        var followUpStudentPronoun = !string.IsNullOrWhiteSpace(rememberedStudent) &&
                                     ContainsAny(lower, "غاب كام", "حضر كام", "نسبته", "تفاصيله", "حضوره", "غاب قد ايه", "attendance", "missed");

        if (followUpStudentPronoun || ContainsAny(lower, "طالب", "الطالب", "طلاب", "الطلاب", "حضور", "حضر", "غاب", "غياب", "student", "attendance", "search", "هات", "ابحث", "شوف"))
        {
            var courseCode = explicitCourse;
            var studentQuery = ExtractStudentQuery(q, courseCode);
            if ((string.IsNullOrWhiteSpace(studentQuery) || studentQuery.Length < 3) && followUpStudentPronoun)
                studentQuery = rememberedStudent!;

            var wantsListOnly = string.IsNullOrWhiteSpace(studentQuery) || ContainsAny(lower, "كل الطلاب", "قائمة الطلاب", "جميع الطلاب", "all students", "list students");
            if (wantsListOnly)
            {
                var listRes = await executeToolAsync("search_students", JsonSerializer.SerializeToElement(new { query = studentQuery, courseCode }));
                if (listRes.RichBlocks != null) richBlocks.AddRange(listRes.RichBlocks);
                var msg = listRes.RichBlocks is { Count: > 0 }
                    ? (isAr ? $"إليك الطلاب المسجلين في نطاقك يا {callerName}. اضغط «سجل الحضور» بجانب أي طالب لعرض تفاصيله الكاملة:" : "Here are the students in your scope. Click Attendance next to any student for full details:")
                    : (isAr ? "لا يوجد طلاب مطابقون داخل المواد المصرح بها." : "No matching students found in your authorized scope.");
                return new AiProviderResult("Mindtag Smart Engine", msg, richBlocks, null);
            }

            var attRes = await executeToolAsync("get_student_attendance_report", JsonSerializer.SerializeToElement(new { studentQuery, courseCode }));
            if (attRes.RichBlocks != null) richBlocks.AddRange(attRes.RichBlocks);

            if (!attRes.Success)
            {
                return new AiProviderResult(
                    "Mindtag Smart Engine",
                    isAr
                        ? $"لم أجد طالباً باسم «{studentQuery}» ضمن نطاق المواد المصرح لك بها يا {callerName}. جرب كتابة أول حرفين من الاسم أو الرقم الجامعي."
                        : $"No student matching '{studentQuery}' was found within your authorized courses.",
                    richBlocks,
                    null);
            }

            var reportJson = JsonSerializer.SerializeToElement(attRes.OutputForModel);
            var studentName = reportJson.GetProperty("student").GetProperty("fullName").GetString();
            var coursesEl = reportJson.GetProperty("courses");
            var coursesCount = coursesEl.GetArrayLength();

            string insight = "";
            if (coursesCount > 0)
            {
                var first = coursesEl[0];
                var att = first.GetProperty("attendedCount").GetInt32();
                var tot = first.GetProperty("totalSessions").GetInt32();
                var pct = first.GetProperty("attendanceRate").GetDouble();
                var code = first.GetProperty("courseCode").GetString();
                insight = isAr
                    ? $" — في **{code}** حضر **{att}** من أصل **{tot}** جلسة بنسبة **{pct}%**."
                    : $" — in **{code}**, attended **{att}/{tot}** sessions (**{pct}%**).";
            }

            var reply = isAr
                ? $"تقرير حضور الطالب **{studentName}** جاهز عبر {coursesCount} مادة{insight}"
                : $"Attendance report for **{studentName}** across {coursesCount} course(s){insight}";
            return new AiProviderResult("Mindtag Smart Engine", reply, richBlocks, null);
        }

        // 17. Courses & Schedules Lookup
        if (ContainsAny(lower, "مواد", "المواد", "مادة", "جدول", "مواعيد", "كورس", "course", "schedule", "slot"))
        {
            var res = await executeToolAsync("list_my_courses_and_schedules", EmptyArgs());
            if (res.RichBlocks != null) richBlocks.AddRange(res.RichBlocks);
            var msg = res.RichBlocks is { Count: > 0 }
                ? (isAr ? $"هذه المواد وجداولها الزمنية في نطاق صلاحيتك يا {callerName}:" : "Here are the courses and schedules in your scope:")
                : (isAr ? "لا توجد مواد مسجلة في نطاقك حالياً." : "No courses found in your scope.");
            return new AiProviderResult("Mindtag Smart Engine", msg, richBlocks, null);
        }

        // 18. Simple Safe Math Expressions (e.g. "احسب 15 * 4" or "120 / 5")
        var mathMatch = Regex.Match(q, @"(?:احسب|كم\s+يساوي|calculate)?\s*([0-9]+(?:\.[0-9]+)?(?:\s*[+\-*/()]\s*[0-9]+(?:\.[0-9]+)?)+)", RegexOptions.IgnoreCase);
        if (mathMatch.Success)
        {
            try
            {
                var expr = mathMatch.Groups[1].Value;
                var val = new DataTable().Compute(expr, null);
                return new AiProviderResult(
                    "Mindtag Smart Engine",
                    isAr ? $"ناتج `{expr}` هو **{val}** يا {callerName}." : $"Result of `{expr}` is **{val}**.",
                    richBlocks,
                    null);
            }
            catch { /* continue */ }
        }

        // 19. Conversational Smart Guidance (aware of caller name + optional Cloud LLM upgrade)
        var smartPrompt = isAr
            ? $"فهمت رسالتك يا **{callerName}**. في وضع المحرك المدمج حالياً أنفذ أوامر المنصة بدقة عالية (طلاب، حضور، تحليلات مواد، إعلانات، وقت وتاريخ، وحفظ معلوماتك).\n\nلو عاوز محادثة مفتوحة شاملة في كل المواضيع + تحليل الصور بالذكاء الاصطناعي البصري، تقدر تحط مفتاح **Groq** أو **Gemini** المجاني من زر الإعدادات فوق، أو اسألني الآن عن:\n• «هات الطالب Ahmed شوف حضر كام مرة»\n• «تقرير مادة CS101»\n• «اعمل إعلان عن ...»"
            : $"Got it, **{callerName}**. Right now I handle all Mindtag portal analytics, student records, announcements, time/date, and persistent memory.\n\nFor open-ended reasoning and visual image analysis, connect a free **Groq** or **Gemini** key from Settings above, or ask me directly about students, courses, or announcements.";

        return new AiProviderResult("Mindtag Smart Engine", smartPrompt, richBlocks, null);
    }

    private static DateTime GetCairoLocalTime()
    {
        try
        {
            var tz = TimeZoneInfo.FindSystemTimeZoneById("Egypt Standard Time");
            return TimeZoneInfo.ConvertTimeFromUtc(DateTime.UtcNow, tz);
        }
        catch
        {
            return DateTime.Now;
        }
    }

    private static async Task<AiProviderResult> HandleAnnouncementIntentAsync(
        AssistantExecutionContext context,
        IReadOnlyList<AiProviderTurnMessage> history,
        string currentMessage,
        string? rememberedCourse,
        Func<string, JsonElement, Task<AssistantToolExecutionResult>> executeToolAsync,
        bool isAr,
        List<AssistantRichBlockDTO> richBlocks)
    {
        var recentUserTexts = history
            .TakeLast(6)
            .Where(h => h.Role == "user")
            .Select(h => h.Content)
            .Append(currentMessage)
            .ToList();

        var combined = string.Join("\n", recentUserTexts);
        var lower = combined.ToLowerInvariant();

        var isGlobal = context.IsAdmin && ContainsAny(lower, "عام", "الجامعة", "الكل", "كل الطلاب", "global", "university");
        var isPinned = ContainsAny(lower, "ثبت", "تثبيت", "مثبت", "مهم", "pin");
        var courseCode = ExtractCourseCode(combined) ?? rememberedCourse;

        string category = "General";
        if (ContainsAny(lower, "امتحان", "ميدترم", "فاينل", "كويز", "exam", "midterm", "quiz")) category = "Exams";
        else if (ContainsAny(lower, "جدول", "ميعاد", "تاجيل", "تأجيل", "نقل قاعة", "schedule")) category = "Schedules";
        else if (ContainsAny(lower, "عاجل", "هام جدا", "urgent", "تنبيه")) category = "Urgent";
        else if (ContainsAny(lower, "نشاط", "مسابقة", "هاكاثون", "activity", "hackathon")) category = "Activities";
        else if (ContainsAny(lower, "محاضرة", "معمل", "درجات", "واجب", "lecture", "lab", "academic")) category = "Academic";

        var cleaned = Regex.Replace(combined, @"\b[A-Za-z]{2,5}\s?\d{2,4}\b", "", RegexOptions.IgnoreCase);
        var lines = cleaned.Split('\n', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries);
        string? title = null;
        string? body = null;

        var topicMatch = Regex.Match(currentMessage, @"(?:عن|بخصوص|عنوانه|title[:：]?)\s+([^\n.]+)", RegexOptions.IgnoreCase);
        if (topicMatch.Success)
        {
            title = topicMatch.Groups[1].Value.Trim();
            body = currentMessage.Trim();
        }
        else if (lines.Length >= 2)
        {
            var descriptive = lines.LastOrDefault(l => l.Length >= 8) ?? currentMessage;
            title = descriptive.Length > 60 ? descriptive[..60].Trim() + "..." : descriptive;
            body = descriptive;
        }
        else if (!ContainsAny(currentMessage.ToLowerInvariant(), "اعمل اعلان", "اعمل إعلان", "انشر اعلان", "create announcement") && currentMessage.Length >= 10)
        {
            title = currentMessage.Length > 60 ? currentMessage[..60].Trim() + "..." : currentMessage;
            body = currentMessage;
        }

        if (string.IsNullOrWhiteSpace(title))
        {
            var stripped = Regex.Replace(currentMessage, @"(اعمل|انشر|اكتب|سوي)\s*(لي\s*)?(اعلان|إعلان|منشور)\s*(عاجل|عام|مثبت)?\s*(لـ|ل|في)?", "", RegexOptions.IgnoreCase).Trim();
            stripped = Regex.Replace(stripped, @"\b[A-Za-z]{2,5}\s?\d{2,4}\b", "", RegexOptions.IgnoreCase).Trim();
            if (stripped.Length >= 6)
            {
                title = stripped.Length > 60 ? stripped[..60].Trim() + "..." : stripped;
                body = stripped;
            }
        }

        var args = JsonSerializer.SerializeToElement(new
        {
            title,
            body,
            category,
            courseCode,
            isGlobal,
            isPinned
        });

        var res = await executeToolAsync("draft_create_announcement", args);
        if (res.StagedAction != null)
        {
            return new AiProviderResult(
                "Mindtag Smart Engine",
                isAr ? $"جهزت مسودة الإعلان بالكامل يا **{context.DisplayName}**. راجع التفاصيل تحت واضغط «تأكيد وتنفيذ» للنشر." : $"Drafted the announcement below, **{context.DisplayName}**. Review and click Confirm to publish.",
                richBlocks,
                res.StagedAction);
        }

        return new AiProviderResult(
            "Mindtag Smart Engine",
            res.DirectUserPrompt ?? (isAr ? "ما هي تفاصيل الإعلان؟" : "What details should be in the announcement?"),
            richBlocks,
            null);
    }

    private static bool IsPureGreeting(string lower)
    {
        var stripped = Regex.Replace(lower, @"[^\p{L}\s]", "").Trim();
        if (stripped.Length > 32) return false;
        var greetings = new[]
        {
            "السلام عليكم", "سلام عليكم", "وعليكم السلام", "اهلا", "أهلا", "اهلين", "مرحبا",
            "ازيك", "إزيك", "عامل ايه", "صباح الخير", "مساء الخير", "هاي",
            "hi", "hello", "hey", "good morning", "good evening", "how are you", "yo"
        };
        return greetings.Any(g => stripped == g || stripped.StartsWith(g + " ") || stripped.EndsWith(" " + g));
    }

    private static bool IsGratitudeOrAck(string lower)
    {
        var stripped = Regex.Replace(lower, @"[^\p{L}\s]", "").Trim();
        if (stripped.Length > 25) return false;
        var words = new[] { "شكرا", "شكراً", "تسلم", "عاش", "تمام", "ماشي", "اوك", "ok", "thanks", "thank you", "great", "awesome" };
        return words.Any(w => stripped == w);
    }

    private static string? ExtractLastCourseFromHistory(IReadOnlyList<AiProviderTurnMessage> history)
    {
        for (int i = history.Count - 1; i >= 0; i--)
        {
            var code = ExtractCourseCode(history[i].Content);
            if (!string.IsNullOrWhiteSpace(code)) return code;
        }
        return null;
    }

    private static string? ExtractLastStudentFromHistory(IReadOnlyList<AiProviderTurnMessage> history)
    {
        for (int i = history.Count - 1; i >= 0; i--)
        {
            var msg = history[i].Content.Replace("**", "");
            var m = Regex.Match(msg, @"(?:الطالب|attendance report for)\s+([A-Za-z\p{IsArabic}\s]{3,40}?)(?:\s+(?:جاهز|across|في|—|in)|$)", RegexOptions.IgnoreCase);
            if (m.Success)
                return m.Groups[1].Value.Trim();
        }
        return null;
    }

    private static JsonElement EmptyArgs() => JsonSerializer.Deserialize<JsonElement>("{}");

    private static bool ContainsAny(string haystack, params string[] needles) =>
        needles.Any(n => haystack.Contains(n, StringComparison.OrdinalIgnoreCase));

    private static string? ExtractCourseCode(string text)
    {
        var match = Regex.Match(text, @"\b([A-Za-z]{2,5}\s?\d{2,4})\b");
        return match.Success ? match.Groups[1].Value.Replace(" ", "").ToUpperInvariant() : null;
    }

    private static string ExtractEntityAfterKeywords(string text, params string[] keywords)
    {
        foreach (var k in keywords)
        {
            var idx = text.IndexOf(k, StringComparison.OrdinalIgnoreCase);
            if (idx >= 0)
            {
                var after = text[(idx + k.Length)..].Trim();
                if (!string.IsNullOrWhiteSpace(after)) return after;
            }
        }
        return text.Trim();
    }

    private static string ExtractStudentQuery(string text, string? courseCode)
    {
        var cleaned = text;
        if (!string.IsNullOrWhiteSpace(courseCode))
            cleaned = Regex.Replace(cleaned, Regex.Escape(courseCode), " ", RegexOptions.IgnoreCase);

        var stopPhrases = new[]
        {
            "شوفلي", "شوف", "هاتلي", "هات", "عاوز اعرف", "عاوز", "ابحث عن", "دور على",
            "قولي", "قول لي", "لو سمحت", "من فضلك", "ممكن", "طيب", "طب", "بص", "هو", "هي", "ده", "دي",
            "الطالب", "طالب", "الطلاب", "طلاب", "اللي اسمه", "الي اسمه", "اسمه", "اسمها",
            "حضر كام مرة", "حضر كم مرة", "غاب كام مرة", "غاب كم مرة", "كام مرة", "كم مرة",
            "نسبة حضور", "تقرير حضور", "سجل حضور", "سجله حاضر", "حضر", "حضور", "غاب", "غياب",
            "في مادة", "في كورس", "في",
            "get student", "find student", "search student", "attendance for", "how many times did", "attend", "student", "named", "check"
        };

        foreach (var p in stopPhrases)
            cleaned = Regex.Replace(cleaned, $@"(?<!\p{{L}}){Regex.Escape(p)}(?!\p{{L}})", " ", RegexOptions.IgnoreCase);

        cleaned = Regex.Replace(cleaned, @"\s+", " ").Trim(' ', '؟', '?', '.', '،', ',');
        return cleaned;
    }
}
