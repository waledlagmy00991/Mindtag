namespace Mindtag.Infrastructure.Utils;

public static class UploadValidation
{
    public static bool IsSupportedStudentImportExtension(string fileName) =>
        Path.GetExtension(fileName).ToLowerInvariant() is ".xlsx" or ".csv";

    public static bool IsWithinLimit(long fileSize, long maxBytes) =>
        fileSize > 0 && fileSize <= maxBytes;

    public static bool IsWithinBatchLimit(IEnumerable<long> fileSizes, int maxFiles, long maxTotalBytes, long maxFileBytes)
    {
        var count = 0;
        long total = 0;
        foreach (var fileSize in fileSizes)
        {
            count++;
            if (count > maxFiles || fileSize <= 0 || fileSize > maxFileBytes)
                return false;

            if (fileSize > maxTotalBytes - total)
                return false;
            total += fileSize;
        }

        return count > 0;
    }

    public static bool IsValidXlsxArchive(Stream content, long maxExpandedBytes, long maxEntryBytes)
    {
        try
        {
            using var archive = new System.IO.Compression.ZipArchive(
                content, System.IO.Compression.ZipArchiveMode.Read, leaveOpen: true);
            if (!archive.Entries.Any(entry => entry.FullName == "xl/workbook.xml"))
                return false;

            long expandedBytes = 0;
            foreach (var entry in archive.Entries)
            {
                if (entry.Length > maxEntryBytes || entry.Length > maxExpandedBytes - expandedBytes)
                    return false;
                expandedBytes += entry.Length;
            }

            return true;
        }
        catch (InvalidDataException)
        {
            return false;
        }
    }
}
