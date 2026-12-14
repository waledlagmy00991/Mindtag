using Mindtag.Core.Entities;

namespace Mindtag.Core.Interfaces;

public interface ISecurityAlertService
{
    Task EvaluateAsync(AuditLog entry, CancellationToken cancellationToken = default);
    Task<IReadOnlyList<SecurityAlert>> ListAsync(int page, int limit, string? state, CancellationToken cancellationToken = default);
}
