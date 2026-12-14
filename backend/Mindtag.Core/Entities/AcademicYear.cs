namespace Mindtag.Core.Entities;

/// <summary>
/// Represents an academic year/level inside a Faculty (e.g., Year 1, Year 2).
/// </summary>
public sealed class AcademicYear
{
    public Guid Id { get; set; }
    public Guid FacultyId { get; set; }
    public int YearNumber { get; set; }
    public string Name { get; set; } = string.Empty;
    public DateTime CreatedAt { get; set; }

    public Faculty Faculty { get; set; } = null!;
    public ICollection<AcademicDepartment> Departments { get; set; } = new List<AcademicDepartment>();
}
