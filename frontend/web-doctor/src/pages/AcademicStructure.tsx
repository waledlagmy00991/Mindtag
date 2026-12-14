import { useState, useEffect, useRef, useCallback } from 'react';
import { Navigate } from 'react-router-dom';
import { apiClient } from '../api/client';
import { getApiErrorMessage } from '../api/errors';
import useAuthStore from '../store/authStore';
import { useTranslation } from '../i18n/translations';
import {
  parseUsersCsvFile,
  downloadUsersCsvTemplate,
  exportStudentsRosterCsv,
  type ParsedUserCsvRow,
} from '../utils/excelUsers';
import {
  Building2,
  GraduationCap,
  Layers,
  Users,
  Plus,
  Trash2,
  FileSpreadsheet,
  Upload,
  Download,
  CheckCircle2,
  X,
  ChevronRight,
  ChevronLeft,
  ArrowLeft,
  ArrowRight,
  UserPlus,
  Search,
  AlertTriangle,
} from 'lucide-react';

interface GroupNode {
  id: string;
  academicDepartmentId: string;
  name: string;
  studentCount: number;
}

interface DepartmentNode {
  id: string;
  academicYearId: string;
  name: string;
  code?: string;
  studentCount: number;
  groups: GroupNode[];
}

interface YearNode {
  id: string;
  facultyId: string;
  yearNumber: number;
  name: string;
  studentCount: number;
  departments: DepartmentNode[];
}

interface FacultyNode {
  id: string;
  name: string;
  code: string;
  studentCount: number;
  years: YearNode[];
}

interface GroupStudent {
  id: string;
  fullName: string;
  email: string;
  studentId: string;
  facultyName?: string;
  year: number;
  department?: string;
  sectionGroup?: string;
  isActive: boolean;
}

interface CourseOpt {
  id: string;
  code: string;
  name: string;
}

interface ImportSummary {
  totalRows: number;
  createdCount: number;
  updatedCount: number;
  enrolledCount: number;
  failedCount: number;
  facultyName: string;
  yearNumber: number;
  departmentName: string;
  groupName: string;
  temporaryCredentials: { email: string; password: string }[];
  importedStudents?: { id: string; fullName: string; studentId: string; email: string; action: string }[];
  errors: { rowNumber: number; email: string; studentId: string; reason: string }[];
}

type ModalType = 'faculty' | 'year' | 'dept' | 'group' | 'student' | 'excel' | null;

export default function AcademicStructure() {
  const user = useAuthStore(s => s.user);
  const { isRtl } = useTranslation();

  const [tree, setTree] = useState<FacultyNode[]>([]);
  const [courses, setCourses] = useState<CourseOpt[]>([]);
  const [loading, setLoading] = useState(true);

  // Drill-down navigation state (null = show current list of cards)
  const [selectedFacultyId, setSelectedFacultyId] = useState<string | null>(null);
  const [selectedYearId, setSelectedYearId] = useState<string | null>(null);
  const [selectedDeptId, setSelectedDeptId] = useState<string | null>(null);
  const [selectedGroupId, setSelectedGroupId] = useState<string | null>(null);

  const [activeModal, setActiveModal] = useState<ModalType>(null);
  const [busyAction, setBusyAction] = useState(false);
  const [banner, setBanner] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // Create forms
  const [newFacultyName, setNewFacultyName] = useState('');
  const [newFacultyCode, setNewFacultyCode] = useState('');
  const [autoCreateYears, setAutoCreateYears] = useState(4);

  const [newYearNum, setNewYearNum] = useState(1);
  const [newYearName, setNewYearName] = useState('');

  const [newDeptName, setNewDeptName] = useState('');
  const [newDeptCode, setNewDeptCode] = useState('');

  const [newGroupName, setNewGroupName] = useState('');

  // Single student form inside a group
  const [stuName, setStuName] = useState('');
  const [stuId, setStuId] = useState('');
  const [stuEmail, setStuEmail] = useState('');
  const [stuCourseId, setStuCourseId] = useState('');

  // Group roster + Excel import
  const [groupStudents, setGroupStudents] = useState<GroupStudent[]>([]);
  const [loadingStudents, setLoadingStudents] = useState(false);
  const [studentSearch, setStudentSearch] = useState('');

  const [parsedRows, setParsedRows] = useState<ParsedUserCsvRow[]>([]);
  const [excelFileName, setExcelFileName] = useState('');
  const [enrollCourseId, setEnrollCourseId] = useState('');
  const [importing, setImporting] = useState(false);
  const [importResult, setImportResult] = useState<ImportSummary | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const selectedFaculty = selectedFacultyId ? tree.find(f => f.id === selectedFacultyId) || null : null;
  const selectedYear = selectedYearId && selectedFaculty
    ? selectedFaculty.years.find(y => y.id === selectedYearId) || null
    : null;
  const selectedDept = selectedDeptId && selectedYear
    ? selectedYear.departments.find(d => d.id === selectedDeptId) || null
    : null;
  const selectedGroup = selectedGroupId && selectedDept
    ? selectedDept.groups.find(g => g.id === selectedGroupId) || null
    : null;

  const viewLevel: 'faculties' | 'years' | 'departments' | 'groups' | 'students' =
    selectedGroup ? 'students' :
    selectedDept ? 'groups' :
    selectedYear ? 'departments' :
    selectedFaculty ? 'years' :
    'faculties';

  const loadTree = useCallback(async () => {
    try {
      setLoading(true);
      const { data } = await apiClient.get('/academic/tree');
      setTree(data.data || []);
    } catch (err: unknown) {
      setBanner({
        type: 'err',
        text: getApiErrorMessage(err, isRtl ? 'فشل تحميل الكليات' : 'Failed to load academic structure'),
      });
    } finally {
      setLoading(false);
    }
  }, [isRtl]);

  useEffect(() => {
    loadTree();
    apiClient.get('/courses?limit=100')
      .then(res => {
        const d = res.data?.data;
        const list = Array.isArray(d) ? d : (d?.items || []);
        setCourses(Array.isArray(list) ? list : []);
      })
      .catch(() => setCourses([]));
  }, [loadTree]);

  const loadGroupStudents = async (groupId: string) => {
    try {
      setLoadingStudents(true);
      const { data } = await apiClient.get(`/academic/groups/${groupId}/students`);
      setGroupStudents(data.data || []);
    } catch {
      setGroupStudents([]);
    } finally {
      setLoadingStudents(false);
    }
  };

  useEffect(() => {
    if (selectedGroupId) {
      loadGroupStudents(selectedGroupId);
    } else {
      setGroupStudents([]);
      setStudentSearch('');
      setImportResult(null);
    }
  }, [selectedGroupId]);

  const handleGoBack = () => {
    if (viewLevel === 'students') setSelectedGroupId(null);
    else if (viewLevel === 'groups') setSelectedDeptId(null);
    else if (viewLevel === 'departments') setSelectedYearId(null);
    else if (viewLevel === 'years') setSelectedFacultyId(null);
  };

  const handleCreateFaculty = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newFacultyName.trim()) return;
    setBusyAction(true);
    setBanner(null);
    try {
      await apiClient.post('/academic/faculties', {
        name: newFacultyName.trim(),
        code: newFacultyCode.trim() || newFacultyName.trim().slice(0, 4).toUpperCase(),
        autoCreateYears,
      });
      setNewFacultyName('');
      setNewFacultyCode('');
      setActiveModal(null);
      setBanner({ type: 'ok', text: isRtl ? 'تم إضافة الكلية بنجاح!' : 'Faculty added successfully!' });
      await loadTree();
    } catch (err: unknown) {
      setBanner({ type: 'err', text: getApiErrorMessage(err, 'Failed to add faculty') });
    } finally {
      setBusyAction(false);
    }
  };

  const handleCreateYear = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedFaculty) return;
    setBusyAction(true);
    setBanner(null);
    try {
      await apiClient.post(`/academic/faculties/${selectedFaculty.id}/years`, {
        yearNumber: newYearNum,
        name: newYearName.trim() || null,
      });
      setNewYearName('');
      setActiveModal(null);
      setBanner({ type: 'ok', text: isRtl ? 'تم إضافة الفرقة بنجاح!' : 'Academic year added!' });
      await loadTree();
    } catch (err: unknown) {
      setBanner({ type: 'err', text: getApiErrorMessage(err, 'Failed to add year') });
    } finally {
      setBusyAction(false);
    }
  };

  const handleCreateDept = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedYear || !newDeptName.trim()) return;
    setBusyAction(true);
    setBanner(null);
    try {
      await apiClient.post(`/academic/years/${selectedYear.id}/departments`, {
        name: newDeptName.trim(),
        code: newDeptCode.trim() || null,
      });
      setNewDeptName('');
      setNewDeptCode('');
      setActiveModal(null);
      setBanner({ type: 'ok', text: isRtl ? 'تم إضافة التخصص بنجاح!' : 'Department added!' });
      await loadTree();
    } catch (err: unknown) {
      setBanner({ type: 'err', text: getApiErrorMessage(err, 'Failed to add department') });
    } finally {
      setBusyAction(false);
    }
  };

  const handleCreateGroup = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedDept || !newGroupName.trim()) return;
    setBusyAction(true);
    setBanner(null);
    try {
      await apiClient.post(`/academic/departments/${selectedDept.id}/groups`, {
        name: newGroupName.trim(),
      });
      setNewGroupName('');
      setActiveModal(null);
      setBanner({ type: 'ok', text: isRtl ? 'تم إضافة الجروب بنجاح!' : 'Group added!' });
      await loadTree();
    } catch (err: unknown) {
      setBanner({ type: 'err', text: getApiErrorMessage(err, 'Failed to add group') });
    } finally {
      setBusyAction(false);
    }
  };

  const handleAddSingleStudent = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedGroup || !selectedFaculty || !selectedYear || !selectedDept) return;
    setBusyAction(true);
    setBanner(null);
    try {
      const { data } = await apiClient.post(`/academic/groups/${selectedGroup.id}/import-students`, {
        students: [
          {
            fullName: stuName.trim(),
            studentId: stuId.trim(),
            email: stuEmail.trim(),
            department: selectedDept.name,
            year: selectedYear.yearNumber,
            sectionGroup: selectedGroup.name,
          },
        ],
        courseId: stuCourseId || null,
      });
      const res: ImportSummary = data.data;
      const credential = res.temporaryCredentials?.[0];
      if (credential) alert(`Temporary password for ${credential.email}: ${credential.password}\nCopy it and deliver it securely; it will not be shown again.`);
      if (res.failedCount > 0 && res.errors.length > 0) {
        setBanner({ type: 'err', text: res.errors[0].reason });
      } else {
        setStuName('');
        setStuId('');
        setStuEmail('');
        setActiveModal(null);
        setBanner({
          type: 'ok',
          text: isRtl
            ? `تم إضافة الطالب "${res.importedStudents?.[0]?.fullName || ''}" وربطه بـ ${selectedGroup.name} (وظاهر الآن في إدارة المستخدمين)!`
            : `Student added to ${selectedGroup.name} and synced to Manage Users!`,
        });
        await loadTree();
        await loadGroupStudents(selectedGroup.id);
      }
    } catch (err: unknown) {
      setBanner({ type: 'err', text: getApiErrorMessage(err, 'Failed to add student') });
    } finally {
      setBusyAction(false);
    }
  };

  const handleDeleteNode = async (
    e: React.MouseEvent,
    type: 'faculties' | 'years' | 'departments' | 'groups',
    id: string,
    label: string
  ) => {
    e.stopPropagation();
    if (!confirm(isRtl ? `متأكد إنك عاوز تمسح "${label}"؟` : `Delete "${label}"?`)) return;
    try {
      await apiClient.delete(`/academic/${type}/${id}`);
      if (type === 'faculties' && selectedFacultyId === id) {
        setSelectedFacultyId(null); setSelectedYearId(null); setSelectedDeptId(null); setSelectedGroupId(null);
      } else if (type === 'years' && selectedYearId === id) {
        setSelectedYearId(null); setSelectedDeptId(null); setSelectedGroupId(null);
      } else if (type === 'departments' && selectedDeptId === id) {
        setSelectedDeptId(null); setSelectedGroupId(null);
      } else if (type === 'groups' && selectedGroupId === id) {
        setSelectedGroupId(null);
      }
      await loadTree();
    } catch (err: unknown) {
      setBanner({ type: 'err', text: getApiErrorMessage(err, 'Delete failed') });
    }
  };

  const handleExcelPick = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setImportResult(null);
    setBanner(null);
    try {
      const rows = await parseUsersCsvFile(file);
      setParsedRows(rows);
      setExcelFileName(file.name);
    } catch {
      setBanner({ type: 'err', text: isRtl ? 'فشل قراءة الملف. استخدم CSV صحيح.' : 'Could not parse file. Use a valid CSV.' });
    } finally {
      if (fileRef.current) fileRef.current.value = '';
    }
  };

  const handleImportToGroup = async () => {
    if (!selectedGroup || !selectedYear || !selectedDept || parsedRows.length === 0) return;
    setImporting(true);
    setBanner(null);
    setImportResult(null);
    try {
      const { data } = await apiClient.post(`/academic/groups/${selectedGroup.id}/import-students`, {
        students: parsedRows.map(r => ({
          fullName: r.fullName,
          studentId: r.studentId,
          email: r.email,
          department: selectedDept.name,
          year: selectedYear.yearNumber,
          sectionGroup: selectedGroup.name,
        })),
        courseId: enrollCourseId || null,
      });
      const res: ImportSummary = data.data;
      setImportResult(res);
      setParsedRows([]);
      setExcelFileName('');
      if (res.failedCount === 0) setActiveModal(null);
      setBanner({
        type: 'ok',
        text: isRtl
          ? `تم إضافة وربط ${res.createdCount + res.updatedCount} طالب بنجاح بجروب "${res.groupName}" وظاهرين الآن في إدارة المستخدمين!`
          : `Linked ${res.createdCount + res.updatedCount} student(s) to ${res.groupName} and synced to Manage Users!`,
      });
      await loadTree();
      await loadGroupStudents(selectedGroup.id);
    } catch (err: unknown) {
      setBanner({ type: 'err', text: getApiErrorMessage(err, 'Import failed') });
    } finally {
      setImporting(false);
    }
  };

  const filteredStudents = groupStudents.filter(st => {
    const q = studentSearch.trim().toLowerCase();
    if (!q) return true;
    return (
      st.fullName.toLowerCase().includes(q) ||
      st.studentId.toLowerCase().includes(q) ||
      st.email.toLowerCase().includes(q)
    );
  });

  const inputClass =
    'w-full rounded-xl border border-borderSubtle bg-surfaceMuted px-3.5 py-2.5 text-sm text-textMain focus:border-primary focus:ring-2 focus:ring-primary/20 outline-none transition';

  const BreadcrumbArrow = isRtl ? ChevronLeft : ChevronRight;
  const BackIcon = isRtl ? ArrowRight : ArrowLeft;
  const ForwardArrow = isRtl ? ChevronLeft : ChevronRight;

  if (user && user.role !== 'Admin') return <Navigate to="/app/dashboard" replace />;

  return (
    <div className="p-6 lg:p-8 max-w-7xl mx-auto space-y-6">
      {/* Top Action Bar: Primary "+ Add" button is ALWAYS positioned on the physical TOP-LEFT */}
      <div
        dir="ltr"
        className="flex flex-wrap items-center justify-between gap-4 bg-surface p-4 sm:p-5 rounded-2xl border border-borderSubtle shadow-sm"
      >
        {/* Physical LEFT side (Action Buttons) */}
        <div className="flex flex-wrap items-center gap-2.5">
          {viewLevel === 'faculties' && (
            <button
              type="button"
              onClick={() => setActiveModal('faculty')}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-primary text-white hover:bg-primary/90 font-bold text-sm shadow-sm transition cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              {isRtl ? 'إضافة كلية' : 'Add Faculty'}
            </button>
          )}
          {viewLevel === 'years' && (
            <button
              type="button"
              onClick={() => setActiveModal('year')}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-primary text-white hover:bg-primary/90 font-bold text-sm shadow-sm transition cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              {isRtl ? 'إضافة فرقة' : 'Add Year'}
            </button>
          )}
          {viewLevel === 'departments' && (
            <button
              type="button"
              onClick={() => setActiveModal('dept')}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-primary text-white hover:bg-primary/90 font-bold text-sm shadow-sm transition cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              {isRtl ? 'إضافة تخصص' : 'Add Department'}
            </button>
          )}
          {viewLevel === 'groups' && (
            <button
              type="button"
              onClick={() => setActiveModal('group')}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-600 text-white hover:bg-emerald-500 font-bold text-sm shadow-sm transition cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              {isRtl ? 'إضافة جروب' : 'Add Group'}
            </button>
          )}
          {viewLevel === 'students' && (
            <>
              <button
                type="button"
                onClick={() => setActiveModal('student')}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-primary text-white hover:bg-primary/90 font-bold text-sm shadow-sm transition cursor-pointer"
              >
                <UserPlus className="w-4 h-4" />
                {isRtl ? 'إضافة طالب' : 'Add Student'}
              </button>
              <button
                type="button"
                onClick={() => { setImportResult(null); setActiveModal('excel'); }}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-600 text-white hover:bg-emerald-500 font-bold text-sm shadow-sm transition cursor-pointer"
              >
                <FileSpreadsheet className="w-4 h-4" />
                {isRtl ? 'رفع ملف CSV' : 'Import CSV'}
              </button>
              {groupStudents.length > 0 && selectedFaculty && selectedDept && selectedGroup && (
                <button
                  type="button"
                  onClick={() => exportStudentsRosterCsv(`${selectedFaculty.code}_${selectedDept.code || selectedDept.name}_${selectedGroup.name}`, groupStudents)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-surfaceMuted border border-borderSubtle text-textMain hover:text-primary font-bold text-xs transition cursor-pointer"
                >
                  <Download className="w-4 h-4" />
                  {isRtl ? 'تصدير (.xlsx)' : 'Export'}
                </button>
              )}
            </>
          )}
        </div>

        {/* Physical RIGHT side (Title + Back Button) */}
        <div dir={isRtl ? 'rtl' : 'ltr'} className="flex items-center gap-3">
          {viewLevel !== 'faculties' && (
            <button
              type="button"
              onClick={handleGoBack}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-surfaceMuted hover:bg-primary/10 text-textMain hover:text-primary text-xs font-bold border border-borderSubtle transition cursor-pointer"
            >
              <BackIcon className="w-4 h-4" />
              {isRtl ? 'رجوع' : 'Back'}
            </button>
          )}
          <div className={isRtl ? 'text-right' : 'text-right'}>
            <h1 className="text-xl font-extrabold text-textMain flex items-center gap-2">
              <Building2 className="w-5 h-5 text-primary" />
              {viewLevel === 'faculties' && (isRtl ? 'الكليات' : 'University Faculties')}
              {viewLevel === 'years' && selectedFaculty?.name}
              {viewLevel === 'departments' && (isRtl ? `تخصصات ${selectedYear?.name}` : `${selectedYear?.name} — Departments`)}
              {viewLevel === 'groups' && (isRtl ? `جروبات تخصص ${selectedDept?.name}` : `${selectedDept?.name} — Groups`)}
              {viewLevel === 'students' && (isRtl ? `طلبة ${selectedGroup?.name}` : `${selectedGroup?.name} — Students`)}
            </h1>
            <p className="text-xs text-textLight mt-0.5">
              {viewLevel === 'faculties' && (isRtl ? 'اختر أي كلية للدخول للفرق الدراسية بتاعتها' : 'Click any faculty card to view its academic years')}
              {viewLevel === 'years' && (isRtl ? 'اختر الفرقة الدراسية لعرض التخصصات' : 'Select an academic year to view departments')}
              {viewLevel === 'departments' && (isRtl ? 'اختر التخصص لعرض الجروبات' : 'Select a department to manage groups')}
              {viewLevel === 'groups' && (isRtl ? 'اضغط على أي جروب لعرض وإضافة الطلبة' : 'Click a group to view or import students')}
              {viewLevel === 'students' && (isRtl ? 'أي طالب يتضاف هنا بيظهر تلقائياً في إدارة المستخدمين' : 'Students added here are synced to Manage Users')}
            </p>
          </div>
        </div>
      </div>

      {/* Clickable Breadcrumb Trail */}
      {viewLevel !== 'faculties' && (
        <div className="flex flex-wrap items-center gap-1.5 text-xs font-bold bg-surfaceMuted/60 px-4 py-2.5 rounded-xl border border-borderSubtle">
          <button
            type="button"
            onClick={() => { setSelectedFacultyId(null); setSelectedYearId(null); setSelectedDeptId(null); setSelectedGroupId(null); }}
            className="text-primary hover:underline cursor-pointer"
          >
            {isRtl ? 'كل الكليات' : 'All Faculties'}
          </button>
          {selectedFaculty && (
            <>
              <BreadcrumbArrow className="w-3.5 h-3.5 text-textLight" />
              <button
                type="button"
                onClick={() => { setSelectedYearId(null); setSelectedDeptId(null); setSelectedGroupId(null); }}
                className={!selectedYear ? 'text-textMain font-extrabold' : 'text-primary hover:underline cursor-pointer'}
              >
                {selectedFaculty.name}
              </button>
            </>
          )}
          {selectedYear && (
            <>
              <BreadcrumbArrow className="w-3.5 h-3.5 text-textLight" />
              <button
                type="button"
                onClick={() => { setSelectedDeptId(null); setSelectedGroupId(null); }}
                className={!selectedDept ? 'text-textMain font-extrabold' : 'text-primary hover:underline cursor-pointer'}
              >
                {selectedYear.name}
              </button>
            </>
          )}
          {selectedDept && (
            <>
              <BreadcrumbArrow className="w-3.5 h-3.5 text-textLight" />
              <button
                type="button"
                onClick={() => setSelectedGroupId(null)}
                className={!selectedGroup ? 'text-textMain font-extrabold' : 'text-primary hover:underline cursor-pointer'}
              >
                {selectedDept.name}
              </button>
            </>
          )}
          {selectedGroup && (
            <>
              <BreadcrumbArrow className="w-3.5 h-3.5 text-textLight" />
              <span className="px-2.5 py-0.5 rounded-lg bg-emerald-600 text-white">{selectedGroup.name}</span>
            </>
          )}
        </div>
      )}

      {/* Status Banner */}
      {banner && (
        <div
          className={`p-3.5 rounded-xl border text-sm font-semibold flex items-center justify-between gap-3 ${
            banner.type === 'ok'
              ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-500'
              : 'bg-danger/10 border-danger/30 text-danger'
          }`}
        >
          <span className="flex items-center gap-2">
            {banner.type === 'ok' ? <CheckCircle2 className="w-4 h-4 shrink-0" /> : <AlertTriangle className="w-4 h-4 shrink-0" />}
            {banner.text}
          </span>
          <button onClick={() => setBanner(null)}><X className="w-4 h-4" /></button>
        </div>
      )}

      {/* LEVEL 1: FACULTIES GRID */}
      {viewLevel === 'faculties' && (
        loading && tree.length === 0 ? (
          <div className="p-12 text-center bg-surface rounded-2xl border border-borderSubtle text-textLight text-sm">
            {isRtl ? 'جاري تحميل الكليات...' : 'Loading faculties...'}
          </div>
        ) : tree.length === 0 ? (
          <div className="p-12 text-center bg-surface rounded-2xl border border-dashed border-borderSubtle space-y-3">
            <Building2 className="w-10 h-10 text-textLight mx-auto opacity-50" />
            <p className="text-sm font-bold text-textMain">{isRtl ? 'مفيش كليات مضافة لسة' : 'No faculties created yet'}</p>
            <p className="text-xs text-textLight">{isRtl ? 'اضغط على "إضافة كلية" فوق على الشمال لبدء إضافة أول كلية.' : 'Click "Add Faculty" at the top-left to add your first faculty.'}</p>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
            {tree.map(fac => (
              <div
                key={fac.id}
                onClick={() => setSelectedFacultyId(fac.id)}
                className="group bg-surface rounded-2xl border border-borderSubtle hover:border-primary/60 p-5 shadow-sm hover:shadow-md transition cursor-pointer flex flex-col justify-between gap-4"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-12 h-12 rounded-2xl bg-primary/15 text-primary flex items-center justify-center font-extrabold text-sm shrink-0">
                      {fac.code}
                    </div>
                    <div className="min-w-0">
                      <h2 className="font-extrabold text-base text-textMain group-hover:text-primary transition leading-snug">
                        {fac.name}
                      </h2>
                      <p className="text-xs text-textLight mt-1">
                        {fac.years.length} {isRtl ? 'فرق دراسية' : 'Academic Years'} • {fac.studentCount} {isRtl ? 'طالب' : 'Students'}
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={e => handleDeleteNode(e, 'faculties', fac.id, fac.name)}
                    title={isRtl ? 'حذف الكلية' : 'Delete Faculty'}
                    className="p-1.5 rounded-lg text-textLight hover:text-danger hover:bg-danger/10 transition"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>

                <div className="pt-3 border-t border-borderSubtle flex items-center justify-between text-xs font-bold text-primary">
                  <span>{isRtl ? 'عرض الفرق الدراسية' : 'Open Academic Years'}</span>
                  <ForwardArrow className="w-4 h-4 group-hover:translate-x-0.5 transition" />
                </div>
              </div>
            ))}
          </div>
        )
      )}

      {/* LEVEL 2: ACADEMIC YEARS GRID */}
      {viewLevel === 'years' && selectedFaculty && (
        selectedFaculty.years.length === 0 ? (
          <div className="p-12 text-center bg-surface rounded-2xl border border-dashed border-borderSubtle space-y-2">
            <GraduationCap className="w-10 h-10 text-textLight mx-auto opacity-50" />
            <p className="text-sm font-bold text-textMain">{isRtl ? 'مفيش فرق في الكلية دي لسة' : 'No academic years yet'}</p>
            <p className="text-xs text-textLight">{isRtl ? 'اضغط على "إضافة فرقة" فوق على الشمال.' : 'Click "Add Year" at the top-left.'}</p>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
            {selectedFaculty.years.map(yr => (
              <div
                key={yr.id}
                onClick={() => setSelectedYearId(yr.id)}
                className="group bg-surface rounded-2xl border border-borderSubtle hover:border-primary/60 p-5 shadow-sm hover:shadow-md transition cursor-pointer flex flex-col justify-between gap-4"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-3">
                    <div className="w-11 h-11 rounded-xl bg-primary/15 text-primary flex items-center justify-center font-extrabold text-lg shrink-0">
                      {yr.yearNumber}
                    </div>
                    <div>
                      <h3 className="font-extrabold text-sm text-textMain group-hover:text-primary transition">{yr.name}</h3>
                      <p className="text-xs text-textLight mt-1">
                        {yr.departments.length} {isRtl ? 'تخصص' : 'Depts'} • {yr.studentCount} {isRtl ? 'طالب' : 'Students'}
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={e => handleDeleteNode(e, 'years', yr.id, yr.name)}
                    className="p-1.5 rounded-lg text-textLight hover:text-danger hover:bg-danger/10 transition"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>

                <div className="pt-3 border-t border-borderSubtle flex items-center justify-between text-xs font-bold text-primary">
                  <span>{isRtl ? 'عرض التخصصات' : 'Open Departments'}</span>
                  <ForwardArrow className="w-4 h-4" />
                </div>
              </div>
            ))}
          </div>
        )
      )}

      {/* LEVEL 3: DEPARTMENTS / SPECIALIZATIONS GRID */}
      {viewLevel === 'departments' && selectedYear && (
        selectedYear.departments.length === 0 ? (
          <div className="p-12 text-center bg-surface rounded-2xl border border-dashed border-borderSubtle space-y-2">
            <Layers className="w-10 h-10 text-textLight mx-auto opacity-50" />
            <p className="text-sm font-bold text-textMain">{isRtl ? 'مفيش تخصصات في الفرقة دي لسة' : 'No departments in this academic year yet'}</p>
            <p className="text-xs text-textLight">{isRtl ? 'اضغط على "إضافة تخصص" فوق على الشمال علشان تضيف أول تخصص.' : 'Click "Add Department" at the top-left to add one.'}</p>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {selectedYear.departments.map(dept => (
              <div
                key={dept.id}
                onClick={() => setSelectedDeptId(dept.id)}
                className="group bg-surface rounded-2xl border border-borderSubtle hover:border-primary/60 p-5 shadow-sm hover:shadow-md transition cursor-pointer flex flex-col justify-between gap-4"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-11 h-11 rounded-xl bg-indigo-500/15 text-indigo-400 flex items-center justify-center font-extrabold text-xs shrink-0">
                      {dept.code || dept.name.slice(0, 3).toUpperCase()}
                    </div>
                    <div className="min-w-0">
                      <h3 className="font-extrabold text-base text-textMain group-hover:text-primary transition truncate">{dept.name}</h3>
                      <p className="text-xs text-textLight mt-1">
                        {dept.groups.length} {isRtl ? 'جروبات' : 'Groups'} • {dept.studentCount} {isRtl ? 'طالب' : 'Students'}
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={e => handleDeleteNode(e, 'departments', dept.id, dept.name)}
                    className="p-1.5 rounded-lg text-textLight hover:text-danger hover:bg-danger/10 transition"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>

                <div className="pt-3 border-t border-borderSubtle flex items-center justify-between text-xs font-bold text-primary">
                  <span>{isRtl ? 'عرض الجروبات' : 'Open Groups'}</span>
                  <ForwardArrow className="w-4 h-4" />
                </div>
              </div>
            ))}
          </div>
        )
      )}

      {/* LEVEL 4: STUDENT GROUPS GRID */}
      {viewLevel === 'groups' && selectedDept && (
        selectedDept.groups.length === 0 ? (
          <div className="p-12 text-center bg-surface rounded-2xl border border-dashed border-borderSubtle space-y-2">
            <Users className="w-10 h-10 text-textLight mx-auto opacity-50" />
            <p className="text-sm font-bold text-textMain">{isRtl ? 'مفيش جروبات في التخصص ده لسة' : 'No groups in this department yet'}</p>
            <p className="text-xs text-textLight">{isRtl ? 'اضغط على "إضافة جروب" فوق على الشمال علشان تضيف أول جروب.' : 'Click "Add Group" at the top-left to create a group.'}</p>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
            {selectedDept.groups.map(grp => (
              <div
                key={grp.id}
                onClick={() => setSelectedGroupId(grp.id)}
                className="group bg-surface rounded-2xl border border-borderSubtle hover:border-emerald-500/60 p-5 shadow-sm hover:shadow-md transition cursor-pointer flex flex-col justify-between gap-4"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-11 h-11 rounded-xl bg-emerald-500/15 text-emerald-500 flex items-center justify-center shrink-0">
                      <Users className="w-5 h-5" />
                    </div>
                    <div className="min-w-0">
                      <h3 className="font-extrabold text-base text-textMain group-hover:text-emerald-500 transition truncate">{grp.name}</h3>
                      <p className="text-xs text-textLight mt-1">
                        {grp.studentCount} {isRtl ? 'طالب مسجل' : 'Students'}
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={e => handleDeleteNode(e, 'groups', grp.id, grp.name)}
                    className="p-1.5 rounded-lg text-textLight hover:text-danger hover:bg-danger/10 transition"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>

                <div className="pt-3 border-t border-borderSubtle flex items-center justify-between text-xs font-bold text-emerald-500">
                  <span>{isRtl ? 'دخول لطلبة الجروب' : 'Open Group Roster'}</span>
                  <ForwardArrow className="w-4 h-4" />
                </div>
              </div>
            ))}
          </div>
        )
      )}

      {/* LEVEL 5: SELECTED GROUP STUDENTS ROSTER */}
      {viewLevel === 'students' && selectedGroup && (
        <div className="bg-surface rounded-2xl border border-borderSubtle shadow-sm overflow-hidden">
          <div className="p-4 border-b border-borderSubtle flex flex-wrap items-center justify-between gap-3 bg-surfaceMuted/40">
            <div className="relative flex-1 min-w-[220px] max-w-md">
              <Search className={`absolute ${isRtl ? 'right-3' : 'left-3'} top-1/2 -translate-y-1/2 w-4 h-4 text-textLight`} />
              <input
                type="text"
                value={studentSearch}
                onChange={e => setStudentSearch(e.target.value)}
                placeholder={isRtl ? 'ابحث باسم الطالب أو الرقم الجامعي أو الإيميل...' : 'Search by name, ID, or email...'}
                className={`w-full ${isRtl ? 'pr-10 pl-4' : 'pl-10 pr-4'} py-2 rounded-xl border border-borderSubtle bg-surface text-sm text-textMain outline-none focus:border-primary`}
              />
            </div>
            <span className="text-xs font-extrabold px-3 py-1.5 rounded-xl bg-emerald-500/15 text-emerald-500">
              {filteredStudents.length} {isRtl ? 'طالب في الجروب' : 'Students'}
            </span>
          </div>

          {loadingStudents ? (
            <div className="p-10 text-center text-sm text-textLight">{isRtl ? 'جاري تحميل بيانات الطلبة...' : 'Loading students...'}</div>
          ) : filteredStudents.length === 0 ? (
            <div className="p-12 text-center space-y-3">
              <Users className="w-10 h-10 text-textLight mx-auto opacity-50" />
              <p className="text-sm font-bold text-textMain">
                {groupStudents.length === 0
                  ? (isRtl ? 'الجروب ده فاضي لسة' : 'No students in this group yet')
                  : (isRtl ? 'مفيش طلبة مطابقين للبحث' : 'No matching students')}
              </p>
              <p className="text-xs text-textLight">
                {isRtl
                  ? 'استخدم أزرار "إضافة طالب" أو "رفع CSV" فوق على الشمال علشان تضيف الطلبة وتتربط حساباتهم فوراً.'
                  : 'Use "Add Student" or "Import CSV" at the top-left to add students to this group.'}
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm text-left">
                <thead className="bg-surfaceMuted text-xs font-bold text-textLight uppercase border-b border-borderSubtle">
                  <tr>
                    <th className="px-5 py-3.5 text-start">{isRtl ? 'الرقم الجامعي' : 'Student ID'}</th>
                    <th className="px-5 py-3.5 text-start">{isRtl ? 'اسم الطالب' : 'Full Name'}</th>
                    <th className="px-5 py-3.5 text-start">{isRtl ? 'الإيميل' : 'Email'}</th>
                    <th className="px-5 py-3.5 text-start">{isRtl ? 'الربط الأكاديمي' : 'Academic Binding'}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-borderSubtle">
                  {filteredStudents.map(st => (
                    <tr key={st.id} className="hover:bg-surfaceMuted/40 transition">
                      <td className="px-5 py-3.5 font-mono font-bold text-primary">{st.studentId}</td>
                      <td className="px-5 py-3.5 font-bold text-textMain">{st.fullName}</td>
                      <td className="px-5 py-3.5 text-textLight">{st.email}</td>
                      <td className="px-5 py-3.5">
                        <div className="flex flex-wrap gap-1.5 text-[11px] font-bold">
                          {st.facultyName && <span className="px-2 py-0.5 rounded bg-primary/10 text-primary">{st.facultyName}</span>}
                          <span className="px-2 py-0.5 rounded bg-surfaceMuted text-textMain">{isRtl ? `فرقة ${st.year}` : `Y${st.year}`}</span>
                          {st.department && <span className="px-2 py-0.5 rounded bg-surfaceMuted text-textMain">{st.department}</span>}
                          {st.sectionGroup && <span className="px-2 py-0.5 rounded bg-emerald-500/15 text-emerald-500">{st.sectionGroup}</span>}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* ─── MODALS ─────────────────────────────────────────────────────────────── */}
      {activeModal === 'faculty' && (
        <ModalShell title={isRtl ? 'إضافة كلية جديدة' : 'Add New Faculty'} onClose={() => setActiveModal(null)}>
          <form onSubmit={handleCreateFaculty} className="space-y-4">
            <div>
              <label className="block text-xs font-bold text-textLight mb-1">{isRtl ? 'اسم الكلية' : 'Faculty Name'}</label>
              <input type="text" required value={newFacultyName} onChange={e => setNewFacultyName(e.target.value)} placeholder={isRtl ? 'مثلاً: كلية التجارة' : 'e.g. Faculty of Commerce'} className={inputClass} />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-bold text-textLight mb-1">{isRtl ? 'اختصار الكلية (Code)' : 'Short Code'}</label>
                <input type="text" value={newFacultyCode} onChange={e => setNewFacultyCode(e.target.value)} placeholder="COM" className={inputClass} />
              </div>
              <div>
                <label className="block text-xs font-bold text-textLight mb-1">{isRtl ? 'عدد الفرق التلقائي' : 'Auto Years (0-7)'}</label>
                <input type="number" min={0} max={7} value={autoCreateYears} onChange={e => setAutoCreateYears(parseInt(e.target.value || '4', 10))} className={inputClass} />
              </div>
            </div>
            <ModalFooter onClose={() => setActiveModal(null)} busy={busyAction} label={isRtl ? 'حفظ الكلية' : 'Save Faculty'} isRtl={isRtl} />
          </form>
        </ModalShell>
      )}

      {activeModal === 'year' && (
        <ModalShell title={isRtl ? 'إضافة فرقة دراسية' : 'Add Academic Year'} onClose={() => setActiveModal(null)}>
          <form onSubmit={handleCreateYear} className="space-y-4">
            <div>
              <label className="block text-xs font-bold text-textLight mb-1">{isRtl ? 'رقم الفرقة (1 - 7)' : 'Year Number (1-7)'}</label>
              <input type="number" min={1} max={7} required value={newYearNum} onChange={e => setNewYearNum(parseInt(e.target.value || '1', 10))} className={inputClass} />
            </div>
            <div>
              <label className="block text-xs font-bold text-textLight mb-1">{isRtl ? 'الاسم (اختياري)' : 'Custom Label (Optional)'}</label>
              <input type="text" value={newYearName} onChange={e => setNewYearName(e.target.value)} placeholder={isRtl ? 'مثلاً: الفرقة الخامسة' : 'e.g. Year 5'} className={inputClass} />
            </div>
            <ModalFooter onClose={() => setActiveModal(null)} busy={busyAction} label={isRtl ? 'إضافة الفرقة' : 'Add Year'} isRtl={isRtl} />
          </form>
        </ModalShell>
      )}

      {activeModal === 'dept' && (
        <ModalShell title={isRtl ? 'إضافة تخصص جديد' : 'Add Department / Specialization'} onClose={() => setActiveModal(null)}>
          <form onSubmit={handleCreateDept} className="space-y-4">
            <div>
              <label className="block text-xs font-bold text-textLight mb-1">{isRtl ? 'اسم التخصص' : 'Department Name'}</label>
              <input type="text" required value={newDeptName} onChange={e => setNewDeptName(e.target.value)} placeholder={isRtl ? 'مثلاً: أمن سيبراني / Cyber Security' : 'e.g. Cyber Security'} className={inputClass} />
            </div>
            <div>
              <label className="block text-xs font-bold text-textLight mb-1">{isRtl ? 'الكود (اختياري)' : 'Code (Optional)'}</label>
              <input type="text" value={newDeptCode} onChange={e => setNewDeptCode(e.target.value)} placeholder="CYB" className={inputClass} />
            </div>
            <ModalFooter onClose={() => setActiveModal(null)} busy={busyAction} label={isRtl ? 'إضافة التخصص' : 'Add Department'} isRtl={isRtl} />
          </form>
        </ModalShell>
      )}

      {activeModal === 'group' && (
        <ModalShell title={isRtl ? 'إضافة جروب جديد' : 'Add Student Group'} onClose={() => setActiveModal(null)}>
          <form onSubmit={handleCreateGroup} className="space-y-4">
            <div>
              <label className="block text-xs font-bold text-textLight mb-1">{isRtl ? 'اسم الجروب / السكشن' : 'Group Name'}</label>
              <input type="text" required value={newGroupName} onChange={e => setNewGroupName(e.target.value)} placeholder={isRtl ? 'مثلاً: Group C / سكشن 3' : 'e.g. Group C'} className={inputClass} />
            </div>
            <ModalFooter onClose={() => setActiveModal(null)} busy={busyAction} label={isRtl ? 'إضافة الجروب' : 'Add Group'} isRtl={isRtl} />
          </form>
        </ModalShell>
      )}

      {activeModal === 'student' && selectedGroup && (
        <ModalShell title={isRtl ? `إضافة طالب لـ ${selectedGroup.name}` : `Add Student to ${selectedGroup.name}`} onClose={() => setActiveModal(null)}>
          <form onSubmit={handleAddSingleStudent} className="space-y-3.5">
            <div>
              <label className="block text-xs font-bold text-textLight mb-1">{isRtl ? 'الاسم الكامل' : 'Full Name'}</label>
              <input type="text" required value={stuName} onChange={e => setStuName(e.target.value)} placeholder={isRtl ? 'أحمد علي محمد' : 'Student Full Name'} className={inputClass} />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-bold text-textLight mb-1">{isRtl ? 'الرقم الجامعي' : 'Student ID'}</label>
                <input type="text" required value={stuId} onChange={e => setStuId(e.target.value)} placeholder="2025001" className={inputClass} />
              </div>
            </div>
            <div>
              <label className="block text-xs font-bold text-textLight mb-1">{isRtl ? 'الإيميل الجامعي' : 'Email'}</label>
              <input type="email" required value={stuEmail} onChange={e => setStuEmail(e.target.value)} placeholder="student@university.edu" className={inputClass} />
            </div>
            <div>
              <label className="block text-xs font-bold text-textLight mb-1">{isRtl ? 'تسجيل في مادة (اختياري)' : 'Auto-Enroll in Course (Optional)'}</label>
              <select value={stuCourseId} onChange={e => setStuCourseId(e.target.value)} className={inputClass}>
                <option value="">{isRtl ? 'بدون تسجيل مادة حالياً' : 'None'}</option>
                {(Array.isArray(courses) ? courses : []).map(c => (
                  <option key={c.id} value={c.id}>{c.code} - {c.name}</option>
                ))}
              </select>
            </div>
            <ModalFooter onClose={() => setActiveModal(null)} busy={busyAction} label={isRtl ? 'إضافة وحفظ الطالب' : 'Save Student'} isRtl={isRtl} />
          </form>
        </ModalShell>
      )}

      {activeModal === 'excel' && selectedGroup && selectedFaculty && selectedYear && selectedDept && (
        <ModalShell title={isRtl ? `رفع CSV لجروب "${selectedGroup.name}"` : `Import CSV to "${selectedGroup.name}"`} onClose={() => setActiveModal(null)} wide>
          <div className="space-y-4">
            <p className="text-xs text-textLight">
              {isRtl
                ? `أي طالب في الشيت هيتنشأ حسابه (ويظهر في إدارة المستخدمين) ويتربط تلقائياً بـ: ${selectedFaculty.name} ← ${selectedYear.name} ← ${selectedDept.name} ← ${selectedGroup.name}.`
                : `Students are linked automatically to ${selectedFaculty.name} > ${selectedYear.name} > ${selectedDept.name} > ${selectedGroup.name} and appear in Manage Users.`}
            </p>

            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => downloadUsersCsvTemplate(`${selectedFaculty.code}_${selectedGroup.name}`, false)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-surfaceMuted border border-borderSubtle text-xs font-bold text-textMain hover:border-primary"
              >
                <Download className="w-3.5 h-3.5" />
                {isRtl ? 'تحميل نموذج CSV' : 'Download CSV Template'}
              </button>
              <button
                type="button"
                onClick={() => fileRef.current?.click()}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 text-white hover:bg-emerald-500 text-xs font-bold"
              >
                <Upload className="w-3.5 h-3.5" />
                {isRtl ? 'اختار ملف CSV' : 'Choose CSV'}
              </button>
              <input ref={fileRef} type="file" accept=".csv,text/csv" onChange={handleExcelPick} className="hidden" />
            </div>

            {parsedRows.length > 0 && (
              <div className="space-y-3 pt-3 border-t border-borderSubtle">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-bold text-textLight mb-1">{isRtl ? 'تسجيل تلقائي بمادة (اختياري)' : 'Auto-Enroll Course (Optional)'}</label>
                    <select value={enrollCourseId} onChange={e => setEnrollCourseId(e.target.value)} className={inputClass}>
                      <option value="">{isRtl ? 'بدون مادة' : 'None'}</option>
                      {(Array.isArray(courses) ? courses : []).map(c => (
                        <option key={c.id} value={c.id}>{c.code} - {c.name}</option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="rounded-xl border border-borderSubtle overflow-hidden max-h-48 overflow-y-auto">
                  <div className="px-3 py-2 bg-surfaceMuted text-xs font-bold text-textLight">
                    {excelFileName} ({parsedRows.length})
                  </div>
                  <table className="w-full text-xs text-left">
                    <thead className="bg-surfaceMuted/50 text-textLight font-bold">
                      <tr>
                        <th className="px-3 py-2">#</th>
                        <th className="px-3 py-2">{isRtl ? 'الرقم الجامعي' : 'ID'}</th>
                        <th className="px-3 py-2">{isRtl ? 'الاسم' : 'Name'}</th>
                        <th className="px-3 py-2">{isRtl ? 'الإيميل' : 'Email'}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-borderSubtle">
                      {parsedRows.slice(0, 30).map((r, i) => (
                        <tr key={i}>
                          <td className="px-3 py-1.5 text-textLight">{i + 1}</td>
                          <td className="px-3 py-1.5 font-mono text-textMain">{r.studentId || '-'}</td>
                          <td className="px-3 py-1.5 font-bold text-textMain">{r.fullName || '-'}</td>
                          <td className="px-3 py-1.5 text-textLight">{r.email || '-'}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                <div className="flex justify-end gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => { setParsedRows([]); setActiveModal(null); }}
                    className="px-4 py-2 rounded-xl bg-surfaceMuted text-textLight text-xs font-bold"
                  >
                    {isRtl ? 'إلغاء' : 'Cancel'}
                  </button>
                  <button
                    type="button"
                    disabled={importing}
                    onClick={handleImportToGroup}
                    className="px-5 py-2 rounded-xl bg-primary text-white text-xs font-bold hover:bg-primary/90 disabled:opacity-50"
                  >
                    {importing ? (isRtl ? 'جاري الاستيراد...' : 'Importing...') : (isRtl ? `استيراد ${parsedRows.length} طالب` : `Import ${parsedRows.length} Students`)}
                  </button>
                </div>
              </div>
            )}

            {importResult?.temporaryCredentials && importResult.temporaryCredentials.length > 0 && (
              <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/30 text-xs space-y-1">
                <p className="font-bold">Temporary passwords — copy and deliver securely; this list is shown once.</p>
                {importResult.temporaryCredentials.map((credential, i) => <p key={i}><code>{credential.email}</code>: <code>{credential.password}</code></p>)}
              </div>
            )}
            {importResult && importResult.errors.length > 0 && (
              <div className="p-3 rounded-xl bg-danger/10 border border-danger/30 text-xs text-danger space-y-1">
                {importResult.errors.slice(0, 5).map((err, i) => (
                  <p key={i}>Row {err.rowNumber}: {err.reason}</p>
                ))}
              </div>
            )}
          </div>
        </ModalShell>
      )}
    </div>
  );
}

function ModalShell({
  title,
  onClose,
  children,
  wide = false,
}: {
  title: string;
  onClose: () => void;
  children: React.ReactNode;
  wide?: boolean;
}) {
  return (
    <div className="fixed inset-0 bg-black/60 backdrop-blur-xs flex items-center justify-center z-50 p-4">
      <div className={`bg-surface border border-borderSubtle rounded-2xl shadow-xl w-full ${wide ? 'max-w-2xl' : 'max-w-md'} overflow-hidden`}>
        <div className="p-4 border-b border-borderSubtle flex items-center justify-between bg-surfaceMuted/50">
          <h3 className="font-bold text-sm text-textMain">{title}</h3>
          <button type="button" onClick={onClose} className="p-1 text-textLight hover:text-textMain">
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="p-5">{children}</div>
      </div>
    </div>
  );
}

function ModalFooter({
  onClose,
  busy,
  label,
  isRtl,
}: {
  onClose: () => void;
  busy: boolean;
  label: string;
  isRtl: boolean;
}) {
  return (
    <div className="flex justify-end gap-2 pt-3 border-t border-borderSubtle">
      <button type="button" onClick={onClose} className="px-4 py-2 rounded-xl bg-surfaceMuted text-textLight text-xs font-bold">
        {isRtl ? 'إلغاء' : 'Cancel'}
      </button>
      <button type="submit" disabled={busy} className="px-5 py-2 rounded-xl bg-primary text-white text-xs font-bold hover:bg-primary/90 disabled:opacity-50">
        {busy ? (isRtl ? 'جاري الحفظ...' : 'Saving...') : label}
      </button>
    </div>
  );
}
