import React from 'react';
import { View, Text, StyleSheet, ScrollView, TouchableOpacity } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ArrowLeft, Calendar, MapPin, ScanLine } from 'lucide-react-native';
import { usePreferences } from '../context/PreferencesContext';

export const LectureDetailsScreen = ({ navigation, route }: any) => {
  const insets = useSafeAreaInsets();
  const { colors, fonts, isRtl, t } = usePreferences();

  const lecture = route?.params?.lecture || {
    courseName: 'Software Engineering',
    instructorName: 'Faculty Instructor',
    startTime: '09:00',
    endTime: '11:00',
    location: 'Hall A',
    attendanceRate: 100,
    totalSessions: 0,
    attendedSessions: 0,
    missedSessions: 0,
  };

  const rate = Math.round(lecture.attendanceRate ?? 100);
  const rateColor = rate >= 75 ? colors.success : colors.danger;
  const initials = (lecture.instructorName || 'M')
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((n: string) => n[0].toUpperCase())
    .join('');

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
          style={[styles.backBtn, { backgroundColor: colors.surface, borderColor: colors.border }]}
          onPress={() => navigation.goBack()}
        >
          <ArrowLeft color={colors.textDefault} size={18} style={isRtl ? { transform: [{ rotate: '180deg' }] } : undefined} />
        </TouchableOpacity>
        <Text style={{ color: colors.textDefault, fontFamily: fonts.extraBold, fontSize: 17 }}>
          {isRtl ? 'تفاصيل المحاضرة' : 'Class Details'}
        </Text>
        <View style={{ width: 36 }} />
      </View>

      <ScrollView
        contentContainerStyle={[styles.scrollContent, { paddingBottom: Math.max(insets.bottom, 28) }]}
        showsVerticalScrollIndicator={false}
      >
        {/* Title & Instructor */}
        <View style={[styles.heroCard, { backgroundColor: colors.surface, borderColor: colors.border }]}>
          {lecture.isLive && (
            <View style={[styles.liveBadge, { backgroundColor: `${colors.success}16`, borderColor: `${colors.success}35` }]}>
              <View style={[styles.liveDot, { backgroundColor: colors.success }]} />
              <Text style={{ color: colors.success, fontFamily: fonts.bold, fontSize: 10.5 }}>
                {isRtl ? 'شغال دلوقتي' : 'LIVE NOW'}
              </Text>
            </View>
          )}

          <Text style={[styles.courseTitle, { color: colors.textDefault, fontFamily: fonts.extraBold, textAlign: isRtl ? 'right' : 'left' }]}>
            {lecture.subjectName || lecture.courseName}
          </Text>

          <View style={[styles.instructorRow, { flexDirection: isRtl ? 'row-reverse' : 'row' }]}>
            <View style={[styles.avatarBox, { backgroundColor: colors.surfaceElevated, borderColor: colors.border }]}>
              <Text style={{ color: colors.textDefault, fontFamily: fonts.bold, fontSize: 13 }}>{initials}</Text>
            </View>
            <View style={{ flex: 1 }}>
              <Text style={{ color: colors.textDefault, fontFamily: fonts.bold, fontSize: 14, textAlign: isRtl ? 'right' : 'left' }}>
                {lecture.instructorName || (isRtl ? 'هيئة التدريس' : 'Faculty Instructor')}
              </Text>
              <Text style={{ color: colors.textMuted, fontFamily: fonts.regular, fontSize: 12, textAlign: isRtl ? 'right' : 'left' }}>
                {isRtl ? 'محاضر المادة' : 'Course Instructor'}
              </Text>
            </View>
          </View>
        </View>

        {/* Time & Location */}
        <View style={[styles.detailsRow, isRtl && { flexDirection: 'row-reverse' }]}>
          <View style={[styles.detailCard, { backgroundColor: colors.surface, borderColor: colors.border }]}>
            <View style={[styles.detailIconWrap, { backgroundColor: colors.surfaceElevated }]}>
              <Calendar color={colors.textDefault} size={17} />
            </View>
            <Text style={{ color: colors.textMuted, fontFamily: fonts.bold, fontSize: 10.5 }}>
              {isRtl ? 'الموعد' : 'SCHEDULE'}
            </Text>
            <Text style={{ color: colors.textDefault, fontFamily: fonts.semiBold, fontSize: 13, marginTop: 2 }}>
              {lecture.day || (isRtl ? 'اليوم' : 'Today')} · {lecture.startTime} - {lecture.endTime}
            </Text>
          </View>

          <View style={[styles.detailCard, { backgroundColor: colors.surface, borderColor: colors.border }]}>
            <View style={[styles.detailIconWrap, { backgroundColor: colors.surfaceElevated }]}>
              <MapPin color={colors.textDefault} size={17} />
            </View>
            <Text style={{ color: colors.textMuted, fontFamily: fonts.bold, fontSize: 10.5 }}>
              {isRtl ? 'المكان' : 'LOCATION'}
            </Text>
            <Text style={{ color: colors.textDefault, fontFamily: fonts.semiBold, fontSize: 13, marginTop: 2 }}>
              {lecture.location || (isRtl ? 'قاعة المحاضرات' : 'Hall')}
            </Text>
          </View>
        </View>

        {/* Attendance Stats */}
        <View style={[styles.statsCard, { backgroundColor: colors.surface, borderColor: colors.border }]}>
          <View style={{ alignItems: 'center', marginBottom: 16 }}>
            <Text style={{ color: rateColor, fontFamily: fonts.black, fontSize: 34 }}>{rate}%</Text>
            <Text style={{ color: colors.textMuted, fontFamily: fonts.semiBold, fontSize: 11 }}>
              {t.home.attendance}
            </Text>
          </View>

          <View style={styles.statsRow}>
            <View style={[styles.statBox, { backgroundColor: colors.surfaceElevated }]}>
              <Text style={{ color: colors.textMuted, fontFamily: fonts.medium, fontSize: 11 }}>{t.home.totalLectures}</Text>
              <Text style={{ color: colors.textDefault, fontFamily: fonts.bold, fontSize: 16 }}>{lecture.totalSessions || 0}</Text>
            </View>
            <View style={[styles.statBox, { backgroundColor: colors.surfaceElevated }]}>
              <Text style={{ color: colors.textMuted, fontFamily: fonts.medium, fontSize: 11 }}>{t.home.attended}</Text>
              <Text style={{ color: colors.success, fontFamily: fonts.bold, fontSize: 16 }}>{lecture.attendedSessions || 0}</Text>
            </View>
            <View style={[styles.statBox, { backgroundColor: colors.surfaceElevated }]}>
              <Text style={{ color: colors.textMuted, fontFamily: fonts.medium, fontSize: 11 }}>{t.home.missed}</Text>
              <Text style={{ color: colors.danger, fontFamily: fonts.bold, fontSize: 16 }}>{lecture.missedSessions || 0}</Text>
            </View>
          </View>
        </View>

        {/* Scan QR Action */}
        <TouchableOpacity
          activeOpacity={0.85}
          style={[styles.scanButton, { backgroundColor: colors.primary }]}
          onPress={() => navigation.navigate('ScanQR')}
        >
          <ScanLine color={colors.buttonText} size={18} />
          <Text style={{ color: colors.buttonText, fontFamily: fonts.bold, fontSize: 14.5 }}>
            {t.home.scanButton}
          </Text>
        </TouchableOpacity>
      </ScrollView>
    </View>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1 },
  header: {
    paddingHorizontal: 18,
    paddingBottom: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  backBtn: {
    width: 36,
    height: 36,
    borderRadius: 10,
    borderWidth: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  scrollContent: { padding: 18, gap: 14 },
  heroCard: { borderRadius: 16, borderWidth: 1, padding: 18, gap: 14 },
  liveBadge: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
    borderWidth: 1,
  },
  liveDot: { width: 6, height: 6, borderRadius: 3 },
  courseTitle: { fontSize: 21, lineHeight: 28 },
  instructorRow: { alignItems: 'center', gap: 10 },
  avatarBox: {
    width: 38,
    height: 38,
    borderRadius: 10,
    borderWidth: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  detailsRow: { flexDirection: 'row', gap: 12 },
  detailCard: {
    flex: 1,
    borderRadius: 14,
    borderWidth: 1,
    padding: 14,
    gap: 6,
  },
  detailIconWrap: {
    width: 34,
    height: 34,
    borderRadius: 9,
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 4,
  },
  statsCard: { borderRadius: 16, borderWidth: 1, padding: 18 },
  statsRow: { flexDirection: 'row', gap: 8 },
  statBox: { flex: 1, borderRadius: 10, padding: 10, alignItems: 'center', gap: 2 },
  scanButton: {
    height: 50,
    borderRadius: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    marginTop: 4,
  },
});
