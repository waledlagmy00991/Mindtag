import { saveAs } from 'file-saver';

export interface ParsedUserCsvRow {
  fullName: string;
  studentId: string;
  email: string;
  role: string;
  department?: string;
  year?: number;
  sectionGroup?: string;
  title?: string;
}

const MAX_FILE_BYTES = 10 * 1024 * 1024;
const MAX_DATA_ROWS = 5000;
const MAX_COLUMNS = 100;

function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let quoted = false;
  let closedQuote = false;

  for (let i = 0; i < text.length; i++) {
    const char = text[i];
    if (quoted) {
      if (char === '"' && text[i + 1] === '"') {
        field += '"';
        i++;
      } else if (char === '"') {
        quoted = false;
        closedQuote = true;
      } else {
        field += char;
      }
      continue;
    }

    if (char === '"') {
      if (field.length !== 0 || closedQuote) throw new Error('Invalid CSV quoting.');
      quoted = true;
    } else if (char === ',') {
      row.push(field);
      field = '';
      closedQuote = false;
      if (row.length >= MAX_COLUMNS) throw new Error('CSV exceeds the 100-column limit.');
    } else if (char === '\r' || char === '\n') {
      if (char === '\r' && text[i + 1] === '\n') i++;
      row.push(field);
      field = '';
      closedQuote = false;
      if (row.length > MAX_COLUMNS) throw new Error('CSV exceeds the 100-column limit.');
      if (row.some(value => value.length > 0)) rows.push(row);
      if (rows.length > MAX_DATA_ROWS + 1) throw new Error('CSV exceeds the 5,000-row limit.');
      row = [];
    } else {
      if (closedQuote && char.trim() !== '') throw new Error('Unexpected text after a quoted CSV field.');
      if (!closedQuote) field += char;
    }
  }

  if (quoted) throw new Error('CSV contains an unterminated quoted field.');
  if (field.length > 0 || row.length > 0) {
    row.push(field);
    if (row.length > MAX_COLUMNS) throw new Error('CSV exceeds the 100-column limit.');
    if (row.some(value => value.length > 0)) rows.push(row);
  }
  if (rows.length > MAX_DATA_ROWS + 1) throw new Error('CSV exceeds the 5,000-row limit.');
  return rows;
}

export async function parseUsersCsvFile(file: File): Promise<ParsedUserCsvRow[]> {
  if (!file.name.toLowerCase().endsWith('.csv')) throw new Error('Upload a CSV file.');
  if (file.size > MAX_FILE_BYTES) throw new Error('CSV exceeds the 10 MB limit.');

  const rows = parseCsv((await file.text()).replace(/^\uFEFF/, ''));
  if (rows.length < 2) return [];
  if (rows[0].length > MAX_COLUMNS) throw new Error('CSV exceeds the 100-column limit.');
  const headers = rows[0].map(header => header.trim().toLowerCase());

  const parsed = rows.slice(1).map(cells => {
    const normalized: Record<string, string> = {};
    headers.forEach((header, index) => {
      if (header) normalized[header] = (cells[index] ?? '').trim();
    });

    const pick = (...keys: string[]) => {
      for (const key of keys) if (normalized[key]) return normalized[key];
      for (const [key, value] of Object.entries(normalized)) {
        if (value && keys.some(candidate => key.includes(candidate))) return value;
      }
      return '';
    };

    const yearRaw = pick('year', 'level', 'السنة', 'الفرقة');
    const year = yearRaw ? Number.parseInt(yearRaw, 10) : Number.NaN;
    return {
      fullName: pick('fullname', 'full name', 'full_name', 'name', 'studentname', 'student name', 'الاسم', 'اسم الطالب'),
      studentId: pick('studentid', 'student id', 'student_id', 'academicid', 'academic id', 'academic_id', 'universityid', 'id', 'code', 'الرقم الجامعي', 'الرقم الأكاديمي', 'رقم الطالب', 'الكود'),
      email: pick('email', 'e-mail', 'mail', 'universityemail', 'الايميل', 'الايميل الجامعي', 'البريد', 'البريد الإلكتروني'),
      role: pick('role', 'الدور', 'النوع') || 'Student',
      department: pick('department', 'dept', 'القسم') || undefined,
      year: Number.isFinite(year) ? year : undefined,
      sectionGroup: pick('sectiongroup', 'section_group', 'group', 'section', 'المجموعة', 'الجروب', 'السكشن') || undefined,
      title: pick('title', 'اللقب') || undefined,
    };
  });

  return parsed.filter(row => row.fullName || row.studentId || row.email);
}

function csvValue(value: unknown): string {
  let text = String(value ?? '');
  if (/^[\s]*[=+@-]/.test(text)) text = `'${text}`;
  return `"${text.replace(/"/g, '""')}"`;
}

function downloadCsv(fileName: string, rows: unknown[][]) {
  const csv = `\uFEFF${rows.map(row => row.map(csvValue).join(',')).join('\r\n')}`;
  saveAs(new Blob([csv], { type: 'text/csv;charset=utf-8' }), fileName);
}

export async function downloadUsersCsvTemplate(fileNamePrefix: string, includeRole = false) {
  downloadCsv(`${fileNamePrefix}_Template.csv`, [
    ['FullName', 'StudentId', 'Email', ...(includeRole ? ['Role'] : []), 'Department', 'Year'],
    ['Omar Hassan', '2024101', 'omar.hassan@university.edu', ...(includeRole ? ['Student'] : []), 'Computer Science', 2],
    ['Salma Adel', '2024102', 'salma.adel@university.edu', ...(includeRole ? ['Student'] : []), 'Computer Science', 2],
  ]);
}

export async function exportStudentsRosterCsv(
  courseCode: string,
  students: Array<{ fullName: string; studentId?: string; email: string; department?: string; year?: number }>
) {
  downloadCsv(`${courseCode}_Students_Roster.csv`, [
    ['#', 'StudentId', 'FullName', 'Email', 'Department', 'Year'],
    ...students.map((student, index) => [
      index + 1,
      student.studentId || 'N/A',
      student.fullName,
      student.email,
      student.department || '-',
      student.year || '-',
    ]),
  ]);
}
