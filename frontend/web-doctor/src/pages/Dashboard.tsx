import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { apiClient } from '../api/client';
import axios from 'axios';
import useAuthStore from '../store/authStore';
import {
  PlayCircle, Clock, AlertCircle, Plus, Edit2, FolderOpen,
  FileSpreadsheet, FileText, BookOpen, Calendar, CheckCircle2, Sparkles, Users, Lock
} from 'lucide-react';
import { useTranslation } from '../i18n/translations';
import CourseFormModal, {
  type CourseFormState,
  type CourseScheduleSlot,
  type DoctorOption,
  type TeachingAssistantOption,
} from '../components/CourseFormModal';

interface Course {
  id: string;
  code: string;
  name: string;
  description?: string;
  creditHours: number;
  isOwner?: boolean;
  doctor?: { id: string; fullName: string; title?: string };
  schedules?: CourseScheduleSlot[];
  staffMembers?: Array<{ userId: string; fullName: string; email: string; role: string; title?: string }>;
}

const SESSION_WINDOW_HOURS = 4;

function parseTimeToMinutes(timeStr: string): number {
  const parts = String(timeStr || '00:00').split(':');
  const h = parseInt(parts[0] || '0', 10) || 0;
  const m = parseInt(parts[1] || '0', 10) || 0;
  return h * 60 + m;
}

function formatMinutesAsHHMM(totalMinutes: number): string {
  const normalized = ((totalMinutes % 1440) + 1440) % 1440;
  const h = Math.floor(normalized / 60);
  const m = normalized % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

function getCourseSessionAvailability(
  schedules: CourseScheduleSlot[] | undefined,
  now: Date,
  dayNames: readonly string[],
  isRtl: boolean
): { isOpen: boolean; statusText: string; closesAt?: string } {
  if (!schedules || schedules.length === 0) {
    return {
      isOpen: false,
      statusText: isRtl ? 'أضف مواعيد المادة أولاً لتفعيل QR' : 'Add course schedules first to enable QR',
    };
  }

  // Mindtag backend DayOfWeek: Monday=0 .. Sunday=6 (JS getDay(): Sunday=0 .. Saturday=6)
  const todayIdx = (now.getDay() + 6) % 7;
  const yesterdayIdx = (todayIdx + 6) % 7;
  const nowMinutes = now.getHours() * 60 + now.getMinutes();
  const windowMinutes = SESSION_WINDOW_HOURS * 60;

  for (const slot of schedules) {
    const startMins = parseTimeToMinutes(slot.startTime);
    const endWindowMins = startMins + windowMinutes;

    if (slot.dayOfWeek === todayIdx && nowMinutes >= startMins && nowMinutes < endWindowMins) {
      const closesAt = formatMinutesAsHHMM(endWindowMins);
      return {
        isOpen: true,
        closesAt,
        statusText: isRtl ? `متاح الآن — يُغلق ${closesAt}` : `Open now — closes at ${closesAt}`,
      };
    }

    if (slot.dayOfWeek === yesterdayIdx && endWindowMins > 1440) {
      const overflowEnd = endWindowMins - 1440;
      if (nowMinutes < overflowEnd) {
        const closesAt = formatMinutesAsHHMM(overflowEnd);
        return {
          isOpen: true,
          closesAt,
          statusText: isRtl ? `متاح الآن — يُغلق ${closesAt}` : `Open now — closes at ${closesAt}`,
        };
      }
    }
  }

  // Compute nearest upcoming slot
  let nextSlot: CourseScheduleSlot | null = null;
  let minAhead = Number.MAX_SAFE_INTEGER;
  for (const slot of schedules) {
    const startMins = parseTimeToMinutes(slot.startTime);
    const daysAhead = (slot.dayOfWeek - todayIdx + 7) % 7;
    let minsAhead = daysAhead * 1440 + (startMins - nowMinutes);
    if (minsAhead <= 0) minsAhead += 7 * 1440;
    if (minsAhead < minAhead) {
      minAhead = minsAhead;
      nextSlot = slot;
    }
  }

  if (!nextSlot) {
    return {
      isOpen: false,
      statusText: isRtl ? 'غير متاح خارج مواعيد المادة' : 'Unavailable outside scheduled hours',
    };
  }

  const nextStartStr = String(nextSlot.startTime).substring(0, 5);
  const isLaterToday = nextSlot.dayOfWeek === todayIdx && parseTimeToMinutes(nextSlot.startTime) > nowMinutes;
  const nextDayName = dayNames[nextSlot.dayOfWeek] || '';

  return {
    isOpen: false,
    statusText: isLaterToday
      ? (isRtl ? `غير متاح الآن — يفتح اليوم ${nextStartStr}` : `Locked — opens today at ${nextStartStr}`)
      : (isRtl ? `غير متاح اليوم — القادم: ${nextDayName} ${nextStartStr}` : `Locked — next: ${nextDayName} ${nextStartStr}`),
  };
}

export default function Dashboard() {
  const { user } = useAuthStore();
  const [now, setNow] = useState(() => new Date());
  const [courses, setCourses] = useState<Course[]>([]);
  const [doctors, setDoctors] = useState<DoctorOption[]>([]);
  const [teachingAssistants, setTeachingAssistants] = useState<TeachingAssistantOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [startingSessionId, setStartingSessionId] = useState<string | null>(null);

  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingCourse, setEditingCourse] = useState<Course | null>(null);
  const [formData, setFormData] = useState<CourseFormState>({
    code: '',
    name: '',
    creditHours: 3,
    description: '',
    doctorId: '',
    teachingAssistantIds: [],
    schedules: [],
  });
  const [isSubmitting, setIsSubmitting] = useState(false);

  const navigate = useNavigate();
  const { t, isRtl } = useTranslation();

  const isAdmin = user?.role === 'Admin';
  const isDoctor = user?.role === 'Doctor';
  const isTeachingAssistant = user?.role === 'TeachingAssistant';
  const canCreateCourse = isAdmin || isDoctor;
  const canStartSession = isDoctor || isTeachingAssistant;

  const fetchCourses = useCallback(async () => {
    try {
      setLoading(true);
      const { data } = await apiClient.get('/courses/my-staff-courses');
      setCourses(data.data?.items || []);
    } catch {
      setError('Failed to load your courses.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 30_000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    fetchCourses();
    if (isAdmin) {
      apiClient.get('/admin/users?role=Doctor&limit=100')
        .then(({ data }) => setDoctors(data.data?.items || []))
        .catch(() => {});
    }
    if (isAdmin || isDoctor) {
      apiClient.get('/courses/available-tas')
        .then(({ data }) => setTeachingAssistants(data.data || []))
        .catch(() => {});
    }
  }, [fetchCourses, isAdmin, isDoctor]);

  const startSession = async (courseId: string) => {
    setStartingSessionId(courseId);

    const callStartSession = async (lat: number, lng: number) => {
      try {
        const { data: responseBody } = await apiClient.post('/sessions', {
          courseId,
          locationLat: lat,
          locationLng: lng,
        });
        const payload = JSON.parse(responseBody.data);
        navigate(`/app/session/${payload.sessionId}`);
      } catch (err: unknown) {
        const apiError = axios.isAxiosError(err) ? err : null;
        if (apiError?.response?.status === 403) {
          alert(
            apiError.response?.data?.error?.message ||
              (isRtl
                ? 'بدء سيشن QR متاح للدكتور أو المعيد المسؤول عن المادة فقط (غير متاح لحساب الأدمن).'
                : 'Starting a QR session is restricted to the assigned Doctor or Teaching Assistant.')
          );
        } else {
          alert(
            apiError?.response?.data?.error?.message || (err instanceof Error ? err.message : undefined) ||
              (isRtl ? 'تعذر بدء السيشن، حاول مرة أخرى.' : 'Failed to start session.')
          );
        }
      } finally {
        setStartingSessionId(null);
      }
    };

    if ('geolocation' in navigator) {
      navigator.geolocation.getCurrentPosition(
        position => {
          // Only anchor host GPS when the browser actually has an accurate fix (<= 250m).
          // Desktop/laptop browsers often report coarse IP/ISP locations (1–5 km off); sending (0,0)
          // tells the backend to auto-calibrate the hall coordinates from the first verified student scan.
          const acc = position.coords.accuracy ?? 9999;
          if (acc <= 250) {
            callStartSession(position.coords.latitude, position.coords.longitude);
          } else {
            callStartSession(0, 0);
          }
        },
        () => callStartSession(0, 0),
        { enableHighAccuracy: true, timeout: 5000 }
      );
    } else {
      callStartSession(0, 0);
    }
  };

  const handleOpenAdd = () => {
    if (!canCreateCourse) return;
    setEditingCourse(null);
    setFormData({
      code: '',
      name: '',
      creditHours: 3,
      description: '',
      doctorId: isAdmin ? (doctors[0]?.id || '') : user?.id || '',
      teachingAssistantIds: [],
      schedules: [],
    });
    setIsModalOpen(true);
  };

  const handleOpenEdit = (course: Course) => {
    setEditingCourse(course);
    setFormData({
      code: course.code,
      name: course.name,
      creditHours: course.creditHours || 3,
      description: course.description || '',
      doctorId: course.doctor?.id || '',
      teachingAssistantIds: (course.staffMembers || []).map(s => s.userId),
      schedules:
        course.schedules?.map(s => ({
          dayOfWeek: s.dayOfWeek,
          startTime: String(s.startTime).substring(0, 5),
          endTime: String(s.endTime).substring(0, 5),
          room: s.room,
        })) || [],
    });
    setIsModalOpen(true);
  };

  const handleSaveCourse = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isAdmin && !formData.doctorId) {
      alert(isRtl ? 'من فضلك اختار دكتور المادة.' : 'Please select an assigned doctor.');
      return;
    }

    try {
      setIsSubmitting(true);
      const payload: Record<string, unknown> = {
        name: formData.name,
        creditHours: formData.creditHours,
        description: formData.description,
        teachingAssistantIds: formData.teachingAssistantIds || [],
        schedules: formData.schedules.map(s => ({
          dayOfWeek: s.dayOfWeek,
          startTime: s.startTime.length === 5 ? `${s.startTime}:00` : s.startTime,
          endTime: s.endTime.length === 5 ? `${s.endTime}:00` : s.endTime,
          room: s.room || null,
        })),
      };

      if (isAdmin && formData.doctorId) {
        payload.doctorId = formData.doctorId;
      }

      if (editingCourse) {
        await apiClient.patch(`/courses/${editingCourse.id}`, payload);
      } else {
        await apiClient.post('/courses', { ...payload, code: formData.code });
      }
      setIsModalOpen(false);
      fetchCourses();
    } catch (err: unknown) {
      alert((axios.isAxiosError(err) ? err.response?.data?.error?.message : undefined) || 'Failed to save course');
    } finally {
      setIsSubmitting(false);
    }
  };

  if (loading) {
    return (
      <div className="p-8 text-textLight flex items-center gap-3">
        <div className="w-5 h-5 border-2 border-primary border-t-transparent rounded-full animate-spin" />
        {t.common.loading}
      </div>
    );
  }
  if (error) return <div className="p-8 text-danger">{error}</div>;

  const totalCredits = courses.reduce((sum, c) => sum + (c.creditHours || 0), 0);
  const totalSlots = courses.reduce((sum, c) => sum + (c.schedules?.length || 0), 0);

  return (
    <div className="p-6 lg:p-8 max-w-7xl mx-auto space-y-8">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-2xl font-extrabold text-textMain">{t.dashboard.title}</h2>
          <p className="text-textLight mt-1 text-sm">{t.dashboard.subtitle}</p>
        </div>
        {canCreateCourse && (
          <button
            onClick={handleOpenAdd}
            className="flex items-center gap-2 bg-primary text-white px-5 py-2.5 rounded-xl hover:opacity-90 transition font-bold text-sm shadow-sm self-start"
          >
            <Plus className="w-4 h-4" />
            {t.dashboard.addCourse}
          </button>
        )}
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-surface rounded-2xl border border-borderSubtle p-5 flex items-center gap-4 shadow-sm">
          <div className="w-11 h-11 rounded-xl bg-primary/15 text-primary flex items-center justify-center">
            <BookOpen className="w-5 h-5" />
          </div>
          <div>
            <p className="text-xs font-semibold text-textLight">{t.dashboard.totalCourses}</p>
            <p className="text-2xl font-extrabold text-textMain">{courses.length}</p>
          </div>
        </div>
        <div className="bg-surface rounded-2xl border border-borderSubtle p-5 flex items-center gap-4 shadow-sm">
          <div className="w-11 h-11 rounded-xl bg-indigo-500/15 text-indigo-400 flex items-center justify-center">
            <Sparkles className="w-5 h-5" />
          </div>
          <div>
            <p className="text-xs font-semibold text-textLight">{t.dashboard.creditsTotal}</p>
            <p className="text-2xl font-extrabold text-textMain">{totalCredits}</p>
          </div>
        </div>
        <div className="bg-surface rounded-2xl border border-borderSubtle p-5 flex items-center gap-4 shadow-sm">
          <div className="w-11 h-11 rounded-xl bg-amber-500/15 text-amber-500 flex items-center justify-center">
            <Calendar className="w-5 h-5" />
          </div>
          <div>
            <p className="text-xs font-semibold text-textLight">{t.dashboard.scheduledSlots}</p>
            <p className="text-2xl font-extrabold text-textMain">{totalSlots}</p>
          </div>
        </div>
        <div className="bg-surface rounded-2xl border border-borderSubtle p-5 flex items-center gap-4 shadow-sm">
          <div className="w-11 h-11 rounded-xl bg-emerald-500/15 text-emerald-500 flex items-center justify-center">
            <CheckCircle2 className="w-5 h-5" />
          </div>
          <div>
            <p className="text-xs font-semibold text-textLight">{t.dashboard.activeStatus}</p>
            <p className="text-lg font-extrabold text-emerald-500">{t.common.active}</p>
          </div>
        </div>
      </div>

      {/* Course Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
        {courses.map(course => {
          const canEditThisCourse =
            isAdmin || (isDoctor && (course.isOwner === true || course.doctor?.id === user?.id));

          return (
            <div
              key={course.id}
              className="bg-surface rounded-2xl shadow-sm border border-borderSubtle overflow-hidden hover:border-primary/50 transition-all flex flex-col"
            >
              <div className="p-6 flex-1 space-y-4">
                <div className="flex justify-between items-start gap-2">
                  <div>
                    <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-bold bg-primary/15 text-primary mb-2">
                      {course.code}
                    </span>
                    <h3 className="text-lg font-bold text-textMain leading-snug">{course.name}</h3>
                    {course.doctor && (
                      <p className="text-xs text-textLight mt-0.5">
                        {course.doctor.title ? `${course.doctor.title} ` : ''}
                        {course.doctor.fullName}
                      </p>
                    )}
                  </div>
                  {canEditThisCourse && (
                    <button
                      onClick={() => handleOpenEdit(course)}
                      className="p-2 text-textLight hover:text-primary transition-colors hover:bg-primary/10 rounded-xl"
                      title={t.common.edit}
                    >
                      <Edit2 className="w-4 h-4" />
                    </button>
                  )}
                </div>

                {course.description && (
                  <p className="text-xs text-textLight line-clamp-2">{course.description}</p>
                )}

                <div className="flex flex-wrap items-center gap-3 text-xs font-semibold text-textLight">
                  <div className="flex items-center gap-1.5">
                    <Clock className="w-4 h-4 text-primary" />
                    {course.creditHours} {t.dashboard.credits}
                  </div>
                  {course.schedules && course.schedules.length > 0 && (
                    <div className="flex items-center gap-1.5">
                      <Calendar className="w-4 h-4 text-indigo-400" />
                      {course.schedules.length} {t.dashboard.scheduledSlots}
                    </div>
                  )}
                  {course.staffMembers && course.staffMembers.length > 0 && (
                    <div className="flex items-center gap-1.5">
                      <Users className="w-4 h-4 text-emerald-500" />
                      {course.staffMembers.length} {isRtl ? 'معيد' : 'TA'}
                    </div>
                  )}
                </div>

                {/* Quick Management Actions */}
                <div className="grid grid-cols-3 gap-2 pt-2">
                  <button
                    onClick={() => navigate(`/app/courses/${course.id}/manage?tab=folders`)}
                    className="flex flex-col items-center justify-center gap-1 p-2.5 rounded-xl bg-surfaceMuted border border-borderSubtle hover:border-primary text-textMain text-xs font-semibold transition"
                  >
                    <FolderOpen className="w-4 h-4 text-primary" />
                    <span className="truncate w-full text-center">{t.dashboard.foldersBtn}</span>
                  </button>
                  <button
                    onClick={() => navigate(`/app/courses/${course.id}/manage?tab=students`)}
                    className="flex flex-col items-center justify-center gap-1 p-2.5 rounded-xl bg-surfaceMuted border border-borderSubtle hover:border-emerald-500 text-textMain text-xs font-semibold transition"
                  >
                    <FileSpreadsheet className="w-4 h-4 text-emerald-500" />
                    <span className="truncate w-full text-center">{t.dashboard.importExcelBtn}</span>
                  </button>
                  <button
                    onClick={() => navigate(`/app/archive/${course.id}`)}
                    className="flex flex-col items-center justify-center gap-1 p-2.5 rounded-xl bg-surfaceMuted border border-borderSubtle hover:border-indigo-400 text-textMain text-xs font-semibold transition"
                  >
                    <FileText className="w-4 h-4 text-indigo-400" />
                    <span className="truncate w-full text-center">{t.dashboard.archiveBtn}</span>
                  </button>
                </div>
              </div>

              <div className="bg-surfaceMuted/60 px-6 py-4 border-t border-borderSubtle">
                {canStartSession ? (() => {
                  const availability = getCourseSessionAvailability(course.schedules, now, t.dashboard.days, isRtl);
                  return availability.isOpen ? (
                    <div className="space-y-1.5">
                      <button
                        onClick={() => startSession(course.id)}
                        disabled={startingSessionId === course.id}
                        className="w-full inline-flex justify-center items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-bold text-white bg-emerald-600 hover:bg-emerald-500 disabled:opacity-70 transition shadow-sm"
                      >
                        {startingSessionId === course.id ? (
                          <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
                        ) : (
                          <PlayCircle className="w-4 h-4" />
                        )}
                        {isTeachingAssistant
                          ? (isRtl ? 'ابدأ سيشن سكشن / لاب (QR)' : 'Start Section / Lab (QR)')
                          : (isRtl ? 'ابدأ سيشن محاضرة (QR)' : 'Start Lecture (QR)')}
                      </button>
                      <p className="text-[11px] text-center font-semibold text-emerald-500">
                        {availability.statusText}
                      </p>
                    </div>
                  ) : (
                    <div className="space-y-1.5">
                      <button
                        type="button"
                        disabled
                        className="w-full inline-flex justify-center items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-bold text-textLight bg-surface border border-borderSubtle opacity-75 cursor-not-allowed"
                      >
                        <Lock className="w-3.5 h-3.5 shrink-0" />
                        <span className="truncate">{availability.statusText}</span>
                      </button>
                      {(!course.schedules || course.schedules.length === 0) && (
                        <button
                          type="button"
                          onClick={() => navigate(`/app/courses/${course.id}/manage?tab=schedules`)}
                          className="w-full text-[11px] font-semibold text-primary hover:underline text-center"
                        >
                          {isRtl ? 'افتح جدول المواعيد لإضافة ميعاد' : 'Open Schedules to add a class slot'}
                        </button>
                      )}
                    </div>
                  );
                })() : (
                  <button
                    onClick={() => navigate(`/app/courses/${course.id}/manage?tab=folders`)}
                    className="w-full inline-flex justify-center items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-bold text-textMain bg-surface border border-borderSubtle hover:border-primary hover:text-primary transition shadow-sm"
                  >
                    <FolderOpen className="w-4 h-4" />
                    {isRtl ? 'إدارة المادة والملفات والطلبة' : 'Manage Course & Roster'}
                  </button>
                )}
              </div>
            </div>
          );
        })}

        {courses.length === 0 && (
          <div className="col-span-full py-12 text-center rounded-2xl border-2 border-dashed border-borderSubtle bg-surface">
            <AlertCircle className="mx-auto h-12 w-12 text-textLight" />
            <h3 className="mt-2 text-sm font-bold text-textMain">{t.dashboard.noCourses}</h3>
            <p className="mt-1 text-sm text-textLight">{t.dashboard.noCoursesSub}</p>
          </div>
        )}
      </div>

      {/* Add / Edit Course Modal */}
      <CourseFormModal
        isOpen={isModalOpen}
        isEditing={!!editingCourse}
        formData={formData}
        setFormData={setFormData}
        onClose={() => setIsModalOpen(false)}
        onSubmit={handleSaveCourse}
        isSubmitting={isSubmitting}
        doctors={isAdmin ? doctors : undefined}
        teachingAssistants={teachingAssistants}
        ownerReadOnlyName={!isAdmin ? user?.fullName : undefined}
        canManageTeachingAssistants={canCreateCourse}
      />
    </div>
  );
}
