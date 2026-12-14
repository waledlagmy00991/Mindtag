using Microsoft.EntityFrameworkCore;
using Mindtag.Core.Entities;
using Mindtag.Infrastructure.Data;

namespace Mindtag.Infrastructure.Utils;

/// <summary>
/// Resolves optional academic hierarchy references (Faculty -> Year -> Department -> Group)
/// from explicit IDs or matching names/numbers so StudentProfile stays synchronized with Admin structure.
/// </summary>
public static class AcademicHierarchyResolver
{
    public static async Task ApplyToStudentProfileAsync(
        AppDbContext db,
        StudentProfile profile,
        Guid? facultyId,
        string? facultyName,
        Guid? academicYearId,
        int? year,
        Guid? academicDepartmentId,
        string? department,
        Guid? studentGroupId,
        string? sectionGroup)
    {
        // Prefer StudentGroup lookup when explicit StudentGroupId is given (fills full chain up)
        StudentGroup? group = null;
        if (studentGroupId.HasValue && studentGroupId.Value != Guid.Empty)
        {
            group = await db.StudentGroups
                .AsNoTracking()
                .Include(g => g.AcademicDepartment)
                    .ThenInclude(d => d.AcademicYear)
                        .ThenInclude(y => y.Faculty)
                .FirstOrDefaultAsync(g => g.Id == studentGroupId.Value);
        }

        if (group is not null)
        {
            var dept = group.AcademicDepartment;
            var yr = dept.AcademicYear;
            var fac = yr.Faculty;

            profile.FacultyId = fac.Id;
            profile.FacultyName = fac.Name;
            profile.AcademicYearId = yr.Id;
            profile.Year = yr.YearNumber;
            profile.AcademicDepartmentId = dept.Id;
            profile.Department = dept.Name;
            profile.StudentGroupId = group.Id;
            profile.SectionGroup = group.Name;
            return;
        }

        Faculty? facNode = null;
        if (facultyId.HasValue && facultyId.Value != Guid.Empty)
        {
            facNode = await db.Faculties.AsNoTracking().FirstOrDefaultAsync(f => f.Id == facultyId.Value);
        }
        else if (!string.IsNullOrWhiteSpace(facultyName))
        {
            var fn = facultyName.Trim().ToLower();
            facNode = await db.Faculties.AsNoTracking()
                .FirstOrDefaultAsync(f => f.Name.ToLower() == fn || f.Code.ToLower() == fn);
        }

        if (facNode is not null)
        {
            profile.FacultyId = facNode.Id;
            profile.FacultyName = facNode.Name;
        }
        else if (!string.IsNullOrWhiteSpace(facultyName))
        {
            profile.FacultyName = facultyName.Trim();
            profile.FacultyId = null;
        }

        AcademicYear? yearNode = null;
        if (academicYearId.HasValue && academicYearId.Value != Guid.Empty)
        {
            yearNode = await db.AcademicYears.AsNoTracking().FirstOrDefaultAsync(y => y.Id == academicYearId.Value);
        }
        else if (year.HasValue && year.Value > 0 && profile.FacultyId.HasValue)
        {
            yearNode = await db.AcademicYears.AsNoTracking()
                .FirstOrDefaultAsync(y => y.FacultyId == profile.FacultyId.Value && y.YearNumber == year.Value);
        }

        if (yearNode is not null)
        {
            profile.AcademicYearId = yearNode.Id;
            profile.Year = yearNode.YearNumber;
        }
        else if (year.HasValue && year.Value > 0)
        {
            profile.Year = year.Value;
            profile.AcademicYearId = null;
        }

        AcademicDepartment? deptNode = null;
        if (academicDepartmentId.HasValue && academicDepartmentId.Value != Guid.Empty)
        {
            deptNode = await db.AcademicDepartments.AsNoTracking().FirstOrDefaultAsync(d => d.Id == academicDepartmentId.Value);
        }
        else if (!string.IsNullOrWhiteSpace(department))
        {
            var dn = department.Trim().ToLower();
            var deptQuery = db.AcademicDepartments.AsNoTracking().Where(d => d.Name.ToLower() == dn || (d.Code != null && d.Code.ToLower() == dn));
            if (profile.AcademicYearId.HasValue)
                deptQuery = deptQuery.Where(d => d.AcademicYearId == profile.AcademicYearId.Value);
            deptNode = await deptQuery.FirstOrDefaultAsync();
        }

        if (deptNode is not null)
        {
            profile.AcademicDepartmentId = deptNode.Id;
            profile.Department = deptNode.Name;
        }
        else if (!string.IsNullOrWhiteSpace(department))
        {
            profile.Department = department.Trim();
            profile.AcademicDepartmentId = null;
        }

        if (!string.IsNullOrWhiteSpace(sectionGroup))
        {
            var gn = sectionGroup.Trim();
            StudentGroup? matchedGroup = null;
            if (profile.AcademicDepartmentId.HasValue)
            {
                matchedGroup = await db.StudentGroups.AsNoTracking()
                    .FirstOrDefaultAsync(g => g.AcademicDepartmentId == profile.AcademicDepartmentId.Value && g.Name.ToLower() == gn.ToLower());
            }
            profile.StudentGroupId = matchedGroup?.Id;
            profile.SectionGroup = matchedGroup?.Name ?? gn;
        }
    }
}
