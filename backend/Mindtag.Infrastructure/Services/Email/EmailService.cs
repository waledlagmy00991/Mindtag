using System.Net;
using System.Net.Http.Headers;
using System.Net.Mail;
using System.Net.Mime;
using System.Text;
using System.Text.Json;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Options;
using Mindtag.Core.Exceptions;
using Mindtag.Core.Interfaces;
using Mindtag.Core.Settings;

namespace Mindtag.Infrastructure.Services.Email;

/// <summary>
/// Production-ready transactional email service supporting:
/// 1. SMTP (Gmail App Password, Office365/University SMTP, Brevo, SendGrid, Mailtrap, Mailpit)
/// 2. Resend HTTPS API (zero-SMTP-port cloud delivery)
/// 3. DevelopmentPreview (Development-only local HTML file preview + structured log)
/// Supports inline CID images (brand logos) and fails closed in Production when unconfigured.
/// </summary>
public sealed class EmailService : IEmailService
{
    private readonly EmailSettings _settings;
    private readonly IHttpClientFactory _httpClientFactory;
    private readonly IHostEnvironment _environment;
    private readonly ILogger<EmailService> _logger;

    public EmailService(
        IOptions<EmailSettings> settings,
        IHttpClientFactory httpClientFactory,
        IHostEnvironment environment,
        ILogger<EmailService> logger)
    {
        _settings = settings.Value;
        _httpClientFactory = httpClientFactory;
        _environment = environment;
        _logger = logger;
    }

    public bool IsConfigured => ResolveProvider() switch
    {
        "smtp" => !string.IsNullOrWhiteSpace(_settings.Smtp.Host)
                  && !string.IsNullOrWhiteSpace(_settings.FromEmail),
        "resend" => !string.IsNullOrWhiteSpace(_settings.Resend.ApiKey)
                    && !string.IsNullOrWhiteSpace(_settings.FromEmail),
        "developmentpreview" => !_environment.IsProduction(),
        _ => false
    };

    public async Task SendAsync(EmailMessage message, CancellationToken cancellationToken = default)
    {
        if (message is null || string.IsNullOrWhiteSpace(message.ToEmail))
            throw new AppException("VALIDATION_ERROR", "Recipient email address is required.");

        var provider = ResolveProvider();
        var sanitizedSubject = SanitizeHeader(message.Subject);
        var sanitizedToEmail = SanitizeHeader(message.ToEmail).Trim();
        var sanitizedToName = string.IsNullOrWhiteSpace(message.ToName) ? null : SanitizeHeader(message.ToName).Trim();
        var safeMessage = message with
        {
            ToEmail = sanitizedToEmail,
            ToName = sanitizedToName,
            Subject = sanitizedSubject
        };

        if (_environment.IsDevelopment() && _settings.SaveLocalPreviewInDevelopment)
        {
            await TryWriteLocalPreviewAsync(safeMessage, cancellationToken);
        }

        switch (provider)
        {
            case "smtp":
                await SendViaSmtpAsync(safeMessage, cancellationToken);
                break;

            case "resend":
                await SendViaResendAsync(safeMessage, cancellationToken);
                break;

            case "developmentpreview":
                if (_environment.IsProduction())
                    throw new AppException("EMAIL_DELIVERY_UNAVAILABLE", "Email delivery service is not configured for production.");

                _logger.LogInformation(
                    "[DEV EMAIL PREVIEW] To={ToEmail} | Subject={Subject} | Category={Category}\n{TextBody}",
                    safeMessage.ToEmail,
                    safeMessage.Subject,
                    safeMessage.Category ?? "general",
                    safeMessage.TextBody);
                break;

            default:
                throw new AppException("EMAIL_DELIVERY_UNAVAILABLE", "Email delivery service is not configured.");
        }
    }

    private string ResolveProvider()
    {
        var configured = (_settings.Provider ?? string.Empty).Trim().ToLowerInvariant();
        if (configured is "smtp" or "resend" or "developmentpreview" or "disabled")
            return configured;

        if (!string.IsNullOrWhiteSpace(_settings.Resend.ApiKey))
            return "resend";
        if (!string.IsNullOrWhiteSpace(_settings.Smtp.Host))
            return "smtp";

        return _environment.IsProduction() ? "disabled" : "developmentpreview";
    }

    private async Task SendViaSmtpAsync(EmailMessage message, CancellationToken cancellationToken)
    {
        var smtp = _settings.Smtp;
        if (string.IsNullOrWhiteSpace(smtp.Host) || string.IsNullOrWhiteSpace(_settings.FromEmail))
            throw new AppException("EMAIL_DELIVERY_UNAVAILABLE", "SMTP email settings are incomplete.");

        using var mail = new MailMessage
        {
            From = new MailAddress(SanitizeHeader(_settings.FromEmail), SanitizeHeader(_settings.FromName), Encoding.UTF8),
            Subject = message.Subject,
            SubjectEncoding = Encoding.UTF8,
            BodyEncoding = Encoding.UTF8,
            HeadersEncoding = Encoding.UTF8,
            IsBodyHtml = true
        };

        mail.To.Add(string.IsNullOrWhiteSpace(message.ToName)
            ? new MailAddress(message.ToEmail)
            : new MailAddress(message.ToEmail, message.ToName, Encoding.UTF8));

        if (!string.IsNullOrWhiteSpace(_settings.ReplyToEmail))
            mail.ReplyToList.Add(new MailAddress(SanitizeHeader(_settings.ReplyToEmail)));

        // Multipart/alternative: plain-text first, HTML (+ inline CID resources) second.
        var plainView = AlternateView.CreateAlternateViewFromString(
            message.TextBody,
            Encoding.UTF8,
            MediaTypeNames.Text.Plain);
        var htmlView = AlternateView.CreateAlternateViewFromString(
            message.HtmlBody,
            Encoding.UTF8,
            MediaTypeNames.Text.Html);

        var resourceStreams = new List<MemoryStream>();
        try
        {
            if (message.InlineImages is { Count: > 0 })
            {
                foreach (var img in message.InlineImages)
                {
                    if (img.Content is null || img.Content.Length == 0 || string.IsNullOrWhiteSpace(img.ContentId))
                        continue;

                    var stream = new MemoryStream(img.Content, writable: false);
                    resourceStreams.Add(stream);
                    var resource = new LinkedResource(stream, new ContentType(img.ContentType) { Name = img.FileName })
                    {
                        ContentId = img.ContentId,
                        TransferEncoding = TransferEncoding.Base64
                    };
                    htmlView.LinkedResources.Add(resource);
                }
            }

            mail.AlternateViews.Add(plainView);
            mail.AlternateViews.Add(htmlView);

            using var client = new SmtpClient(smtp.Host.Trim(), smtp.Port > 0 ? smtp.Port : 587)
            {
                EnableSsl = smtp.EnableSsl,
                DeliveryMethod = SmtpDeliveryMethod.Network,
                Timeout = Math.Clamp(smtp.TimeoutSeconds, 5, 60) * 1000
            };

            if (!string.IsNullOrWhiteSpace(smtp.Username))
            {
                client.UseDefaultCredentials = false;
                client.Credentials = new NetworkCredential(smtp.Username, smtp.Password);
            }

            await client.SendMailAsync(mail, cancellationToken);
            _logger.LogInformation("Email delivered via SMTP to {Recipient} (category: {Category}).",
                MaskEmail(message.ToEmail), message.Category ?? "general");
        }
        catch (Exception ex) when (ex is not OperationCanceledException)
        {
            _logger.LogError(ex, "SMTP email delivery failed for {Recipient} via {Host}:{Port}.",
                MaskEmail(message.ToEmail), smtp.Host, smtp.Port);
            throw new AppException("EMAIL_DELIVERY_UNAVAILABLE", "Unable to deliver email right now. Please try again shortly.");
        }
        finally
        {
            foreach (var stream in resourceStreams)
                stream.Dispose();
        }
    }

    private async Task SendViaResendAsync(EmailMessage message, CancellationToken cancellationToken)
    {
        var resend = _settings.Resend;
        if (string.IsNullOrWhiteSpace(resend.ApiKey) || string.IsNullOrWhiteSpace(_settings.FromEmail))
            throw new AppException("EMAIL_DELIVERY_UNAVAILABLE", "Resend email settings are incomplete.");

        var baseUrl = string.IsNullOrWhiteSpace(resend.BaseUrl)
            ? "https://api.resend.com"
            : resend.BaseUrl.Trim().TrimEnd('/');

        if (!Uri.TryCreate(baseUrl, UriKind.Absolute, out var baseUri) || baseUri.Scheme != Uri.UriSchemeHttps)
            throw new AppException("EMAIL_DELIVERY_UNAVAILABLE", "Resend API base URL must use HTTPS.");

        var fromHeader = string.IsNullOrWhiteSpace(_settings.FromName)
            ? SanitizeHeader(_settings.FromEmail)
            : $"{SanitizeHeader(_settings.FromName)} <{SanitizeHeader(_settings.FromEmail)}>";

        var payload = new Dictionary<string, object?>
        {
            ["from"] = fromHeader,
            ["to"] = new[] { message.ToEmail },
            ["subject"] = message.Subject,
            ["html"] = message.HtmlBody,
            ["text"] = message.TextBody
        };

        if (!string.IsNullOrWhiteSpace(_settings.ReplyToEmail))
            payload["reply_to"] = SanitizeHeader(_settings.ReplyToEmail);

        if (message.InlineImages is { Count: > 0 })
        {
            payload["attachments"] = message.InlineImages
                .Where(img => img.Content is { Length: > 0 } && !string.IsNullOrWhiteSpace(img.ContentId))
                .Select(img => new Dictionary<string, object?>
                {
                    ["filename"] = img.FileName,
                    ["content"] = Convert.ToBase64String(img.Content),
                    ["content_type"] = img.ContentType,
                    ["content_id"] = img.ContentId
                })
                .ToArray();
        }

        using var request = new HttpRequestMessage(HttpMethod.Post, $"{baseUrl}/emails");
        request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", resend.ApiKey.Trim());
        request.Content = new StringContent(JsonSerializer.Serialize(payload), Encoding.UTF8, "application/json");

        try
        {
            var httpClient = _httpClientFactory.CreateClient("ResendEmail");
            using var response = await httpClient.SendAsync(request, cancellationToken);
            if (!response.IsSuccessStatusCode)
            {
                var body = await response.Content.ReadAsStringAsync(cancellationToken);
                _logger.LogError("Resend API delivery failed ({StatusCode}) for {Recipient}: {Response}",
                    (int)response.StatusCode, MaskEmail(message.ToEmail), body.Length > 300 ? body[..300] : body);
                throw new AppException("EMAIL_DELIVERY_UNAVAILABLE", "Unable to deliver email right now. Please try again shortly.");
            }

            _logger.LogInformation("Email delivered via Resend API to {Recipient} (category: {Category}).",
                MaskEmail(message.ToEmail), message.Category ?? "general");
        }
        catch (AppException)
        {
            throw;
        }
        catch (Exception ex) when (ex is not OperationCanceledException)
        {
            _logger.LogError(ex, "Resend API request failed for {Recipient}.", MaskEmail(message.ToEmail));
            throw new AppException("EMAIL_DELIVERY_UNAVAILABLE", "Unable to deliver email right now. Please try again shortly.");
        }
    }

    private async Task TryWriteLocalPreviewAsync(EmailMessage message, CancellationToken cancellationToken)
    {
        try
        {
            var previewDir = Path.Combine(_environment.ContentRootPath, "dev-email-previews");
            Directory.CreateDirectory(previewDir);

            var safeCategory = string.IsNullOrWhiteSpace(message.Category)
                ? "email"
                : new string(message.Category.Where(c => char.IsLetterOrDigit(c) || c == '-' || c == '_').ToArray());
            if (string.IsNullOrWhiteSpace(safeCategory)) safeCategory = "email";

            // Resolve cid: references to data URIs in the local browser preview file only.
            var previewHtml = message.HtmlBody;
            if (message.InlineImages is { Count: > 0 })
            {
                foreach (var img in message.InlineImages)
                {
                    if (img.Content is { Length: > 0 } && !string.IsNullOrWhiteSpace(img.ContentId))
                    {
                        var dataUri = $"data:{img.ContentType};base64,{Convert.ToBase64String(img.Content)}";
                        previewHtml = previewHtml.Replace($"cid:{img.ContentId}", dataUri, StringComparison.OrdinalIgnoreCase);
                    }
                }
            }

            var timestamp = DateTime.UtcNow.ToString("yyyyMMdd-HHmmss");
            var datedPath = Path.Combine(previewDir, $"{timestamp}_{safeCategory}.html");
            var latestPath = Path.Combine(previewDir, "latest.html");

            await File.WriteAllTextAsync(datedPath, previewHtml, Encoding.UTF8, cancellationToken);
            await File.WriteAllTextAsync(latestPath, previewHtml, Encoding.UTF8, cancellationToken);
        }
        catch (Exception ex)
        {
            _logger.LogDebug(ex, "Could not write local email preview file.");
        }
    }

    private static string SanitizeHeader(string value)
        => value.Replace("\r", string.Empty, StringComparison.Ordinal)
                .Replace("\n", string.Empty, StringComparison.Ordinal)
                .Trim();

    private static string MaskEmail(string email)
    {
        var atIndex = email.IndexOf('@');
        if (atIndex <= 1) return "***";
        return $"{email[0]}***{email[atIndex..]}";
    }
}
