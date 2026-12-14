namespace Mindtag.Core.Entities;

/// <summary>
/// Represents a college/faculty within the university.
/// </summary>
public sealed class Faculty
{
    public Guid Id { get; set; }
    public string Name { get; set; } = string.Empty;
    public string Code { get; set; } = string.Empty;
    public DateTime CreatedAt { get; set; }

    public ICollection<AcademicYear> AcademicYears { get; set; } = new List<AcademicYear>();
}
