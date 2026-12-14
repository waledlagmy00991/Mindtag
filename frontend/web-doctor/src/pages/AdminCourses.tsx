import { useState, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { Search, Plus, Edit2, Trash2, Clock, FolderOpen, FileSpreadsheet, Users } from 'lucide-react';
import { apiClient } from '../api/client';
import axios from 'axios';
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
  doctor?: { id: string; fullName: string; title?: string };
  schedules?: CourseScheduleSlot[];
  staffMembers?: Array<{ userId: string; fullName: string; email: string; role: string; title?: string }>;
}

export default function AdminCourses() {
  const { t, isRtl } = useTranslation();
  const navigate = useNavigate();
  const [courses, setCourses] = useState<Course[]>([]);
  const [doctors, setDoctors] = useState<DoctorOption[]>([]);
  const [teachingAssistants, setTeachingAssistants] = useState<TeachingAssistantOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');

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

  useEffect(() => {
    fetchStaffOptions();
  }, []);

  const fetchCourses = useCallback(async () => {
    try {
      setLoading(true);
      const params = new URLSearchParams();
      if (search) params.append('search', search);
      params.append('limit', '100');

      const { data } = await apiClient.get(`/courses?${params.toString()}`);
      setCourses(data.data?.items || []);
    } catch (err) {
      console.error('Failed to fetch courses', err);
    } finally {
      setLoading(false);
    }
  }, [search]);

  useEffect(() => {
    fetchCourses();
  }, [fetchCourses]);

  const fetchStaffOptions = async () => {
    try {
      const [docsRes, tasRes] = await Promise.all([
        apiClient.get('/admin/users?role=Doctor&limit=100'),
        apiClient.get('/courses/available-tas').catch(() => ({ data: { data: [] } })),
      ]);
      setDoctors(docsRes.data.data?.items || []);
      setTeachingAssistants(tasRes.data.data || []);
    } catch (err) {
      console.error('Failed to fetch doctors/TAs', err);
    }
  };

  const handleDelete = async (id: string) => {
    if (!confirm(isRtl ? 'متأكد من مسح المادة دي؟' : 'Are you sure you want to delete this course?')) return;
    try {
      await apiClient.delete(`/courses/${id}`);
      fetchCourses();
    } catch (err: unknown) {
      alert((axios.isAxiosError(err) ? err.response?.data?.error?.message : undefined) || 'Failed to delete course');
    }
  };

  const handleOpenAdd = () => {
    setEditingCourse(null);
    setFormData({
      code: '',
      name: '',
      creditHours: 3,
      description: '',
      doctorId: doctors[0]?.id || '',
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
    if (!formData.doctorId) {
      alert(isRtl ? 'من فضلك اختار دكتور المادة.' : 'Please select an assigned doctor.');
      return;
    }

    try {
      setIsSubmitting(true);
      const payload: Record<string, unknown> = {
        name: formData.name,
        creditHours: formData.creditHours,
        description: formData.description,
        doctorId: formData.doctorId,
        teachingAssistantIds: formData.teachingAssistantIds || [],
        schedules: formData.schedules.map(s => ({
          dayOfWeek: s.dayOfWeek,
          startTime: s.startTime.length === 5 ? `${s.startTime}:00` : s.startTime,
          endTime: s.endTime.length === 5 ? `${s.endTime}:00` : s.endTime,
          room: s.room || null,
        })),
      };

      if (editingCourse) {
        await apiClient.patch(`/courses/${editingCourse.id}`, payload);
      } else {
        payload.code = formData.code;
        await apiClient.post('/courses', payload);
      }
      setIsModalOpen(false);
      fetchCourses();
    } catch (err: unknown) {
      alert((axios.isAxiosError(err) ? err.response?.data?.error?.message : undefined) || 'Failed to save course');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="p-8 max-w-7xl mx-auto">
      <div className="mb-8 flex flex-wrap justify-between items-center gap-4">
        <div>
          <h1 className="text-2xl font-bold text-textMain mb-1">{t.nav.manageCourses}</h1>
          <p className="text-textLight">
            {isRtl
              ? 'إضافة وتعديل المواد، تعيين الدكاترة والمعيدين، ورفع ملفات الإكسل للطلبة لكل مادة.'
              : 'Add, edit, assign doctors and teaching assistants, and manage course rosters.'}
          </p>
        </div>
        <button
          onClick={handleOpenAdd}
          className="flex items-center gap-2 bg-primary text-white px-4 py-2 rounded-lg hover:bg-primary/90 transition font-medium"
        >
          <Plus className="w-5 h-5" />
          {isRtl ? 'إضافة مادة' : 'Add Course'}
        </button>
      </div>

      <div className="bg-surface rounded-xl border border-borderSubtle shadow-sm overflow-hidden">
        <div className="p-4 border-b border-borderSubtle bg-surfaceMuted flex gap-4">
          <div className="relative flex-1 max-w-md">
            <Search className="absolute start-3 top-1/2 -translate-y-1/2 w-5 h-5 text-textLight" />
            <input
              type="text"
              placeholder={isRtl ? 'ابحث بكود أو اسم المادة...' : 'Search courses by code or name...'}
              value={search}
              onChange={e => setSearch(e.target.value)}
              className="w-full ps-10 pe-4 py-2 border border-borderSubtle bg-surface text-textMain rounded-lg focus:ring-2 focus:ring-primary focus:border-primary outline-none transition"
            />
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-start border-collapse">
            <thead>
              <tr className="bg-surfaceMuted text-xs font-semibold text-textLight uppercase tracking-wider border-b border-borderSubtle">
                <th className="px-6 py-4">{isRtl ? 'الكود' : 'Code'}</th>
                <th className="px-6 py-4">{isRtl ? 'اسم المادة' : 'Course Name'}</th>
                <th className="px-6 py-4">{t.dashboard.credits}</th>
                <th className="px-6 py-4">{t.archive.instructor}</th>
                <th className="px-6 py-4">{isRtl ? 'المعيدين' : 'TAs'}</th>
                <th className="px-6 py-4 text-end">{t.common.actions}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-borderSubtle">
              {loading ? (
                <tr>
                  <td colSpan={6} className="px-6 py-8 text-center text-textLight">
                    {t.common.loading}
                  </td>
                </tr>
              ) : courses.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-6 py-8 text-center text-textLight">
                    {t.dashboard.noCourses}
                  </td>
                </tr>
              ) : (
                courses.map(course => (
                  <tr key={course.id} className="hover:bg-surfaceMuted/60 transition-colors">
                    <td className="px-6 py-4">
                      <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-blue-100 text-blue-800">
                        {course.code}
                      </span>
                    </td>
                    <td className="px-6 py-4">
                      <div className="font-medium text-textMain">{course.name}</div>
                      {course.description && (
                        <div className="text-sm text-textLight truncate max-w-xs">{course.description}</div>
                      )}
                    </td>
                    <td className="px-6 py-4">
                      <div className="text-sm text-textMain flex items-center gap-1.5">
                        <Clock className="w-4 h-4 text-textLight" />
                        {course.creditHours}
                      </div>
                    </td>
                    <td className="px-6 py-4">
                      <div className="text-sm text-textMain font-medium">
                        {course.doctor?.title ? `${course.doctor.title} ` : ''}
                        {course.doctor?.fullName}
                      </div>
                    </td>
                    <td className="px-6 py-4">
                      <span className="text-xs font-semibold text-textLight">
                        {(course.staffMembers || []).length > 0
                          ? course.staffMembers!.map(s => s.fullName).join('، ')
                          : '—'}
                      </span>
                    </td>
                    <td className="px-6 py-4 text-end">
                      <div className="flex justify-end gap-1.5">
                        <button
                          onClick={() => navigate(`/app/courses/${course.id}/manage?tab=folders`)}
                          className="p-2 text-primary hover:bg-primary/10 rounded-lg transition-colors"
                          title={t.dashboard.foldersBtn}
                        >
                          <FolderOpen className="w-4 h-4" />
                        </button>
                        <button
                          onClick={() => navigate(`/app/courses/${course.id}/manage?tab=students`)}
                          className="p-2 text-emerald-500 hover:bg-emerald-500/10 rounded-lg transition-colors"
                          title={t.dashboard.importExcelBtn}
                        >
                          <FileSpreadsheet className="w-4 h-4" />
                        </button>
                        <button
                          onClick={() => navigate(`/app/courses/${course.id}/manage?tab=schedules`)}
                          className="p-2 text-indigo-500 hover:bg-indigo-500/10 rounded-lg transition-colors"
                          title={isRtl ? 'المواعيد والمعيدين' : 'Schedules & TAs'}
                        >
                          <Users className="w-4 h-4" />
                        </button>
                        <button
                          onClick={() => handleOpenEdit(course)}
                          className="p-2 text-textLight hover:text-primary transition-colors hover:bg-primary/10 rounded-lg"
                          title={isRtl ? 'تعديل المادة' : 'Edit Course'}
                        >
                          <Edit2 className="w-5 h-5" />
                        </button>
                        <button
                          onClick={() => handleDelete(course.id)}
                          className="p-2 text-textLight hover:text-danger transition-colors hover:bg-danger/10 rounded-lg"
                          title={t.common.delete}
                        >
                          <Trash2 className="w-5 h-5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      <CourseFormModal
        isOpen={isModalOpen}
        isEditing={!!editingCourse}
        formData={formData}
        setFormData={setFormData}
        onClose={() => setIsModalOpen(false)}
        onSubmit={handleSaveCourse}
        isSubmitting={isSubmitting}
        doctors={doctors}
        teachingAssistants={teachingAssistants}
        canManageTeachingAssistants={true}
      />
    </div>
  );
}
