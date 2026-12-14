using Mindtag.Core.DTOs.Course;

namespace Mindtag.Infrastructure.Utils;

public static class StudentNoteInputValidation
{
    public static bool IsValid(UpsertStudentNoteRequest request) =>
        (request.Title?.Length ?? 0) <= 300 && (request.Content?.Length ?? 0) <= 100_000 &&
        (request.Room?.Length ?? 0) <= 200 && (request.SessionKind?.Length ?? 0) <= 40 &&
        (request.StartTime?.Length ?? 0) <= 20 && (request.EndTime?.Length ?? 0) <= 20 &&
        request.VideoLinks is not { Count: > 50 } &&
        request.VideoLinks?.All(link => link.Id.Length <= 100 && link.Title.Length <= 300 && link.Url.Length <= 2_000 &&
            Uri.TryCreate(link.Url, UriKind.Absolute, out var uri) &&
            (uri.Scheme == Uri.UriSchemeHttp || uri.Scheme == Uri.UriSchemeHttps)) != false;
}
