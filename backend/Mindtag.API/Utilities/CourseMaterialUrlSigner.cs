using System.Security.Cryptography;
using System.Text;

namespace Mindtag.API.Utilities;

/// <summary>
/// Shared HMAC-SHA256 signer and verifier for course material download URLs so both
/// CourseMaterialsController and StudentWorkspaceController produce identical signed links.
/// </summary>
public static class CourseMaterialUrlSigner
{
    private static readonly byte[] DomainContext = Encoding.UTF8.GetBytes("mindtag-course-material-download-v1");

    public static byte[] DeriveKey(string accessSecret) =>
        HMACSHA256.HashData(Encoding.UTF8.GetBytes(accessSecret), DomainContext);

    public static string CreateSignedDownloadUrl(Guid courseId, Guid materialId, string accessSecret, int ttlMinutes = 15)
    {
        var expires = DateTimeOffset.UtcNow.AddMinutes(ttlMinutes).ToUnixTimeSeconds();
        var payload = $"{courseId:N}:{materialId:N}:{expires}";
        var key = DeriveKey(accessSecret);
        var signature = Convert.ToHexString(HMACSHA256.HashData(key, Encoding.UTF8.GetBytes(payload))).ToLowerInvariant();
        return $"/courses/{courseId}/materials/{materialId}/download?expires={expires}&signature={signature}";
    }

    public static bool IsValidSignature(Guid courseId, Guid materialId, long expires, string? signature, string accessSecret)
    {
        if (string.IsNullOrWhiteSpace(signature) || signature.Length != 64) return false;
        var payload = $"{courseId:N}:{materialId:N}:{expires}";
        var expected = HMACSHA256.HashData(DeriveKey(accessSecret), Encoding.UTF8.GetBytes(payload));
        try
        {
            return CryptographicOperations.FixedTimeEquals(expected, Convert.FromHexString(signature));
        }
        catch (FormatException)
        {
            return false;
        }
    }
}
