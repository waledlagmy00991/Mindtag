import React from 'react';
import { BookOpen, Clock, MapPin, Plus, Trash2, Users, X, Check } from 'lucide-react';
import { useTranslation } from '../i18n/translations';

export interface CourseScheduleSlot {
  dayOfWeek: number;
  startTime: string;
  endTime: string;
  room?: string;
}

export interface CourseFormState {
  code: string;
  name: string;
  creditHours: number;
  description: string;
  doctorId?: string;
  teachingAssistantIds?: string[];
  schedules: CourseScheduleSlot[];
}

export interface DoctorOption {
  id: string;
  fullName: string;
  title?: string;
}

export interface TeachingAssistantOption {
  id: string;
  fullName: string;
  email: string;
  title?: string;
  department?: string;
}

interface CourseFormModalProps {
  isOpen: boolean;
  isEditing: boolean;
  formData: CourseFormState;
  setFormData: React.Dispatch<React.SetStateAction<CourseFormState>>;
  onClose: () => void;
  onSubmit: (e: React.FormEvent) => void;
  isSubmitting: boolean;
  doctors?: DoctorOption[];
  teachingAssistants?: TeachingAssistantOption[];
  ownerReadOnlyName?: string;
  canManageTeachingAssistants?: boolean;
}

export default function CourseFormModal({
  isOpen,
  isEditing,
  formData,
  setFormData,
  onClose,
  onSubmit,
  isSubmitting,
  doctors,
  teachingAssistants,
  ownerReadOnlyName,
  canManageTeachingAssistants = true,
}: CourseFormModalProps) {
  const { t, isRtl } = useTranslation();

  if (!isOpen) return null;

  const addSchedule = () => {
    setFormData(prev => ({
      ...prev,
      schedules: [...prev.schedules, { dayOfWeek: 0, startTime: '10:00', endTime: '12:00', room: '' }],
    }));
  };

  const removeSchedule = (idx: number) => {
    setFormData(prev => ({
      ...prev,
      schedules: prev.schedules.filter((_, i) => i !== idx),
    }));
  };

  const updateSchedule = (idx: number, field: keyof CourseScheduleSlot, value: string | number) => {
    setFormData(prev => {
      const updated = [...prev.schedules];
      updated[idx] = { ...updated[idx], [field]: value };
      return { ...prev, schedules: updated };
    });
  };

  const toggleTa = (taId: string) => {
    setFormData(prev => {
      const current = prev.teachingAssistantIds || [];
      const exists = current.includes(taId);
      return {
        ...prev,
        teachingAssistantIds: exists ? current.filter(id => id !== taId) : [...current, taId],
      };
    });
  };

  const inputClass =
    'w-full min-w-0 px-3.5 py-2.5 rounded-xl border border-borderSubtle bg-surfaceMuted text-textMain text-sm outline-none transition focus:border-primary focus:ring-2 focus:ring-primary/25';

  const selectedTaIds = formData.teachingAssistantIds || [];

  return (
    <div className="fixed inset-0 bg-black/60 backdrop-blur-sm flex items-center justify-center z-50 p-4">
      <form
        onSubmit={onSubmit}
        className="bg-surface border border-borderSubtle rounded-2xl shadow-2xl w-full max-w-xl max-h-[90vh] flex flex-col overflow-hidden"
      >
        {/* Fixed Header */}
        <div className="shrink-0 px-6 py-4 border-b border-borderSubtle bg-surfaceMuted/50 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-primary/15 text-primary flex items-center justify-center shrink-0">
              <BookOpen className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h2 className="text-lg font-bold text-textMain truncate">
                {isEditing ? t.dashboard.editCourse : t.dashboard.addCourse}
              </h2>
              <p className="text-xs text-textLight truncate">
                {isRtl
                  ? 'حدّد بيانات المادة، دكتور المادة، المعيدين، ومواعيد المحاضرات'
                  : 'Configure course details, doctor, teaching assistants, and weekly slots'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t.common.close}
            className="w-8 h-8 rounded-lg flex items-center justify-center text-textLight hover:text-textMain hover:bg-surfaceMuted transition shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 overflow-y-auto overflow-x-hidden p-6 space-y-5">
          {!isEditing ? (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div className="sm:col-span-2">
                <label className="block text-xs font-bold text-textLight uppercase tracking-wide mb-1.5">
                  {t.dashboard.courseCode}
                </label>
                <input
                  required
                  type="text"
                  placeholder="CS101"
                  value={formData.code}
                  onChange={e => setFormData(prev => ({ ...prev, code: e.target.value }))}
                  className={`${inputClass} uppercase`}
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-textLight uppercase tracking-wide mb-1.5">
                  {t.dashboard.creditHours}
                </label>
                <input
                  required
                  type="number"
                  min={1}
                  max={10}
                  value={formData.creditHours}
                  onChange={e =>
                    setFormData(prev => ({ ...prev, creditHours: parseInt(e.target.value || '1', 10) }))
                  }
                  className={inputClass}
                />
              </div>
            </div>
          ) : null}

          <div className={isEditing ? 'grid grid-cols-1 sm:grid-cols-3 gap-4' : ''}>
            <div className={isEditing ? 'sm:col-span-2' : ''}>
              <label className="block text-xs font-bold text-textLight uppercase tracking-wide mb-1.5">
                {t.dashboard.courseName}
              </label>
              <input
                required
                type="text"
                placeholder={isRtl ? 'مثال: مقدمة في علوم الحاسب' : 'e.g. Introduction to Computer Science'}
                value={formData.name}
                onChange={e => setFormData(prev => ({ ...prev, name: e.target.value }))}
                className={inputClass}
              />
            </div>

            {isEditing && (
              <div>
                <label className="block text-xs font-bold text-textLight uppercase tracking-wide mb-1.5">
                  {t.dashboard.creditHours}
                </label>
                <input
                  required
                  type="number"
                  min={1}
                  max={10}
                  value={formData.creditHours}
                  onChange={e =>
                    setFormData(prev => ({ ...prev, creditHours: parseInt(e.target.value || '1', 10) }))
                  }
                  className={inputClass}
                />
              </div>
            )}
          </div>

          {/* Doctor Selection (Admin: Create & Edit) OR Read-only Owner Badge (Doctor) */}
          {doctors && doctors.length > 0 ? (
            <div>
              <label className="block text-xs font-bold text-textLight uppercase tracking-wide mb-1.5">
                {isRtl ? 'دكتور المادة المسؤول' : 'Assigned Course Doctor'}
              </label>
              <select
                required
                value={formData.doctorId || ''}
                onChange={e => setFormData(prev => ({ ...prev, doctorId: e.target.value }))}
                className={inputClass}
              >
                <option value="" disabled>
                  {isRtl ? 'اختار الدكتور المسؤول عن المادة' : 'Select Course Doctor'}
                </option>
                {doctors.map(d => (
                  <option key={d.id} value={d.id}>
                    {d.title ? `${d.title} ` : ''}
                    {d.fullName}
                  </option>
                ))}
              </select>
            </div>
          ) : ownerReadOnlyName ? (
            <div className="px-3.5 py-2.5 rounded-xl bg-surfaceMuted/70 border border-borderSubtle text-xs flex items-center justify-between">
              <span className="text-textLight font-semibold">
                {isRtl ? 'دكتور المادة المسؤول:' : 'Course Owner Doctor:'}
              </span>
              <span className="font-bold text-textMain">{ownerReadOnlyName}</span>
            </div>
          ) : null}

          {/* Teaching Assistants Picker (Admin & Owning Doctor ONLY) */}
          {canManageTeachingAssistants && teachingAssistants && (
            <div>
              <div className="flex items-center justify-between gap-2 mb-2">
                <label className="text-xs font-bold text-textLight uppercase tracking-wide flex items-center gap-1.5">
                  <Users className="w-3.5 h-3.5 text-primary" />
                  {isRtl ? 'تعيين المعيدين للمادة (اختياري)' : 'Assign Teaching Assistants (Optional)'}
                </label>
                <span className="text-[11px] font-semibold text-primary">
                  {selectedTaIds.length} {isRtl ? 'محدد' : 'selected'}
                </span>
              </div>
              {teachingAssistants.length === 0 ? (
                <p className="text-xs text-textLight px-3 py-2.5 rounded-xl border border-dashed border-borderSubtle">
                  {isRtl ? 'لا يوجد حسابات معيدين مسجلة حالياً.' : 'No Teaching Assistant accounts registered yet.'}
                </p>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-40 overflow-y-auto p-1">
                  {teachingAssistants.map(ta => {
                    const checked = selectedTaIds.includes(ta.id);
                    return (
                      <button
                        key={ta.id}
                        type="button"
                        onClick={() => toggleTa(ta.id)}
                        className={`flex items-center justify-between gap-2 px-3 py-2 rounded-xl border text-start transition text-xs ${
                          checked
                            ? 'bg-primary/10 border-primary text-textMain font-bold'
                            : 'bg-surfaceMuted/50 border-borderSubtle text-textLight hover:text-textMain'
                        }`}
                      >
                        <div className="min-w-0">
                          <p className="truncate font-semibold text-textMain">
                            {ta.title ? `${ta.title} ` : ''}
                            {ta.fullName}
                          </p>
                          <p className="truncate text-[10.5px] opacity-80">{ta.email}</p>
                        </div>
                        <span
                          className={`w-4 h-4 rounded flex items-center justify-center border shrink-0 ${
                            checked ? 'bg-primary border-primary text-white' : 'border-borderSubtle'
                          }`}
                        >
                          {checked && <Check className="w-3 h-3" />}
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          <div>
            <label className="block text-xs font-bold text-textLight uppercase tracking-wide mb-1.5">
              {t.dashboard.description}
            </label>
            <textarea
              rows={3}
              placeholder={isRtl ? 'وصف مختصر لمحتوى المادة...' : 'Short overview of the course...'}
              value={formData.description}
              onChange={e => setFormData(prev => ({ ...prev, description: e.target.value }))}
              className={`${inputClass} resize-none`}
            />
          </div>

          {/* Weekly Schedules */}
          <div className="border-t border-borderSubtle pt-5">
            <div className="flex items-center justify-between gap-2 mb-3">
              <div className="flex items-center gap-2">
                <Clock className="w-4 h-4 text-primary" />
                <label className="text-xs font-bold text-textMain uppercase tracking-wide">
                  {t.dashboard.schedules}
                </label>
              </div>
              <button
                type="button"
                onClick={addSchedule}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-primary/10 text-primary hover:bg-primary/20 text-xs font-bold transition"
              >
                <Plus className="w-3.5 h-3.5" />
                {t.dashboard.addSlot}
              </button>
            </div>

            <div className="space-y-3">
              {formData.schedules.map((slot, idx) => (
                <div
                  key={idx}
                  className="p-3.5 rounded-xl bg-surfaceMuted/60 border border-borderSubtle space-y-3"
                >
                  <div className="flex items-center gap-2.5">
                    <select
                      value={slot.dayOfWeek}
                      onChange={e => updateSchedule(idx, 'dayOfWeek', parseInt(e.target.value, 10))}
                      className="flex-1 min-w-0 px-3 py-2 rounded-lg border border-borderSubtle bg-surface text-textMain text-sm font-medium outline-none focus:border-primary focus:ring-2 focus:ring-primary/25"
                    >
                      {t.dashboard.days.map((d, i) => (
                        <option key={i} value={i}>
                          {d}
                        </option>
                      ))}
                    </select>

                    <div className="relative flex-1 min-w-0">
                      <MapPin className="w-3.5 h-3.5 text-textLight absolute start-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        type="text"
                        placeholder={isRtl ? 'القاعة / اللاب' : 'Room / Hall'}
                        value={slot.room || ''}
                        onChange={e => updateSchedule(idx, 'room', e.target.value)}
                        className="w-full min-w-0 ps-8 pe-3 py-2 rounded-lg border border-borderSubtle bg-surface text-textMain text-sm outline-none focus:border-primary focus:ring-2 focus:ring-primary/25"
                      />
                    </div>

                    <button
                      type="button"
                      onClick={() => removeSchedule(idx)}
                      title={t.common.delete}
                      className="p-2 rounded-lg text-danger hover:bg-danger/10 transition shrink-0"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div className="min-w-0">
                      <span className="block text-[11px] font-semibold text-textLight mb-1">
                        {isRtl ? 'من الساعة' : 'Start Time'}
                      </span>
                      <input
                        type="time"
                        required
                        value={slot.startTime}
                        onChange={e => updateSchedule(idx, 'startTime', e.target.value)}
                        className="w-full min-w-0 px-3 py-2 rounded-lg border border-borderSubtle bg-surface text-textMain text-sm outline-none focus:border-primary focus:ring-2 focus:ring-primary/25"
                      />
                    </div>
                    <div className="min-w-0">
                      <span className="block text-[11px] font-semibold text-textLight mb-1">
                        {isRtl ? 'إلى الساعة' : 'End Time'}
                      </span>
                      <input
                        type="time"
                        required
                        value={slot.endTime}
                        onChange={e => updateSchedule(idx, 'endTime', e.target.value)}
                        className="w-full min-w-0 px-3 py-2 rounded-lg border border-borderSubtle bg-surface text-textMain text-sm outline-none focus:border-primary focus:ring-2 focus:ring-primary/25"
                      />
                    </div>
                  </div>
                </div>
              ))}

              {formData.schedules.length === 0 && (
                <div className="p-4 rounded-xl border border-dashed border-borderSubtle text-center text-xs text-textLight">
                  {t.dashboard.noSchedules}
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Fixed Footer */}
        <div className="shrink-0 px-6 py-4 border-t border-borderSubtle bg-surfaceMuted/40 flex items-center justify-end gap-3">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2.5 rounded-xl text-sm font-medium text-textLight hover:text-textMain hover:bg-surfaceMuted transition"
          >
            {t.common.cancel}
          </button>
          <button
            type="submit"
            disabled={isSubmitting}
            className="px-5 py-2.5 rounded-xl text-sm font-bold bg-primary text-white hover:bg-primary/90 disabled:opacity-60 transition shadow-sm"
          >
            {isSubmitting ? t.common.saving : t.dashboard.saveCourse}
          </button>
        </div>
      </form>
    </div>
  );
}
