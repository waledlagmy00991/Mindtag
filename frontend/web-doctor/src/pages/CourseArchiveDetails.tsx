import { useCallback, useEffect, useState } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import axios from 'axios';
import { apiClient } from '../api/client';
import { Download, Search, CheckCircle2, XCircle, ArrowLeft, FileSpreadsheet, Layers } from 'lucide-react';
import useAuthStore from '../store/authStore';
import { saveAs } from 'file-saver';
import { useTranslation } from '../i18n/translations';

interface ArchiveStudent {
  id: string;
  academicId: string;
  fullName: string;
}

interface ArchiveSession {
  id: string;
  startedAt: string;
  endedAt: string | null;
  sessionType?: 'Lecture' | 'Section' | string;
  hostName?: string;
  hostUserId?: string;
}

interface ArchiveRecord {
  studentId: string;
  sessionId: string;
  status: string; // 'Present', 'Absent', 'Late'
}

interface CourseArchive {
  courseId: string;
  courseCode: string;
  courseName: string;
  creditHours: number;
  doctorName: string;
  students: ArchiveStudent[];
  sessions: ArchiveSession[];
  records: ArchiveRecord[];
}

export default function CourseArchiveDetails() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { t, isRtl } = useTranslation();
  const { user } = useAuthStore();
  const isTA = user?.role === 'TeachingAssistant';
  const canToggle = user?.role === 'Admin' || user?.role === 'Doctor' || isTA;

  const [archive, setArchive] = useState<CourseArchive | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [filterMode, setFilterMode] = useState('ALL'); // ALL, ATTENDED_ONLY, ABSENT_ONLY
  const [sessionTab, setSessionTab] = useState<'ALL' | 'Lecture' | 'Section'>('ALL');
  const [selectedTaId, setSelectedTaId] = useState<string>('ALL');
  const [toggling, setToggling] = useState<{ studentId: string; sessionId: string } | null>(null);

  const fetchArchive = useCallback(async () => {
    try {
      const { data } = await apiClient.get(`/courses/${id}/attendance-archive`);
      setArchive(data.data);
    } catch {
      setError('Failed to load course archive.');
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    fetchArchive();
  }, [fetchArchive]);

  const getRecord = (studentId: string, sessionId: string) => {
    return archive?.records.find(r => r.studentId === studentId && r.sessionId === sessionId);
  };

  const isAttended = (status?: string) => status === 'Present' || status === 'Late';

  const handleToggle = async (studentId: string, sessionId: string) => {
    if (!canToggle || !archive) return;

    const record = getRecord(studentId, sessionId);
    const existingStatus = record?.status;
    const isCurrentlyAttended = isAttended(existingStatus);
    const newStatus = isCurrentlyAttended ? 'Absent' : 'Present';

    setToggling({ studentId, sessionId });
    try {
      await apiClient.post('/attendance/toggle', {
        studentId,
        sessionId,
        status: newStatus
      });

      const updatedRecords = [...archive.records];
      const recordIndex = updatedRecords.findIndex(r => r.studentId === studentId && r.sessionId === sessionId);
      
      if (recordIndex >= 0) {
        updatedRecords[recordIndex] = { ...updatedRecords[recordIndex], status: newStatus };
      } else {
        updatedRecords.push({ studentId, sessionId, status: newStatus });
      }

      setArchive({ ...archive, records: updatedRecords });
    } catch (err: unknown) {
      const msg = axios.isAxiosError(err) ? err.response?.data?.error?.message : undefined;
      alert(msg || (err instanceof Error ? err.message : 'Failed to toggle status'));
    } finally {
      setToggling(null);
    }
  };

  if (loading) return <div className="p-8"><div className="w-6 h-6 border-2 border-primary border-t-transparent rounded-full animate-spin" /></div>;
  if (error || !archive) return <div className="p-8 text-danger">{error || 'Archive not found.'}</div>;

  const lectureSessions = archive.sessions.filter(s => (s.sessionType || 'Lecture') !== 'Section');
  const sectionSessions = archive.sessions.filter(s => s.sessionType === 'Section');
  const sectionHosts = Array.from(
    new Map(
      sectionSessions
        .filter(s => s.hostUserId)
        .map(s => [s.hostUserId!, s.hostName || (isRtl ? 'معيد' : 'TA')])
    ).entries()
  );

  const visibleSessions = isTA
    ? archive.sessions
    : sessionTab === 'Lecture'
      ? lectureSessions
      : sessionTab === 'Section'
        ? (selectedTaId === 'ALL' ? sectionSessions : sectionSessions.filter(s => s.hostUserId === selectedTaId))
        : archive.sessions;

  const exportToCsv = (sessionsToExport: ArchiveSession[], fileSuffix: string) => {
    if (!archive) return;
    const csvCell = (value: unknown) => {
      let text = String(value ?? '');
      if (/^[\s]*[=+@-]/.test(text)) text = `'${text}`;
      return `"${text.replace(/"/g, '""')}"`;
    };
    const header = [
      '#', 'Academic ID', 'Student Name',
      ...sessionsToExport.map((session, index) => {
        const date = new Date(session.startedAt);
        const typeLabel = session.sessionType === 'Section' ? 'Section' : 'Lecture';
        const hostLabel = session.hostName ? ` - ${session.hostName}` : '';
        return `${typeLabel} ${index + 1}${hostLabel} (${date.toLocaleDateString('en-US', { weekday: 'short' })}, ${date.toLocaleDateString('en-US')})`;
      }),
      'Attended Count',
      'Absent Count',
      'Total Attendance %',
    ];
    const rows = archive.students.map((student, index) => {
      let attendedCount = 0;
      const attendance = sessionsToExport.map(session => {
        const attended = isAttended(getRecord(student.id, session.id)?.status);
        if (attended) attendedCount++;
        return attended ? 'Present' : 'Absent';
      });
      const absentCount = sessionsToExport.length - attendedCount;
      const total = sessionsToExport.length > 0
        ? `${((attendedCount / sessionsToExport.length) * 100).toFixed(1)}%`
        : '0.0%';
      return [index + 1, student.academicId, student.fullName, ...attendance, attendedCount, absentCount, total];
    });
    const content = `\uFEFF${[header, ...rows].map(row => row.map(csvCell).join(',')).join('\r\n')}`;
    saveAs(new Blob([content], { type: 'text/csv;charset=utf-8' }), `${archive.courseCode}_${fileSuffix}.csv`);
  };

  // Filtering students
  let filteredStudents = archive.students;
  if (searchQuery) {
    const q = searchQuery.toLowerCase();
    filteredStudents = filteredStudents.filter(s => s.fullName.toLowerCase().includes(q) || s.academicId.toLowerCase().includes(q));
  }

  if (filterMode !== 'ALL' && visibleSessions.length > 0) {
    const lastSessionId = visibleSessions[visibleSessions.length - 1].id;
    filteredStudents = filteredStudents.filter(s => {
      const rec = getRecord(s.id, lastSessionId);
      const attended = isAttended(rec?.status);
      return filterMode === 'ATTENDED_ONLY' ? attended : !attended;
    });
  }

  return (
    <div className="max-w-[1400px] mx-auto p-6 lg:p-8 space-y-6">
      <button onClick={() => navigate(-1)} className="flex items-center gap-2 text-textLight hover:text-textMain transition-colors">
        <ArrowLeft className={`w-5 h-5 ${isRtl ? 'rotate-180' : ''}`} />
        {t.common.back}
      </button>

      <div className="flex flex-col lg:flex-row justify-between items-start lg:items-center gap-4 bg-surface p-6 rounded-xl border border-borderSubtle shadow-sm">
        <div>
          <div className="flex items-center gap-3 mb-1">
            <span className="bg-primary/15 text-primary text-xs font-bold px-2.5 py-0.5 rounded-full">{archive.courseCode}</span>
            <h1 className="text-2xl font-bold text-textMain">{archive.courseName}</h1>
          </div>
          <div className="text-sm text-textLight flex flex-wrap items-center gap-4">
            <span>{t.archive.enrolled}: <strong className="text-textMain">{archive.students.length}</strong></span>
            <span>{t.archive.sessions}: <strong className="text-textMain">{visibleSessions.length}</strong></span>
            {!isTA && (
              <>
                <span>{isRtl ? 'محاضرات' : 'Lectures'}: <strong className="text-primary">{lectureSessions.length}</strong></span>
                <span>{isRtl ? 'سكاشن / لابات' : 'Sections / Labs'}: <strong className="text-emerald-500">{sectionSessions.length}</strong></span>
              </>
            )}
            <span>{t.archive.instructor}: <strong className="text-textMain">{archive.doctorName}</strong></span>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          {!isTA && (
            <button
              onClick={() => navigate(`/app/courses/${id}/manage?tab=students`)}
              className="flex items-center gap-2 bg-surfaceMuted text-textMain border border-borderSubtle px-4 py-2 rounded-lg hover:bg-primary/10 hover:text-primary transition text-sm font-medium"
            >
              <FileSpreadsheet className="w-4 h-4" />
              {t.dashboard.importExcelBtn}
            </button>
          )}
          {!isTA && sectionSessions.length > 0 && (
            <button
              onClick={() => exportToCsv(sectionSessions, 'All_Sections_Attendance')}
              className="flex items-center gap-2 bg-indigo-600 text-white px-4 py-2 rounded-lg hover:bg-indigo-500 transition text-sm font-semibold"
            >
              <Layers className="w-4 h-4" />
              {isRtl ? 'تصدير غياب السكاشن (ملف واحد)' : 'Export All Sections (1 File)'}
            </button>
          )}
          <button
            onClick={() =>
              exportToCsv(
                visibleSessions,
                isTA
                  ? 'My_Sections_Attendance'
                  : sessionTab === 'Lecture'
                    ? 'Lectures_Attendance'
                    : sessionTab === 'Section'
                      ? 'Sections_Attendance'
                      : 'Attendance_Archive'
              )
            }
            className="flex items-center gap-2 bg-success text-white px-4 py-2 rounded-lg hover:bg-emerald-600 transition text-sm font-semibold"
          >
            <Download className="w-4 h-4" />
            {t.archive.exportExcel}
          </button>
        </div>
      </div>

      {/* Role & Manual Toggle Notice + Session Type Tabs for Doctor/Admin */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        {!isTA ? (
          <div className="flex flex-wrap items-center gap-2">
            {([
              { key: 'ALL', label: isRtl ? `الكل (${archive.sessions.length})` : `All (${archive.sessions.length})` },
              { key: 'Lecture', label: isRtl ? `المحاضرات (${lectureSessions.length})` : `Lectures (${lectureSessions.length})` },
              { key: 'Section', label: isRtl ? `السكاشن / اللابات (${sectionSessions.length})` : `Sections / Labs (${sectionSessions.length})` },
            ] as const).map(tab => (
              <button
                key={tab.key}
                onClick={() => {
                  setSessionTab(tab.key);
                  if (tab.key !== 'Section') setSelectedTaId('ALL');
                }}
                className={`px-4 py-2 rounded-xl text-xs font-bold transition ${
                  sessionTab === tab.key
                    ? 'bg-primary text-white shadow-sm'
                    : 'bg-surface text-textLight border border-borderSubtle hover:text-textMain'
                }`}
              >
                {tab.label}
              </button>
            ))}

            {sessionTab === 'Section' && sectionHosts.length > 1 && (
              <select
                value={selectedTaId}
                onChange={e => setSelectedTaId(e.target.value)}
                className="border border-borderSubtle bg-surface text-textMain text-xs font-semibold rounded-xl px-3 py-2 outline-none focus:ring-2 focus:ring-primary"
              >
                <option value="ALL">{isRtl ? 'كل المعيدين' : 'All TAs'}</option>
                {sectionHosts.map(([hostId, hostName]) => (
                  <option key={hostId} value={hostId}>{hostName}</option>
                ))}
              </select>
            )}
          </div>
        ) : (
          <div className="text-xs font-semibold text-emerald-500 bg-emerald-500/10 border border-emerald-500/25 px-3.5 py-2 rounded-xl">
            {isRtl
              ? 'معروض ليك سيشنات السكاشن واللابات الخاصة بيك فقط (محاضرات الدكتور وباقي المعيدين مخفية تلقائيًا).'
              : 'Showing only your own Section/Lab sessions (Doctor lectures and other TAs are isolated).'}
          </div>
        )}

        <p className="text-xs text-textLight">
          {isRtl
            ? 'اضغط على أي علامة حضور/غياب لتعديلها يدويًا فورًا.'
            : 'Click any check/cross icon to manually toggle Present/Absent.'}
        </p>
      </div>

      <div className="bg-surface rounded-xl border border-borderSubtle shadow-sm overflow-hidden flex flex-col">
        <div className="p-4 border-b border-borderSubtle bg-surfaceMuted flex flex-wrap gap-4 items-center">
          <div className="relative flex-1 max-w-sm">
            <Search className="absolute start-3 top-1/2 -translate-y-1/2 w-4 h-4 text-textLight" />
            <input
              type="text"
              placeholder={t.common.search}
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full ps-9 pe-4 py-2 text-sm border border-borderSubtle bg-surface text-textMain rounded-lg focus:ring-2 focus:ring-primary focus:border-primary outline-none transition"
            />
          </div>
          <select 
            value={filterMode} 
            onChange={e => setFilterMode(e.target.value)}
            className="border border-borderSubtle bg-surface text-textMain text-sm rounded-lg px-3 py-2 outline-none focus:ring-2 focus:ring-primary"
          >
            <option value="ALL">{isRtl ? 'كل الطلبة' : 'All Students'}</option>
            <option value="ATTENDED_ONLY">{isRtl ? 'حضروا آخر سيشن' : 'Attended Last Session'}</option>
            <option value="ABSENT_ONLY">{isRtl ? 'غابوا آخر سيشن' : 'Absent Last Session'}</option>
          </select>
        </div>

        <div className="overflow-x-auto relative">
          <table className="w-full text-start border-collapse min-w-max">
            <thead>
              <tr className="bg-surfaceMuted border-b border-borderSubtle text-xs font-semibold text-textLight uppercase tracking-wider">
                <th className="px-4 py-3 sticky left-0 bg-surfaceMuted z-10 w-12 text-center">#</th>
                <th className="px-4 py-3 sticky left-[48px] bg-surfaceMuted z-10 w-32 border-r border-borderSubtle">{t.courseManage.studentId}</th>
                <th className="px-4 py-3 sticky left-[176px] bg-surfaceMuted z-10 shadow-[2px_0_5px_-2px_rgba(0,0,0,0.1)] min-w-[200px] border-r border-borderSubtle">{t.courseManage.fullName}</th>
                {visibleSessions.map((session, idx) => {
                  const isSection = session.sessionType === 'Section';
                  return (
                    <th key={session.id} className="px-3 py-3 text-center border-r border-borderSubtle min-w-[125px]">
                      <div className="flex flex-col items-center gap-1">
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-bold normal-case ${
                            isSection
                              ? 'bg-emerald-500/15 text-emerald-500'
                              : 'bg-primary/15 text-primary'
                          }`}
                        >
                          {isSection
                            ? (isRtl ? `سكشن ${idx + 1}` : `Sec ${idx + 1}`)
                            : (isRtl ? `محاضرة ${idx + 1}` : `Lec ${idx + 1}`)}
                        </span>
                        {session.hostName && (
                          <span className="text-[10px] text-textMain font-semibold normal-case max-w-[115px] truncate" title={session.hostName}>
                            {session.hostName}
                          </span>
                        )}
                        <span className="text-[10px] text-textLight font-medium">
                          {new Date(session.startedAt).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}
                        </span>
                      </div>
                    </th>
                  );
                })}
              </tr>
            </thead>
            <tbody className="divide-y divide-borderSubtle">
              {filteredStudents.length === 0 ? (
                <tr>
                  <td colSpan={visibleSessions.length + 3} className="px-6 py-8 text-center text-textLight">{isRtl ? 'مفيش طلبة مطابقين للبحث.' : 'No students match your filter.'}</td>
                </tr>
              ) : (
                filteredStudents.map((student, sIdx) => (
                  <tr key={student.id} className="hover:bg-surfaceMuted/50 transition-colors">
                    <td className="px-4 py-3 sticky left-0 bg-surface z-10 text-center text-textLight text-sm">{sIdx + 1}</td>
                    <td className="px-4 py-3 sticky left-[48px] bg-surface z-10 text-sm font-medium border-r border-borderSubtle text-textMain">{student.academicId}</td>
                    <td className="px-4 py-3 sticky left-[176px] bg-surface z-10 shadow-[2px_0_5px_-2px_rgba(0,0,0,0.05)] text-sm font-bold text-textMain border-r border-borderSubtle">{student.fullName}</td>
                    
                    {visibleSessions.map(session => {
                      const record = getRecord(student.id, session.id);
                      const attended = isAttended(record?.status);
                      const isToggling = toggling?.studentId === student.id && toggling?.sessionId === session.id;

                      return (
                        <td key={session.id} className="px-3 py-2 text-center border-r border-borderSubtle relative group">
                          <button
                            onClick={() => handleToggle(student.id, session.id)}
                            disabled={!canToggle || isToggling}
                            className={`inline-flex items-center justify-center p-1.5 rounded-full transition-all ${
                              canToggle ? 'cursor-pointer hover:bg-surfaceMuted hover:ring-2 hover:ring-primary/40' : 'cursor-default'
                            } ${isToggling ? 'opacity-50' : ''}`}
                            title={
                              canToggle
                                ? (attended
                                    ? (isRtl ? 'حاضر — اضغط للتحويل إلى غائب' : 'Present — click to mark Absent')
                                    : (isRtl ? 'غائب — اضغط للتحويل إلى حاضر' : 'Absent — click to mark Present'))
                                : (attended ? 'Present' : 'Absent')
                            }
                          >
                            {attended ? (
                              <CheckCircle2 className="w-5 h-5 text-success" />
                            ) : (
                              <XCircle className="w-5 h-5 text-danger" />
                            )}
                          </button>
                        </td>
                      );
                    })}
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
