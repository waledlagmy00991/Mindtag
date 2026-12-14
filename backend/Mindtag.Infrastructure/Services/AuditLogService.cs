using Microsoft.AspNetCore.Http;
using Microsoft.Extensions.Logging;
using Mindtag.Core.Entities;
using Mindtag.Core.Enums;
using Mindtag.Core.Interfaces;
using Mindtag.Infrastructure.Data;

namespace Mindtag.Infrastructure.Services;

/// <summary>
/// Writes immutable audit log entries per PRD §14.9.2.
/// Extracts IP and UserAgent from HttpContext.
/// </summary>
public sealed class AuditLogService : IAuditLogService
{
    private readonly AppDbContext _db;
    private readonly IHttpContextAccessor _httpContextAccessor;
    private readonly Microsoft.Extensions.Logging.ILogger<AuditLogService> _logger;
    private readonly ISecurityAlertService _alerts;

    public AuditLogService(AppDbContext db, IHttpContextAccessor httpContextAccessor, Microsoft.Extensions.Logging.ILogger<AuditLogService> logger, ISecurityAlertService alerts)
    {
        _db = db;
        _httpContextAccessor = httpContextAccessor;
        _logger = logger;
        _alerts = alerts;
    }

    /// <inheritdoc />
    public async Task LogAsync(Guid? userId, AuditAction action, string? targetId = null,
        string? metadata = null, bool isSuccess = true)
    {
        var context = _httpContextAccessor.HttpContext;

        var ipAddress = context?.Connection.RemoteIpAddress?.ToString();
        var userAgent = context?.Request.Headers.UserAgent.ToString();
        if (userAgent?.Length > 200) userAgent = userAgent[..200];
        if (targetId?.Length > 100) targetId = targetId[..100];

        // Metadata is intentionally constrained to small JSON objects and scrubbed for common credentials.
        if (metadata?.Length > 2000) metadata = metadata[..2000];
        if (!string.IsNullOrEmpty(metadata))
        {
            foreach (var secret in new[] { "password", "token", "cookie", "authorization", "secret", "code", "qr" })
                metadata = System.Text.RegularExpressions.Regex.Replace(
                    metadata,
                    $"(\\\"[^\\\"]*{secret}[^\\\"]*\\\"\\s*:\\s*\\\")[^\\\"]*(\\\")",
                    "$1[REDACTED]$2",
                    System.Text.RegularExpressions.RegexOptions.IgnoreCase);
        }

        var entry = new AuditLog
        {
            Id = Guid.NewGuid(),
            UserId = userId,
            Action = action,
            TargetId = targetId,
            IpAddress = ipAddress,
            UserAgent = userAgent,
            Metadata = metadata,
            IsSuccess = isSuccess,
            CreatedAt = DateTime.UtcNow,
            CorrelationId = context?.TraceIdentifier is { Length: > 100 } traceId ? traceId[..100] : context?.TraceIdentifier,
            Route = context?.GetEndpoint() is Microsoft.AspNetCore.Routing.RouteEndpoint endpoint
                ? endpoint.RoutePattern.RawText?[..Math.Min(endpoint.RoutePattern.RawText.Length, 200)]
                : null,
            HttpMethod = context?.Request.Method is { Length: > 10 } method ? method[..10] : context?.Request.Method,
            StatusCode = context?.Response.StatusCode
        };
        entry.ActorRole = context?.User?.FindFirst(System.Security.Claims.ClaimTypes.Role)?.Value;

        entry.IpProvenance = context?.Connection.RemoteIpAddress is null ? null : "observed-peer";

        _db.AuditLogs.Add(entry);
        try
        {
            await _db.SaveChangesAsync();
            try { await _alerts.EvaluateAsync(entry); }
            catch (Exception alertError) { _logger.LogError(alertError, "Security alert evaluation failed for {AuditAction}", action); }
        }
        catch (Exception ex)
        {
            // Never recurse through the failed audit store. Emit only a fixed event code.
            _logger.LogCritical(ex, "Audit persistence failure for event type {AuditAction}", action);
            throw;
        }
    }
}
