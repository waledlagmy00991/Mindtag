namespace Mindtag.Core.Interfaces;

/// <summary>
/// Inline CID image embedded directly into HTML emails (supported by Gmail, Apple Mail, and Outlook).
/// </summary>
public sealed record EmailInlineImage(
    string ContentId,
    string FileName,
    string ContentType,
    byte[] Content);

/// <summary>
/// Outbound transactional email message payload (HTML + plain-text multipart + optional inline CID images).
/// </summary>
public sealed record EmailMessage(
    string ToEmail,
    string? ToName,
    string Subject,
    string HtmlBody,
    string TextBody,
    string? Category = null,
    IReadOnlyList<EmailInlineImage>? InlineImages = null);

/// <summary>
/// Abstraction for transactional email delivery (SMTP, Resend API, or Dev preview).
/// </summary>
public interface IEmailService
{
    /// <summary>Indicates whether a live or permitted email delivery channel is configured.</summary>
    bool IsConfigured { get; }

    /// <summary>Delivers a transactional email message.</summary>
    Task SendAsync(EmailMessage message, CancellationToken cancellationToken = default);
}
