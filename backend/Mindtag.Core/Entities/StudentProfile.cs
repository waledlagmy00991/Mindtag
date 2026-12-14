namespace Mindtag.Core.Entities;

/// <summary>
/// Extended profile data for users with the Student role.
/// </summary>
public sealed class StudentProfile
{
    /// <summary>Primary key.</summary>
    public Guid Id { get; set; }

    /// <summary>Foreign key to the parent User.</summary>
    public Guid UserId { get; set; }

    /// <summary>University-issued student ID (e.g., "MT-884291").</summary>
    public string StudentId { get; set; } = string.Empty;

    /// <summary>Academic department (e.g., "COMPUTER SCIENCE").</summary>
    public string Department { get; set; } = string.Empty;

    /// <summary>Current academic year (1–5).</summary>
    public int Year { get; set; }

    /// <summary>Assigned section/group label (e.g., "Group A", "Section 1").</summary>
    public string? SectionGroup { get; set; }

    /// <summary>Optional hierarchy links connecting the student cleanly to Faculty -> Year -> Department -> Group.</summary>
    public Guid? FacultyId { get; set; }
    public string? FacultyName { get; set; }
    public Guid? AcademicYearId { get; set; }
    public Guid? AcademicDepartmentId { get; set; }
    public Guid? StudentGroupId { get; set; }

    // ─── Navigation Properties ─────────────────────────────────────────────

    /// <summary>Parent user.</summary>
    public User User { get; set; } = null!;
    public Faculty? Faculty { get; set; }
    public AcademicYear? AcademicYear { get; set; }
    public AcademicDepartment? AcademicDepartment { get; set; }
    public StudentGroup? StudentGroup { get; set; }
}
