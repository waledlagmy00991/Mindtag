using System.Security.Cryptography;
using System.Text;

namespace Mindtag.Infrastructure.Services;

public static class TotpService
{
    private const string Base32Alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";

    public static string NewSecret()
    {
        var bytes = RandomNumberGenerator.GetBytes(20);
        var result = new StringBuilder(32);
        var buffer = 0;
        var bits = 0;
        foreach (var value in bytes)
        {
            buffer = (buffer << 8) | value;
            bits += 8;
            while (bits >= 5)
            {
                result.Append(Base32Alphabet[(buffer >> (bits - 5)) & 31]);
                bits -= 5;
            }
        }
        if (bits > 0) result.Append(Base32Alphabet[(buffer << (5 - bits)) & 31]);
        return result.ToString();
    }

    public static bool Verify(string secret, string code, DateTime utcNow)
        => TryVerify(secret, code, utcNow, out _);

    internal static string GenerateCode(string secret, long counter) => Generate(secret, counter);

    public static bool TryVerify(string secret, string code, DateTime utcNow, out long matchedCounter)
    {
        matchedCounter = -1;
        if (code.Length != 6 || !code.All(char.IsAsciiDigit)) return false;
        var counter = new DateTimeOffset(utcNow).ToUnixTimeSeconds() / 30;
        for (var offset = -1; offset <= 1; offset++)
            if (CryptographicOperations.FixedTimeEquals(Encoding.ASCII.GetBytes(Generate(secret, counter + offset)), Encoding.ASCII.GetBytes(code))) { matchedCounter = counter + offset; return true; }
        return false;
    }

    private static string Generate(string secret, long counter)
    {
        var key = DecodeBase32(secret);
        Span<byte> input = stackalloc byte[8];
        System.Buffers.Binary.BinaryPrimitives.WriteInt64BigEndian(input, counter);
        var hash = HMACSHA1.HashData(key, input);
        var offset = hash[^1] & 0x0f;
        var binary = ((hash[offset] & 0x7f) << 24) | (hash[offset + 1] << 16) | (hash[offset + 2] << 8) | hash[offset + 3];
        return (binary % 1_000_000).ToString("D6", System.Globalization.CultureInfo.InvariantCulture);
    }

    private static byte[] DecodeBase32(string secret)
    {
        var normalized = secret.TrimEnd('=').ToUpperInvariant();
        var output = new List<byte>(normalized.Length * 5 / 8);
        var buffer = 0;
        var bits = 0;
        foreach (var character in normalized)
        {
            var value = Base32Alphabet.IndexOf(character);
            if (value < 0) throw new FormatException("Invalid Base32 TOTP secret.");
            buffer = (buffer << 5) | value;
            bits += 5;
            if (bits >= 8)
            {
                output.Add((byte)(buffer >> (bits - 8)));
                bits -= 8;
            }
        }
        return output.ToArray();
    }
}
