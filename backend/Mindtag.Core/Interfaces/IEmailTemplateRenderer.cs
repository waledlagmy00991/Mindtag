namespace Mindtag.Core.Interfaces;

public sealed record RenderedEmail(
    string Subject,
    string HtmlBody,
    string TextBody,
    IReadOnlyList<EmailInlineImage>? InlineImages = null);

public sealed record PasswordResetEmailModel(
    string RecipientName,
    string RecipientEmail,
    string VerificationCode,
    int ExpiryMinutes,
    DateTime RequestedAtUtc,
    string Language = "ar");

public sealed record PasswordChangedEmailModel(
    string RecipientName,
    string RecipientEmail,
    DateTime ChangedAtUtc,
    string Language = "ar");

/// <summary>
/// Renders branded, responsive, email-client-compatible HTML and plain-text emails.
/// </summary>
public interface IEmailTemplateRenderer
{
    RenderedEmail RenderPasswordResetCode(PasswordResetEmailModel model);
    RenderedEmail RenderPasswordChangedConfirmation(PasswordChangedEmailModel model);
}
