using Mindtag.Core.Interfaces;

namespace Mindtag.Infrastructure.Services;

/// <summary>
/// Local filesystem object storage fallback for Development when Cloudflare R2 is not configured.
/// </summary>
public sealed class LocalObjectStorageService : IObjectStorageService
{
    private readonly string _rootPath;

    public LocalObjectStorageService(string rootPath)
    {
        _rootPath = Path.GetFullPath(rootPath);
        Directory.CreateDirectory(_rootPath);
    }

    public string ProviderName => "Local";
    public bool IsCloudStorage => false;

    public async Task<string> UploadAsync(string objectKey, Stream content, string contentType, CancellationToken cancellationToken = default)
    {
        var safePath = ResolveSafePath(objectKey);
        Directory.CreateDirectory(Path.GetDirectoryName(safePath)!);
        await using var fs = new FileStream(safePath, FileMode.Create, FileAccess.Write, FileShare.None, 81920, useAsync: true);
        await content.CopyToAsync(fs, cancellationToken);
        return objectKey.TrimStart('/').Replace('\\', '/');
    }

    public Task DeleteAsync(string objectKey, CancellationToken cancellationToken = default)
    {
        var safePath = ResolveSafePath(objectKey);
        if (File.Exists(safePath)) File.Delete(safePath);
        return Task.CompletedTask;
    }

    public string? CreatePresignedDownloadUrl(string objectKey, string? downloadFileName = null, TimeSpan? ttl = null) => null;

    private string ResolveSafePath(string objectKey)
    {
        var relative = objectKey.Trim().TrimStart('/', '\\').Replace('/', Path.DirectorySeparatorChar);
        var full = Path.GetFullPath(Path.Combine(_rootPath, relative));
        if (!full.StartsWith(_rootPath + Path.DirectorySeparatorChar, StringComparison.OrdinalIgnoreCase))
            throw new InvalidOperationException("Object storage key attempted path traversal.");
        return full;
    }
}
