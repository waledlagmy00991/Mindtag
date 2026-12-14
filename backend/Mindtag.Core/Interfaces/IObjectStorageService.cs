namespace Mindtag.Core.Interfaces;

/// <summary>
/// Cloud-agnostic object storage abstraction supporting Cloudflare R2 (free 10GB / $0 egress)
/// and local filesystem fallback in development.
/// </summary>
public interface IObjectStorageService
{
    string ProviderName { get; }
    bool IsCloudStorage { get; }

    /// <summary>Uploads an object under the given key (e.g. "courses/{courseId}/{fileId}.pdf").</summary>
    Task<string> UploadAsync(string objectKey, Stream content, string contentType, CancellationToken cancellationToken = default);

    /// <summary>Deletes an object if it exists.</summary>
    Task DeleteAsync(string objectKey, CancellationToken cancellationToken = default);

    /// <summary>Generates a time-limited SigV4 presigned GET URL for direct client download from Cloudflare R2.</summary>
    string? CreatePresignedDownloadUrl(string objectKey, string? downloadFileName = null, TimeSpan? ttl = null);
}
