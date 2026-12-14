import { useState, useEffect, useRef, useCallback } from 'react';
import { Search, UserPlus, Power, FileSpreadsheet, Download, CheckCircle2, AlertCircle, RotateCcw } from 'lucide-react';
import { apiClient } from '../api/client';
import axios from 'axios';
import { useTranslation } from '../i18n/translations';
import {
  parseUsersCsvFile,
  downloadUsersCsvTemplate,
  type ParsedUserCsvRow,
} from '../utils/excelUsers';
import {
  getFacultyDepartments,
  getFacultyGroups,
  type AcademicFacultyNode,
} from '../utils/academicFilters';

interface User {
  id: string;
  email: string;
  fullName: string;
  role: string;
  isActive: boolean;
  department?: string;
  year?: number;
  studentId?: string;
  facultyName?: string;
  sectionGroup?: string;
  title?: string;
}

interface UserImportResult {
  totalRows: number;
  createdCount: number;
  updatedCount: number;
  enrolledCount: number;
  failedCount: number;
  temporaryCredentials: Array<{ email: string; password: string }>;
  errors: Array<{ rowNumber: number; message: string }>;
}

export default function AdminUsers() {
  const { t, isRtl } = useTranslation();
  const [users, setUsers] = useState<User[]>([]);
  const [totalUsers, setTotalUsers] = useState(0);
  const [courses, setCourses] = useState<Array<{ id: string; code: string; name: string }>>([]);
  const [academicTree, setAcademicTree] = useState<AcademicFacultyNode[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState('');
  const [facultyFilterId, setFacultyFilterId] = useState('');
  const [departmentFilter, setDepartmentFilter] = useState('');
  const [yearFilter, setYearFilter] = useState<number | ''>('');
  const [groupFilterId, setGroupFilterId] = useState('');

  // Single User Modal
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [formData, setFormData] = useState({
    email: '',
    password: '',
    fullName: '',
    role: 'Student',
    studentId: '',
    facultyId: '',
    facultyName: '',
    academicYearId: '',
    year: '',
    academicDepartmentId: '',
    department: '',
    studentGroupId: '',
    sectionGroup: '',
    title: ''
  });

  // Excel Bulk Import Modal
  const [isImportOpen, setIsImportOpen] = useState(false);
  const excelInputRef = useRef<HTMLInputElement>(null);
  const [parsedUsers, setParsedUsers] = useState<ParsedUserCsvRow[]>([]);
  const [selectedCourseId, setSelectedCourseId] = useState('');
  const [importing, setImporting] = useState(false);
  const [importResult, setImportResult] = useState<UserImportResult | null>(null);

  useEffect(() => {
    apiClient.get('/courses?limit=100')
      .then(({ data }) => setCourses(data.data?.items || []))
      .catch(() => {});
    apiClient.get('/academic/tree')
      .then(({ data }) => setAcademicTree(data.data || []))
      .catch(() => {});
  }, []);

  const fetchUsers = useCallback(async () => {
    try {
      setLoading(true);
      const params = new URLSearchParams();
      if (search.trim()) params.append('search', search.trim());
      if (roleFilter) params.append('role', roleFilter);
      if (facultyFilterId) params.append('facultyId', facultyFilterId);
      if (departmentFilter) params.append('department', departmentFilter);
      if (yearFilter) params.append('year', String(yearFilter));
      if (groupFilterId) params.append('groupId', groupFilterId);
      params.append('limit', '250');

      const { data } = await apiClient.get(`/admin/users?${params.toString()}`);
      setUsers(data.data?.items || []);
      setTotalUsers(data.data?.total ?? (data.data?.items?.length || 0));
    } catch (err) {
      console.error('Failed to fetch users', err);
    } finally {
      setLoading(false);
    }
  }, [roleFilter, search, facultyFilterId, departmentFilter, yearFilter, groupFilterId]);

  const selectedFilterFaculty = academicTree.find(f => f.id === facultyFilterId);
  const filterDepartments = getFacultyDepartments(selectedFilterFaculty, yearFilter);
  const filterGroups = getFacultyGroups(selectedFilterFaculty, yearFilter, departmentFilter);
  const hasActiveAcademicFilters = Boolean(facultyFilterId || departmentFilter || yearFilter || groupFilterId);

  useEffect(() => {
    fetchUsers();
  }, [fetchUsers]);

  const toggleStatus = async (id: string, currentStatus: boolean) => {
    try {
      await apiClient.patch(`/users/${id}/status`, { isActive: !currentStatus });
      fetchUsers();
    } catch (err) {
      console.error('Failed to update status', err);
    }
  };

  const handleAddUser = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      setIsSubmitting(true);
      const payload: Record<string, string | number> = {
        email: formData.email,
        password: formData.password,
        fullName: formData.fullName,
        role: formData.role
      };

      if (formData.role === 'Student') {
        payload.studentId = formData.studentId;
        payload.department = formData.department || 'General';
        payload.year = parseInt(formData.year, 10) || 1;
        if (formData.facultyId) payload.facultyId = formData.facultyId;
        if (formData.facultyName) payload.facultyName = formData.facultyName;
        if (formData.academicYearId) payload.academicYearId = formData.academicYearId;
        if (formData.academicDepartmentId) payload.academicDepartmentId = formData.academicDepartmentId;
        if (formData.studentGroupId) payload.studentGroupId = formData.studentGroupId;
        if (formData.sectionGroup) payload.sectionGroup = formData.sectionGroup;
      } else if (formData.role === 'Doctor' || formData.role === 'TeachingAssistant') {
        payload.department = formData.department;
        payload.title = formData.title || (formData.role === 'TeachingAssistant' ? 'Eng.' : 'Dr.');
      }

      await apiClient.post('/admin/users', payload);
      setIsModalOpen(false);
      fetchUsers();
      setFormData({
        email: '', password: '', fullName: '', role: 'Student', studentId: '',
        facultyId: '', facultyName: '', academicYearId: '', year: '',
        academicDepartmentId: '', department: '', studentGroupId: '', sectionGroup: '', title: ''
      });
    } catch (err: unknown) {
      alert((axios.isAxiosError(err) ? err.response?.data?.error?.message : undefined) || 'Failed to create user');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleExcelSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setImportResult(null);
    try {
      const rows = await parseUsersCsvFile(file);
      setParsedUsers(rows);
    } catch {
      alert(isRtl ? 'مقدرناش نقرا الملف. استخدم CSV صحيح.' : 'Could not parse file. Use a valid CSV.');
    }
  };

  const handleConfirmUsersImport = async () => {
    if (parsedUsers.length === 0) return;
    try {
      setImporting(true);
      const { data } = await apiClient.post('/admin/users/import', {
        users: parsedUsers,
        courseId: selectedCourseId || null,
      });
      setImportResult(data.data);
      setParsedUsers([]);
      if (excelInputRef.current) excelInputRef.current.value = '';
      await fetchUsers();
    } catch (err: unknown) {
      alert((axios.isAxiosError(err) ? err.response?.data?.error?.message : undefined) || 'Import failed');
    } finally {
      setImporting(false);
    }
  };

  return (
    <div className="p-6 lg:p-8 max-w-7xl mx-auto space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-extrabold text-textMain mb-1">{t.users.title}</h1>
          <p className="text-textLight text-sm">{t.users.subtitle}</p>
        </div>
        <div className="flex flex-wrap gap-2.5">
          <button
            onClick={() => { setImportResult(null); setIsImportOpen(true); }}
            className="flex items-center gap-2 bg-emerald-600 text-white px-4 py-2.5 rounded-xl hover:bg-emerald-500 transition font-bold text-sm shadow-sm"
          >
            <FileSpreadsheet className="w-4 h-4" />
            {t.users.importExcel}
          </button>
          <button
            onClick={() => setIsModalOpen(true)}
            className="flex items-center gap-2 bg-primary text-white px-4 py-2.5 rounded-xl hover:opacity-90 transition font-bold text-sm shadow-sm"
          >
            <UserPlus className="w-4 h-4" />
            {t.users.addUser}
          </button>
        </div>
      </div>

      <div className="bg-surface rounded-2xl border border-borderSubtle shadow-sm overflow-hidden">
        {/* Filters (Search + Role + Cascading Faculty -> Specialization/Department -> Year -> Group) */}
        <div className="p-4 border-b border-borderSubtle space-y-3 bg-surfaceMuted/50">
          <div className="flex flex-col lg:flex-row gap-3">
            <div className="relative flex-1">
              <Search className={`absolute ${isRtl ? 'right-3' : 'left-3'} top-1/2 -translate-y-1/2 w-4 h-4 text-textLight`} />
              <input
                type="text"
                placeholder={isRtl ? 'ابحث بالاسم، الإيميل، أو الـ ID الجامعي...' : 'Search by name, email, or Student ID...'}
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className={`w-full ${isRtl ? 'pr-10 pl-4' : 'pl-10 pr-4'} py-2.5 border border-borderSubtle bg-surface text-textMain rounded-xl text-sm focus:ring-2 focus:ring-primary outline-none`}
              />
            </div>

            <select
              value={roleFilter}
              onChange={(e) => setRoleFilter(e.target.value)}
              className="border border-borderSubtle bg-surface text-textMain rounded-xl px-4 py-2.5 text-sm focus:ring-2 focus:ring-primary outline-none"
            >
              <option value="">{t.users.allRoles}</option>
              <option value="Student">{t.users.students}</option>
              <option value="Doctor">{t.users.doctors}</option>
              <option value="TeachingAssistant">{isRtl ? 'المعيدين (TA)' : 'Teaching Assistants'}</option>
              <option value="Admin">{t.users.admins}</option>
            </select>
          </div>

          {academicTree.length > 0 && (
            <div className="flex flex-wrap items-center gap-2.5">
              {/* 1. Faculty Dropdown */}
              <select
                value={facultyFilterId}
                onChange={(e) => {
                  setFacultyFilterId(e.target.value);
                  setDepartmentFilter('');
                  setYearFilter('');
                  setGroupFilterId('');
                }}
                className="border border-borderSubtle bg-surface text-textMain rounded-xl px-3.5 py-2 text-sm font-medium focus:ring-2 focus:ring-primary outline-none min-w-[200px]"
              >
                <option value="">{isRtl ? 'كل الكليات' : 'All Faculties'}</option>
                {academicTree.map(f => (
                  <option key={f.id} value={f.id}>{f.name}</option>
                ))}
              </select>

              {/* 2. Specialization / Department Dropdown (shown right next to Faculty ONLY if the faculty has departments) */}
              {selectedFilterFaculty && filterDepartments.length > 0 && (
                <select
                  value={departmentFilter}
                  onChange={(e) => {
                    setDepartmentFilter(e.target.value);
                    setGroupFilterId('');
                  }}
                  className="border border-borderSubtle bg-surface text-textMain rounded-xl px-3.5 py-2 text-sm font-medium focus:ring-2 focus:ring-primary outline-none min-w-[180px]"
                >
                  <option value="">{isRtl ? 'كل التخصصات / الأقسام' : 'All Specializations'}</option>
                  {filterDepartments.map(d => (
                    <option key={d.name} value={d.name}>
                      {d.name}{d.code ? ` (${d.code})` : ''}
                    </option>
                  ))}
                </select>
              )}

              {/* 3. Academic Year Dropdown (shown when faculty has years) */}
              {selectedFilterFaculty && selectedFilterFaculty.years.length > 0 && (
                <select
                  value={yearFilter}
                  onChange={(e) => {
                    const nextYear = e.target.value ? parseInt(e.target.value, 10) : '';
                    setYearFilter(nextYear);
                    const nextDepts = getFacultyDepartments(selectedFilterFaculty, nextYear);
                    if (departmentFilter && !nextDepts.some(d => d.name === departmentFilter)) {
                      setDepartmentFilter('');
                    }
                    setGroupFilterId('');
                  }}
                  className="border border-borderSubtle bg-surface text-textMain rounded-xl px-3.5 py-2 text-sm font-medium focus:ring-2 focus:ring-primary outline-none"
                >
                  <option value="">{isRtl ? 'كل الفرق' : 'All Years'}</option>
                  {selectedFilterFaculty.years.map(y => (
                    <option key={y.id} value={y.yearNumber}>{y.name}</option>
                  ))}
                </select>
              )}

              {/* 4. Group / Section Dropdown (shown when matching departments have groups) */}
              {selectedFilterFaculty && filterGroups.length > 0 && (
                <select
                  value={groupFilterId}
                  onChange={(e) => setGroupFilterId(e.target.value)}
                  className="border border-borderSubtle bg-surface text-textMain rounded-xl px-3.5 py-2 text-sm font-medium focus:ring-2 focus:ring-primary outline-none"
                >
                  <option value="">{isRtl ? 'كل الجروبات' : 'All Groups'}</option>
                  {filterGroups.map(g => (
                    <option key={g.id} value={g.id}>{g.name}</option>
                  ))}
                </select>
              )}

              {hasActiveAcademicFilters && (
                <button
                  type="button"
                  onClick={() => {
                    setFacultyFilterId('');
                    setDepartmentFilter('');
                    setYearFilter('');
                    setGroupFilterId('');
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold text-textLight hover:text-danger hover:bg-danger/10 transition"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  {isRtl ? 'مسح الفلاتر' : 'Reset'}
                </button>
              )}

              <span className="ms-auto text-xs font-semibold text-textLight">
                {isRtl ? `النتائج: ${totalUsers}` : `Showing ${users.length} of ${totalUsers}`}
              </span>
            </div>
          )}
        </div>

        {/* Table */}
        <div className="overflow-x-auto">
          <table className="w-full border-collapse">
            <thead>
              <tr className="bg-surfaceMuted text-xs font-bold text-textLight uppercase tracking-wider border-b border-borderSubtle">
                <th className="px-6 py-4 text-start">{t.users.userCol}</th>
                <th className="px-6 py-4 text-start">{t.users.roleCol}</th>
                <th className="px-6 py-4 text-start">{t.users.detailsCol}</th>
                <th className="px-6 py-4 text-start">{t.common.status}</th>
                <th className="px-6 py-4 text-end">{t.common.actions}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-borderSubtle">
              {loading ? (
                <tr>
                  <td colSpan={5} className="px-6 py-8 text-center text-textLight text-sm">{t.common.loading}</td>
                </tr>
              ) : users.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-6 py-8 text-center text-textLight text-sm">No users found.</td>
                </tr>
              ) : (
                users.map(user => (
                  <tr key={user.id} className="hover:bg-surfaceMuted/40 transition-colors">
                    <td className="px-6 py-4">
                      <div className="flex items-center gap-3">
                        <div className="w-10 h-10 rounded-full bg-primary/15 flex items-center justify-center text-primary font-extrabold">
                          {user.fullName.charAt(0)}
                        </div>
                        <div>
                          <div className="font-semibold text-textMain">{user.fullName}</div>
                          <div className="text-xs text-textLight">{user.email}</div>
                        </div>
                      </div>
                    </td>
                    <td className="px-6 py-4">
                      <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-bold
                        ${user.role === 'Admin' ? 'bg-red-100 text-red-800' :
                          user.role === 'Doctor' ? 'bg-emerald-100 text-emerald-800' :
                          user.role === 'TeachingAssistant' ? 'bg-violet-100 text-violet-800' :
                          'bg-blue-100 text-blue-800'}`}>
                        {user.role}
                      </span>
                    </td>
                    <td className="px-6 py-4">
                      <div className="text-sm text-textMain font-medium">{user.department || '-'}</div>
                      <div className="text-xs font-mono text-primary">
                        {user.role === 'Student' ? `ID: ${user.studentId || 'N/A'}` : user.title}
                      </div>
                      {user.role === 'Student' && (user.facultyName || user.year || user.sectionGroup) && (
                        <div className="flex flex-wrap gap-1 mt-1">
                          {user.facultyName && (
                            <span className="px-1.5 py-0.5 rounded bg-primary/10 text-primary text-[10px] font-bold">
                              {user.facultyName}
                            </span>
                          )}
                          {user.year ? (
                            <span className="px-1.5 py-0.5 rounded bg-surfaceMuted text-textLight text-[10px] font-bold">
                              {isRtl ? `فرقة ${user.year}` : `Y${user.year}`}
                            </span>
                          ) : null}
                          {user.sectionGroup && (
                            <span className="px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-500 text-[10px] font-bold">
                              {user.sectionGroup}
                            </span>
                          )}
                        </div>
                      )}
                    </td>
                    <td className="px-6 py-4">
                      <span className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-bold
                        ${user.isActive ? 'bg-emerald-100 text-emerald-800' : 'bg-gray-100 text-gray-800'}`}>
                        <span className={`w-1.5 h-1.5 rounded-full ${user.isActive ? 'bg-emerald-500' : 'bg-gray-500'}`} />
                        {user.isActive ? t.common.active : t.common.inactive}
                      </span>
                    </td>
                    <td className="px-6 py-4 text-end">
                      <button
                        onClick={() => toggleStatus(user.id, user.isActive)}
                        className={`p-2 rounded-xl transition-colors ${user.isActive ? 'text-amber-500 hover:bg-amber-500/10' : 'text-emerald-500 hover:bg-emerald-500/10'}`}
                      >
                        <Power className="w-5 h-5" />
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Bulk Excel Import Modal */}
      {isImportOpen && (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-xs flex items-center justify-center z-50 p-4">
          <div className="bg-surface border border-borderSubtle rounded-2xl shadow-xl w-full max-w-2xl max-h-[90vh] overflow-y-auto">
            <div className="p-5 border-b border-borderSubtle flex justify-between items-center bg-surfaceMuted/50">
              <div>
                <h2 className="text-lg font-bold text-textMain flex items-center gap-2">
                  <FileSpreadsheet className="w-5 h-5 text-emerald-500" />
                  {t.users.importUsersTitle}
                </h2>
                <p className="text-xs text-textLight mt-0.5">{t.users.importUsersSub}</p>
              </div>
              <button onClick={() => setIsImportOpen(false)} className="text-textLight hover:text-textMain">✕</button>
            </div>

            <div className="p-6 space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <button
                  type="button"
                  onClick={() => downloadUsersCsvTemplate('Mindtag_Users', true)}
                  className="flex items-center gap-2 px-4 py-2 rounded-xl border border-borderSubtle bg-surfaceMuted text-sm font-semibold text-textMain hover:border-primary transition"
                >
                  <Download className="w-4 h-4 text-primary" />
                  {t.courseManage.downloadTemplate}
                </button>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-bold text-textLight uppercase mb-1.5">{t.courseManage.pickExcel}</label>
                  <input
                    ref={excelInputRef}
                    type="file"
                    accept=".csv,text/csv"
                    onChange={handleExcelSelect}
                    className="block w-full text-sm border border-borderSubtle rounded-xl p-2 cursor-pointer"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-textLight uppercase mb-1.5">{t.users.enrollInCourseOpt}</label>
                <select
                  value={selectedCourseId}
                  onChange={e => setSelectedCourseId(e.target.value)}
                  className="w-full px-3 py-2.5 rounded-xl border border-borderSubtle text-sm outline-none focus:ring-2 focus:ring-primary"
                >
                  <option value="">{t.users.noCourseEnroll}</option>
                  {courses.map(c => (
                    <option key={c.id} value={c.id}>{c.code} — {c.name}</option>
                  ))}
                </select>
              </div>

              {parsedUsers.length > 0 && (
                <div className="space-y-3 border-t border-borderSubtle pt-4">
                  <div className="flex justify-between items-center">
                    <span className="text-sm font-bold text-textMain">{t.courseManage.previewRows} ({parsedUsers.length})</span>
                    <button
                      type="button"
                      onClick={handleConfirmUsersImport}
                      disabled={importing}
                      className="flex items-center gap-2 px-5 py-2 rounded-xl bg-emerald-600 text-white text-sm font-bold hover:bg-emerald-500 disabled:opacity-60"
                    >
                      <CheckCircle2 className="w-4 h-4" />
                      {importing ? t.courseManage.importing : t.users.confirmUsersImport}
                    </button>
                  </div>
                  <div className="max-h-56 overflow-y-auto border border-borderSubtle rounded-xl">
                    <table className="w-full text-xs border-collapse">
                      <thead className="bg-surfaceMuted text-textLight uppercase sticky top-0">
                        <tr>
                          <th className="px-3 py-2 text-start">#</th>
                          <th className="px-3 py-2 text-start">{t.courseManage.fullName}</th>
                          <th className="px-3 py-2 text-start">{t.courseManage.studentId}</th>
                          <th className="px-3 py-2 text-start">{t.courseManage.email}</th>
                          <th className="px-3 py-2 text-start">{t.users.roleCol}</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-borderSubtle">
                        {parsedUsers.map((u, i) => (
                          <tr key={i}>
                            <td className="px-3 py-2 text-textLight">{i + 1}</td>
                            <td className="px-3 py-2 font-semibold text-textMain">{u.fullName}</td>
                            <td className="px-3 py-2 font-mono text-primary">{u.studentId || '-'}</td>
                            <td className="px-3 py-2 text-textLight">{u.email}</td>
                            <td className="px-3 py-2 text-textMain">{u.role}</td>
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
                    <span>Updated: <strong>{importResult.updatedCount}</strong></span>
                    <span>Enrolled: <strong>{importResult.enrolledCount}</strong></span>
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
                    <div className="text-xs text-danger space-y-1">
                      {importResult.errors.map((er, idx) => (
                        <div key={idx} className="flex items-center gap-1">
                          <AlertCircle className="w-3.5 h-3.5" />
                          Row {er.rowNumber}: {er.message}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Add Single User Modal */}
      {isModalOpen && (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-xs flex items-center justify-center z-50 p-4">
          <div className="bg-surface border border-borderSubtle rounded-2xl shadow-xl w-full max-w-md max-h-[90vh] overflow-y-auto">
            <div className="p-5 border-b border-borderSubtle flex justify-between items-center bg-surfaceMuted/50">
              <h2 className="text-lg font-bold text-textMain">{t.users.addUser}</h2>
              <button onClick={() => setIsModalOpen(false)} className="text-textLight hover:text-textMain">✕</button>
            </div>
            <form onSubmit={handleAddUser} className="p-6 space-y-4">
              <div>
                <label className="block text-xs font-bold text-textLight uppercase mb-1">{t.courseManage.fullName}</label>
                <input required type="text" value={formData.fullName} onChange={e => setFormData({ ...formData, fullName: e.target.value })} className="w-full px-3 py-2.5 border rounded-xl text-sm outline-none focus:ring-2 focus:ring-primary" />
              </div>
              <div>
                <label className="block text-xs font-bold text-textLight uppercase mb-1">{t.courseManage.email}</label>
                <input required type="email" value={formData.email} onChange={e => setFormData({ ...formData, email: e.target.value })} className="w-full px-3 py-2.5 border rounded-xl text-sm outline-none focus:ring-2 focus:ring-primary" />
              </div>
              <div>
                <label className="block text-xs font-bold text-textLight uppercase mb-1">{t.login.password}</label>
                <input required minLength={8} type="password" value={formData.password} onChange={e => setFormData({ ...formData, password: e.target.value })} className="w-full px-3 py-2.5 border rounded-xl text-sm outline-none focus:ring-2 focus:ring-primary" />
              </div>
              <div>
                <label className="block text-xs font-bold text-textLight uppercase mb-1">{t.users.roleCol}</label>
                <select value={formData.role} onChange={e => setFormData({ ...formData, role: e.target.value })} className="w-full px-3 py-2.5 border rounded-xl text-sm outline-none focus:ring-2 focus:ring-primary">
                  <option value="Student">Student</option>
                  <option value="Doctor">Doctor</option>
                  <option value="TeachingAssistant">Teaching Assistant (معيد)</option>
                  <option value="Admin">Admin</option>
                </select>
              </div>

              {formData.role === 'Student' && (() => {
                const selFaculty = academicTree.find(f => f.id === formData.facultyId);
                const selYear = selFaculty?.years.find(y => y.id === formData.academicYearId);
                const selDept = selYear?.departments.find(d => d.id === formData.academicDepartmentId);
                const hasHierarchy = academicTree.length > 0;
                return (
                  <>
                    <div>
                      <label className="block text-xs font-bold text-textLight uppercase mb-1">{t.courseManage.studentId}</label>
                      <input required type="text" value={formData.studentId} onChange={e => setFormData({ ...formData, studentId: e.target.value })} className="w-full px-3 py-2.5 border rounded-xl text-sm outline-none focus:ring-2 focus:ring-primary" />
                    </div>
                    {hasHierarchy ? (
                      <div className="space-y-3">
                        <div>
                          <label className="block text-xs font-bold text-textLight uppercase mb-1">{isRtl ? 'الكلية' : 'Faculty'}</label>
                          <select
                            required
                            value={formData.facultyId}
                            onChange={e => {
                              const fac = academicTree.find(f => f.id === e.target.value);
                              const firstYear = fac?.years[0];
                              const firstDept = firstYear?.departments[0];
                              const firstGrp = firstDept?.groups[0];
                              setFormData({
                                ...formData,
                                facultyId: fac?.id || '',
                                facultyName: fac?.name || '',
                                academicYearId: firstYear?.id || '',
                                year: firstYear ? String(firstYear.yearNumber) : '1',
                                academicDepartmentId: firstDept?.id || '',
                                department: firstDept?.name || '',
                                studentGroupId: firstGrp?.id || '',
                                sectionGroup: firstGrp?.name || '',
                              });
                            }}
                            className="w-full px-3 py-2.5 border rounded-xl text-sm outline-none focus:ring-2 focus:ring-primary"
                          >
                            <option value="">{isRtl ? 'اختر الكلية...' : 'Select Faculty...'}</option>
                            {academicTree.map(f => (
                              <option key={f.id} value={f.id}>{f.name}</option>
                            ))}
                          </select>
                        </div>
                        <div className="grid grid-cols-2 gap-3">
                          <div>
                            <label className="block text-xs font-bold text-textLight uppercase mb-1">{isRtl ? 'الفرقة' : 'Academic Year'}</label>
                            <select
                              required
                              disabled={!selFaculty}
                              value={formData.academicYearId}
                              onChange={e => {
                                const yr = selFaculty?.years.find(y => y.id === e.target.value);
                                const firstDept = yr?.departments[0];
                                const firstGrp = firstDept?.groups[0];
                                setFormData({
                                  ...formData,
                                  academicYearId: yr?.id || '',
                                  year: yr ? String(yr.yearNumber) : '1',
                                  academicDepartmentId: firstDept?.id || '',
                                  department: firstDept?.name || '',
                                  studentGroupId: firstGrp?.id || '',
                                  sectionGroup: firstGrp?.name || '',
                                });
                              }}
                              className="w-full px-3 py-2.5 border rounded-xl text-sm outline-none focus:ring-2 focus:ring-primary disabled:opacity-60"
                            >
                              <option value="">{isRtl ? 'اختر الفرقة...' : 'Select Year...'}</option>
                              {(selFaculty?.years || []).map(y => (
                                <option key={y.id} value={y.id}>{y.name}</option>
                              ))}
                            </select>
                          </div>
                          <div>
                            <label className="block text-xs font-bold text-textLight uppercase mb-1">{isRtl ? 'التخصص / القسم' : 'Specialization / Dept'}</label>
                            {selYear && selYear.departments.length > 0 ? (
                              <select
                                required
                                value={formData.academicDepartmentId}
                                onChange={e => {
                                  const d = selYear.departments.find(dp => dp.id === e.target.value);
                                  const firstGrp = d?.groups[0];
                                  setFormData({
                                    ...formData,
                                    academicDepartmentId: d?.id || '',
                                    department: d?.name || '',
                                    studentGroupId: firstGrp?.id || '',
                                    sectionGroup: firstGrp?.name || '',
                                  });
                                }}
                                className="w-full px-3 py-2.5 border rounded-xl text-sm outline-none focus:ring-2 focus:ring-primary"
                              >
                                <option value="">{isRtl ? 'اختر التخصص...' : 'Select Dept...'}</option>
                                {selYear.departments.map(d => (
                                  <option key={d.id} value={d.id}>{d.name}</option>
                                ))}
                              </select>
                            ) : (
                              <div className="px-3 py-2.5 rounded-xl border border-borderSubtle bg-surfaceMuted text-xs text-textLight">
                                {isRtl ? 'بدون تخصص فرعي (عام)' : 'General (No sub-specializations)'}
                              </div>
                            )}
                          </div>
                        </div>
                        {selDept && selDept.groups.length > 0 && (
                          <div>
                            <label className="block text-xs font-bold text-textLight uppercase mb-1">{isRtl ? 'المجموعة / السكشن' : 'Group / Section'}</label>
                            <select
                              value={formData.studentGroupId}
                              onChange={e => {
                                const g = selDept.groups.find(gr => gr.id === e.target.value);
                                setFormData({ ...formData, studentGroupId: g?.id || '', sectionGroup: g?.name || '' });
                              }}
                              className="w-full px-3 py-2.5 border rounded-xl text-sm outline-none focus:ring-2 focus:ring-primary"
                            >
                              <option value="">{isRtl ? 'بدون مجموعة محددة' : 'No specific group'}</option>
                              {selDept.groups.map(g => (
                                <option key={g.id} value={g.id}>{g.name}</option>
                              ))}
                            </select>
                          </div>
                        )}
                      </div>
                    ) : (
                      <div className="flex gap-3">
                        <div className="flex-1">
                          <label className="block text-xs font-bold text-textLight uppercase mb-1">{t.settings.department}</label>
                          <input required type="text" value={formData.department} onChange={e => setFormData({ ...formData, department: e.target.value })} className="w-full px-3 py-2.5 border rounded-xl text-sm outline-none focus:ring-2 focus:ring-primary" />
                        </div>
                        <div className="w-24">
                          <label className="block text-xs font-bold text-textLight uppercase mb-1">Year</label>
                          <input required type="number" min="1" max="7" value={formData.year} onChange={e => setFormData({ ...formData, year: e.target.value })} className="w-full px-3 py-2.5 border rounded-xl text-sm outline-none focus:ring-2 focus:ring-primary" />
                        </div>
                      </div>
                    )}
                  </>
                );
              })()}

              {(formData.role === 'Doctor' || formData.role === 'TeachingAssistant') && (() => {
                const staffFaculty = academicTree.find(f => f.id === formData.facultyId);
                const staffDepts = getFacultyDepartments(staffFaculty);
                return (
                  <div className="space-y-3">
                    <div className="flex gap-3">
                      <div className="w-28">
                        <label className="block text-xs font-bold text-textLight uppercase mb-1">{isRtl ? 'اللقب' : 'Title'}</label>
                        <input
                          required
                          type="text"
                          placeholder={formData.role === 'TeachingAssistant' ? 'Eng.' : 'Dr.'}
                          value={formData.title}
                          onChange={e => setFormData({ ...formData, title: e.target.value })}
                          className="w-full px-3 py-2.5 border rounded-xl text-sm outline-none focus:ring-2 focus:ring-primary"
                        />
                      </div>
                      {academicTree.length > 0 ? (
                        <div className="flex-1">
                          <label className="block text-xs font-bold text-textLight uppercase mb-1">{isRtl ? 'الكلية' : 'Faculty'}</label>
                          <select
                            required
                            value={formData.facultyId}
                            onChange={e => {
                              const fac = academicTree.find(f => f.id === e.target.value);
                              const facDepts = getFacultyDepartments(fac);
                              setFormData({
                                ...formData,
                                facultyId: fac?.id || '',
                                facultyName: fac?.name || '',
                                department: facDepts[0]?.name || fac?.name || '',
                              });
                            }}
                            className="w-full px-3 py-2.5 border rounded-xl text-sm outline-none focus:ring-2 focus:ring-primary"
                          >
                            <option value="">{isRtl ? 'اختر الكلية...' : 'Select Faculty...'}</option>
                            {academicTree.map(f => (
                              <option key={f.id} value={f.id}>{f.name}</option>
                            ))}
                          </select>
                        </div>
                      ) : (
                        <div className="flex-1">
                          <label className="block text-xs font-bold text-textLight uppercase mb-1">{t.settings.department}</label>
                          <input required type="text" value={formData.department} onChange={e => setFormData({ ...formData, department: e.target.value })} className="w-full px-3 py-2.5 border rounded-xl text-sm outline-none focus:ring-2 focus:ring-primary" />
                        </div>
                      )}
                    </div>
                    {staffFaculty && staffDepts.length > 0 && (
                      <div>
                        <label className="block text-xs font-bold text-textLight uppercase mb-1">{isRtl ? 'التخصص / القسم' : 'Specialization / Dept'}</label>
                        <select
                          required
                          value={formData.department}
                          onChange={e => setFormData({ ...formData, department: e.target.value })}
                          className="w-full px-3 py-2.5 border rounded-xl text-sm outline-none focus:ring-2 focus:ring-primary"
                        >
                          {staffDepts.map(d => (
                            <option key={d.name} value={d.name}>
                              {d.name}{d.code ? ` (${d.code})` : ''}
                            </option>
                          ))}
                        </select>
                      </div>
                    )}
                  </div>
                );
              })()}

              <div className="pt-4 flex gap-3 justify-end border-t border-borderSubtle">
                <button type="button" onClick={() => setIsModalOpen(false)} className="px-4 py-2 text-textLight hover:bg-surfaceMuted rounded-xl text-sm font-medium">{t.common.cancel}</button>
                <button type="submit" disabled={isSubmitting} className="px-5 py-2 bg-primary text-white rounded-xl text-sm font-bold disabled:opacity-70">
                  {isSubmitting ? t.common.saving : t.users.createUser}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
