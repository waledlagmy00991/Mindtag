namespace Mindtag.Core.Settings;

/// <summary>
/// Configuration for outbound transactional emails (password reset codes, security notices).
/// Bound to the "Email" section in appsettings.json.
/// </summary>
public sealed class EmailSettings
{
    public static readonly string SectionName = "Email";

    /// <summary>
    /// Email delivery provider:
    /// - "Smtp" (Gmail, Office365/University SMTP, Brevo, SendGrid SMTP, Mailtrap, Mailpit)
    /// - "Resend" (Resend HTTPS API — ideal when cloud hosts restrict outbound SMTP ports)
    /// - "DevelopmentPreview" (Development only: logs message and writes HTML preview files locally)
    /// - "Disabled" (No email delivery; fails closed in Production)
    /// </summary>
    public string Provider { get; set; } = "DevelopmentPreview";

    /// <summary>Sender email address shown in the From header.</summary>
    public string FromEmail { get; set; } = "noreply@mindtag.edu";

    /// <summary>Sender display name shown in email clients.</summary>
    public string FromName { get; set; } = "Mindtag";

    /// <summary>Optional Reply-To email address.</summary>
    public string ReplyToEmail { get; set; } = string.Empty;

    /// <summary>Support contact displayed in email footers.</summary>
    public string SupportEmail { get; set; } = "support@mindtag.edu";

    /// <summary>English platform/university subtitle shown in email headers.</summary>
    public string BrandSubtitleEn { get; set; } = "University Smart Attendance & Academic Platform";

    /// <summary>Arabic platform/university subtitle shown in email headers.</summary>
    public string BrandSubtitleAr { get; set; } = "منصة الحضور الذكي والخدمات الجامعية";

    /// <summary>When true in Development, writes rendered HTML previews to local dev-email-previews folder.</summary>
    public bool SaveLocalPreviewInDevelopment { get; set; } = true;

    /// <summary>SMTP server configuration (used when Provider = "Smtp").</summary>
    public SmtpEmailSettings Smtp { get; set; } = new();

    /// <summary>Resend HTTP API configuration (used when Provider = "Resend").</summary>
    public ResendEmailSettings Resend { get; set; } = new();

    /// <summary>Password reset OTP & rate-limit policy.</summary>
    public PasswordResetEmailSettings PasswordReset { get; set; } = new();
}

public sealed class SmtpEmailSettings
{
    public string Host { get; set; } = string.Empty;
    public int Port { get; set; } = 587;
    public string Username { get; set; } = string.Empty;
    public string Password { get; set; } = string.Empty;
    public bool EnableSsl { get; set; } = true;
    public int TimeoutSeconds { get; set; } = 15;
}

public sealed class ResendEmailSettings
{
    public string ApiKey { get; set; } = string.Empty;
    public string BaseUrl { get; set; } = "https://api.resend.com";
}

public sealed class PasswordResetEmailSettings
{
    /// <summary>How long a 6-digit verification code remains valid (minutes). Default: 10.</summary>
    public int CodeExpiryMinutes { get; set; } = 10;

    /// <summary>Minimum wait between consecutive code requests for the same email (seconds). Default: 60.</summary>
    public int ResendCooldownSeconds { get; set; } = 60;

    /// <summary>Maximum password reset email requests allowed per email address per hour. Default: 5.</summary>
    public int MaxRequestsPerHour { get; set; } = 5;

    /// <summary>Maximum wrong verification code attempts before the active code is invalidated. Default: 5.</summary>
    public int MaxVerifyAttempts { get; set; } = 5;

    /// <summary>How long the verified single-use reset token stays valid after OTP confirmation (minutes). Default: 10.</summary>
    public int ResetTokenExpiryMinutes { get; set; } = 10;

    /// <summary>Send a confirmation email after a password is successfully reset. Default: true.</summary>
    public bool SendConfirmationEmail { get; set; } = true;
}
