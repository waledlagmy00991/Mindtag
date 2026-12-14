namespace Mindtag.Core.Settings;

/// <summary>
/// Configuration for cloud object storage (Cloudflare R2 S3-compatible free tier or Local fallback).
/// Bound to the "ObjectStorage" section in appsettings.json.
/// </summary>
public sealed class ObjectStorageSettings
{
    public static readonly string SectionName = "ObjectStorage";

    /// <summary>"Local" (default for dev) or "CloudflareR2" (S3-compatible, $0 egress, 10GB free).</summary>
    public string Provider { get; set; } = "Local";

    /// <summary>Cloudflare R2 Account ID (used to build https://{AccountId}.r2.cloudflarestorage.com).</summary>
    public string AccountId { get; set; } = string.Empty;

    /// <summary>Optional custom S3-compatible endpoint override.</summary>
    public string EndpointUrl { get; set; } = string.Empty;

    /// <summary>Bucket name (e.g. "mindtag-uploads").</summary>
    public string BucketName { get; set; } = "mindtag-uploads";

    /// <summary>R2 API Token Access Key ID (supply via env var ObjectStorage__AccessKeyId in production).</summary>
    public string AccessKeyId { get; set; } = string.Empty;

    /// <summary>R2 API Token Secret Access Key (supply via env var ObjectStorage__SecretAccessKey in production).</summary>
    public string SecretAccessKey { get; set; } = string.Empty;

    /// <summary>Optional custom public CDN domain if bucket has public read enabled (e.g. https://cdn.mindtag.edu).</summary>
    public string PublicBaseUrl { get; set; } = string.Empty;

    /// <summary>Presigned download URL lifetime in minutes. Default: 15.</summary>
    public int PresignedUrlTtlMinutes { get; set; } = 15;
}
