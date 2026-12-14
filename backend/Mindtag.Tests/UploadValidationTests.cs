using System.IO.Compression;
using Microsoft.EntityFrameworkCore;
using Mindtag.Core.Entities;
using Mindtag.Infrastructure.Data;
using Mindtag.Infrastructure.Utils;
using Xunit;

namespace Mindtag.Tests;

public sealed class UploadValidationTests
{
    private const long MiB = 1024 * 1024;

    [Theory]
    [InlineData(0, false)]
    [InlineData(-1, false)]
    [InlineData(1, true)]
    [InlineData(10485760, true)]
    [InlineData(10485761, false)]
    public void Enforces_single_file_size_limit(long size, bool expected) =>
        Assert.Equal(expected, UploadValidation.IsWithinLimit(size, 10 * MiB));

    [Theory]
    [InlineData("roster.xlsx", true)]
    [InlineData("roster.CSV", true)]
    [InlineData("roster.xls", false)]
    [InlineData("roster.csv.exe", false)]
    [InlineData("roster", false)]
    public void Student_import_accepts_only_supported_extensions(string fileName, bool expected) =>
        Assert.Equal(expected, UploadValidation.IsSupportedStudentImportExtension(fileName));

    [Theory]
    [InlineData("image/jpeg", ".jpg")]
    [InlineData("image/png", ".png")]
    [InlineData("image/webp", ".webp")]
    [InlineData("audio/mp4", ".m4a")]
    [InlineData("audio/wav", ".wav")]
    [InlineData("audio/aac", ".aac")]
    [InlineData("audio/mpeg", ".mp3")]
    public void Detects_supported_media_signatures(string contentType, string extension)
    {
        var bytes = contentType switch
        {
            "image/jpeg" => new byte[] { 0xFF, 0xD8, 0xFF },
            "image/png" => new byte[] { 0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A },
            "image/webp" => new byte[] { (byte)'R', (byte)'I', (byte)'F', (byte)'F', 0, 0, 0, 0, (byte)'W', (byte)'E', (byte)'B', (byte)'P' },
            "audio/mp4" => new byte[] { 0, 0, 0, 0, (byte)'f', (byte)'t', (byte)'y', (byte)'p', 0, 0, 0, 0 },
            "audio/wav" => new byte[] { (byte)'R', (byte)'I', (byte)'F', (byte)'F', 0, 0, 0, 0, (byte)'W', (byte)'A', (byte)'V', (byte)'E' },
            "audio/aac" => new byte[] { 0xFF, 0xF1 },
            "audio/mpeg" => new byte[] { (byte)'I', (byte)'D', (byte)'3' },
            _ => throw new ArgumentOutOfRangeException(nameof(contentType))
        };

        Assert.Equal((extension, contentType), ImageSignaturePolicy.Detect(bytes));
    }

    [Fact]
    public void Rejects_short_or_misleading_image_signatures()
    {
        Assert.Null(ImageSignaturePolicy.Detect([0x89, 0x50, 0x4E, 0x47]));
        Assert.NotEqual("image/webp", ImageSignaturePolicy.Detect([(byte)'R', (byte)'I', (byte)'F', (byte)'F', 0, 0, 0, 0, (byte)'W', (byte)'A', (byte)'V', (byte)'E'])?.ContentType);
        Assert.Null(ImageSignaturePolicy.Detect("not an image"u8));
    }

    [Fact]
    public void Accepts_batch_at_count_and_total_size_limits() =>
        Assert.True(UploadValidation.IsWithinBatchLimit([10 * MiB, 10 * MiB], 10, 20 * MiB, 10 * MiB));

    [Fact]
    public void Rejects_too_many_or_empty_files_in_batch()
    {
        Assert.False(UploadValidation.IsWithinBatchLimit(Enumerable.Repeat(1L, 11), 10, 20 * MiB, 10 * MiB));
        Assert.False(UploadValidation.IsWithinBatchLimit([1, 0], 10, 20 * MiB, 10 * MiB));
    }

    [Fact]
    public void Rejects_individual_and_combined_batch_overflow()
    {
        Assert.False(UploadValidation.IsWithinBatchLimit([10 * MiB + 1], 10, 20 * MiB, 10 * MiB));
        Assert.False(UploadValidation.IsWithinBatchLimit([10 * MiB, 10 * MiB, 1], 10, 20 * MiB, 10 * MiB));
    }

    [Fact]
    public void Accepts_zip_containing_workbook_part()
    {
        using var stream = CreateZip("xl/workbook.xml", "<workbook />");

        Assert.True(UploadValidation.IsValidXlsxArchive(stream, 50 * MiB, 20 * MiB));
    }

    [Fact]
    public void Rejects_malformed_zip_or_zip_without_workbook_part()
    {
        using var malformed = new MemoryStream([1, 2, 3]);
        using var missingWorkbook = CreateZip("xl/worksheets/sheet1.xml", "<sheet />");

        Assert.False(UploadValidation.IsValidXlsxArchive(malformed, 50 * MiB, 20 * MiB));
        Assert.False(UploadValidation.IsValidXlsxArchive(missingWorkbook, 50 * MiB, 20 * MiB));
    }

    [Fact]
    public void Rejects_expanded_workbook_and_entry_size_limits()
    {
        using var expanded = CreateZip("xl/workbook.xml", new string('x', 101));

        Assert.False(UploadValidation.IsValidXlsxArchive(expanded, 100, 200));
        expanded.Position = 0;
        Assert.False(UploadValidation.IsValidXlsxArchive(expanded, 200, 100));
    }

    [Fact]
    public void Attendance_model_enforces_one_record_per_student_and_session()
    {
        var options = new DbContextOptionsBuilder<AppDbContext>()
            .UseInMemoryDatabase(Guid.NewGuid().ToString())
            .Options;
        using var db = new AppDbContext(options);
        var uniqueIndex = db.Model.FindEntityType(typeof(AttendanceRecord))!
            .GetIndexes()
            .Single(index => index.Properties.Select(property => property.Name)
                .SequenceEqual([nameof(AttendanceRecord.SessionId), nameof(AttendanceRecord.StudentId)]));

        Assert.True(uniqueIndex.IsUnique);
    }

    private static MemoryStream CreateZip(string entryName, string contents)
    {
        var stream = new MemoryStream();
        using (var archive = new ZipArchive(stream, ZipArchiveMode.Create, leaveOpen: true))
        using (var writer = new StreamWriter(archive.CreateEntry(entryName).Open()))
            writer.Write(contents);
        stream.Position = 0;
        return stream;
    }
}
