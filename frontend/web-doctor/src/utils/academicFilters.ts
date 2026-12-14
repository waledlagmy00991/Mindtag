export interface AcademicGroupNode {
  id: string;
  name: string;
}

export interface AcademicDepartmentNode {
  id: string;
  name: string;
  code?: string;
  groups: AcademicGroupNode[];
}

export interface AcademicYearNode {
  id: string;
  yearNumber: number;
  name: string;
  departments: AcademicDepartmentNode[];
}

export interface AcademicFacultyNode {
  id: string;
  name: string;
  code: string;
  years: AcademicYearNode[];
}

export interface UniqueDepartmentOption {
  name: string;
  code?: string;
}

export interface UniqueGroupOption {
  id: string;
  name: string;
}

/**
 * Returns unique departments (specializations) for a selected faculty,
 * optionally narrowed to a specific academic year number.
 */
export function getFacultyDepartments(
  faculty: AcademicFacultyNode | undefined,
  yearNumber?: number | ''
): UniqueDepartmentOption[] {
  if (!faculty) return [];
  const years =
    typeof yearNumber === 'number' && yearNumber > 0
      ? faculty.years.filter(y => y.yearNumber === yearNumber)
      : faculty.years;

  const seen = new Map<string, UniqueDepartmentOption>();
  for (const yr of years) {
    for (const dept of yr.departments || []) {
      const key = dept.name.trim().toLowerCase();
      if (key && !seen.has(key)) {
        seen.set(key, { name: dept.name, code: dept.code });
      }
    }
  }
  return Array.from(seen.values());
}

/**
 * Returns unique study groups for a selected faculty, optionally narrowed by year and/or department name.
 */
export function getFacultyGroups(
  faculty: AcademicFacultyNode | undefined,
  yearNumber?: number | '',
  departmentName?: string
): UniqueGroupOption[] {
  if (!faculty) return [];
  const years =
    typeof yearNumber === 'number' && yearNumber > 0
      ? faculty.years.filter(y => y.yearNumber === yearNumber)
      : faculty.years;

  const targetDept = departmentName?.trim().toLowerCase();
  const seen = new Map<string, UniqueGroupOption>();

  for (const yr of years) {
    for (const dept of yr.departments || []) {
      if (targetDept && dept.name.trim().toLowerCase() !== targetDept) continue;
      for (const grp of dept.groups || []) {
        const key = grp.name.trim().toLowerCase();
        if (key && !seen.has(key)) {
          seen.set(key, { id: grp.id, name: grp.name });
        }
      }
    }
  }
  return Array.from(seen.values());
}
