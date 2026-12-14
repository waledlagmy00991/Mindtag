using System.Globalization;
using System.Net;
using System.Reflection;
using System.Text;
using Microsoft.Extensions.Options;
using Mindtag.Core.Interfaces;
using Mindtag.Core.Settings;

namespace Mindtag.Infrastructure.Services.Email;

/// <summary>
/// Renders minimalist, high-craft HTML and plain-text transactional emails matching Mindtag's
/// visual identity (deep midnight ink, pure paper surface, signature cobalt accent, embedded
/// light & dark Mindtag brand logos, IBM Plex Sans Arabic / Inter typography, zero emojis).
/// </summary>
public sealed class EmailTemplateRenderer : IEmailTemplateRenderer
{
    public const string LightLogoContentId = "mindtag-logo-light";
    public const string DarkLogoContentId = "mindtag-logo-dark";

    private static readonly Lazy<IReadOnlyList<EmailInlineImage>> BrandLogos = new(LoadEmbeddedLogos);

    private readonly EmailSettings _emailSettings;
    private readonly AttendanceRulesSettings _attendanceRules;

    public EmailTemplateRenderer(
        IOptions<EmailSettings> emailSettings,
        IOptions<AttendanceRulesSettings>? attendanceRules = null)
    {
        _emailSettings = emailSettings.Value;
        _attendanceRules = attendanceRules?.Value ?? new AttendanceRulesSettings();
    }

    public RenderedEmail RenderPasswordResetCode(PasswordResetEmailModel model)
    {
        var isArabic = IsArabic(model.Language);
        var safeName = Encode(string.IsNullOrWhiteSpace(model.RecipientName)
            ? (isArabic ? "عزيزي الطالب" : "Student")
            : model.RecipientName.Trim());
        var safeEmail = Encode(model.RecipientEmail.Trim());
        var safeCode = Encode(model.VerificationCode.Trim());
        var safeSupport = Encode(string.IsNullOrWhiteSpace(_emailSettings.SupportEmail)
            ? "support@mindtag.edu"
            : _emailSettings.SupportEmail.Trim());
        var expiryMinutes = Math.Clamp(model.ExpiryMinutes, 1, 60);
        var formattedTime = Encode(FormatCampusTimestamp(model.RequestedAtUtc, isArabic));
        var year = DateTime.UtcNow.Year;

        var subject = isArabic
            ? "رمز التحقق لإعادة تعيين كلمة المرور — Mindtag"
            : "Your Mindtag verification code";

        var preheader = isArabic
            ? $"رمز التحقق الخاص بك في Mindtag هو {safeCode}، صالح لمدة {expiryMinutes} دقائق."
            : $"Your Mindtag verification code is {safeCode}. Valid for {expiryMinutes} minutes.";

        var subtitle = Encode(isArabic
            ? (string.IsNullOrWhiteSpace(_emailSettings.BrandSubtitleAr) ? "منصة الحضور الذكي والخدمات الجامعية" : _emailSettings.BrandSubtitleAr)
            : (string.IsNullOrWhiteSpace(_emailSettings.BrandSubtitleEn) ? "University Smart Attendance & Academic Platform" : _emailSettings.BrandSubtitleEn));

        var dir = isArabic ? "rtl" : "ltr";
        var lang = isArabic ? "ar" : "en";
        var align = isArabic ? "right" : "left";
        var oppositeAlign = isArabic ? "left" : "right";
        var borderSide = isArabic ? "border-right" : "border-left";
        var padSide = isArabic ? "padding-right" : "padding-left";
        var fontStack = isArabic
            ? "'IBM Plex Sans Arabic', 'Segoe UI', Tahoma, Arial, sans-serif"
            : "'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif";

        var eyebrow = isArabic ? "أمان الحساب" : "ACCOUNT SECURITY";
        var headline = isArabic ? "رمز التحقق لإعادة تعيين كلمة المرور" : "Reset your password";
        var greeting = isArabic ? $"مرحباً {safeName}،" : $"Hi {safeName},";
        var intro = isArabic
            ? "تلقّينا طلباً لإعادة تعيين كلمة المرور المرتبطة بحسابك الجامعي على منصة Mindtag. يرجى إدخال رمز التحقق أدناه داخل التطبيق لإتمام العملية."
            : "We received a request to reset the password for your Mindtag university account. Enter the verification code below in the app to continue.";

        var codeCaption = isArabic ? "رمز التحقق" : "VERIFICATION CODE";
        var validityLine = isArabic
            ? $"صالح لمدة {expiryMinutes} دقائق  &middot;  يُستخدم لمرة واحدة فقط"
            : $"Valid for {expiryMinutes} minutes  &middot;  Single-use only";

        var securityNote = isArabic
            ? "لا تشارك هذا الرمز مع أي شخص، ولن يطلبه منك فريق Mindtag أو إدارة الجامعة أبداً. إذا لم تقم بطلب إعادة تعيين كلمة المرور، يمكنك تجاهل هذه الرسالة بأمان ولن يطرأ أي تغيير على حسابك."
            : "Never share this code with anyone — Mindtag staff and university administration will never ask for it. If you did not request a password reset, you can safely ignore this email and your account will remain unchanged.";

        var accountLabel = isArabic ? "الحساب" : "Account";
        var timeLabel = isArabic ? "التوقيت" : "Requested";
        var footerLine = isArabic
            ? $"رسالة آلية لا تتطلب الرد &middot; للدعم الفني: <a href=\"mailto:{safeSupport}\" class=\"dm-link\" style=\"color:#3B5BDB;text-decoration:none;font-weight:500;\">{safeSupport}</a>"
            : $"Automated message, please do not reply &middot; Support: <a href=\"mailto:{safeSupport}\" class=\"dm-link\" style=\"color:#3B5BDB;text-decoration:none;font-weight:500;\">{safeSupport}</a>";
        var copyright = isArabic
            ? $"&copy; {year} Mindtag &middot; {subtitle}"
            : $"&copy; {year} Mindtag &middot; {subtitle}";

        var logoBlock = BuildResponsiveBrandHeader(isArabic);

        var html = $$"""
<!DOCTYPE html>
<html lang="{{lang}}" dir="{{dir}}" xmlns="http://www.w3.org/1999/xhtml">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <meta http-equiv="X-UA-Compatible" content="IE=edge" />
  <meta name="color-scheme" content="light dark" />
  <meta name="supported-color-schemes" content="light dark" />
  <title>{{Encode(subject)}}</title>
  <link rel="preconnect" href="https://fonts.googleapis.com" />
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
  <link href="https://fonts.googleapis.com/css2?family=IBM+Plex+Mono:wght@600;700&family=IBM+Plex+Sans+Arabic:wght@400;500;600;700&family=Inter:wght@400;500;600;700&display=swap" rel="stylesheet" />
  <style>
    @import url('https://fonts.googleapis.com/css2?family=IBM+Plex+Mono:wght@600;700&family=IBM+Plex+Sans+Arabic:wght@400;500;600;700&family=Inter:wght@400;500;600;700&display=swap');

    :root {
      color-scheme: light dark;
      supported-color-schemes: light dark;
    }

    @media only screen and (max-width: 580px) {
      .email-shell { padding: 20px 12px !important; }
      .email-card { width: 100% !important; border-radius: 10px !important; }
      .header-cell { padding: 28px 24px 20px 24px !important; }
      .content-cell { padding: 28px 24px 30px 24px !important; }
      .otp-value { font-size: 30px !important; letter-spacing: 9px !important; padding-left: 9px !important; }
      .meta-col { display: block !important; width: 100% !important; text-align: {{align}} !important; padding-bottom: 6px !important; }
    }

    @media (prefers-color-scheme: dark) {
      .dm-bg { background-color: #07090E !important; }
      .dm-card { background-color: #0D111A !important; border-color: #1E2534 !important; }
      .dm-divider { border-color: #1E2534 !important; }
      .dm-title { color: #F9FAFB !important; }
      .dm-body { color: #D1D5DB !important; }
      .dm-muted { color: #9CA3AF !important; }
      .dm-strong { color: #F3F4F6 !important; }
      .dm-code-box { background-color: #131926 !important; border-color: #242E42 !important; }
      .dm-code { color: #FFFFFF !important; }
      .dm-accent { color: #6B8AFF !important; }
      .dm-link { color: #6B8AFF !important; }
      .dm-quote { border-color: #2D3748 !important; }
      .logo-light-wrap, .logo-light-img { display: none !important; max-height: 0 !important; overflow: hidden !important; }
      .logo-dark-wrap { display: block !important; max-height: none !important; overflow: visible !important; }
      .logo-dark-img { display: inline-block !important; width: 92px !important; height: auto !important; }
    }

    [data-ogsc] .dm-bg { background-color: #07090E !important; }
    [data-ogsc] .dm-card { background-color: #0D111A !important; border-color: #1E2534 !important; }
    [data-ogsc] .dm-title { color: #F9FAFB !important; }
    [data-ogsc] .dm-body { color: #D1D5DB !important; }
    [data-ogsc] .dm-muted { color: #9CA3AF !important; }
    [data-ogsc] .dm-code-box { background-color: #131926 !important; border-color: #242E42 !important; }
    [data-ogsc] .dm-code { color: #FFFFFF !important; }
    [data-ogsc] .logo-light-wrap, [data-ogsc] .logo-light-img { display: none !important; }
    [data-ogsc] .logo-dark-wrap { display: block !important; max-height: none !important; overflow: visible !important; }
    [data-ogsc] .logo-dark-img { display: inline-block !important; width: 92px !important; height: auto !important; }
  </style>
</head>
<body class="dm-bg" style="margin:0;padding:0;background-color:#F4F5F7;font-family:{{fontStack}};-webkit-font-smoothing:antialiased;-moz-osx-font-smoothing:grayscale;">
  <!-- Inbox Preheader -->
  <div style="display:none;font-size:1px;line-height:1px;max-height:0;max-width:0;opacity:0;overflow:hidden;mso-hide:all;">
    {{preheader}}&#847;&zwnj;&nbsp;&#847;&zwnj;&nbsp;&#847;&zwnj;&nbsp;&#847;&zwnj;&nbsp;&#847;&zwnj;&nbsp;&#847;&zwnj;&nbsp;&#847;&zwnj;&nbsp;&#847;&zwnj;&nbsp;
  </div>

  <table role="presentation" class="dm-bg" width="100%" cellpadding="0" cellspacing="0" border="0" style="width:100%;background-color:#F4F5F7;">
    <tr>
      <td class="email-shell" align="center" style="padding:44px 16px 40px 16px;">

        <!-- Main Card -->
        <table role="presentation" class="email-card dm-card" width="520" cellpadding="0" cellspacing="0" border="0" style="width:520px;max-width:520px;background-color:#FFFFFF;border:1px solid #E5E7EB;border-radius:12px;overflow:hidden;">
          <!-- Signature Brand Cobalt Rule -->
          <tr>
            <td style="height:3px;line-height:3px;font-size:3px;background-color:#3B5BDB;">&nbsp;</td>
          </tr>

          <!-- Centered Brand Logo Header -->
          <tr>
            <td class="header-cell dm-divider" align="center" style="padding:34px 40px 26px 40px;border-bottom:1px solid #EEF0F4;">
              {{logoBlock}}
            </td>
          </tr>

          <!-- Editorial Body -->
          <tr>
            <td class="content-cell" style="padding:34px 40px 36px 40px;text-align:{{align}};">
              <div class="dm-accent" style="font-size:11.5px;font-weight:600;color:#3B5BDB;letter-spacing:{{(isArabic ? "0" : "0.9px")}};text-transform:{{(isArabic ? "none" : "uppercase")}};margin-bottom:8px;">
                {{eyebrow}}
              </div>

              <h1 class="dm-title" style="margin:0 0 20px 0;font-size:21px;line-height:1.4;font-weight:700;color:#0F172A;letter-spacing:{{(isArabic ? "0" : "-0.3px")}};">
                {{headline}}
              </h1>

              <p class="dm-strong" style="margin:0 0 10px 0;font-size:15px;line-height:1.75;font-weight:600;color:#111827;">
                {{greeting}}
              </p>

              <p class="dm-body" style="margin:0 0 28px 0;font-size:14.5px;line-height:1.85;font-weight:400;color:#4B5563;">
                {{intro}}
              </p>

              <!-- Verification Code Panel -->
              <table role="presentation" class="dm-code-box" width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color:#F8F9FB;border:1px solid #E2E6EE;border-radius:10px;margin-bottom:26px;">
                <tr>
                  <td align="center" style="padding:26px 20px 24px 20px;">
                    <div class="dm-muted" style="font-size:11px;font-weight:600;color:#6B7280;letter-spacing:{{(isArabic ? "0.2px" : "1.2px")}};text-transform:{{(isArabic ? "none" : "uppercase")}};margin-bottom:14px;">
                      {{codeCaption}}
                    </div>

                    <div style="margin:0 auto 14px auto;">
                      <span class="otp-value dm-code" dir="ltr" style="display:inline-block;unicode-bidi:isolate;font-family:'IBM Plex Mono','SFMono-Regular',Consolas,'Liberation Mono',Menlo,monospace;font-size:36px;font-weight:700;letter-spacing:12px;padding-left:12px;color:#0F172A;line-height:1.15;">{{safeCode}}</span>
                    </div>

                    <div class="dm-muted" style="font-size:12.5px;line-height:1.5;color:#6B7280;">
                      {{validityLine}}
                    </div>
                  </td>
                </tr>
              </table>

              <!-- Quiet Security Guidance -->
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin-bottom:28px;">
                <tr>
                  <td class="dm-quote dm-muted" style="{{borderSide}}:2px solid #D1D5DB;{{padSide}}:14px;font-size:13px;line-height:1.8;color:#6B7280;text-align:{{align}};">
                    {{securityNote}}
                  </td>
                </tr>
              </table>

              <!-- Request Metadata Strip -->
              <table role="presentation" class="dm-divider" width="100%" cellpadding="0" cellspacing="0" border="0" style="border-top:1px solid #EEF0F4;">
                <tr>
                  <td class="meta-col dm-muted" align="{{align}}" valign="top" style="padding-top:16px;font-size:12px;line-height:1.6;color:#6B7280;">
                    <span>{{accountLabel}}:</span>
                    <span class="dm-strong" dir="ltr" style="unicode-bidi:isolate;color:#1F2937;font-weight:600;">{{safeEmail}}</span>
                  </td>
                  <td class="meta-col dm-muted" align="{{oppositeAlign}}" valign="top" style="padding-top:16px;font-size:12px;line-height:1.6;color:#6B7280;">
                    <span>{{timeLabel}}:</span>
                    <span class="dm-strong" style="color:#1F2937;font-weight:500;">{{formattedTime}}</span>
                  </td>
                </tr>
              </table>
            </td>
          </tr>
        </table>

        <!-- Minimalist Brand Footer -->
        <table role="presentation" width="520" cellpadding="0" cellspacing="0" border="0" style="width:520px;max-width:520px;margin-top:22px;">
          <tr>
            <td align="center" class="dm-muted" style="padding:0 16px;font-size:12px;line-height:1.8;color:#6B7280;">
              <div>{{footerLine}}</div>
              <div style="margin-top:4px;font-size:11.5px;color:#9CA3AF;">{{copyright}}</div>
            </td>
          </tr>
        </table>

      </td>
    </tr>
  </table>
</body>
</html>
""";

        var plainText = BuildPasswordResetPlainText(
            isArabic,
            model.RecipientName,
            model.RecipientEmail,
            model.VerificationCode,
            expiryMinutes,
            FormatCampusTimestamp(model.RequestedAtUtc, isArabic),
            _emailSettings.SupportEmail);

        return new RenderedEmail(subject, html, plainText, BrandLogos.Value);
    }

    public RenderedEmail RenderPasswordChangedConfirmation(PasswordChangedEmailModel model)
    {
        var isArabic = IsArabic(model.Language);
        var safeName = Encode(string.IsNullOrWhiteSpace(model.RecipientName)
            ? (isArabic ? "عزيزي الطالب" : "Student")
            : model.RecipientName.Trim());
        var safeEmail = Encode(model.RecipientEmail.Trim());
        var safeSupport = Encode(string.IsNullOrWhiteSpace(_emailSettings.SupportEmail)
            ? "support@mindtag.edu"
            : _emailSettings.SupportEmail.Trim());
        var formattedTime = Encode(FormatCampusTimestamp(model.ChangedAtUtc, isArabic));
        var year = DateTime.UtcNow.Year;

        var subject = isArabic
            ? "تأكيد تحديث كلمة المرور — Mindtag"
            : "Your Mindtag password was updated";

        var preheader = isArabic
            ? "تم تحديث كلمة مرور حسابك في Mindtag بنجاح وإنهاء جميع الجلسات السابقة."
            : "Your Mindtag password was updated and all previous sessions were signed out.";

        var subtitle = Encode(isArabic
            ? (string.IsNullOrWhiteSpace(_emailSettings.BrandSubtitleAr) ? "منصة الحضور الذكي والخدمات الجامعية" : _emailSettings.BrandSubtitleAr)
            : (string.IsNullOrWhiteSpace(_emailSettings.BrandSubtitleEn) ? "University Smart Attendance & Academic Platform" : _emailSettings.BrandSubtitleEn));

        var dir = isArabic ? "rtl" : "ltr";
        var lang = isArabic ? "ar" : "en";
        var align = isArabic ? "right" : "left";
        var oppositeAlign = isArabic ? "left" : "right";
        var borderSide = isArabic ? "border-right" : "border-left";
        var padSide = isArabic ? "padding-right" : "padding-left";
        var fontStack = isArabic
            ? "'IBM Plex Sans Arabic', 'Segoe UI', Tahoma, Arial, sans-serif"
            : "'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif";

        var eyebrow = isArabic ? "تأكيد الأمان" : "SECURITY NOTICE";
        var headline = isArabic ? "تم تحديث كلمة المرور بنجاح" : "Password updated";
        var greeting = isArabic ? $"مرحباً {safeName}،" : $"Hi {safeName},";
        var body = isArabic
            ? "نؤكد لك أنه تم تغيير كلمة المرور الخاصة بحسابك الجامعي على منصة Mindtag بنجاح، وتم إنهاء جميع الجلسات النشطة السابقة تلقائياً لحماية حسابك."
            : "This confirms that the password for your Mindtag university account was changed. All previous active sessions have been signed out automatically for your protection.";
        var alertNote = isArabic
            ? $"إذا لم تقم أنت بهذا التغيير، يرجى التواصل فوراً مع الدعم الفني عبر <a href=\"mailto:{safeSupport}\" class=\"dm-link\" style=\"color:#3B5BDB;text-decoration:none;font-weight:600;\">{safeSupport}</a> لحماية حسابك."
            : $"If you did not make this change, contact university support immediately at <a href=\"mailto:{safeSupport}\" class=\"dm-link\" style=\"color:#3B5BDB;text-decoration:none;font-weight:600;\">{safeSupport}</a>.";

        var accountLabel = isArabic ? "الحساب" : "Account";
        var timeLabel = isArabic ? "وقت التغيير" : "Changed";
        var copyright = $"&copy; {year} Mindtag &middot; {subtitle}";
        var logoBlock = BuildResponsiveBrandHeader(isArabic);

        var html = $$"""
<!DOCTYPE html>
<html lang="{{lang}}" dir="{{dir}}" xmlns="http://www.w3.org/1999/xhtml">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <meta name="color-scheme" content="light dark" />
  <meta name="supported-color-schemes" content="light dark" />
  <title>{{Encode(subject)}}</title>
  <link href="https://fonts.googleapis.com/css2?family=IBM+Plex+Sans+Arabic:wght@400;500;600;700&family=Inter:wght@400;500;600;700&display=swap" rel="stylesheet" />
  <style>
    @import url('https://fonts.googleapis.com/css2?family=IBM+Plex+Sans+Arabic:wght@400;500;600;700&family=Inter:wght@400;500;600;700&display=swap');
    @media (prefers-color-scheme: dark) {
      .dm-bg { background-color: #07090E !important; }
      .dm-card { background-color: #0D111A !important; border-color: #1E2534 !important; }
      .dm-divider { border-color: #1E2534 !important; }
      .dm-title { color: #F9FAFB !important; }
      .dm-body { color: #D1D5DB !important; }
      .dm-muted { color: #9CA3AF !important; }
      .dm-strong { color: #F3F4F6 !important; }
      .dm-accent { color: #6B8AFF !important; }
      .dm-link { color: #6B8AFF !important; }
      .dm-quote { border-color: #2D3748 !important; }
      .logo-light-wrap, .logo-light-img { display: none !important; max-height: 0 !important; overflow: hidden !important; }
      .logo-dark-wrap { display: block !important; max-height: none !important; overflow: visible !important; }
      .logo-dark-img { display: inline-block !important; width: 92px !important; height: auto !important; }
    }
  </style>
</head>
<body class="dm-bg" style="margin:0;padding:0;background-color:#F4F5F7;font-family:{{fontStack}};-webkit-font-smoothing:antialiased;">
  <div style="display:none;font-size:1px;line-height:1px;max-height:0;max-width:0;opacity:0;overflow:hidden;mso-hide:all;">
    {{preheader}}&#847;&zwnj;&nbsp;&#847;&zwnj;&nbsp;&#847;&zwnj;&nbsp;
  </div>
  <table role="presentation" class="dm-bg" width="100%" cellpadding="0" cellspacing="0" border="0" style="width:100%;background-color:#F4F5F7;">
    <tr>
      <td align="center" style="padding:44px 16px 40px 16px;">
        <table role="presentation" class="dm-card" width="520" cellpadding="0" cellspacing="0" border="0" style="width:520px;max-width:520px;background-color:#FFFFFF;border:1px solid #E5E7EB;border-radius:12px;overflow:hidden;">
          <tr>
            <td style="height:3px;line-height:3px;font-size:3px;background-color:#3B5BDB;">&nbsp;</td>
          </tr>
          <tr>
            <td class="dm-divider" align="center" style="padding:34px 40px 26px 40px;border-bottom:1px solid #EEF0F4;">
              {{logoBlock}}
            </td>
          </tr>
          <tr>
            <td style="padding:34px 40px 36px 40px;text-align:{{align}};">
              <div class="dm-accent" style="font-size:11.5px;font-weight:600;color:#3B5BDB;letter-spacing:{{(isArabic ? "0" : "0.9px")}};text-transform:{{(isArabic ? "none" : "uppercase")}};margin-bottom:8px;">
                {{eyebrow}}
              </div>
              <h1 class="dm-title" style="margin:0 0 20px 0;font-size:21px;line-height:1.4;font-weight:700;color:#0F172A;">
                {{headline}}
              </h1>
              <p class="dm-strong" style="margin:0 0 10px 0;font-size:15px;font-weight:600;color:#111827;">
                {{greeting}}
              </p>
              <p class="dm-body" style="margin:0 0 24px 0;font-size:14.5px;line-height:1.85;color:#4B5563;">
                {{body}}
              </p>
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin-bottom:28px;">
                <tr>
                  <td class="dm-quote dm-muted" style="{{borderSide}}:2px solid #D1D5DB;{{padSide}}:14px;font-size:13px;line-height:1.8;color:#6B7280;text-align:{{align}};">
                    {{alertNote}}
                  </td>
                </tr>
              </table>
              <table role="presentation" class="dm-divider" width="100%" cellpadding="0" cellspacing="0" border="0" style="border-top:1px solid #EEF0F4;">
                <tr>
                  <td class="dm-muted" align="{{align}}" style="padding-top:16px;font-size:12px;color:#6B7280;">
                    <span>{{accountLabel}}:</span>
                    <span class="dm-strong" dir="ltr" style="unicode-bidi:isolate;color:#1F2937;font-weight:600;">{{safeEmail}}</span>
                  </td>
                  <td class="dm-muted" align="{{oppositeAlign}}" style="padding-top:16px;font-size:12px;color:#6B7280;">
                    <span>{{timeLabel}}:</span>
                    <span class="dm-strong" style="color:#1F2937;font-weight:500;">{{formattedTime}}</span>
                  </td>
                </tr>
              </table>
            </td>
          </tr>
        </table>
        <div class="dm-muted" style="margin-top:20px;font-size:11.5px;color:#9CA3AF;text-align:center;">{{copyright}}</div>
      </td>
    </tr>
  </table>
</body>
</html>
""";

        var plainText = isArabic
            ? $"""
Mindtag — تأكيد تحديث كلمة المرور
--------------------------------------------------
مرحباً {model.RecipientName}،

تم تغيير كلمة المرور الخاصة بحسابك الجامعي ({model.RecipientEmail}) بنجاح، وتم إنهاء جميع الجلسات النشطة السابقة تلقائياً لحماية حسابك.

وقت التغيير: {FormatCampusTimestamp(model.ChangedAtUtc, true)}

إذا لم تقم بهذا التغيير، يرجى التواصل فوراً مع الدعم الفني: {_emailSettings.SupportEmail}
"""
            : $"""
Mindtag — Password Updated
--------------------------------------------------
Hi {model.RecipientName},

The password for your Mindtag account ({model.RecipientEmail}) was changed successfully. All previous active sessions were signed out automatically.

Changed at: {FormatCampusTimestamp(model.ChangedAtUtc, false)}

If you did not make this change, contact support immediately: {_emailSettings.SupportEmail}
""";

        return new RenderedEmail(subject, html, plainText, BrandLogos.Value);
    }

    private static string BuildResponsiveBrandHeader(bool isArabic)
    {
        var alt = isArabic ? "Mindtag" : "Mindtag";
        return $$"""
<div class="logo-light-wrap" style="display:block;text-align:center;">
  <img class="logo-light-img" src="cid:{{LightLogoContentId}}" alt="{{alt}}" width="92" style="display:inline-block;width:92px;max-width:92px;height:auto;border:0;outline:none;text-decoration:none;" />
</div>
<!--[if !mso]><!-->
<div class="logo-dark-wrap" style="display:none;max-height:0;overflow:hidden;mso-hide:all;font-size:0;line-height:0;text-align:center;">
  <img class="logo-dark-img" src="cid:{{DarkLogoContentId}}" alt="{{alt}}" width="92" style="display:none;width:92px;max-width:92px;height:auto;border:0;outline:none;text-decoration:none;" />
</div>
<!--<![endif]-->
""";
    }

    private static IReadOnlyList<EmailInlineImage> LoadEmbeddedLogos()
    {
        var assembly = typeof(EmailTemplateRenderer).Assembly;
        var list = new List<EmailInlineImage>(2);

        var lightBytes = ReadEmbeddedResource(assembly, "mindtag-logo-light.png");
        if (lightBytes is { Length: > 0 })
            list.Add(new EmailInlineImage(LightLogoContentId, "mindtag-logo-light.png", "image/png", lightBytes));

        var darkBytes = ReadEmbeddedResource(assembly, "mindtag-logo-dark.png");
        if (darkBytes is { Length: > 0 })
            list.Add(new EmailInlineImage(DarkLogoContentId, "mindtag-logo-dark.png", "image/png", darkBytes));

        return list;
    }

    private static byte[]? ReadEmbeddedResource(Assembly assembly, string fileNameSuffix)
    {
        var resourceName = assembly.GetManifestResourceNames()
            .FirstOrDefault(n => n.EndsWith(fileNameSuffix, StringComparison.OrdinalIgnoreCase));
        if (resourceName is null) return null;

        using var stream = assembly.GetManifestResourceStream(resourceName);
        if (stream is null) return null;

        using var ms = new MemoryStream();
        stream.CopyTo(ms);
        return ms.ToArray();
    }

    private static string BuildPasswordResetPlainText(
        bool isArabic,
        string recipientName,
        string recipientEmail,
        string code,
        int expiryMinutes,
        string formattedTime,
        string supportEmail)
    {
        var sb = new StringBuilder();
        if (isArabic)
        {
            sb.AppendLine("Mindtag — إعادة تعيين كلمة المرور");
            sb.AppendLine("--------------------------------------------------");
            sb.AppendLine($"مرحباً {recipientName}،");
            sb.AppendLine();
            sb.AppendLine("تلقّينا طلباً لإعادة تعيين كلمة المرور لحسابك الجامعي على منصة Mindtag.");
            sb.AppendLine();
            sb.AppendLine($"رمز التحقق: {code}");
            sb.AppendLine($"صالح لمدة {expiryMinutes} دقائق (يُستخدم لمرة واحدة فقط)");
            sb.AppendLine();
            sb.AppendLine("لا تشارك هذا الرمز مع أي شخص. إذا لم تطلب إعادة تعيين كلمة المرور، يمكنك تجاهل هذه الرسالة بأمان.");
            sb.AppendLine();
            sb.AppendLine($"الحساب: {recipientEmail}");
            sb.AppendLine($"التوقيت: {formattedTime}");
            sb.AppendLine($"الدعم الفني: {supportEmail}");
        }
        else
        {
            sb.AppendLine("Mindtag — Reset Your Password");
            sb.AppendLine("--------------------------------------------------");
            sb.AppendLine($"Hi {recipientName},");
            sb.AppendLine();
            sb.AppendLine("We received a request to reset the password for your Mindtag university account.");
            sb.AppendLine();
            sb.AppendLine($"Verification code: {code}");
            sb.AppendLine($"Valid for {expiryMinutes} minutes (single-use only)");
            sb.AppendLine();
            sb.AppendLine("Never share this code with anyone. If you did not request a password reset, you can safely ignore this email.");
            sb.AppendLine();
            sb.AppendLine($"Account: {recipientEmail}");
            sb.AppendLine($"Requested: {formattedTime}");
            sb.AppendLine($"Support: {supportEmail}");
        }
        return sb.ToString();
    }

    private string FormatCampusTimestamp(DateTime utcTime, bool isArabic)
    {
        var normalizedUtc = DateTime.SpecifyKind(utcTime, DateTimeKind.Utc);
        try
        {
            var tzId = string.IsNullOrWhiteSpace(_attendanceRules.CampusTimeZoneId)
                ? "Egypt Standard Time"
                : _attendanceRules.CampusTimeZoneId;
            var tz = TimeZoneInfo.FindSystemTimeZoneById(tzId);
            var local = TimeZoneInfo.ConvertTimeFromUtc(normalizedUtc, tz);
            return isArabic
                ? local.ToString("dd/MM/yyyy · hh:mm tt (القاهرة)", CultureInfo.InvariantCulture)
                : local.ToString("dd MMM yyyy · hh:mm tt (Cairo)", CultureInfo.InvariantCulture);
        }
        catch
        {
            return normalizedUtc.ToString("dd MMM yyyy · HH:mm UTC", CultureInfo.InvariantCulture);
        }
    }

    private static bool IsArabic(string? language)
        => string.IsNullOrWhiteSpace(language)
           || language.Trim().StartsWith("ar", StringComparison.OrdinalIgnoreCase);

    private static string Encode(string value) => WebUtility.HtmlEncode(value);
}
