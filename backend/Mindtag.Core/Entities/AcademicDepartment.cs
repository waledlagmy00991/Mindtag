namespace Mindtag.Core.Entities;

/// <summary>
/// Represents a specialization/department within an AcademicYear.
/// </summary>
public sealed class AcademicDepartment
{
    public Guid Id { get; set; }
    public Guid AcademicYearId { get; set; }
    public string Name { get; set; } = string.Empty;
    public string Code { get; set; } = string.Empty;
    public DateTime CreatedAt { get; set; }

    public AcademicYear AcademicYear { get; set; } = null!;
    public ICollection<StudentGroup> Groups { get; set; } = new List<StudentGroup>();
}
