using System.Security.Claims;
using Mindtag.Core.Entities;
using Mindtag.Core.Enums;
using Mindtag.Infrastructure.Data;

namespace Mindtag.API.Middleware;

public sealed class ApiRequestAuditMiddleware(RequestDelegate next, ILogger<ApiRequestAuditMiddleware> logger)
{
    public async Task InvokeAsync(HttpContext context, AppDbContext db)
    {
        if (context.GetEndpoint()?.Metadata.GetMetadata<Microsoft.AspNetCore.Mvc.Controllers.ControllerActionDescriptor>() is null)
        {
            await next(context);
            return;
        }

        Guid? userId = Guid.TryParse(context.User.FindFirstValue(ClaimTypes.NameIdentifier), out var actorId) ? actorId : null;
        var route = context.GetEndpoint() is Microsoft.AspNetCore.Routing.RouteEndpoint endpoint
            ? endpoint.RoutePattern.RawText
            : null;
        var userAgent = context.Request.Headers.UserAgent.ToString();
        if (userAgent.Length > 200) userAgent = userAgent[..200];
        var peerAddress = context.Connection.RemoteIpAddress?.ToString();
        var ipProvenance = context.Connection.RemoteIpAddress is null ? null : "observed-peer";
        if (context.Request.Headers.ContainsKey("X-Forwarded-For")) ipProvenance = "forwarded-header-present";
        if (route?.Length > 200) route = route[..200];

        var failed = false;
        try
        {
            await next(context);
        }
        catch
        {
            context.Response.StatusCode = StatusCodes.Status500InternalServerError;
            failed = true;
            throw;
        }
        finally
        {
            var entry = new AuditLog
            {
                Id = Guid.NewGuid(),
                UserId = userId,
                ActorRole = context.User.FindFirst(ClaimTypes.Role)?.Value,
                Action = failed ? AuditAction.ApiRequestFailed : AuditAction.ApiRequestCompleted,
                IpAddress = peerAddress is { Length: > 45 } ? peerAddress[..45] : peerAddress,
                IpProvenance = ipProvenance,
                UserAgent = userAgent,
                Metadata = System.Text.Json.JsonSerializer.Serialize(new
                {
                    queryKeys = context.Request.Query.Keys.Take(50).ToArray(),
                    forwardedForPresent = context.Request.Headers.ContainsKey("X-Forwarded-For"),
                    requestContentType = context.Request.ContentType,
                    requestContentLength = context.Request.ContentLength
                }),
                IsSuccess = !failed && context.Response.StatusCode < 400,
                CorrelationId = context.TraceIdentifier.Length > 100 ? context.TraceIdentifier[..100] : context.TraceIdentifier,
                Route = route,
                HttpMethod = context.Request.Method.Length > 10 ? context.Request.Method[..10] : context.Request.Method,
                StatusCode = context.Response.StatusCode,
                CreatedAt = DateTime.UtcNow
            };
            try
            {
                db.AuditLogs.Add(entry);
                await db.SaveChangesAsync(CancellationToken.None);
            }
            catch (Exception ex)
            {
                logger.LogError(ex, "Could not persist API request audit event {TraceId}", context.TraceIdentifier);
            }
        }
    }
}
