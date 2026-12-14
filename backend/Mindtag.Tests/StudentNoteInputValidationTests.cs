using Mindtag.Core.DTOs.Course;
using Mindtag.Infrastructure.Utils;
using Xunit;

namespace Mindtag.Tests;

public sealed class StudentNoteInputValidationTests
{
    [Fact]
    public void Accepts_note_at_supported_field_limits_and_http_links()
    {
        var request = new UpsertStudentNoteRequest(
            new string('t', 300), new string('c', 100_000), null,
            new string('s', 20), new string('e', 20), new string('r', 200), new string('k', 40),
            [new VideoLinkDTO(new string('i', 100), new string('t', 300), "https://example.invalid/video")]);

        Assert.True(StudentNoteInputValidation.IsValid(request));
    }

    [Theory]
    [InlineData("javascript:alert(1)")]
    [InlineData("data:text/html,hi")]
    [InlineData("file:///etc/passwd")]
    [InlineData("not a url")]
    public void Rejects_non_http_video_urls(string url)
    {
        var request = ValidRequest() with { VideoLinks = [new VideoLinkDTO("id", "title", url)] };

        Assert.False(StudentNoteInputValidation.IsValid(request));
    }

    [Fact]
    public void Rejects_oversized_content_and_too_many_links()
    {
        Assert.False(StudentNoteInputValidation.IsValid(ValidRequest() with { Content = new string('x', 100_001) }));
        Assert.False(StudentNoteInputValidation.IsValid(ValidRequest() with
        {
            VideoLinks = Enumerable.Range(0, 51).Select(i => new VideoLinkDTO(i.ToString(), "title", "https://example.invalid")).ToList()
        }));
    }

    private static UpsertStudentNoteRequest ValidRequest() =>
        new("title", "content", null, null, null, null, null, []);
}
