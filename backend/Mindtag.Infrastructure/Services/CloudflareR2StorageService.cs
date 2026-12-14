using System.Globalization;
using System.Net.Http.Headers;
using System.Security.Cryptography;
using System.Text;
using Microsoft.Extensions.Options;
using Mindtag.Core.Interfaces;
using Mindtag.Core.Settings;

namespace Mindtag.Infrastructure.Services;

/// <summary>
/// Zero-dependency Cloudflare R2 (S3-compatible) object storage client using AWS Signature V4.
/// Supports Cloudflare R2's free tier (10 GB/mo, 0$ egress) with direct presigned GET downloads.
/// </summary>
public sealed class CloudflareR2StorageService : IObjectStorageService
{
    private const string Region = "auto";
    private const string Service = "s3";
    private readonly ObjectStorageSettings _settings;
    private readonly IHttpClientFactory _httpClientFactory;

    public CloudflareR2StorageService(IOptions<ObjectStorageSettings> settings, IHttpClientFactory httpClientFactory)
    {
        _settings = settings.Value;
        _httpClientFactory = httpClientFactory;
    }

    public string ProviderName => "CloudflareR2";
    public bool IsCloudStorage => true;

    private Uri GetEndpointUri()
    {
        if (!string.IsNullOrWhiteSpace(_settings.EndpointUrl))
            return new Uri(_settings.EndpointUrl.TrimEnd('/'));
        return new Uri($"https://{_settings.AccountId.Trim()}.r2.cloudflarestorage.com");
    }

    public async Task<string> UploadAsync(string objectKey, Stream content, string contentType, CancellationToken cancellationToken = default)
    {
        var normalizedKey = NormalizeKey(objectKey);
        using var ms = new MemoryStream();
        await content.CopyToAsync(ms, cancellationToken);
        var bytes = ms.ToArray();
        var payloadHash = Sha256Hex(bytes);

        var endpoint = GetEndpointUri();
        var canonicalUri = $"/{Uri.EscapeDataString(_settings.BucketName)}/{EscapeKey(normalizedKey)}";
        var requestUri = new Uri(endpoint, canonicalUri);

        var utcNow = DateTime.UtcNow;
        var amzDate = utcNow.ToString("yyyyMMdd'T'HHmmss'Z'", CultureInfo.InvariantCulture);
        var dateStamp = utcNow.ToString("yyyyMMdd", CultureInfo.InvariantCulture);

        using var req = new HttpRequestMessage(HttpMethod.Put, requestUri);
        req.Content = new ByteArrayContent(bytes);
        req.Content.Headers.ContentType = new MediaTypeHeaderValue(string.IsNullOrWhiteSpace(contentType) ? "application/octet-stream" : contentType);
        req.Headers.Host = endpoint.Authority;
        req.Headers.Add("x-amz-date", amzDate);
        req.Headers.Add("x-amz-content-sha256", payloadHash);

        var authHeader = BuildAuthorizationHeader("PUT", canonicalUri, "", endpoint.Authority, amzDate, dateStamp, payloadHash);
        req.Headers.TryAddWithoutValidation("Authorization", authHeader);

        var client = _httpClientFactory.CreateClient("ObjectStorage");
        using var resp = await client.SendAsync(req, cancellationToken);
        resp.EnsureSuccessStatusCode();
        return normalizedKey;
    }

    public async Task DeleteAsync(string objectKey, CancellationToken cancellationToken = default)
    {
        var normalizedKey = NormalizeKey(objectKey);
        var payloadHash = Sha256Hex(Array.Empty<byte>());

        var endpoint = GetEndpointUri();
        var canonicalUri = $"/{Uri.EscapeDataString(_settings.BucketName)}/{EscapeKey(normalizedKey)}";
        var requestUri = new Uri(endpoint, canonicalUri);

        var utcNow = DateTime.UtcNow;
        var amzDate = utcNow.ToString("yyyyMMdd'T'HHmmss'Z'", CultureInfo.InvariantCulture);
        var dateStamp = utcNow.ToString("yyyyMMdd", CultureInfo.InvariantCulture);

        using var req = new HttpRequestMessage(HttpMethod.Delete, requestUri);
        req.Headers.Host = endpoint.Authority;
        req.Headers.Add("x-amz-date", amzDate);
        req.Headers.Add("x-amz-content-sha256", payloadHash);

        var authHeader = BuildAuthorizationHeader("DELETE", canonicalUri, "", endpoint.Authority, amzDate, dateStamp, payloadHash);
        req.Headers.TryAddWithoutValidation("Authorization", authHeader);

        var client = _httpClientFactory.CreateClient("ObjectStorage");
        using var resp = await client.SendAsync(req, cancellationToken);
        if ((int)resp.StatusCode != 404)
            resp.EnsureSuccessStatusCode();
    }

    public string? CreatePresignedDownloadUrl(string objectKey, string? downloadFileName = null, TimeSpan? ttl = null)
    {
        var normalizedKey = NormalizeKey(objectKey);
        var expirySeconds = Math.Clamp((int)(ttl ?? TimeSpan.FromMinutes(Math.Max(1, _settings.PresignedUrlTtlMinutes))).TotalSeconds, 60, 7 * 24 * 3600);
        var endpoint = GetEndpointUri();
        var canonicalUri = $"/{Uri.EscapeDataString(_settings.BucketName)}/{EscapeKey(normalizedKey)}";

        var utcNow = DateTime.UtcNow;
        var amzDate = utcNow.ToString("yyyyMMdd'T'HHmmss'Z'", CultureInfo.InvariantCulture);
        var dateStamp = utcNow.ToString("yyyyMMdd", CultureInfo.InvariantCulture);
        var credentialScope = $"{dateStamp}/{Region}/{Service}/aws4_request";

        var queryParams = new SortedDictionary<string, string>(StringComparer.Ordinal)
        {
            ["X-Amz-Algorithm"] = "AWS4-HMAC-SHA256",
            ["X-Amz-Credential"] = $"{_settings.AccessKeyId}/{credentialScope}",
            ["X-Amz-Date"] = amzDate,
            ["X-Amz-Expires"] = expirySeconds.ToString(CultureInfo.InvariantCulture),
            ["X-Amz-SignedHeaders"] = "host"
        };

        if (!string.IsNullOrWhiteSpace(downloadFileName))
        {
            var safeName = Path.GetFileName(downloadFileName).Replace("\"", "");
            queryParams["response-content-disposition"] = $"attachment; filename=\"{safeName}\"";
        }

        var canonicalQuery = string.Join("&", queryParams.Select(kv => $"{AwsEncode(kv.Key)}={AwsEncode(kv.Value)}"));
        var canonicalHeaders = $"host:{endpoint.Authority}\n";
        var canonicalRequest = $"GET\n{canonicalUri}\n{canonicalQuery}\n{canonicalHeaders}\nhost\nUNSIGNED-PAYLOAD";
        var stringToSign = $"AWS4-HMAC-SHA256\n{amzDate}\n{credentialScope}\n{Sha256Hex(Encoding.UTF8.GetBytes(canonicalRequest))}";
        var signingKey = DeriveSigningKey(_settings.SecretAccessKey, dateStamp);
        var signature = Convert.ToHexString(HmacSha256(signingKey, stringToSign)).ToLowerInvariant();

        return $"{endpoint.GetLeftPart(UriPartial.Authority)}{canonicalUri}?{canonicalQuery}&X-Amz-Signature={signature}";
    }

    private string BuildAuthorizationHeader(string method, string canonicalUri, string canonicalQuery, string host, string amzDate, string dateStamp, string payloadHash)
    {
        var credentialScope = $"{dateStamp}/{Region}/{Service}/aws4_request";
        var canonicalHeaders = $"host:{host}\nx-amz-content-sha256:{payloadHash}\nx-amz-date:{amzDate}\n";
        const string signedHeaders = "host;x-amz-content-sha256;x-amz-date";
        var canonicalRequest = $"{method}\n{canonicalUri}\n{canonicalQuery}\n{canonicalHeaders}\n{signedHeaders}\n{payloadHash}";
        var stringToSign = $"AWS4-HMAC-SHA256\n{amzDate}\n{credentialScope}\n{Sha256Hex(Encoding.UTF8.GetBytes(canonicalRequest))}";
        var signingKey = DeriveSigningKey(_settings.SecretAccessKey, dateStamp);
        var signature = Convert.ToHexString(HmacSha256(signingKey, stringToSign)).ToLowerInvariant();

        return $"AWS4-HMAC-SHA256 Credential={_settings.AccessKeyId}/{credentialScope}, SignedHeaders={signedHeaders}, Signature={signature}";
    }

    private static byte[] DeriveSigningKey(string secretKey, string dateStamp)
    {
        var kDate = HmacSha256(Encoding.UTF8.GetBytes("AWS4" + secretKey), dateStamp);
        var kRegion = HmacSha256(kDate, Region);
        var kService = HmacSha256(kRegion, Service);
        return HmacSha256(kService, "aws4_request");
    }

    private static byte[] HmacSha256(byte[] key, string data) =>
        HMACSHA256.HashData(key, Encoding.UTF8.GetBytes(data));

    private static string Sha256Hex(byte[] bytes) =>
        Convert.ToHexString(SHA256.HashData(bytes)).ToLowerInvariant();

    private static string NormalizeKey(string objectKey) =>
        objectKey.Trim().TrimStart('/').Replace('\\', '/');

    private static string EscapeKey(string normalizedKey) =>
        string.Join("/", normalizedKey.Split('/').Select(AwsEncode));

    private static string AwsEncode(string value)
    {
        var sb = new StringBuilder(value.Length);
        foreach (var b in Encoding.UTF8.GetBytes(value))
        {
            if ((b >= 'A' && b <= 'Z') || (b >= 'a' && b <= 'z') || (b >= '0' && b <= '9') || b is (byte)'-' or (byte)'_' or (byte)'.' or (byte)'~')
                sb.Append((char)b);
            else
                sb.Append('%').Append(b.ToString("X2", CultureInfo.InvariantCulture));
        }
        return sb.ToString();
    }
}
