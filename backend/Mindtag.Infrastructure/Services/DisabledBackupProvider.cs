using Mindtag.Core.Interfaces;

namespace Mindtag.Infrastructure.Services;

public sealed class DisabledBackupProvider : IBackupProvider
{
    public string Name => "NotConfigured";
    public bool IsProductionReady => false;
    public Task<string> StoreAsync(Stream encryptedArtifact, string immutableName, CancellationToken cancellationToken) => throw new InvalidOperationException("A reviewed encrypted backup provider is not configured.");
    public Task<bool> VerifyAsync(string artifactId, string expectedSha256, CancellationToken cancellationToken) => Task.FromResult(false);
}
