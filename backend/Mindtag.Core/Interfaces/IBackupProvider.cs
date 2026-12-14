namespace Mindtag.Core.Interfaces;

public interface IBackupProvider
{
    string Name { get; }
    bool IsProductionReady { get; }
    Task<string> StoreAsync(Stream encryptedArtifact, string immutableName, CancellationToken cancellationToken);
    Task<bool> VerifyAsync(string artifactId, string expectedSha256, CancellationToken cancellationToken);
}

public interface IBackupJob
{
    Task<Guid> RunAsync(string idempotencyKey, CancellationToken cancellationToken);
}

public interface IBackupCatalog
{
    Task<IReadOnlyList<Entities.BackupRecord>> ListAsync(int page, int limit, CancellationToken cancellationToken);
}
