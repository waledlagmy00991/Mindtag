using Mindtag.Infrastructure.Utils;
using Xunit;

namespace Mindtag.Tests;

public sealed class ImportInputValidationTests
{
    [Theory]
    [InlineData("student@example.edu", true)]
    [InlineData("bad-address", false)]
    [InlineData("", false)]
    public void Validates_import_email(string email, bool expected) =>
        Assert.Equal(expected, ImportInputValidation.IsValidEmail(email));

    [Fact]
    public void Enforces_student_profile_column_limits()
    {
        Assert.True(ImportInputValidation.IsValidStudentFields("S-1", "Engineering", "A", 1));
        Assert.False(ImportInputValidation.IsValidStudentFields(new string('x', 51), "Engineering", "A", 1));
        Assert.False(ImportInputValidation.IsValidStudentFields("S-1", new string('x', 201), "A", 1));
        Assert.False(ImportInputValidation.IsValidStudentFields("S-1", "Engineering", new string('x', 121), 1));
        Assert.False(ImportInputValidation.IsValidStudentFields("S-1", "Engineering", "A", 0));
    }

    [Fact]
    public void Enforces_staff_profile_column_limits()
    {
        Assert.True(ImportInputValidation.IsValidStaffFields("Engineering", "Dr."));
        Assert.False(ImportInputValidation.IsValidStaffFields(new string('x', 201), "Dr."));
        Assert.False(ImportInputValidation.IsValidStaffFields("Engineering", new string('x', 51)));
    }
}
