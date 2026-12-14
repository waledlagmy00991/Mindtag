import React, { useEffect, useMemo, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ScrollView,
  ActivityIndicator,
  Alert,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { X, Clock, MapPin, User, Check, Calendar, AlertCircle, BookOpen, FlaskConical } from 'lucide-react-native';
import { RootStackParamList } from '../../App';
import { usePreferences } from '../context/PreferencesContext';
import { scheduleApi } from '../api/scheduleApi';
import { workspaceApi } from '../api/workspaceApi';
import { EmptyState } from '../components/EmptyState';

type ScheduleLectureScreenNavigationProp = NativeStackNavigationProp<RootStackParamList, 'ScheduleLecture'>;

interface Props {
  navigation: ScheduleLectureScreenNavigationProp;
}

// Matches backend Mindtag.Core.Enums.DayOfWeek (Monday = 0 .. Sunday = 6)
const ENUM_DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'] as const;

const DAY_DISPLAY: Record<string, { en: string; ar: string }> = {
  Saturday: { en: 'Saturday', ar: 'السبت' },
  Sunday: { en: 'Sunday', ar: 'الأحد' },
  Monday: { en: 'Monday', ar: 'الإثنين' },
  Tuesday: { en: 'Tuesday', ar: 'الثلاثاء' },
  Wednesday: { en: 'Wednesday', ar: 'الأربعاء' },
  Thursday: { en: 'Thursday', ar: 'الخميس' },
  Friday: { en: 'Friday', ar: 'الجمعة' },
};

const normalizeDayKey = (dayOfWeek: number | string | undefined): string => {
  if (typeof dayOfWeek === 'number') {
    return ENUM_DAYS[dayOfWeek] || 'Saturday';
  }
  if (typeof dayOfWeek === 'string') {
    const asNum = Number(dayOfWeek);
    if (!Number.isNaN(asNum) && ENUM_DAYS[asNum]) {
      return ENUM_DAYS[asNum];
    }
    return dayOfWeek;
  }
  return 'Saturday';
};

const formatTime = (value?: string | null): string => {
  if (!value) return '--:--';
  return value.slice(0, 5);
};

const toMinutes = (hhmm: string): number => {
  const [h, m] = hhmm.split(':').map(n => parseInt(n, 10));
  if (Number.isNaN(h) || Number.isNaN(m)) return 0;
  return h * 60 + m;
};

export default function ScheduleLectureScreen({ navigation }: Props) {
  const insets = useSafeAreaInsets();
  const { colors, fonts, isRtl } = usePreferences();

  const [courses, setCourses] = useState<any[]>([]);
  const [weeklySchedule, setWeeklySchedule] = useState<Record<string, any[]>>({});
  const [selectedCourseId, setSelectedCourseId] = useState<string | null>(null);
  const [sessionKind, setSessionKind] = useState<'Lecture' | 'Section'>('Lecture');
  const [selectedScheduleId, setSelectedScheduleId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const loadData = async () => {
    setLoading(true);
    try {
      const [coursesRes, weeklyRes] = await Promise.all([
        workspaceApi.getMyCourses(),
        scheduleApi.getWeekly().catch(() => ({ data: {} })),
      ]);
      const list: any[] = coursesRes?.data || [];
      setCourses(list);
      setWeeklySchedule(weeklyRes?.data || {});

      if (list.length > 0) {
        const firstWithSlots = list.find(c => Array.isArray(c.schedules) && c.schedules.length > 0);
        setSelectedCourseId((firstWithSlots || list[0]).id);
      }
    } catch {
      Alert.alert(
        isRtl ? 'تعذر التحميل' : 'Load Failed',
        isRtl ? 'حدث خطأ أثناء تحميل المواد والمواعيد المتاحة.' : 'Could not load enrolled courses and schedules.'
      );
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const selectedCourse = useMemo(
    () => courses.find(c => c.id === selectedCourseId) || null,
    [courses, selectedCourseId]
  );

  const existingSlots = useMemo(() => {
    const flat: Array<{
      courseId?: string;
      sessionKind?: string;
      dayKey: string;
      startMin: number;
      endMin: number;
      startTime: string;
    }> = [];
    Object.entries(weeklySchedule).forEach(([dayKey, items]) => {
      (items || []).forEach((item: any) => {
        const st = formatTime(item.startTime);
        const et = formatTime(item.endTime);
        flat.push({
          courseId: item.courseId,
          sessionKind: item.sessionKind,
          dayKey: normalizeDayKey(item.dayOfWeek ?? dayKey),
          startMin: toMinutes(st),
          endMin: toMinutes(et),
          startTime: st,
        });
      });
    });
    return flat;
  }, [weeklySchedule, selectedCourseId, sessionKind]);

  const availableSlots = useMemo(() => {
    if (!selectedCourse || !Array.isArray(selectedCourse.schedules)) return [];
    return selectedCourse.schedules.map((s: any) => {
      const dayKey = normalizeDayKey(s.dayOfWeek);
      const startTime = formatTime(s.startTime);
      const endTime = formatTime(s.endTime);
      const startMin = toMinutes(startTime);
      const endMin = toMinutes(endTime);

      const alreadyAdded = existingSlots.some(e => e.courseId === selectedCourse.id && e.sessionKind === sessionKind);
      const hasConflict =
        !alreadyAdded &&
        existingSlots.some(
          e => e.dayKey === dayKey && e.startMin < endMin && e.endMin > startMin
        );

      return {
        ...s,
        dayKey,
        dayLabel: isRtl ? DAY_DISPLAY[dayKey]?.ar || dayKey : DAY_DISPLAY[dayKey]?.en || dayKey,
        startTime,
        endTime,
        alreadyAdded,
        hasConflict,
      };
    });
  }, [selectedCourse, existingSlots, isRtl]);

  const handleSelectCourse = (courseId: string) => {
    setSelectedCourseId(courseId);
    setSelectedScheduleId(null);
  };

  const selectedKindExists = existingSlots.some(slot => slot.courseId === selectedCourseId && slot.sessionKind === sessionKind);

  const handleSave = async () => {
    if (!selectedScheduleId) {
      Alert.alert(
        isRtl ? 'اختر موعداً' : 'Select a Time Slot',
        isRtl
          ? 'اختر أحد المواعيد المتاحة التي أضافها دكتور المادة.'
          : 'Please choose one of the available times provided by the instructor.'
      );
      return;
    }

    setSaving(true);
    try {
      await scheduleApi.createSlot({ courseScheduleId: selectedScheduleId, sessionKind });
      navigation.goBack();
    } catch (err: any) {
      Alert.alert(
        isRtl ? 'تعذر الحفظ' : 'Could Not Add',
        err.response?.data?.error?.message ||
          err.message ||
          (isRtl ? 'حدث خطأ أثناء إضافة الموعد لجدولك.' : 'Could not add this slot to your schedule.')
      );
    } finally {
      setSaving(false);
    }
  };

  const instructorDisplay = selectedCourse
    ? `${selectedCourse.doctorTitle ? selectedCourse.doctorTitle + ' ' : ''}${selectedCourse.doctorName || ''}`.trim()
    : '';

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      <View
        style={[
          styles.header,
          {
            paddingTop: Math.max(insets.top, 14),
            borderBottomColor: colors.border,
            flexDirection: isRtl ? 'row-reverse' : 'row',
          },
        ]}
      >
        <TouchableOpacity
          onPress={() => navigation.goBack()}
          style={[styles.closeBtn, { backgroundColor: colors.surface, borderColor: colors.border }]}
        >
          <X color={colors.textDefault} size={18} />
        </TouchableOpacity>
        <Text style={{ color: colors.textDefault, fontFamily: fonts.extraBold, fontSize: 17 }}>
          {isRtl ? 'اختيار موعد من الجدول' : 'Choose Class Time'}
        </Text>
        <View style={{ width: 36 }} />
      </View>

      {loading ? (
        <View style={styles.centerBox}>
          <ActivityIndicator color={colors.primary} size="large" />
        </View>
      ) : courses.length === 0 ? (
        <View style={styles.emptyWrap}>
          <EmptyState
            icon={<Calendar size={28} color={colors.textMuted} strokeWidth={1.6} />}
            title={isRtl ? 'لست مسجلاً في أي مادة بعد' : 'No Enrolled Courses'}
            subtitle={
              isRtl
                ? 'سجّل في موادك أولاً لتظهر لك المواعيد المتاحة التي أضافها دكاترة المواد.'
                : 'Enroll in a course first so you can pick from the schedule times provided by its instructor.'
            }
            ctaText={isRtl ? 'تصفح المواد' : 'Browse Courses'}
            onCtaPress={() => navigation.replace('FindCourses')}
          />
        </View>
      ) : (
        <ScrollView
          contentContainerStyle={[styles.scrollContent, { paddingBottom: Math.max(insets.bottom, 28) }]}
          showsVerticalScrollIndicator={false}
        >
          {/* Step 1: Pick Enrolled Course */}
          <View style={styles.section}>
            <Text
              style={[
                styles.sectionLabel,
                { color: colors.textMuted, fontFamily: fonts.bold, textAlign: isRtl ? 'right' : 'left' },
              ]}
            >
              {isRtl ? '١. اختر المادة' : '1. SELECT COURSE'}
            </Text>

            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={[styles.chipsRow, isRtl && { flexDirection: 'row-reverse' }]}
            >
              {courses.map(c => {
                const active = selectedCourseId === c.id;
                const slotCount = Array.isArray(c.schedules) ? c.schedules.length : 0;
                return (
                  <TouchableOpacity
                    key={c.id}
                    activeOpacity={0.85}
                    onPress={() => handleSelectCourse(c.id)}
                    style={[
                      styles.courseCardChip,
                      {
                        backgroundColor: active ? colors.primary : colors.surface,
                        borderColor: active ? colors.primary : colors.border,
                      },
                    ]}
                  >
                    <Text
                      style={{
                        color: active ? colors.buttonText : colors.textDefault,
                        fontFamily: fonts.extraBold,
                        fontSize: 13,
                      }}
                    >
                      {c.code}
                    </Text>
                    <Text
                      numberOfLines={1}
                      style={{
                        color: active ? colors.buttonText : colors.textMuted,
                        fontFamily: fonts.medium,
                        fontSize: 11.5,
                        maxWidth: 140,
                      }}
                    >
                      {c.name}
                    </Text>
                    <Text
                      style={{
                        color: active ? colors.buttonText : colors.textMuted,
                        fontFamily: fonts.semiBold,
                        fontSize: 10.5,
                        opacity: active ? 0.85 : 0.75,
                      }}
                    >
                      {isRtl ? `${slotCount} موعد متاح` : `${slotCount} ${slotCount === 1 ? 'slot' : 'slots'}`}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </ScrollView>
          </View>

          <View style={styles.section}>
            <Text style={[styles.sectionLabel, { color: colors.textMuted, fontFamily: fonts.bold, textAlign: isRtl ? 'right' : 'left' }]}>
              {isRtl ? 'نوع الموعد' : 'CLASS TYPE'}
            </Text>
            <View style={{ flexDirection: isRtl ? 'row-reverse' : 'row', gap: 10 }}>
              {(['Lecture', 'Section'] as const).map(kind => {
                const active = sessionKind === kind;
                const isSection = kind === 'Section';
                return <TouchableOpacity key={kind} onPress={() => setSessionKind(kind)} style={{ flex: 1, borderWidth: 1, borderColor: active ? (isSection ? colors.secondary : colors.primary) : colors.border, borderRadius: 14, padding: 13, backgroundColor: active ? (isSection ? colors.transparentPurple : colors.transparentCyan) : colors.surface, flexDirection: isRtl ? 'row-reverse' : 'row', alignItems: 'center', justifyContent: 'center', gap: 8 }}>
                  {isSection ? <FlaskConical size={17} color={active ? colors.secondary : colors.textMuted} /> : <BookOpen size={17} color={active ? colors.primary : colors.textMuted} />}
                  <Text style={{ fontFamily: fonts.bold, color: active ? (isSection ? colors.secondary : colors.primary) : colors.textMuted }}>{isSection ? (isRtl ? 'سكشن' : 'Section') : (isRtl ? 'محاضرة' : 'Lecture')}</Text>
                </TouchableOpacity>;
              })}
            </View>
          </View>

          {/* Selected Course Summary */}
          {selectedCourse && (
            <View style={[styles.courseBanner, { backgroundColor: colors.surface, borderColor: colors.border }]}>
              <Text
                style={{
                  color: colors.textDefault,
                  fontFamily: fonts.bold,
                  fontSize: 15.5,
                  textAlign: isRtl ? 'right' : 'left',
                }}
              >
                {selectedCourse.code} — {selectedCourse.name}
              </Text>
              <View style={[styles.instructorRow, { flexDirection: isRtl ? 'row-reverse' : 'row' }]}>
                <User size={14} color={colors.textMuted} />
                <Text style={{ color: colors.textMuted, fontFamily: fonts.medium, fontSize: 12.5 }}>
                  {instructorDisplay || (isRtl ? 'دكتور المادة' : 'Course Instructor')}
                </Text>
              </View>
            </View>
          )}

          {/* Step 2: Pick from Doctor-Provided Slots ONLY */}
          <View style={styles.section}>
            <Text
              style={[
                styles.sectionLabel,
                { color: colors.textMuted, fontFamily: fonts.bold, textAlign: isRtl ? 'right' : 'left' },
              ]}
            >
              {isRtl ? '٢. المواعيد المتاحة من الدكتور' : '2. AVAILABLE TIMES BY INSTRUCTOR'}
            </Text>

            {selectedKindExists && <View style={[styles.noSlotsCard, { backgroundColor: colors.transparentPurple, borderColor: colors.secondary }]}><AlertCircle size={19} color={colors.secondary} /><Text style={{ flex: 1, color: colors.textDefault, fontFamily: fonts.medium, textAlign: isRtl ? 'right' : 'left' }}>{isRtl ? `تم اختيار موعد أسبوعي للمادة بالفعل.` : 'A weekly time is already selected for this course.'}</Text></View>}

            {availableSlots.length === 0 ? (
              <View style={[styles.noSlotsCard, { backgroundColor: colors.surface, borderColor: colors.border }]}>
                <AlertCircle size={22} color={colors.textMuted} strokeWidth={1.7} />
                <Text
                  style={{
                    color: colors.textDefault,
                    fontFamily: fonts.bold,
                    fontSize: 14.5,
                    textAlign: 'center',
                  }}
                >
                  {isRtl ? 'لا توجد مواعيد متاحة حالياً' : 'No Available Times Yet'}
                </Text>
                <Text
                  style={{
                    color: colors.textMuted,
                    fontFamily: fonts.regular,
                    fontSize: 13,
                    textAlign: 'center',
                    lineHeight: 19,
                  }}
                >
                  {isRtl
                    ? 'دكتور المادة لم يضف مواعيد محاضرات أو سكاشن لهذه المادة بعد. ستظهر المواعيد هنا فور إضافتها.'
                    : 'The instructor has not added any available lecture times for this course yet.'}
                </Text>
              </View>
            ) : (
              <View style={{ gap: 10 }}>
                {availableSlots.map((slot: any) => {
                  const isSelected = selectedScheduleId === slot.id;
                  const disabled = selectedKindExists || slot.alreadyAdded || slot.hasConflict;

                  return (
                    <TouchableOpacity
                      key={slot.id}
                      activeOpacity={disabled ? 1 : 0.85}
                      disabled={disabled}
                      onPress={() => setSelectedScheduleId(slot.id)}
                      style={[
                        styles.slotCard,
                        {
                          backgroundColor: isSelected ? colors.primary : colors.surface,
                          borderColor: isSelected ? colors.primary : colors.border,
                          opacity: disabled ? 0.55 : 1,
                          flexDirection: isRtl ? 'row-reverse' : 'row',
                        },
                      ]}
                    >
                      <View style={{ flex: 1, gap: 6 }}>
                        <View
                          style={[
                            styles.slotTopRow,
                            { flexDirection: isRtl ? 'row-reverse' : 'row' },
                          ]}
                        >
                          <Text
                            style={{
                              color: isSelected ? colors.buttonText : colors.textDefault,
                              fontFamily: fonts.extraBold,
                              fontSize: 15,
                            }}
                          >
                            {slot.dayLabel} · {sessionKind === 'Section' ? (isRtl ? 'سكشن' : 'Section') : (isRtl ? 'محاضرة' : 'Lecture')}
                          </Text>

                          {slot.alreadyAdded && (
                            <View style={[styles.statusBadge, { backgroundColor: colors.surfaceElevated }]}>
                              <Text style={{ color: colors.textMuted, fontFamily: fonts.bold, fontSize: 10.5 }}>
                                {isRtl ? 'مضاف بجدولك' : 'Added'}
                              </Text>
                            </View>
                          )}
                          {slot.hasConflict && (
                            <View style={[styles.statusBadge, { backgroundColor: `${colors.danger}18` }]}>
                              <Text style={{ color: colors.danger, fontFamily: fonts.bold, fontSize: 10.5 }}>
                                {isRtl ? 'تعارض وقت' : 'Conflict'}
                              </Text>
                            </View>
                          )}
                        </View>

                        <View
                          style={[
                            styles.slotMetaRow,
                            { flexDirection: isRtl ? 'row-reverse' : 'row' },
                          ]}
                        >
                          <View style={[styles.metaItem, { flexDirection: isRtl ? 'row-reverse' : 'row' }]}>
                            <Clock size={13} color={isSelected ? colors.buttonText : colors.textMuted} />
                            <Text
                              style={{
                                color: isSelected ? colors.buttonText : colors.textDefault,
                                fontFamily: fonts.semiBold,
                                fontSize: 13,
                              }}
                            >
                              {slot.startTime} - {slot.endTime}
                            </Text>
                          </View>

                          <View style={[styles.metaItem, { flexDirection: isRtl ? 'row-reverse' : 'row' }]}>
                            <MapPin size={13} color={isSelected ? colors.buttonText : colors.textMuted} />
                            <Text
                              style={{
                                color: isSelected ? colors.buttonText : colors.textMuted,
                                fontFamily: fonts.medium,
                                fontSize: 12.5,
                              }}
                            >
                              {slot.room || (isRtl ? 'القاعة غير محددة' : 'Room TBA')}
                            </Text>
                          </View>
                        </View>
                      </View>

                      <View
                        style={[
                          styles.radioCircle,
                          {
                            borderColor: isSelected ? colors.buttonText : colors.border,
                            backgroundColor: isSelected ? colors.buttonText : 'transparent',
                          },
                        ]}
                      >
                        {isSelected && <Check size={13} color={colors.primary} strokeWidth={3} />}
                      </View>
                    </TouchableOpacity>
                  );
                })}
              </View>
            )}
          </View>

          {/* Actions */}
          <View style={styles.actionsWrap}>
            <TouchableOpacity
              activeOpacity={0.85}
              onPress={handleSave}
              disabled={saving || !selectedScheduleId}
              style={[
                styles.saveBtn,
                {
                  backgroundColor: colors.primary,
                  opacity: saving || !selectedScheduleId ? 0.5 : 1,
                },
              ]}
            >
              {saving ? (
                <ActivityIndicator color={colors.buttonText} />
              ) : (
                <>
                  <Check color={colors.buttonText} size={18} />
                  <Text style={{ color: colors.buttonText, fontFamily: fonts.bold, fontSize: 15 }}>
                    {isRtl ? 'تأكيد الموعد وإضافته للجدول' : 'Confirm & Add to Schedule'}
                  </Text>
                </>
              )}
            </TouchableOpacity>

            <TouchableOpacity
              onPress={() => navigation.goBack()}
              style={[styles.cancelBtn, { backgroundColor: colors.surface, borderColor: colors.border }]}
            >
              <Text style={{ color: colors.textMuted, fontFamily: fonts.semiBold, fontSize: 14 }}>
                {isRtl ? 'إلغاء' : 'Cancel'}
              </Text>
            </TouchableOpacity>
          </View>
        </ScrollView>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  header: {
    paddingHorizontal: 18,
    paddingBottom: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  closeBtn: {
    width: 36,
    height: 36,
    borderRadius: 10,
    borderWidth: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  centerBox: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  emptyWrap: { flex: 1, justifyContent: 'center', padding: 20 },
  scrollContent: { padding: 18, gap: 16 },
  section: { gap: 10 },
  sectionLabel: { fontSize: 11.5, letterSpacing: 0.4 },
  chipsRow: { gap: 10, paddingVertical: 2 },
  courseCardChip: {
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 12,
    borderWidth: 1,
    gap: 3,
    minWidth: 125,
  },
  courseBanner: {
    borderRadius: 13,
    borderWidth: 1,
    padding: 14,
    gap: 6,
  },
  instructorRow: { alignItems: 'center', gap: 6 },
  noSlotsCard: {
    borderRadius: 14,
    borderWidth: 1,
    padding: 22,
    alignItems: 'center',
    gap: 8,
  },
  slotCard: {
    borderRadius: 14,
    borderWidth: 1,
    padding: 15,
    alignItems: 'center',
    gap: 12,
  },
  slotTopRow: { alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  statusBadge: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
  },
  slotMetaRow: { alignItems: 'center', gap: 14, flexWrap: 'wrap' },
  metaItem: { alignItems: 'center', gap: 5 },
  radioCircle: {
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 1.5,
    justifyContent: 'center',
    alignItems: 'center',
  },
  actionsWrap: { marginTop: 8, gap: 10 },
  saveBtn: {
    height: 50,
    borderRadius: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  cancelBtn: {
    height: 46,
    borderRadius: 12,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
