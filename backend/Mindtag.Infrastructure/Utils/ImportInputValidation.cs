namespace Mindtag.Infrastructure.Utils;

public static class ImportInputValidation
{
    public static bool IsValidEmail(string? email) =>
        !string.IsNullOrWhiteSpace(email) &&
        email.Length <= 254 &&
        System.Net.Mail.MailAddress.TryCreate(email, out var address) &&
        address.Address == email;

    public static bool IsValidStudentFields(string studentId, string? department, string? sectionGroup, int? year) =>
        studentId.Length <= 50 &&
        (department is null || department.Length <= 200) &&
        (sectionGroup is null || sectionGroup.Length <= 120) &&
        (!year.HasValue || year.Value is >= 1 and <= 20);

    public static bool IsValidStaffFields(string? department, string? title) =>
        (department is null || department.Length <= 200) &&
        (title is null || title.Length <= 50);
}
