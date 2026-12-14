namespace Mindtag.Core.Entities;

/// <summary>
/// Represents a student cohort group/section inside a Department.
/// </summary>
public sealed class StudentGroup
{
    public Guid Id { get; set; }
    public Guid AcademicDepartmentId { get; set; }
    public string Name { get; set; } = string.Empty;
    public DateTime CreatedAt { get; set; }

    public AcademicDepartment AcademicDepartment { get; set; } = null!;
    public ICollection<StudentProfile> Students { get; set; } = new List<StudentProfile>();
}
