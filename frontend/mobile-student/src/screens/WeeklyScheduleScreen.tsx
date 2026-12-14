import React, { useState, useEffect, useMemo } from 'react';
import {
  View, Text, StyleSheet, TouchableOpacity, ScrollView,
  ActivityIndicator, RefreshControl
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Plus, Clock, MapPin, Bell, FlaskConical, BookOpen, Calendar as CalendarIcon } from 'lucide-react-native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { RootStackParamList } from '../../App';
import { scheduleApi } from '../api/scheduleApi';
import { usePreferences } from '../context/PreferencesContext';
import { EmptyState } from '../components/EmptyState';

type WeeklyScheduleScreenNavigationProp = NativeStackNavigationProp<RootStackParamList, 'WeeklySchedule'>;

interface Props {
  navigation: WeeklyScheduleScreenNavigationProp;
}

const WEEK_ORDER = ['Saturday', 'Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday'] as const;

const DAY_LABELS: Record<string, { en: string; ar: string }> = {
  Saturday: { en: 'SAT', ar: 'سبت' },
  Sunday: { en: 'SUN', ar: 'أحد' },
  Monday: { en: 'MON', ar: 'إثنين' },
  Tuesday: { en: 'TUE', ar: 'ثلاثاء' },
  Wednesday: { en: 'WED', ar: 'أربعاء' },
  Thursday: { en: 'THU', ar: 'خميس' },
  Friday: { en: 'FRI', ar: 'جمعة' },
};

const FULL_DAY_AR: Record<string, string> = {
  Saturday: 'السبت',
  Sunday: 'الأحد',
  Monday: 'الإثنين',
  Tuesday: 'الثلاثاء',
  Wednesday: 'الأربعاء',
  Thursday: 'الخميس',
  Friday: 'الجمعة',
};

export default function WeeklyScheduleScreen({ navigation }: Props) {
  const insets = useSafeAreaInsets();
  const { colors, fonts, isRtl, t } = usePreferences();

  const [schedule, setSchedule] = useState<Record<string, any[]>>({});
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const todayName = new Date().toLocaleDateString('en-US', { weekday: 'long' });
  const [selectedDay, setSelectedDay] = useState<string>(todayName);

  const weekDates = useMemo(() => {
    const now = new Date();
    const jsDay = now.getDay(); // 0=Sun..6=Sat
    const satOffset = (jsDay + 1) % 7;
    const sat = new Date(now);
    sat.setDate(now.getDate() - satOffset);

    return WEEK_ORDER.map((key, idx) => {
      const d = new Date(sat);
      d.setDate(sat.getDate() + idx);
      return {
        key,
        dayNum: d.getDate(),
        shortLabel: isRtl ? DAY_LABELS[key].ar : DAY_LABELS[key].en,
      };
    });
  }, [isRtl]);

  const fetchSchedule = async () => {
    try {
      const response = await scheduleApi.getWeekly();
      setSchedule(response.data || {});
    } catch (err) {
      console.error('Fetch Schedule Error:', err);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    fetchSchedule();
    const unsubscribe = navigation.addListener('focus', () => {
      fetchSchedule();
    });
    return unsubscribe;
  }, [navigation]);

  const currentDayLectures = schedule[selectedDay] || [];
  const selectedDayDisplay = isRtl ? FULL_DAY_AR[selectedDay] || selectedDay : selectedDay;

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      {/* Clean Editorial Header */}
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
        <View style={{ flex: 1 }}>
          <Text style={{ color: colors.textMuted, fontFamily: fonts.medium, fontSize: 11.5, textAlign: isRtl ? 'right' : 'left' }}>
            {selectedDayDisplay}
          </Text>
          <Text style={[styles.headerTitle, { color: colors.textDefault, fontFamily: fonts.extraBold, textAlign: isRtl ? 'right' : 'left' }]}>
            {t.tabs.schedule}
          </Text>
        </View>

        <View style={{ flexDirection: isRtl ? 'row-reverse' : 'row', alignItems: 'center', gap: 8 }}>
          <TouchableOpacity onPress={() => navigation.navigate('ScheduleLecture')} style={[styles.addBtn, { backgroundColor: colors.primary }]}>
            <Plus size={15} color={colors.buttonText} />
            <Text style={{ color: colors.buttonText, fontFamily: fonts.bold, fontSize: 12 }}>{isRtl ? 'اختيار موعد' : 'Choose Time'}</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.iconButton, { backgroundColor: colors.surface, borderColor: colors.border }]}
            onPress={() => navigation.navigate('Notifications')}
          >
            <Bell size={17} color={colors.textDefault} />
          </TouchableOpacity>
        </View>
      </View>

      <ScrollView
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => {
              setRefreshing(true);
              fetchSchedule();
            }}
            tintColor={colors.primary}
          />
        }
      >
        {/* Real 7-Day Calendar Strip */}
        <View style={[styles.datesRow, isRtl && { flexDirection: 'row-reverse' }]}>
          {weekDates.map(item => {
            const active = selectedDay === item.key;
            const count = (schedule[item.key] || []).length;
            return (
              <TouchableOpacity
                key={item.key}
                activeOpacity={0.85}
                onPress={() => setSelectedDay(item.key)}
                style={[
                  styles.dateCard,
                  {
                    backgroundColor: active ? colors.primary : colors.surface,
                    borderColor: active ? colors.primary : colors.border,
                  },
                ]}
              >
                <Text
                  style={{
                    color: active ? colors.buttonText : colors.textMuted,
                    fontFamily: fonts.bold,
                    fontSize: 10,
                  }}
                >
                  {item.shortLabel}
                </Text>
                <Text
                  style={{
                    color: active ? colors.buttonText : colors.textDefault,
                    fontFamily: fonts.extraBold,
                    fontSize: 15,
                  }}
                >
                  {item.dayNum}
                </Text>
                <View
                  style={[
                    styles.dayDot,
                    {
                      backgroundColor: count > 0 ? (active ? colors.buttonText : colors.textMuted) : 'transparent',
                    },
                  ]}
                />
              </TouchableOpacity>
            );
          })}
        </View>

        {/* Day Summary Header */}
        <View style={[styles.dayHeaderRow, { flexDirection: isRtl ? 'row-reverse' : 'row' }]}>
          <Text style={{ color: colors.textDefault, fontFamily: fonts.bold, fontSize: 15 }}>
            {isRtl ? `محاضرات ${selectedDayDisplay}` : `${selectedDay} Sessions`}
          </Text>
          <Text style={{ color: colors.textMuted, fontFamily: fonts.medium, fontSize: 12 }}>
            {currentDayLectures.length} {isRtl ? 'حصة' : currentDayLectures.length === 1 ? 'session' : 'sessions'}
          </Text>
        </View>

        {/* Lectures List */}
        {loading ? (
          <View style={{ paddingVertical: 50, alignItems: 'center' }}>
            <ActivityIndicator color={colors.primary} size="large" />
          </View>
        ) : currentDayLectures.length === 0 ? (
          <EmptyState
            icon={<CalendarIcon size={28} color={colors.textMuted} strokeWidth={1.6} />}
            title={isRtl ? 'مفيش مواعيد في اليوم ده' : `No classes on ${selectedDay}`}
            subtitle={isRtl ? 'المواعيد الرسمية التي تختارها من المواعيد المتاحة ستظهر هنا.' : 'Official times you select from available course slots will appear here.'}
            ctaText={isRtl ? 'اختيار موعد رسمي' : 'Choose Official Time'}
            onCtaPress={() => navigation.navigate('ScheduleLecture')}
          />
        ) : (
          <View style={{ gap: 10 }}>
            {currentDayLectures.map((lecture: any, idx: number) => (
              <TouchableOpacity
                key={idx}
                activeOpacity={0.85}
                style={[styles.lectureCard, { backgroundColor: colors.surface, borderColor: colors.border, borderLeftColor: lecture.isLab ? colors.secondary : colors.primary, borderLeftWidth: 4, flexDirection: isRtl ? 'row-reverse' : 'row' }]}
                onPress={() => navigation.navigate('LectureDetails', { lecture })}
              >
                <View style={[styles.lectureIconBox, { backgroundColor: colors.surfaceElevated, borderColor: colors.border }]}>
                    {lecture.sessionKind === 'Section' || lecture.sessionKind === 'Lab' ? (
                    <FlaskConical color={colors.textDefault} size={18} />
                  ) : (
                    <BookOpen color={colors.textDefault} size={18} />
                  )}
                </View>

                <View style={{ flex: 1, gap: 4 }}>
                  <Text style={{ color: colors.textDefault, fontFamily: fonts.bold, fontSize: 15, textAlign: isRtl ? 'right' : 'left' }}>
                    {lecture.subjectName || lecture.courseName}
                  </Text>
                  <Text style={{ color: lecture.sessionKind === 'Section' || lecture.sessionKind === 'Lab' ? colors.secondary : colors.primary, fontFamily: fonts.bold, fontSize: 11, textAlign: isRtl ? 'right' : 'left' }}>{lecture.sessionKind === 'Section' || lecture.sessionKind === 'Lab' ? (isRtl ? 'سكشن' : 'SECTION') : (isRtl ? 'محاضرة' : 'LECTURE')}</Text>
                  <Text style={{ color: colors.textMuted, fontFamily: fonts.regular, fontSize: 12.5, textAlign: isRtl ? 'right' : 'left' }}>
                    {lecture.instructorName || (isRtl ? 'هيئة التدريس' : 'Instructor TBA')}
                  </Text>

                  <View style={[styles.lectureMetaRow, { flexDirection: isRtl ? 'row-reverse' : 'row' }]}>
                    <View style={[styles.metaChip, { backgroundColor: colors.surfaceElevated }]}>
                      <Clock size={11} color={colors.textMuted} />
                      <Text style={{ color: colors.textDefault, fontFamily: fonts.semiBold, fontSize: 11.5 }}>
                        {lecture.startTime} - {lecture.endTime}
                      </Text>
                    </View>
                    <View style={[styles.metaChip, { backgroundColor: colors.surfaceElevated }]}>
                      <MapPin size={11} color={colors.textMuted} />
                      <Text style={{ color: colors.textMuted, fontFamily: fonts.medium, fontSize: 11.5 }}>
                        {lecture.location || (isRtl ? 'قاعة' : 'TBA')}
                      </Text>
                    </View>
                  </View>
                </View>
              </TouchableOpacity>
            ))}
          </View>
        )}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  header: {
    paddingHorizontal: 18,
    paddingBottom: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  headerTitle: { fontSize: 20, letterSpacing: -0.3 },
  addBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 12,
    height: 36,
    borderRadius: 10,
  },
  iconButton: {
    width: 36,
    height: 36,
    borderRadius: 10,
    borderWidth: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  scrollContent: {
    paddingHorizontal: 18,
    paddingTop: 14,
    paddingBottom: 96,
    gap: 16,
  },
  datesRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: 6,
  },
  dateCard: {
    flex: 1,
    paddingVertical: 10,
    borderRadius: 12,
    borderWidth: 1,
    alignItems: 'center',
    gap: 4,
  },
  dayDot: {
    width: 4,
    height: 4,
    borderRadius: 2,
  },
  dayHeaderRow: {
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  lectureCard: {
    borderRadius: 14,
    borderWidth: 1,
    padding: 14,
    gap: 12,
    alignItems: 'flex-start',
  },
  lectureIconBox: {
    width: 40,
    height: 40,
    borderRadius: 10,
    borderWidth: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  lectureMetaRow: {
    flexWrap: 'wrap',
    gap: 8,
    marginTop: 4,
  },
  metaChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 7,
  },
});
