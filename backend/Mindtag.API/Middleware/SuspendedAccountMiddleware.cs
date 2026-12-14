using System.Security.Claims;
using Microsoft.EntityFrameworkCore;
using Mindtag.Infrastructure.Data;

namespace Mindtag.API.Middleware;

public sealed class SuspendedAccountMiddleware(RequestDelegate next)
{
    public async Task InvokeAsync(HttpContext context, AppDbContext db)
    {
        if (context.User.Identity?.IsAuthenticated == true &&
            Guid.TryParse(context.User.FindFirstValue(ClaimTypes.NameIdentifier), out var userId) &&
            await db.Users.AsNoTracking().AnyAsync(x => x.Id == userId && x.SecurityReviewSuspended, context.RequestAborted))
        {
            context.Response.StatusCode = StatusCodes.Status423Locked;
            await context.Response.WriteAsJsonAsync(new
            {
                success = false,
                error = new { code = "ACCOUNT_REVIEW_SUSPENDED", message = "Account access is temporarily suspended pending administrator review." }
            }, context.RequestAborted);
            return;
        }
        await next(context);
    }
}
