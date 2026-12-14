namespace Mindtag.Infrastructure.Utils;

public static class ImageSignaturePolicy
{
    public static (string Extension, string ContentType)? Detect(ReadOnlySpan<byte> bytes)
    {
        if (bytes.Length >= 3 && bytes[0] == 0xFF && bytes[1] == 0xD8 && bytes[2] == 0xFF)
            return (".jpg", "image/jpeg");

        ReadOnlySpan<byte> pngSignature = [0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A];
        if (bytes.Length >= pngSignature.Length && bytes[..pngSignature.Length].SequenceEqual(pngSignature))
            return (".png", "image/png");

        if (bytes.Length >= 12 && bytes[..4].SequenceEqual("RIFF"u8) && bytes[8..12].SequenceEqual("WEBP"u8))
            return (".webp", "image/webp");

        if (bytes.Length >= 12 && bytes[4..8].SequenceEqual("ftyp"u8))
            return (".m4a", "audio/mp4");
        if (bytes.Length >= 12 && bytes[..4].SequenceEqual("RIFF"u8) && bytes[8..12].SequenceEqual("WAVE"u8))
            return (".wav", "audio/wav");
        if (bytes.Length >= 2 && bytes[0] == 0xFF && (bytes[1] & 0xF6) == 0xF0)
            return (".aac", "audio/aac");
        if (bytes.Length >= 3 && bytes[..3].SequenceEqual("ID3"u8))
            return (".mp3", "audio/mpeg");
        if (bytes.Length >= 2 && bytes[0] == 0xFF && (bytes[1] & 0xE0) == 0xE0)
            return (".mp3", "audio/mpeg");

        return null;
    }
}
