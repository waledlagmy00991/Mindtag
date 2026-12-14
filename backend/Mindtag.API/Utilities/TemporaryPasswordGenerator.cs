using System.Security.Cryptography;

namespace Mindtag.API.Utilities;

internal static class TemporaryPasswordGenerator
{
    private const string Alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789!@#$%";

    public static string Create() => RandomNumberGenerator.GetString(Alphabet, 20);
}
