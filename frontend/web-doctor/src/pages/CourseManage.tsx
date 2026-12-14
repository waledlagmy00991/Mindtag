import { useCallback, useEffect, useState, useRef } from 'react';
import { useParams, useNavigate, useSearchParams } from 'react-router-dom';
import {
  ArrowLeft, FolderPlus, Upload, FileSpreadsheet, Users, Calendar,
  Eye, EyeOff, Trash2, Plus, Link as LinkIcon, FileText, Download,
  CheckCircle2, AlertCircle, UserPlus, FolderOpen, ExternalLink, Clock, Search, RotateCcw
} from 'lucide-react';
import { apiClient } from '../api/client';
import axios from 'axios';
import useAuthStore from '../store/authStore';
import { useTranslation } from '../i18n/translations';
import {
  parseUsersCsvFile,
  downloadUsersCsvTemplate,
  exportStudentsRosterCsv,
  type ParsedUserCsvRow,
} from '../utils/excelUsers';
import {
  getFacultyDepartments,
  getFacultyGroups,
  type AcademicFacultyNode,
} from '../utils/academicFilters';

interface CourseMaterial {
  id: string;
  folderId: string;
  courseId: string;
  title: string;
  description?: string;
  fileName?: string;
  fileUrl?: string;
  contentType?: string;
  fileSizeBytes: number;
  externalUrl?: string;
  isVisibleToStudents: boolean;
  createdAt: string;
}

interface CourseFolder {
  id: string;
  courseId: string;
  parentFolderId?: string;
  name: string;
  folderType: string;
  description?: string;
  sortOrder: number;
  isVisibleToStudents: boolean;
  createdAt: string;
  materials: CourseMaterial[];
  createdByUserId?: string;
  canManage?: boolean;
}

interface EnrolledStudent {
  id: string;
  email: string;
  fullName: string;
  studentId?: string;
  department?: string;
  year?: number;
  isActive: boolean;
}

interface AvailableStudent {
  id: string;
  email: string;
  fullName: string;
  studentId?: string;
  facultyId?: string;
  facultyName?: string;
  department?: string;
  year?: number;
  sectionGroup?: string;
}

interface ManagedCourse {
  id: string;
  code: string;
  name: string;
  description?: string;
  doctor?: { id: string; fullName: string; title?: string };
  schedules: Array<{ id: string; dayOfWeek: number; startTime: string; endTime: string; room?: string }>;
}

interface CourseStaff { userId: string; fullName: string; email: string; role: string; title?: string }
interface TeachingAssistant { id: string; fullName: string; email: string; title?: string }
interface StudentImportResult {
  totalRows: number; createdCount: number; updatedCount: number; linkedExistingCount: number; enrolledCount: number;
  alreadyEnrolledCount: number; failedCount: number;
  temporaryCredentials: Array<{ email: string; password: string }>;
  errors: Array<{ rowNumber: number; email?: string; studentId?: string; message: string }>;
}

export default function CourseManage() {
  const { courseId } = useParams<{ courseId: string }>();
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();
  const { t, isRtl } = useTranslation();
  const { user } = useAuthStore();

  const isAdmin = user?.role === 'Admin';
  const isDoctor = user?.role === 'Doctor';
  const isTA = user?.role === 'TeachingAssistant';
  const allowedFolderTypes = isTA
    ? ['Lab', 'Section']
    : isDoctor
      ? ['Lecture', 'Resource', 'Book', 'Custom']
      : ['Lecture', 'Lab', 'Section', 'Resource', 'Book', 'Custom'];

  const initialTab = (searchParams.get('tab') as 'folders' | 'students' | 'schedules') || 'folders';
  const [activeTab, setActiveTab] = useState<'folders' | 'students' | 'schedules'>(initialTab);
  const [course, setCourse] = useState<ManagedCourse | null>(null);
  const [folders, setFolders] = useState<CourseFolder[]>([]);
  const [students, setStudents] = useState<EnrolledStudent[]>([]);
  const [loading, setLoading] = useState(true);

  // Folder creation
  const [showFolderModal, setShowFolderModal] = useState(false);
  const [folderName, setFolderName] = useState('');
  const [folderType, setFolderType] = useState(isTA ? 'Lab' : 'Lecture');
  const [folderDesc, setFolderDesc] = useState('');
  const [folderVisible, setFolderVisible] = useState(true);
  const [savingFolder, setSavingFolder] = useState(false);

  // Material upload
  const [uploadTargetFolder, setUploadTargetFolder] = useState<CourseFolder | null>(null);
  const [matTitle, setMatTitle] = useState('');
  const [matDesc, setMatDesc] = useState('');
  const [matExternalUrl, setMatExternalUrl] = useState('');
  const [matVisible, setMatVisible] = useState(true);
  const [matFile, setMatFile] = useState<File | null>(null);
  const [uploadingMat, setUploadingMat] = useState(false);

  // Excel import
  const excelInputRef = useRef<HTMLInputElement>(null);
  const [parsedRows, setParsedRows] = useState<ParsedUserCsvRow[]>([]);
  const [importing, setImporting] = useState(false);
  const [importResult, setImportResult] = useState<StudentImportResult | null>(null);
  const [studentSearch, setStudentSearch] = useState('');

  // College student directory picker (enroll existing students) + optional new account creation
  const [academicTree, setAcademicTree] = useState<AcademicFacultyNode[]>([]);
  const [availableStudents, setAvailableStudents] = useState<AvailableStudent[]>([]);
  const [availableTotal, setAvailableTotal] = useState(0);
  const [loadingAvailable, setLoadingAvailable] = useState(false);
  const [dirFacultyId, setDirFacultyId] = useState<string>('');
  const [dirDepartment, setDirDepartment] = useState<string>('');
  const [dirYear, setDirYear] = useState<number | ''>('');
  const [dirGroupName, setDirGroupName] = useState<string>('');
  const [dirSearch, setDirSearch] = useState<string>('');
  const [dirInitialized, setDirInitialized] = useState(false);
  const [detectedFacultyName, setDetectedFacultyName] = useState<string>('');
  const [selectedStudentIds, setSelectedStudentIds] = useState<string[]>([]);
  const [enrollingSelected, setEnrollingSelected] = useState(false);
  const [enrollFeedback, setEnrollFeedback] = useState<string>('');
  const [showNewAccountForm, setShowNewAccountForm] = useState(false);

  // Manual new account enroll (optional fallback for students not in system yet)
  const [manualName, setManualName] = useState('');
  const [manualId, setManualId] = useState('');
  const [manualEmail, setManualEmail] = useState('');
  const [addingManual, setAddingManual] = useState(false);

  // Schedules & Teaching Staff
  const [newSlot, setNewSlot] = useState({ dayOfWeek: 0, startTime: '10:00', endTime: '12:00', room: '' });
  const [addingSlot, setAddingSlot] = useState(false);
  const [staffList, setStaffList] = useState<CourseStaff[]>([]);
  const [availableTas, setAvailableTas] = useState<TeachingAssistant[]>([]);
  const [selectedTaId, setSelectedTaId] = useState('');
  const [staffEmail, setStaffEmail] = useState('');
  const [addingStaff, setAddingStaff] = useState(false);

  const canManageStaff =
    isAdmin || (isDoctor && course?.doctor?.id === user?.id);
  const canManageSchedules = canManageStaff || isTA;

  const switchTab = (tab: 'folders' | 'students' | 'schedules') => {
    setActiveTab(tab);
    setSearchParams({ tab });
  };

  const loadAll = useCallback(async () => {
    try {
      setLoading(true);
      const [cRes, fRes, sRes, stRes] = await Promise.all([
        apiClient.get(`/courses/${courseId}`),
        apiClient.get(`/courses/${courseId}/folders`),
        apiClient.get(`/courses/${courseId}/students`).catch(() => ({ data: { data: [] } })),
        apiClient.get(`/courses/${courseId}/staff`).catch(() => ({ data: { data: [] } })),
      ]);
      setCourse(cRes.data.data);
      setFolders(fRes.data.data || []);
      setStudents(sRes.data.data || []);
      setStaffList(stRes.data.data || []);
      if (user?.role === 'Admin' || user?.role === 'Doctor') {
        apiClient.get('/courses/available-tas')
          .then(res => setAvailableTas(res.data.data || []))
          .catch(() => setAvailableTas([]));
        apiClient.get('/academic/tree')
          .then(res => setAcademicTree(res.data.data || []))
          .catch(() => setAcademicTree([]));
      }
    } catch (err) {
      console.error('Failed to load course workspace', err);
    } finally {
      setLoading(false);
    }
  }, [courseId, user?.role]);

  const loadAvailableStudents = useCallback(async (opts?: {
    useDefaultFaculty?: boolean;
    facultyId?: string;
    department?: string;
    year?: number | '';
    groupName?: string;
    search?: string;
  }) => {
    if (!courseId || !canManageStaff) return;
    try {
      setLoadingAvailable(true);
      const params = new URLSearchParams();
      const useDef = opts?.useDefaultFaculty ?? !dirInitialized;
      const fId = opts?.facultyId !== undefined ? opts.facultyId : dirFacultyId;
      const dept = opts?.department !== undefined ? opts.department : dirDepartment;
      const yr = opts?.year !== undefined ? opts.year : dirYear;
      const grp = opts?.groupName !== undefined ? opts.groupName : dirGroupName;
      const q = opts?.search !== undefined ? opts.search : dirSearch;

      if (useDef && !fId) params.append('useDefaultFaculty', 'true');
      if (fId) params.append('facultyId', fId);
      if (dept) params.append('department', dept);
      if (yr) params.append('year', String(yr));
      if (grp) params.append('groupName', grp);
      if (q.trim()) params.append('search', q.trim());

      const { data } = await apiClient.get(`/courses/${courseId}/available-students?${params.toString()}`);
      const payload = data.data || {};
      setAvailableStudents(payload.items || []);
      setAvailableTotal(payload.total ?? 0);
      if (payload.detectedFacultyName) setDetectedFacultyName(payload.detectedFacultyName);
      if (!dirInitialized) {
        if (payload.detectedFacultyId) setDirFacultyId(payload.detectedFacultyId);
        setDirInitialized(true);
      }
      setSelectedStudentIds(prev => prev.filter(id => (payload.items || []).some((st: AvailableStudent) => st.id === id)));
    } catch (err) {
      console.error('Failed to load available students', err);
    } finally {
      setLoadingAvailable(false);
    }
  }, [courseId, canManageStaff, dirInitialized, dirFacultyId, dirDepartment, dirYear, dirGroupName, dirSearch]);

  useEffect(() => {
    if (courseId) loadAll();
  }, [courseId, loadAll]);

  useEffect(() => {
    if (activeTab === 'students' && canManageStaff) {
      loadAvailableStudents();
    }
  }, [activeTab, canManageStaff, loadAvailableStudents]);

  const handleEnrollExisting = async (idsToEnroll: string[]) => {
    if (idsToEnroll.length === 0) return;
    try {
      setEnrollingSelected(true);
      setEnrollFeedback('');
      const { data } = await apiClient.post(`/courses/${courseId}/students/enroll-existing`, {
        studentIds: idsToEnroll,
      });
      const enrolledCount = data.data?.enrolledCount ?? idsToEnroll.length;
      setSelectedStudentIds(prev => prev.filter(id => !idsToEnroll.includes(id)));
      setEnrollFeedback(
        isRtl
          ? `تم إضافة ${enrolledCount} طالب للمادة بنجاح!`
          : `Successfully enrolled ${enrolledCount} student(s)!`
      );
      await loadAll();
      await loadAvailableStudents({ useDefaultFaculty: false });
    } catch (err: unknown) {
      alert((axios.isAxiosError(err) ? err.response?.data?.error?.message : undefined) || 'Failed to enroll students');
    } finally {
      setEnrollingSelected(false);
    }
  };

  const handleCreateFolder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!folderName.trim()) return;
    try {
      setSavingFolder(true);
      await apiClient.post(`/courses/${courseId}/folders`, {
        name: folderName.trim(),
        folderType,
        description: folderDesc.trim() || null,
        sortOrder: folders.length + 1,
        isVisibleToStudents: folderVisible,
      });
      setFolderName('');
      setFolderDesc('');
      setFolderVisible(true);
      setShowFolderModal(false);
      await loadAll();
    } catch (err: unknown) {
      alert((axios.isAxiosError(err) ? err.response?.data?.error?.message : undefined) || 'Failed to create folder');
    } finally {
      setSavingFolder(false);
    }
  };

  const toggleFolderVisibility = async (folder: CourseFolder) => {
    try {
      await apiClient.patch(`/courses/${courseId}/folders/${folder.id}`, {
        isVisibleToStudents: !folder.isVisibleToStudents,
      });
      setFolders(prev =>
        prev.map(f => (f.id === folder.id ? { ...f, isVisibleToStudents: !f.isVisibleToStudents } : f))
      );
    } catch (err) {
      console.error(err);
    }
  };

  const deleteFolder = async (folderId: string) => {
    if (!confirm(isRtl ? 'متأكد إنك عايز تمسح المجلد ده بكل ملفاته؟' : 'Delete this folder and all its files?')) return;
    try {
      await apiClient.delete(`/courses/${courseId}/folders/${folderId}`);
      setFolders(prev => prev.filter(f => f.id !== folderId));
    } catch (err) {
      console.error(err);
    }
  };

  const handleUploadMaterial = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!uploadTargetFolder) return;
    if (!matFile && !matExternalUrl.trim()) {
      alert(isRtl ? 'اختار ملف أو حط لينك الأول' : 'Please pick a file or provide a link.');
      return;
    }
    try {
      setUploadingMat(true);
      const fd = new FormData();
      if (matTitle.trim()) fd.append('title', matTitle.trim());
      if (matDesc.trim()) fd.append('description', matDesc.trim());
      if (matExternalUrl.trim()) fd.append('externalUrl', matExternalUrl.trim());
      fd.append('isVisibleToStudents', String(matVisible));
      if (matFile) fd.append('file', matFile);

      await apiClient.post(`/courses/${courseId}/folders/${uploadTargetFolder.id}/materials`, fd, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });

      setUploadTargetFolder(null);
      setMatTitle('');
      setMatDesc('');
      setMatExternalUrl('');
      setMatFile(null);
      await loadAll();
    } catch (err: unknown) {
      alert((axios.isAxiosError(err) ? err.response?.data?.error?.message : undefined) || 'Upload failed');
    } finally {
      setUploadingMat(false);
    }
  };

  const toggleMaterialVisibility = async (mat: CourseMaterial) => {
    try {
      await apiClient.patch(`/courses/${courseId}/materials/${mat.id}`, {
        isVisibleToStudents: !mat.isVisibleToStudents,
      });
      await loadAll();
    } catch (err) {
      console.error(err);
    }
  };

  const deleteMaterial = async (matId: string) => {
    try {
      await apiClient.delete(`/courses/${courseId}/materials/${matId}`);
      await loadAll();
    } catch (err) {
      console.error(err);
    }
  };

  const downloadExcelTemplate = async () => {
    await downloadUsersCsvTemplate(`${course?.code || 'Course'}_Students`, false);
  };

  const handleExcelFileSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setImportResult(null);

    try {
      const mapped = await parseUsersCsvFile(file);
      setParsedRows(mapped);
    } catch {
      alert(isRtl ? 'مقدرناش نقرا الملف. استخدم CSV صحيح.' : 'Could not parse the file. Use a valid CSV.');
    }
  };

  const handleConfirmImport = async () => {
    if (parsedRows.length === 0) return;
    try {
      setImporting(true);
      const { data } = await apiClient.post(`/courses/${courseId}/students/import`, {
        students: parsedRows,
      });
      setImportResult(data.data);
      setParsedRows([]);
      if (excelInputRef.current) excelInputRef.current.value = '';
      await loadAll();
      await loadAvailableStudents({ useDefaultFaculty: false });
    } catch (err: unknown) {
      alert((axios.isAxiosError(err) ? err.response?.data?.error?.message : undefined) || 'Import failed');
    } finally {
      setImporting(false);
    }
  };

  const handleAddManualStudent = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      setAddingManual(true);
      const { data } = await apiClient.post(`/courses/${courseId}/students/enroll-manual`, {
        fullName: manualName.trim(),
        studentId: manualId.trim(),
        email: manualEmail.trim(),
      });
      const credential = data.data?.temporaryCredentials?.[0];
      if (credential) alert(`Temporary password for ${credential.email}: ${credential.password}\nCopy it and deliver it securely; it will not be shown again.`);
      setManualName('');
      setManualId('');
      setManualEmail('');
      await loadAll();
      await loadAvailableStudents({ useDefaultFaculty: false });
    } catch (err: unknown) {
      alert((axios.isAxiosError(err) ? err.response?.data?.error?.message : undefined) || 'Failed to add student');
    } finally {
      setAddingManual(false);
    }
  };

  const handleRemoveStudent = async (studentId: string) => {
    if (!confirm(isRtl ? 'تشيل الطالب ده من المادة؟' : 'Remove this student from the course?')) return;
    try {
      await apiClient.delete(`/courses/${courseId}/students/${studentId}`);
      setStudents(prev => prev.filter(s => s.id !== studentId));
      await loadAvailableStudents({ useDefaultFaculty: false });
    } catch (err) {
      console.error(err);
    }
  };

  const handleAddSlot = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      setAddingSlot(true);
      await apiClient.post(`/courses/${courseId}/schedule`, {
        dayOfWeek: newSlot.dayOfWeek,
        startTime: newSlot.startTime.length === 5 ? `${newSlot.startTime}:00` : newSlot.startTime,
        endTime: newSlot.endTime.length === 5 ? `${newSlot.endTime}:00` : newSlot.endTime,
        room: newSlot.room || null,
      });
      setNewSlot({ dayOfWeek: 0, startTime: '10:00', endTime: '12:00', room: '' });
      await loadAll();
    } catch (err: unknown) {
      alert((axios.isAxiosError(err) ? err.response?.data?.error?.message : undefined) || 'Failed to add schedule slot');
    } finally {
      setAddingSlot(false);
    }
  };

  const handleRemoveSlot = async (slotId: string) => {
    try {
      await apiClient.delete(`/courses/${courseId}/schedule/${slotId}`);
      await loadAll();
    } catch (err) {
      console.error(err);
    }
  };

  const handleAssignStaff = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canManageStaff) return;
    const payload = selectedTaId
      ? { userId: selectedTaId }
      : staffEmail.trim()
        ? { email: staffEmail.trim() }
        : null;
    if (!payload) return;

    try {
      setAddingStaff(true);
      await apiClient.post(`/courses/${courseId}/staff`, payload);
      setSelectedTaId('');
      setStaffEmail('');
      await loadAll();
    } catch (err: unknown) {
      alert((axios.isAxiosError(err) ? err.response?.data?.error?.message : undefined) || 'Failed to assign staff');
    } finally {
      setAddingStaff(false);
    }
  };

  const handleRemoveStaff = async (staffUserId: string) => {
    try {
      await apiClient.delete(`/courses/${courseId}/staff/${staffUserId}`);
      await loadAll();
    } catch (err: unknown) {
      alert((axios.isAxiosError(err) ? err.response?.data?.error?.message : undefined) || 'Failed to remove staff');
    }
  };

  const formatBytes = (bytes: number) => {
    if (!bytes) return '';
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  };

  if (loading) {
    return (
      <div className="p-8 flex items-center gap-3 text-textLight">
        <div className="w-5 h-5 border-2 border-primary border-t-transparent rounded-full animate-spin" />
        {t.common.loading}
      </div>
    );
  }

  const filteredStudents = students.filter(s => {
    if (!studentSearch.trim()) return true;
    const q = studentSearch.toLowerCase();
    return (
      s.fullName.toLowerCase().includes(q) ||
      s.email.toLowerCase().includes(q) ||
      (s.studentId || '').toLowerCase().includes(q)
    );
  });

  return (
    <div className="p-6 lg:p-8 max-w-7xl mx-auto space-y-6">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 bg-surface p-6 rounded-2xl border border-borderSubtle shadow-sm">
        <div className="space-y-2">
          <button
            onClick={() => navigate('/app/dashboard')}
            className="inline-flex items-center gap-2 text-sm text-textLight hover:text-primary transition"
          >
            <ArrowLeft className={`w-4 h-4 ${isRtl ? 'rotate-180' : ''}`} />
            {t.courseManage.backToCourses}
          </button>
          <div className="flex items-center gap-3 flex-wrap">
            <span className="px-3 py-1 rounded-full text-xs font-bold bg-primary/15 text-primary">
              {course?.code}
            </span>
            <h1 className="text-2xl font-extrabold text-textMain">{course?.name}</h1>
          </div>
          {course?.description && <p className="text-sm text-textLight">{course.description}</p>}
        </div>

        {/* Tabs */}
        <div className="flex flex-wrap gap-2">
          <button
            onClick={() => switchTab('folders')}
            className={`flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-semibold transition ${
              activeTab === 'folders'
                ? 'bg-primary text-white shadow-sm'
                : 'bg-surfaceMuted text-textLight hover:text-textMain border border-borderSubtle'
            }`}
          >
            <FolderOpen className="w-4 h-4" />
            {t.courseManage.tabFolders} ({folders.length})
          </button>
          <button
            onClick={() => switchTab('students')}
            className={`flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-semibold transition ${
              activeTab === 'students'
                ? 'bg-primary text-white shadow-sm'
                : 'bg-surfaceMuted text-textLight hover:text-textMain border border-borderSubtle'
            }`}
          >
            <Users className="w-4 h-4" />
            {t.courseManage.tabStudents} ({students.length})
          </button>
          <button
            onClick={() => switchTab('schedules')}
            className={`flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-semibold transition ${
              activeTab === 'schedules'
                ? 'bg-primary text-white shadow-sm'
                : 'bg-surfaceMuted text-textLight hover:text-textMain border border-borderSubtle'
            }`}
          >
            <Calendar className="w-4 h-4" />
            {t.courseManage.tabSchedules}
          </button>
        </div>
      </div>

      {/* TAB 1: FOLDERS & MATERIALS */}
      {activeTab === 'folders' && (
        <div className="space-y-6">
          <div className="flex flex-col sm:flex-row sm:justify-between sm:items-center gap-3">
            <div>
              <h2 className="text-lg font-bold text-textMain">{t.courseManage.tabFolders}</h2>
              <p className="text-xs text-textLight mt-0.5">
                {isTA
                  ? (isRtl
                      ? 'صلاحياتك كمعيد: إنشاء وإدارة مجلدات اللابات والسكاشن الخاصة بيك فقط (مجلدات المحاضرات للعرض فقط).'
                      : 'TA Permissions: Manage your own Lab & Section folders only (Lecture folders are read-only).')
                  : isDoctor
                    ? (isRtl
                        ? 'صلاحياتك كدكتور: إنشاء وإدارة مجلدات المحاضرات والمصادر والملفات فقط (اللابات والسكاشن خاصة بالمعيدين).'
                        : 'Doctor Permissions: Manage Lecture, Resource, Book & Custom folders only (Labs & Sections are managed by TAs).')
                    : (isRtl
                        ? 'صلاحيات الأدمن: إدارة كل أنواع المجلدات والملفات في المادة.'
                        : 'Admin Permissions: Full access to manage all folder types.')}
              </p>
            </div>
            <button
              onClick={() => {
                setFolderType(allowedFolderTypes[0]);
                setShowFolderModal(true);
              }}
              className="flex items-center gap-2 bg-primary text-white px-4 py-2.5 rounded-xl font-semibold text-sm hover:opacity-90 transition shadow-sm self-start"
            >
              <FolderPlus className="w-4 h-4" />
              {t.courseManage.newFolder}
            </button>
          </div>

          {folders.length === 0 ? (
            <div className="bg-surface rounded-2xl border-2 border-dashed border-borderSubtle p-12 text-center">
              <FolderOpen className="w-12 h-12 text-textLight mx-auto mb-3 opacity-60" />
              <p className="text-textLight font-medium">{t.courseManage.noFolders}</p>
            </div>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              {folders.map(folder => {
                const canManageThisFolder = folder.canManage !== false;
                return (
                <div
                  key={folder.id}
                  className="bg-surface rounded-2xl border border-borderSubtle shadow-sm overflow-hidden flex flex-col"
                >
                  <div className="p-5 border-b border-borderSubtle flex items-start justify-between gap-3 bg-surfaceMuted/50">
                    <div className="space-y-1 min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className={`px-2.5 py-0.5 rounded-full text-xs font-bold ${
                          folder.folderType === 'Lab' || folder.folderType === 'Section'
                            ? 'bg-emerald-500/15 text-emerald-500'
                            : 'bg-indigo-500/15 text-indigo-400'
                        }`}>
                          {(t.courseManage.types as Record<string, string>)[folder.folderType] || folder.folderType}
                        </span>
                        <span
                          className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold ${
                            folder.isVisibleToStudents
                              ? 'bg-emerald-500/15 text-emerald-500'
                              : 'bg-amber-500/15 text-amber-500'
                          }`}
                        >
                          {folder.isVisibleToStudents ? <Eye className="w-3 h-3" /> : <EyeOff className="w-3 h-3" />}
                          {folder.isVisibleToStudents
                            ? t.courseManage.visibleToStudents
                            : t.courseManage.hiddenFromStudents}
                        </span>
                        {!canManageThisFolder && (
                          <span className="px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-surface border border-borderSubtle text-textLight">
                            {isRtl ? 'للعرض فقط' : 'Read-only'}
                          </span>
                        )}
                      </div>
                      <h3 className="text-lg font-bold text-textMain truncate">{folder.name}</h3>
                      {folder.description && <p className="text-xs text-textLight">{folder.description}</p>}
                    </div>

                    {canManageThisFolder && (
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          onClick={() => toggleFolderVisibility(folder)}
                          title={t.courseManage.toggleVisibility}
                          className="p-2 rounded-lg text-textLight hover:text-primary hover:bg-primary/10 transition"
                        >
                          {folder.isVisibleToStudents ? <Eye className="w-4 h-4" /> : <EyeOff className="w-4 h-4" />}
                        </button>
                        <button
                          onClick={() => setUploadTargetFolder(folder)}
                          title={t.courseManage.uploadMaterial}
                          className="p-2 rounded-lg text-primary hover:bg-primary/10 transition"
                        >
                          <Upload className="w-4 h-4" />
                        </button>
                        <button
                          onClick={() => deleteFolder(folder.id)}
                          title={t.common.delete}
                          className="p-2 rounded-lg text-textLight hover:text-danger hover:bg-danger/10 transition"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    )}
                  </div>

                  <div className="p-5 flex-1 space-y-3">
                    {folder.materials.length === 0 ? (
                      <div className="text-center py-6 text-sm text-textLight">
                        {t.courseManage.noMaterials}
                      </div>
                    ) : (
                      folder.materials.map(mat => (
                        <div
                          key={mat.id}
                          className="flex items-center justify-between gap-3 p-3 rounded-xl bg-surfaceMuted border border-borderSubtle"
                        >
                          <div className="flex items-center gap-3 min-w-0">
                            <div className="w-9 h-9 rounded-lg bg-primary/15 text-primary flex items-center justify-center shrink-0">
                              {mat.externalUrl && !mat.fileUrl ? (
                                <LinkIcon className="w-4 h-4" />
                              ) : (
                                <FileText className="w-4 h-4" />
                              )}
                            </div>
                            <div className="min-w-0">
                              <p className="text-sm font-semibold text-textMain truncate">{mat.title}</p>
                              <p className="text-xs text-textLight truncate">
                                {mat.fileName ? `${mat.fileName} (${formatBytes(mat.fileSizeBytes)})` : mat.externalUrl}
                              </p>
                            </div>
                          </div>

                          <div className="flex items-center gap-1 shrink-0">
                            {(mat.fileUrl || mat.externalUrl) && (
                              <a
                                href={mat.fileUrl || mat.externalUrl}
                                target="_blank"
                                rel="noreferrer"
                                className="p-1.5 rounded-lg text-textLight hover:text-primary hover:bg-primary/10 transition"
                              >
                                <ExternalLink className="w-4 h-4" />
                              </a>
                            )}
                            {canManageThisFolder && (
                              <>
                                <button
                                  onClick={() => toggleMaterialVisibility(mat)}
                                  className="p-1.5 rounded-lg text-textLight hover:text-primary hover:bg-primary/10 transition"
                                  title={t.courseManage.toggleVisibility}
                                >
                                  {mat.isVisibleToStudents ? <Eye className="w-4 h-4" /> : <EyeOff className="w-4 h-4 text-amber-500" />}
                                </button>
                                <button
                                  onClick={() => deleteMaterial(mat.id)}
                                  className="p-1.5 rounded-lg text-textLight hover:text-danger hover:bg-danger/10 transition"
                                >
                                  <Trash2 className="w-4 h-4" />
                                </button>
                              </>
                            )}
                          </div>
                        </div>
                      ))
                    )}

                    {canManageThisFolder && (
                      <button
                        onClick={() => setUploadTargetFolder(folder)}
                        className="w-full mt-2 py-2.5 border border-dashed border-borderSubtle rounded-xl text-xs font-semibold text-primary hover:bg-primary/5 transition flex items-center justify-center gap-2"
                      >
                        <Plus className="w-4 h-4" />
                        {t.courseManage.uploadMaterial}
                      </button>
                    )}
                  </div>
                </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* TAB 2: STUDENTS & EXCEL IMPORT */}
      {activeTab === 'students' && (
        <div className="space-y-6">
          {/* Excel Import Card (Course Owner Doctor / Admin only) */}
          {canManageStaff && (
          <div className="bg-surface rounded-2xl border border-borderSubtle p-6 shadow-sm space-y-5">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
              <div>
                <h2 className="text-lg font-bold text-textMain flex items-center gap-2">
                  <FileSpreadsheet className="w-5 h-5 text-emerald-500" />
                  {t.courseManage.importTitle}
                </h2>
                <p className="text-sm text-textLight mt-1">{t.courseManage.importSub}</p>
              </div>
              <button
                onClick={downloadExcelTemplate}
                className="flex items-center gap-2 px-4 py-2 rounded-xl border border-borderSubtle bg-surfaceMuted text-textMain text-sm font-semibold hover:border-primary transition shrink-0"
              >
                <Download className="w-4 h-4 text-primary" />
                {t.courseManage.downloadTemplate}
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4 items-end">
              <div className="md:col-span-2">
                <label className="block text-xs font-bold text-textLight uppercase mb-2">
                  {t.courseManage.pickExcel}
                </label>
                <input
                  ref={excelInputRef}
                  type="file"
                  accept=".csv,text/csv"
                  onChange={handleExcelFileSelect}
                  className="block w-full text-sm border border-borderSubtle rounded-xl p-2.5 cursor-pointer"
                />
              </div>
            </div>

            {parsedRows.length > 0 && (
              <div className="space-y-3 border-t border-borderSubtle pt-4">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-bold text-textMain">
                    {t.courseManage.previewRows} ({parsedRows.length})
                  </h3>
                  <button
                    onClick={handleConfirmImport}
                    disabled={importing}
                    className="flex items-center gap-2 px-5 py-2.5 rounded-xl bg-emerald-600 text-white text-sm font-bold hover:bg-emerald-500 transition disabled:opacity-60"
                  >
                    <CheckCircle2 className="w-4 h-4" />
                    {importing ? t.courseManage.importing : t.courseManage.confirmImport}
                  </button>
                </div>

                <div className="max-h-64 overflow-y-auto border border-borderSubtle rounded-xl">
                  <table className="w-full text-sm border-collapse">
                    <thead className="bg-surfaceMuted text-xs uppercase text-textLight sticky top-0">
                      <tr>
                        <th className="px-4 py-2.5 text-start">#</th>
                        <th className="px-4 py-2.5 text-start">{t.courseManage.fullName}</th>
                        <th className="px-4 py-2.5 text-start">{t.courseManage.studentId}</th>
                        <th className="px-4 py-2.5 text-start">{t.courseManage.email}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-borderSubtle">
                      {parsedRows.map((row, idx) => (
                        <tr key={idx}>
                          <td className="px-4 py-2 text-textLight">{idx + 1}</td>
                          <td className="px-4 py-2 font-semibold text-textMain">{row.fullName}</td>
                          <td className="px-4 py-2 font-mono text-primary">{row.studentId}</td>
                          <td className="px-4 py-2 text-textLight">{row.email}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {importResult && (
              <div className="p-4 rounded-xl bg-emerald-500/10 border border-emerald-500/30 space-y-2">
                <div className="flex items-center gap-2 text-emerald-500 font-bold text-sm">
                  <CheckCircle2 className="w-5 h-5" />
                  {t.courseManage.importSuccess}
                </div>
                <div className="text-xs text-textMain flex flex-wrap gap-4">
                  <span>Total: <strong>{importResult.totalRows}</strong></span>
                  <span>Created: <strong>{importResult.createdCount}</strong></span>
                  <span>Linked Existing: <strong>{importResult.linkedExistingCount}</strong></span>
                  <span>Enrolled: <strong>{importResult.enrolledCount}</strong></span>
                  <span>Already Enrolled: <strong>{importResult.alreadyEnrolledCount}</strong></span>
                  <span>Errors: <strong className="text-danger">{importResult.failedCount}</strong></span>
                </div>
                {importResult.temporaryCredentials?.length > 0 && (
                  <div className="text-xs text-textMain space-y-1">
                    <p className="font-bold">Temporary passwords — copy and deliver securely; this list is shown once.</p>
                    {importResult.temporaryCredentials.map(credential => (
                      <p key={credential.email}><code>{credential.email}</code>: <code>{credential.password}</code></p>
                    ))}
                  </div>
                )}
                {importResult.errors?.length > 0 && (
                  <div className="text-xs text-danger space-y-1 pt-1">
                    {importResult.errors.map((er, idx) => (
                      <div key={idx} className="flex items-center gap-1">
                        <AlertCircle className="w-3.5 h-3.5" />
                        Row {er.rowNumber} ({er.email || er.studentId}): {er.message}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
          )}

          {/* Add Students from College Directory (Course Owner Doctor / Admin only) */}
          {canManageStaff && (() => {
            const selectedDirFaculty = academicTree.find(f => f.id === dirFacultyId);
            const dirDepartments = getFacultyDepartments(selectedDirFaculty, dirYear);
            const dirGroups = getFacultyGroups(selectedDirFaculty, dirYear, dirDepartment);
            const allVisibleSelected =
              availableStudents.length > 0 &&
              availableStudents.every(st => selectedStudentIds.includes(st.id));

            return (
              <div className="bg-surface rounded-2xl border border-borderSubtle p-6 shadow-sm space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <h3 className="text-base font-bold text-textMain flex items-center gap-2 flex-wrap">
                      <UserPlus className="w-4 h-4 text-primary" />
                      {isRtl ? 'إضافة طلبة للمادة من قائمة الكلية' : 'Add Students from College Directory'}
                      <span className="px-2 py-0.5 rounded-full text-xs font-bold bg-primary/15 text-primary">
                        {availableTotal}
                      </span>
                    </h3>
                    <p className="text-xs text-textLight mt-1">
                      {isRtl
                        ? `اختار طالب واحد أو أكتر من طلبة ${selectedDirFaculty?.name || detectedFacultyName || 'الكلية'} وفلتر بالتخصص والفرقة والجروب.`
                        : `Select one or multiple students from ${selectedDirFaculty?.name || detectedFacultyName || 'your college'} by specialization, year, and group.`}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowNewAccountForm(v => !v)}
                    className="self-start text-xs font-bold px-3.5 py-2 rounded-xl border border-borderSubtle bg-surfaceMuted text-textMain hover:border-primary hover:text-primary transition"
                  >
                    {showNewAccountForm
                      ? (isRtl ? 'إخفاء إنشاء حساب جديد' : 'Hide New Account Form')
                      : (isRtl ? '+ إنشاء حساب طالب جديد غير مسجل' : '+ Create Unregistered Student')}
                  </button>
                </div>

                {/* Cascading Academic Filters */}
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5">
                  <div className="relative lg:col-span-2">
                    <Search className={`absolute ${isRtl ? 'right-3' : 'left-3'} top-1/2 -translate-y-1/2 w-4 h-4 text-textLight`} />
                    <input
                      type="text"
                      placeholder={isRtl ? 'ابحث بالاسم أو الـ ID الجامعي أو الإيميل...' : 'Search name, Student ID, or email...'}
                      value={dirSearch}
                      onChange={e => setDirSearch(e.target.value)}
                      className={`w-full ${isRtl ? 'pr-9 pl-3' : 'pl-9 pr-3'} py-2.5 rounded-xl border border-borderSubtle bg-surface text-textMain text-sm outline-none focus:ring-2 focus:ring-primary`}
                    />
                  </div>

                  {/* 1. Faculty dropdown */}
                  {academicTree.length > 0 && (
                    <select
                      value={dirFacultyId}
                      onChange={e => {
                        setDirFacultyId(e.target.value);
                        setDirDepartment('');
                        setDirYear('');
                        setDirGroupName('');
                      }}
                      className="px-3 py-2.5 rounded-xl border border-borderSubtle bg-surface text-textMain text-sm outline-none focus:ring-2 focus:ring-primary"
                    >
                      <option value="">{isRtl ? 'كل الكليات' : 'All Faculties'}</option>
                      {academicTree.map(f => (
                        <option key={f.id} value={f.id}>{f.name}</option>
                      ))}
                    </select>
                  )}

                  {/* 2. Specialization / Department dropdown — ONLY shown when the chosen faculty has specializations */}
                  {selectedDirFaculty && dirDepartments.length > 0 && (
                    <select
                      value={dirDepartment}
                      onChange={e => {
                        setDirDepartment(e.target.value);
                        setDirGroupName('');
                      }}
                      className="px-3 py-2.5 rounded-xl border border-borderSubtle bg-surface text-textMain text-sm outline-none focus:ring-2 focus:ring-primary"
                    >
                      <option value="">{isRtl ? 'كل التخصصات / الأقسام' : 'All Specializations'}</option>
                      {dirDepartments.map(d => (
                        <option key={d.name} value={d.name}>
                          {d.name}{d.code ? ` (${d.code})` : ''}
                        </option>
                      ))}
                    </select>
                  )}

                  {/* 3. Academic Year dropdown */}
                  {selectedDirFaculty && selectedDirFaculty.years.length > 0 && (
                    <select
                      value={dirYear}
                      onChange={e => {
                        const nextYear = e.target.value ? parseInt(e.target.value, 10) : '';
                        setDirYear(nextYear);
                        const nextDepts = getFacultyDepartments(selectedDirFaculty, nextYear);
                        if (dirDepartment && !nextDepts.some(d => d.name === dirDepartment)) {
                          setDirDepartment('');
                        }
                        setDirGroupName('');
                      }}
                      className="px-3 py-2.5 rounded-xl border border-borderSubtle bg-surface text-textMain text-sm outline-none focus:ring-2 focus:ring-primary"
                    >
                      <option value="">{isRtl ? 'كل الفرق' : 'All Years'}</option>
                      {selectedDirFaculty.years.map(y => (
                        <option key={y.id} value={y.yearNumber}>{y.name}</option>
                      ))}
                    </select>
                  )}
                </div>

                {/* Secondary strip: Group filter (when available) + Reset + Batch Enroll button */}
                <div className="flex flex-wrap items-center justify-between gap-2.5">
                  <div className="flex flex-wrap items-center gap-2">
                    {selectedDirFaculty && dirGroups.length > 0 && (
                      <select
                        value={dirGroupName}
                        onChange={e => setDirGroupName(e.target.value)}
                        className="px-3 py-2 rounded-xl border border-borderSubtle bg-surface text-textMain text-xs font-semibold outline-none focus:ring-2 focus:ring-primary"
                      >
                        <option value="">{isRtl ? 'كل الجروبات' : 'All Groups'}</option>
                        {dirGroups.map(g => (
                          <option key={g.id} value={g.name}>{g.name}</option>
                        ))}
                      </select>
                    )}
                    {(dirDepartment || dirYear || dirGroupName || dirSearch) && (
                      <button
                        type="button"
                        onClick={() => {
                          setDirDepartment('');
                          setDirYear('');
                          setDirGroupName('');
                          setDirSearch('');
                        }}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-bold text-textLight hover:text-danger hover:bg-danger/10 transition"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                        {isRtl ? 'إعادة ضبط' : 'Reset'}
                      </button>
                    )}
                  </div>

                  {selectedStudentIds.length > 0 && (
                    <button
                      type="button"
                      disabled={enrollingSelected}
                      onClick={() => handleEnrollExisting(selectedStudentIds)}
                      className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-primary text-white text-xs font-bold hover:opacity-90 disabled:opacity-60 shadow-sm transition"
                    >
                      <UserPlus className="w-4 h-4" />
                      {enrollingSelected
                        ? t.common.saving
                        : (isRtl
                            ? `إضافة المحددين للمادة (${selectedStudentIds.length})`
                            : `Enroll Selected (${selectedStudentIds.length})`)}
                    </button>
                  )}
                </div>

                {enrollFeedback && (
                  <div className="flex items-center gap-2 px-3.5 py-2.5 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-emerald-500 text-xs font-bold">
                    <CheckCircle2 className="w-4 h-4 shrink-0" />
                    {enrollFeedback}
                  </div>
                )}

                {/* Directory Student Picker Table */}
                <div className="border border-borderSubtle rounded-xl overflow-hidden">
                  <div className="max-h-72 overflow-y-auto">
                    <table className="w-full text-sm border-collapse">
                      <thead className="bg-surfaceMuted text-xs text-textLight uppercase sticky top-0 z-10 border-b border-borderSubtle">
                        <tr>
                          <th className="px-4 py-2.5 w-10 text-center">
                            <input
                              type="checkbox"
                              checked={allVisibleSelected}
                              disabled={availableStudents.length === 0}
                              onChange={e => {
                                if (e.target.checked) {
                                  setSelectedStudentIds(availableStudents.map(st => st.id));
                                } else {
                                  setSelectedStudentIds([]);
                                }
                              }}
                              className="rounded cursor-pointer"
                            />
                          </th>
                          <th className="px-4 py-2.5 text-start">{t.courseManage.studentId}</th>
                          <th className="px-4 py-2.5 text-start">{t.courseManage.fullName}</th>
                          <th className="px-4 py-2.5 text-start">{isRtl ? 'الكلية / التخصص' : 'Faculty / Dept'}</th>
                          <th className="px-4 py-2.5 text-end">{t.common.actions}</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-borderSubtle">
                        {loadingAvailable ? (
                          <tr>
                            <td colSpan={5} className="px-4 py-6 text-center text-xs text-textLight">
                              {t.common.loading}
                            </td>
                          </tr>
                        ) : availableStudents.length === 0 ? (
                          <tr>
                            <td colSpan={5} className="px-4 py-6 text-center text-xs text-textLight">
                              {isRtl
                                ? 'مفيش طلبة إضافيين متاحين بهذه الفلاتر (يا إما كلهم مسجلين في المادة بالفعل أو غيّر الفلتر).'
                                : 'No unenrolled students match these filters.'}
                            </td>
                          </tr>
                        ) : (
                          availableStudents.map(st => {
                            const isChecked = selectedStudentIds.includes(st.id);
                            return (
                              <tr
                                key={st.id}
                                className={`hover:bg-surfaceMuted/50 transition ${isChecked ? 'bg-primary/5' : ''}`}
                              >
                                <td className="px-4 py-2.5 text-center">
                                  <input
                                    type="checkbox"
                                    checked={isChecked}
                                    onChange={e => {
                                      setSelectedStudentIds(prev =>
                                        e.target.checked ? [...prev, st.id] : prev.filter(id => id !== st.id)
                                      );
                                    }}
                                    className="rounded cursor-pointer"
                                  />
                                </td>
                                <td className="px-4 py-2.5 font-mono text-xs font-bold text-primary">
                                  {st.studentId || 'N/A'}
                                </td>
                                <td className="px-4 py-2.5">
                                  <div className="font-semibold text-textMain text-sm">{st.fullName}</div>
                                  <div className="text-xs text-textLight">{st.email}</div>
                                </td>
                                <td className="px-4 py-2.5">
                                  <div className="flex flex-wrap gap-1">
                                    {st.facultyName && (
                                      <span className="px-2 py-0.5 rounded-full bg-primary/10 text-primary text-[10px] font-bold">
                                        {st.facultyName}
                                      </span>
                                    )}
                                    {st.department && (
                                      <span className="px-2 py-0.5 rounded-full bg-indigo-500/15 text-indigo-400 text-[10px] font-bold">
                                        {st.department}
                                      </span>
                                    )}
                                    {st.year ? (
                                      <span className="px-2 py-0.5 rounded-full bg-surfaceMuted text-textLight text-[10px] font-bold">
                                        {isRtl ? `فرقة ${st.year}` : `Y${st.year}`}
                                      </span>
                                    ) : null}
                                    {st.sectionGroup && (
                                      <span className="px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-500 text-[10px] font-bold">
                                        {st.sectionGroup}
                                      </span>
                                    )}
                                  </div>
                                </td>
                                <td className="px-4 py-2.5 text-end">
                                  <button
                                    type="button"
                                    disabled={enrollingSelected}
                                    onClick={() => handleEnrollExisting([st.id])}
                                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-primary/15 text-primary hover:bg-primary hover:text-white text-xs font-bold transition disabled:opacity-50"
                                  >
                                    <Plus className="w-3.5 h-3.5" />
                                    {t.common.add}
                                  </button>
                                </td>
                              </tr>
                            );
                          })
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>

                {/* Optional expandable fallback form for creating a brand-new unregistered student account */}
                {showNewAccountForm && (
                  <form
                    onSubmit={handleAddManualStudent}
                    className="pt-4 border-t border-borderSubtle space-y-3"
                  >
                    <p className="text-xs font-bold text-textLight">
                      {isRtl
                        ? 'إنشاء حساب جديد لطالب غير موجود في النظام وإضافته للمادة مباشرة:'
                        : 'Create a brand-new student account and enroll directly:'}
                    </p>
                    <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
                      <input
                        required
                        placeholder={t.courseManage.fullName}
                        value={manualName}
                        onChange={e => setManualName(e.target.value)}
                        className="px-3 py-2.5 rounded-xl border border-borderSubtle text-sm outline-none focus:ring-2 focus:ring-primary"
                      />
                      <input
                        required
                        placeholder={t.courseManage.studentId}
                        value={manualId}
                        onChange={e => setManualId(e.target.value)}
                        className="px-3 py-2.5 rounded-xl border border-borderSubtle text-sm outline-none focus:ring-2 focus:ring-primary"
                      />
                      <input
                        required
                        type="email"
                        placeholder={t.courseManage.email}
                        value={manualEmail}
                        onChange={e => setManualEmail(e.target.value)}
                        className="px-3 py-2.5 rounded-xl border border-borderSubtle text-sm outline-none focus:ring-2 focus:ring-primary"
                      />
                      <button
                        type="submit"
                        disabled={addingManual}
                        className="bg-primary text-white rounded-xl px-4 py-2.5 text-sm font-bold hover:opacity-90 transition disabled:opacity-60"
                      >
                        {addingManual ? t.common.saving : t.common.add}
                      </button>
                    </div>
                  </form>
                )}
              </div>
            );
          })()}

          {/* Enrolled Students Roster */}
          <div className="bg-surface rounded-2xl border border-borderSubtle shadow-sm overflow-hidden">
            <div className="p-4 border-b border-borderSubtle flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-surfaceMuted/50">
              <h3 className="font-bold text-textMain">
                {t.courseManage.enrolledStudents} ({students.length})
              </h3>
              <div className="flex flex-wrap items-center gap-2">
                {students.length > 0 && (
                  <button
                    type="button"
                    onClick={() => exportStudentsRosterCsv(course?.code || 'Course', students)}
                    className="flex items-center gap-1.5 px-3 py-2 rounded-xl border border-borderSubtle bg-surface text-xs font-semibold text-textMain hover:border-primary transition"
                  >
                    <Download className="w-3.5 h-3.5 text-primary" />
                    {t.courseManage.exportStudents}
                  </button>
                )}
                <input
                  type="text"
                  placeholder={t.common.search}
                  value={studentSearch}
                  onChange={e => setStudentSearch(e.target.value)}
                  className="px-3 py-2 rounded-xl border border-borderSubtle text-sm max-w-xs outline-none focus:ring-2 focus:ring-primary"
                />
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-sm border-collapse">
                <thead className="bg-surfaceMuted text-xs uppercase text-textLight border-b border-borderSubtle">
                  <tr>
                    <th className="px-6 py-3 text-start">{t.courseManage.studentId}</th>
                    <th className="px-6 py-3 text-start">{t.courseManage.fullName}</th>
                    <th className="px-6 py-3 text-start">{t.courseManage.email}</th>
                    <th className="px-6 py-3 text-end">{t.common.actions}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-borderSubtle">
                  {filteredStudents.length === 0 ? (
                    <tr>
                      <td colSpan={4} className="px-6 py-8 text-center text-textLight">
                        {t.courseManage.noStudents}
                      </td>
                    </tr>
                  ) : (
                    filteredStudents.map(s => (
                      <tr key={s.id} className="hover:bg-surfaceMuted/40 transition">
                        <td className="px-6 py-3.5 font-mono font-bold text-primary">
                          {s.studentId || 'N/A'}
                        </td>
                        <td className="px-6 py-3.5 font-semibold text-textMain">{s.fullName}</td>
                        <td className="px-6 py-3.5 text-textLight">{s.email}</td>
                        <td className="px-6 py-3.5 text-end">
                          {canManageStaff && (
                            <button
                              onClick={() => handleRemoveStudent(s.id)}
                              className="p-1.5 rounded-lg text-textLight hover:text-danger hover:bg-danger/10 transition"
                              title={t.common.delete}
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          )}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* TAB 3: SCHEDULES */}
      {activeTab === 'schedules' && (
        <div className="bg-surface rounded-2xl border border-borderSubtle p-6 shadow-sm space-y-6">
          <h2 className="text-lg font-bold text-textMain flex items-center gap-2">
            <Clock className="w-5 h-5 text-primary" />
            {t.dashboard.schedules}
          </h2>

          {canManageSchedules && (
            <form onSubmit={handleAddSlot} className="grid grid-cols-1 sm:grid-cols-5 gap-3">
              <select
                value={newSlot.dayOfWeek}
                onChange={e => setNewSlot({ ...newSlot, dayOfWeek: parseInt(e.target.value, 10) })}
                className="px-3 py-2.5 rounded-xl border border-borderSubtle text-sm"
              >
                {t.dashboard.days.map((dayName, idx) => (
                  <option key={idx} value={idx}>{dayName}</option>
                ))}
              </select>
              <input
                type="time"
                required
                value={newSlot.startTime}
                onChange={e => setNewSlot({ ...newSlot, startTime: e.target.value })}
                className="px-3 py-2.5 rounded-xl border border-borderSubtle text-sm"
              />
              <input
                type="time"
                required
                value={newSlot.endTime}
                onChange={e => setNewSlot({ ...newSlot, endTime: e.target.value })}
                className="px-3 py-2.5 rounded-xl border border-borderSubtle text-sm"
              />
              <input
                type="text"
                placeholder="Hall / Lab"
                value={newSlot.room}
                onChange={e => setNewSlot({ ...newSlot, room: e.target.value })}
                className="px-3 py-2.5 rounded-xl border border-borderSubtle text-sm"
              />
              <button
                type="submit"
                disabled={addingSlot}
                className="bg-primary text-white rounded-xl px-4 py-2.5 text-sm font-bold hover:opacity-90 transition"
              >
                {t.dashboard.addSlot}
              </button>
            </form>
          )}

          <div className="space-y-2">
            {(course?.schedules || []).length === 0 ? (
              <p className="text-sm text-textLight">{t.dashboard.noSchedules}</p>
            ) : (
              course!.schedules.map(s => (
                <div
                  key={s.id}
                  className="flex items-center justify-between p-4 rounded-xl bg-surfaceMuted border border-borderSubtle"
                >
                  <div className="flex items-center gap-4">
                    <span className="px-3 py-1 rounded-lg bg-primary/15 text-primary text-xs font-bold">
                      {t.dashboard.days[s.dayOfWeek] || s.dayOfWeek}
                    </span>
                    <span className="font-mono text-sm font-semibold text-textMain">
                      {String(s.startTime).substring(0, 5)} - {String(s.endTime).substring(0, 5)}
                    </span>
                    {s.room && <span className="text-sm text-textLight">{s.room}</span>}
                  </div>
                  {canManageSchedules && (
                    <button
                      onClick={() => handleRemoveSlot(s.id)}
                      className="p-1.5 text-textLight hover:text-danger hover:bg-danger/10 rounded-lg transition"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                </div>
              ))
            )}
          </div>

          {/* Assigned Teaching Assistants (TAs) */}
          <div className="pt-6 border-t border-borderSubtle space-y-4">
            <h4 className="font-bold text-textMain flex items-center gap-2">
              <Users className="w-4 h-4 text-primary" />
              {isRtl ? 'المعيدين وهيئة التدريس المعاونة في المادة' : 'Assigned Teaching Assistants & Co-Staff'}
            </h4>
            {canManageStaff ? (
              <form onSubmit={handleAssignStaff} className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <select
                  value={selectedTaId}
                  onChange={e => {
                    setSelectedTaId(e.target.value);
                    if (e.target.value) setStaffEmail('');
                  }}
                  className="px-3.5 py-2.5 rounded-xl border border-borderSubtle bg-surface text-textMain text-sm outline-none focus:ring-2 focus:ring-primary"
                >
                  <option value="">{isRtl ? 'اختار معيد من القائمة...' : 'Select Teaching Assistant...'}</option>
                  {availableTas
                    .filter(ta => !staffList.some(st => st.userId === ta.id))
                    .map(ta => (
                      <option key={ta.id} value={ta.id}>
                        {ta.title ? `${ta.title} ` : ''}{ta.fullName} ({ta.email})
                      </option>
                    ))}
                </select>
                <input
                  type="email"
                  value={staffEmail}
                  onChange={e => {
                    setStaffEmail(e.target.value);
                    if (e.target.value) setSelectedTaId('');
                  }}
                  placeholder={isRtl ? 'أو اكتب إيميل المعيد مباشرة' : 'Or enter TA email'}
                  className="px-3.5 py-2.5 rounded-xl border border-borderSubtle bg-surface text-textMain text-sm outline-none focus:ring-2 focus:ring-primary"
                />
                <button
                  type="submit"
                  disabled={addingStaff || (!selectedTaId && !staffEmail.trim())}
                  className="px-5 py-2.5 rounded-xl bg-primary text-white text-sm font-bold hover:opacity-90 disabled:opacity-50"
                >
                  {addingStaff ? t.common.saving : (isRtl ? 'تعيين للمادة' : 'Assign to Course')}
                </button>
              </form>
            ) : (
              <p className="text-xs text-textLight bg-surfaceMuted/60 border border-borderSubtle rounded-xl px-3.5 py-2.5">
                {isRtl
                  ? 'تعيين أو إزالة المعيدين متاح فقط لدكتور المادة المسؤول أو الأدمن.'
                  : 'Only the course owner doctor or Admin can assign or remove teaching assistants.'}
              </p>
            )}
            <div className="space-y-2">
              {staffList.length === 0 ? (
                <p className="text-xs text-textLight">
                  {isRtl ? 'مفيش معيدين معينين على المادة دي لسة.' : 'No teaching assistants assigned yet.'}
                </p>
              ) : (
                staffList.map(st => (
                  <div key={st.userId} className="flex items-center justify-between p-3.5 rounded-xl bg-surfaceMuted border border-borderSubtle">
                    <div>
                      <div className="text-sm font-bold text-textMain">{st.title ? `${st.title} ` : ''}{st.fullName}</div>
                      <div className="text-xs text-textLight">{st.email} • {st.role}</div>
                    </div>
                    {canManageStaff && (
                      <button
                        onClick={() => handleRemoveStaff(st.userId)}
                        className="p-1.5 text-textLight hover:text-danger hover:bg-danger/10 rounded-lg transition"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* Modal: Create Folder */}
      {showFolderModal && (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-xs flex items-center justify-center z-50 p-4">
          <div className="bg-surface border border-borderSubtle rounded-2xl shadow-xl w-full max-w-md overflow-hidden">
            <div className="p-5 border-b border-borderSubtle flex justify-between items-center bg-surfaceMuted/50">
              <h3 className="text-lg font-bold text-textMain">{t.courseManage.newFolder}</h3>
              <button onClick={() => setShowFolderModal(false)} className="text-textLight hover:text-textMain">
                ✕
              </button>
            </div>
            <form onSubmit={handleCreateFolder} className="p-5 space-y-4">
              <div>
                <label className="block text-xs font-bold text-textLight uppercase mb-1.5">
                  {t.courseManage.folderName}
                </label>
                <input
                  required
                  value={folderName}
                  onChange={e => setFolderName(e.target.value)}
                  className="w-full px-3 py-2.5 rounded-xl border border-borderSubtle text-sm outline-none focus:ring-2 focus:ring-primary"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-textLight uppercase mb-1.5">
                  {t.courseManage.folderType}
                </label>
                <select
                  value={folderType}
                  onChange={e => setFolderType(e.target.value)}
                  className="w-full px-3 py-2.5 rounded-xl border border-borderSubtle text-sm outline-none focus:ring-2 focus:ring-primary"
                >
                  {allowedFolderTypes.map(typeKey => (
                    <option key={typeKey} value={typeKey}>
                      {(t.courseManage.types as Record<string, string>)[typeKey] || typeKey}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-bold text-textLight uppercase mb-1.5">
                  {t.courseManage.folderDesc}
                </label>
                <textarea
                  rows={2}
                  value={folderDesc}
                  onChange={e => setFolderDesc(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-borderSubtle text-sm outline-none focus:ring-2 focus:ring-primary resize-none"
                />
              </div>
              <label className="flex items-center gap-2.5 text-sm text-textMain cursor-pointer">
                <input
                  type="checkbox"
                  checked={folderVisible}
                  onChange={e => setFolderVisible(e.target.checked)}
                  className="rounded"
                />
                {t.courseManage.visibleToStudents}
              </label>
              <div className="flex justify-end gap-3 pt-3 border-t border-borderSubtle">
                <button
                  type="button"
                  onClick={() => setShowFolderModal(false)}
                  className="px-4 py-2 rounded-xl text-sm text-textLight hover:bg-surfaceMuted"
                >
                  {t.common.cancel}
                </button>
                <button
                  type="submit"
                  disabled={savingFolder}
                  className="px-5 py-2 rounded-xl bg-primary text-white text-sm font-bold hover:opacity-90 disabled:opacity-60"
                >
                  {savingFolder ? t.common.saving : t.courseManage.createFolder}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Upload Material */}
      {uploadTargetFolder && (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-xs flex items-center justify-center z-50 p-4">
          <div className="bg-surface border border-borderSubtle rounded-2xl shadow-xl w-full max-w-md overflow-hidden">
            <div className="p-5 border-b border-borderSubtle flex justify-between items-center bg-surfaceMuted/50">
              <div>
                <h3 className="text-lg font-bold text-textMain">{t.courseManage.uploadMaterial}</h3>
                <p className="text-xs text-textLight">{uploadTargetFolder.name}</p>
              </div>
              <button onClick={() => setUploadTargetFolder(null)} className="text-textLight hover:text-textMain">
                ✕
              </button>
            </div>
            <form onSubmit={handleUploadMaterial} className="p-5 space-y-4">
              <div>
                <label className="block text-xs font-bold text-textLight uppercase mb-1.5">
                  {t.courseManage.materialTitle}
                </label>
                <input
                  value={matTitle}
                  onChange={e => setMatTitle(e.target.value)}
                  placeholder="e.g. Slides Chapter 1"
                  className="w-full px-3 py-2.5 rounded-xl border border-borderSubtle text-sm outline-none focus:ring-2 focus:ring-primary"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-textLight uppercase mb-1.5">
                  {t.courseManage.chooseFile}
                </label>
                <input
                  type="file"
                  onChange={e => setMatFile(e.target.files?.[0] || null)}
                  className="w-full text-sm border border-borderSubtle rounded-xl p-2 cursor-pointer"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-textLight uppercase mb-1.5">
                  {t.courseManage.externalLink}
                </label>
                <input
                  type="url"
                  value={matExternalUrl}
                  onChange={e => setMatExternalUrl(e.target.value)}
                  placeholder="https://youtube.com/... or https://drive.google.com/..."
                  className="w-full px-3 py-2.5 rounded-xl border border-borderSubtle text-sm outline-none focus:ring-2 focus:ring-primary"
                />
              </div>
              <label className="flex items-center gap-2.5 text-sm text-textMain cursor-pointer">
                <input
                  type="checkbox"
                  checked={matVisible}
                  onChange={e => setMatVisible(e.target.checked)}
                />
                {t.courseManage.visibleToStudents}
              </label>
              <div className="flex justify-end gap-3 pt-3 border-t border-borderSubtle">
                <button
                  type="button"
                  onClick={() => setUploadTargetFolder(null)}
                  className="px-4 py-2 rounded-xl text-sm text-textLight hover:bg-surfaceMuted"
                >
                  {t.common.cancel}
                </button>
                <button
                  type="submit"
                  disabled={uploadingMat}
                  className="px-5 py-2 rounded-xl bg-primary text-white text-sm font-bold hover:opacity-90 disabled:opacity-60"
                >
                  {uploadingMat ? t.common.saving : t.courseManage.uploadBtn}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
