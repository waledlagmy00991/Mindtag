import React, { useCallback, useState } from 'react';
import {
  View, Text, StyleSheet, ScrollView, TouchableOpacity, Image, ActivityIndicator, RefreshControl,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Bell, Clock, CheckCircle2, FolderOpen, ScanLine, BookOpen } from 'lucide-react-native';
import { LinearGradient } from 'expo-linear-gradient';
import Svg, { Circle } from 'react-native-svg';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import { RootStackParamList } from '../../App';
import { OfflineBanner } from '../components/OfflineBanner';
import { useSelector } from 'react-redux';
import { RootState } from '../store';
import { scheduleApi } from '../api/scheduleApi';
import { attendanceApi } from '../api/attendanceApi';
import { workspaceApi } from '../api/workspaceApi';
import { useSignalR } from '../hooks/useSignalR';
import { usePreferences } from '../context/PreferencesContext';

const CircularProgress = ({ progress, colors, fonts, label }: { progress: number; colors: any; fonts: any; label: string }) => {
  const size = 180;
  const strokeWidth = 13;
  const radius = (size - strokeWidth) / 2;
  const circumference = radius * 2 * Math.PI;
  const clamped = Math.max(0, Math.min(100, progress));
  const strokeDashoffset = circumference - (clamped / 100) * circumference;

  return (
    <View style={styles.progressRingContainer}>
      <Svg width={size} height={size}>
        <Circle
          stroke={colors.inputBg}
          fill="none"
          cx={size / 2}
          cy={size / 2}
          r={radius}
          strokeWidth={strokeWidth}
        />
        <Circle
          stroke={colors.primary}
          fill="none"
          cx={size / 2}
          cy={size / 2}
          r={radius}
          strokeWidth={strokeWidth}
          strokeLinecap="round"
          strokeDasharray={`${circumference} ${circumference}`}
          strokeDashoffset={strokeDashoffset}
          rotation="-90"
          originX={size / 2}
          originY={size / 2}
        />
      </Svg>
      <View style={styles.progressContent}>
        <View style={styles.progressTextRow}>
          <Text style={[styles.progressValue, { color: colors.textDefault, fontFamily: fonts.black }]}>{Math.round(clamped)}</Text>
          <Text style={[styles.progressPercent, { color: colors.textMuted, fontFamily: fonts.black }]}>%</Text>
        </View>
        <Text style={[styles.progressLabel, { color: colors.textMuted, fontFamily: fonts.bold }]}>{label}</Text>
      </View>
    </View>
  );
};

export const HomeScreen = () => {
  const insets = useSafeAreaInsets();
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const user = useSelector((state: RootState) => state.auth.user);
  const { colors, fonts, t, isRtl, language } = usePreferences();

  const [nextLecture, setNextLecture] = useState<any>(null);
  const [summaryItems, setSummaryItems] = useState<any[]>([]);
  const [recentActivity, setRecentActivity] = useState<any[]>([]);
  const [coursesCount, setCoursesCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const { connection } = useSignalR('student');

  React.useEffect(() => {
    if (connection) {
      connection.on('AttendanceUpdate', () => {
        fetchData();
      });
    }
  }, [connection]);

  const fetchData = async () => {
    try {
      const isStudent = user?.role === 'Student';
      const [lectureRes, summaryRes, activityRes, coursesRes] = await Promise.all([
        scheduleApi.getNextLecture().catch(() => ({ data: null })),
        isStudent ? attendanceApi.getMySummary().catch(() => ({ data: [] })) : Promise.resolve({ data: [] }),
        isStudent ? attendanceApi.getMyAttendance({ limit: 5 }).catch(() => ({ data: [] })) : Promise.resolve({ data: [] }),
        isStudent ? workspaceApi.getMyCourses().catch(() => ({ data: [] })) : Promise.resolve({ data: [] }),
      ]);

      setNextLecture(lectureRes?.data || null);
      if (isStudent) {
        const sArr = Array.isArray(summaryRes?.data) ? summaryRes.data : [];
        setSummaryItems(sArr);
        const rawAct = activityRes?.data?.items || activityRes?.data || [];
        setRecentActivity(Array.isArray(rawAct) ? rawAct : []);
        const cArr = Array.isArray(coursesRes?.data) ? coursesRes.data : [];
        setCoursesCount(cArr.length || sArr.length);
      }
    } catch (err) {
      console.error('Home Fetch Error:', err);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useFocusEffect(
    useCallback(() => {
      fetchData();
    }, [])
  );

  // Compute accurate totals from AttendanceSummaryItemDTO[]
  const totalSessions = summaryItems.reduce((acc, c) => acc + (c.totalSessions || 0), 0);
  const presentDays = summaryItems.reduce((acc, c) => acc + (c.attended || 0), 0);
  const missedDays = summaryItems.reduce((acc, c) => acc + (c.missed || 0), 0);
  const attendancePercentage =
    totalSessions > 0
      ? Math.round((presentDays / totalSessions) * 100)
      : summaryItems.length > 0
      ? Math.round(summaryItems.reduce((a, c) => a + (c.percentage ?? 100), 0) / summaryItems.length)
      : 100;

  const hasDanger = summaryItems.some(c => c.status === 'Danger');
  const hasWarning = summaryItems.some(c => c.status === 'Warning');
  const badgeText = hasDanger ? t.home.danger : hasWarning ? t.home.warning : t.home.safe;
  const badgeColor = hasDanger ? colors.danger : hasWarning ? colors.warning : colors.success;

  const hour = new Date().getHours();
  const greeting =
    hour < 12 ? t.home.greetingMorning : hour < 18 ? t.home.greetingAfternoon : t.home.greetingEvening;
  const formattedToday = new Date().toLocaleDateString(language === 'ar' ? 'ar-EG' : 'en-US', {
    weekday: 'long',
    month: 'short',
    day: 'numeric',
  });

  if (loading && !refreshing) {
    return (
      <View style={[styles.container, { backgroundColor: colors.background, justifyContent: 'center', alignItems: 'center' }]}>
        <ActivityIndicator size="large" color={colors.primary} />
      </View>
    );
  }

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      <OfflineBanner />

      {/* Top Header */}
      <View style={[styles.header, { paddingTop: Math.max(insets.top, 14), backgroundColor: colors.background, flexDirection: isRtl ? 'row-reverse' : 'row' }]}>
        <View style={[styles.headerLeft, { flexDirection: isRtl ? 'row-reverse' : 'row' }]}>
          <View style={[styles.logoDot, { borderColor: colors.primary }]} />
          <Text style={[styles.logoText, { color: colors.textDefault, fontFamily: fonts.black }]}>Mindtag</Text>
        </View>
        <View style={[styles.headerRight, { flexDirection: isRtl ? 'row-reverse' : 'row' }]}>
          <TouchableOpacity style={[styles.iconButton, { backgroundColor: colors.surface }]} onPress={() => navigation.navigate('Notifications')}>
            <Bell size={20} color={colors.primary} />
          </TouchableOpacity>
          <TouchableOpacity onPress={() => navigation.navigate('Profile')}>
            <Image
              source={{ uri: user?.avatarUrl || `https://ui-avatars.com/api/?name=${encodeURIComponent(user?.fullName || 'S')}&background=4F46E5&color=fff` }}
              style={styles.avatar}
            />
          </TouchableOpacity>
        </View>
      </View>

      <ScrollView
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => { setRefreshing(true); fetchData(); }} tintColor={colors.primary} />}
      >
        {/* Greeting + Date */}
        <View style={styles.greetingSection}>
          <Text style={{ color: colors.primary, fontFamily: fonts.bold, fontSize: 12, textAlign: isRtl ? 'right' : 'left' }}>
            {formattedToday} {user?.studentId ? `• ID: ${user.studentId}` : ''}
          </Text>
          <Text style={[styles.greetingName, { color: colors.textDefault, fontFamily: fonts.extraBold, textAlign: isRtl ? 'right' : 'left' }]}>
            {greeting}, {user?.fullName?.split(' ')[0] || 'Student'}
          </Text>
          <Text style={[styles.greetingSub, { color: colors.textMuted, fontFamily: fonts.regular, textAlign: isRtl ? 'right' : 'left' }]}>
            {t.home.onTrack}
          </Text>
        </View>

        {user?.role === 'Student' && (
          <TouchableOpacity
            activeOpacity={0.9}
            style={[styles.overviewCard, { backgroundColor: colors.surface, borderColor: colors.border }]}
            onPress={() => navigation.navigate('AttendanceHistory')}
          >
            <View style={[styles.safeBadge, { backgroundColor: `${badgeColor}20`, borderColor: `${badgeColor}45` }]}>
              <Text style={[styles.safeBadgeText, { color: badgeColor, fontFamily: fonts.bold }]}>{badgeText}</Text>
            </View>

            <CircularProgress progress={attendancePercentage} colors={colors} fonts={fonts} label={t.home.attendance} />

            <View style={styles.statsRow}>
              <View style={[styles.statBox, { backgroundColor: colors.inputBg }]}>
                <Text style={[styles.statLabel, { color: colors.textMuted, fontFamily: fonts.medium }]}>{t.home.attended}</Text>
                <Text style={[styles.statValue, { color: colors.success, fontFamily: fonts.extraBold }]}>{presentDays}</Text>
              </View>
              <View style={[styles.statBox, { backgroundColor: colors.inputBg }]}>
                <Text style={[styles.statLabel, { color: colors.textMuted, fontFamily: fonts.medium }]}>{t.home.missed}</Text>
                <Text style={[styles.statValue, { color: colors.danger, fontFamily: fonts.extraBold }]}>{missedDays}</Text>
              </View>
              <View style={[styles.statBox, { backgroundColor: colors.inputBg }]}>
                <Text style={[styles.statLabel, { color: colors.textMuted, fontFamily: fonts.medium }]}>{t.home.totalLectures}</Text>
                <Text style={[styles.statValue, { color: colors.textDefault, fontFamily: fonts.extraBold }]}>{totalSessions}</Text>
              </View>
              <View style={[styles.statBox, { backgroundColor: colors.inputBg }]}>
                <Text style={[styles.statLabel, { color: colors.textMuted, fontFamily: fonts.medium }]}>{t.home.coursesCount}</Text>
                <Text style={[styles.statValue, { color: colors.primary, fontFamily: fonts.extraBold }]}>{coursesCount}</Text>
              </View>
            </View>
          </TouchableOpacity>
        )}

        {/* Up Next + Scan QR */}
        <TouchableOpacity
          activeOpacity={0.92}
          onPress={() => nextLecture && navigation.navigate('LectureDetails', { lecture: nextLecture })}
        >
          <View style={[styles.upNextCard, { backgroundColor: '#141417', borderWidth: 1, borderColor: 'rgba(255,255,255,0.1)' }]}>
            <Text style={[styles.upNextLabel, { color: '#A1A1AA', fontFamily: fonts.bold, textAlign: isRtl ? 'right' : 'left' }]}>
              {t.home.upNext}
            </Text>
            <Text style={[styles.upNextTitle, { fontFamily: fonts.extraBold, textAlign: isRtl ? 'right' : 'left' }]}>
              {nextLecture?.subjectName || t.home.noClasses}
            </Text>
            <View style={[styles.timeLocationRow, { flexDirection: isRtl ? 'row-reverse' : 'row' }]}>
              <Clock size={14} color="#A1A1AA" />
              <Text style={[styles.timeLocationText, { fontFamily: fonts.medium }]}>
                {nextLecture ? `${nextLecture.startTime} — ${nextLecture.location || 'Hall'}` : t.home.restNow}
              </Text>
            </View>

            <TouchableOpacity activeOpacity={0.85} style={styles.scanButtonWrap} onPress={() => navigation.navigate('ScanQR')}>
              <View style={styles.scanButton}>
                <ScanLine size={20} color="#09090B" />
                <Text style={[styles.scanButtonText, { fontFamily: fonts.extraBold }]}>{t.home.scanButton}</Text>
              </View>
            </TouchableOpacity>
          </View>
        </TouchableOpacity>

        {/* Quick Course Folders Card */}
        <TouchableOpacity
          activeOpacity={0.88}
          onPress={() => (navigation as any).navigate('CoursesTab')}
          style={[styles.foldersShortcut, { backgroundColor: colors.surface, borderColor: colors.border, flexDirection: isRtl ? 'row-reverse' : 'row' }]}
        >
          <View style={[styles.folderIconCircle, { backgroundColor: colors.transparentCyan }]}>
            <FolderOpen size={24} color={colors.primary} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={{ color: colors.textDefault, fontFamily: fonts.bold, fontSize: 16, textAlign: isRtl ? 'right' : 'left' }}>
              {t.home.myFoldersTitle}
            </Text>
            <Text style={{ color: colors.textMuted, fontFamily: fonts.regular, fontSize: 12, marginTop: 2, textAlign: isRtl ? 'right' : 'left' }}>
              {t.home.myFoldersSub}
            </Text>
          </View>
          <View style={[styles.openPill, { backgroundColor: colors.primary }]}>
            <Text style={{ color: colors.buttonText, fontFamily: fonts.bold, fontSize: 12 }}>{t.home.openFolders}</Text>
          </View>
        </TouchableOpacity>

        {/* Course Absence Limits */}
        {user?.role === 'Student' && (
          <TouchableOpacity
            activeOpacity={0.9}
            style={[styles.absenceLimitsCard, { backgroundColor: colors.surface, borderColor: colors.border }]}
            onPress={() => navigation.navigate('AttendanceHistory')}
          >
            <Text style={[styles.sectionHeading, { color: colors.textMuted, fontFamily: fonts.bold, textAlign: isRtl ? 'right' : 'left' }]}>
              {t.home.absenceLimits}
            </Text>
            {summaryItems.map((course, index) => {
              const missed = course.missed || 0;
              const limit = course.absenceLimit || 5;
              const ratio = Math.min((missed / limit) * 100, 100);
              const barColor = ratio >= 80 ? colors.danger : ratio >= 50 ? colors.warning : colors.primary;
              return (
                <View key={index} style={{ gap: 6 }}>
                  <View style={{ flexDirection: isRtl ? 'row-reverse' : 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                    <Text style={{ color: colors.textDefault, fontFamily: fonts.semiBold, fontSize: 13 }}>
                      {course.courseCode} • {course.courseName}
                    </Text>
                    <Text style={{ color: colors.textMuted, fontFamily: fonts.bold, fontSize: 12 }}>
                      {missed}/{limit}
                    </Text>
                  </View>
                  <View style={[styles.limitTrack, { backgroundColor: colors.inputBg }]}>
                    <View style={[styles.limitFill, { width: `${ratio}%`, backgroundColor: barColor }]} />
                  </View>
                </View>
              );
            })}
            {summaryItems.length === 0 && (
              <Text style={{ color: colors.textMuted, fontFamily: fonts.regular, fontSize: 13 }}>{t.home.noCourseData}</Text>
            )}
          </TouchableOpacity>
        )}

        {/* Recent Activity */}
        {user?.role === 'Student' && (
          <View style={{ gap: 12 }}>
            <View style={{ flexDirection: isRtl ? 'row-reverse' : 'row', justifyContent: 'space-between', alignItems: 'center' }}>
              <Text style={{ color: colors.textDefault, fontFamily: fonts.bold, fontSize: 17 }}>{t.home.recentActivity}</Text>
              <TouchableOpacity onPress={() => navigation.navigate('AttendanceHistory')}>
                <Text style={{ color: colors.primary, fontFamily: fonts.bold, fontSize: 12 }}>{t.home.viewAll}</Text>
              </TouchableOpacity>
            </View>

            {recentActivity.length === 0 ? (
              <Text style={{ color: colors.textMuted, fontFamily: fonts.regular, fontSize: 13 }}>{t.home.noActivity}</Text>
            ) : (
              recentActivity.map((activity, index) => {
                const statusStr = activity.status === 0 || activity.status === 'Present'
                  ? 'Present'
                  : activity.status === 1 || activity.status === 'Late'
                  ? 'Late'
                  : 'Absent';
                return (
                  <TouchableOpacity
                    key={index}
                    style={[styles.activityItem, { backgroundColor: colors.surface, borderColor: colors.border, flexDirection: isRtl ? 'row-reverse' : 'row' }]}
                    onPress={() => navigation.navigate('AttendanceHistory')}
                  >
                    <View style={[styles.activityIconWrap, { backgroundColor: colors.inputBg }]}>
                      <CheckCircle2 size={22} color={statusStr === 'Present' ? colors.success : statusStr === 'Late' ? colors.warning : colors.danger} />
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={{ color: colors.textDefault, fontFamily: fonts.bold, fontSize: 14, textAlign: isRtl ? 'right' : 'left' }}>
                        {statusStr === 'Present' ? t.home.checkedIn : statusStr === 'Late' ? t.home.lateStatus : t.home.missedStatus}: {activity.courseName}
                      </Text>
                      <Text style={{ color: colors.textMuted, fontFamily: fonts.regular, fontSize: 12, marginTop: 2, textAlign: isRtl ? 'right' : 'left' }}>
                        {new Date(activity.scannedAt).toLocaleDateString(language === 'ar' ? 'ar-EG' : 'en-US')} • {new Date(activity.scannedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                      </Text>
                    </View>
                  </TouchableOpacity>
                );
              })
            )}
          </View>
        )}
      </ScrollView>
    </View>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1 },
  header: {
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingBottom: 12,
  },
  headerLeft: { alignItems: 'center', gap: 10 },
  logoDot: { width: 14, height: 14, borderWidth: 3, borderRadius: 7 },
  logoText: { fontSize: 20 },
  headerRight: { alignItems: 'center', gap: 12 },
  iconButton: { width: 40, height: 40, borderRadius: 14, justifyContent: 'center', alignItems: 'center' },
  avatar: { width: 38, height: 38, borderRadius: 19 },
  scrollContent: { padding: 20, paddingBottom: 120, gap: 20 },
  greetingSection: { gap: 4 },
  greetingName: { fontSize: 28, lineHeight: 36 },
  greetingSub: { fontSize: 14 },
  overviewCard: {
    borderRadius: 24,
    borderWidth: 1,
    padding: 22,
    alignItems: 'center',
    position: 'relative',
  },
  safeBadge: {
    position: 'absolute',
    top: 16,
    right: 16,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 14,
    borderWidth: 1,
  },
  safeBadgeText: { fontSize: 10 },
  progressRingContainer: { alignItems: 'center', justifyContent: 'center', marginVertical: 8 },
  progressContent: { position: 'absolute', alignItems: 'center' },
  progressTextRow: { flexDirection: 'row', alignItems: 'flex-start' },
  progressValue: { fontSize: 42 },
  progressPercent: { fontSize: 20, marginTop: 6 },
  progressLabel: { fontSize: 10, letterSpacing: 1 },
  statsRow: { flexDirection: 'row', gap: 8, width: '100%', marginTop: 14 },
  statBox: { flex: 1, borderRadius: 14, padding: 10, alignItems: 'center', gap: 2 },
  statLabel: { fontSize: 11 },
  statValue: { fontSize: 18 },
  upNextCard: { borderRadius: 24, padding: 22 },
  upNextLabel: { fontSize: 11, letterSpacing: 0.8, marginBottom: 6 },
  upNextTitle: { color: '#FFF', fontSize: 22, marginBottom: 6 },
  timeLocationRow: { alignItems: 'center', gap: 6, marginBottom: 18 },
  timeLocationText: { color: '#E2E8F0', fontSize: 13 },
  scanButtonWrap: { borderRadius: 14, overflow: 'hidden' },
  scanButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#FAFAFA',
    paddingVertical: 14,
    gap: 10,
  },
  scanButtonText: { color: '#09090B', fontSize: 15 },
  foldersShortcut: {
    borderRadius: 20,
    borderWidth: 1,
    padding: 16,
    alignItems: 'center',
    gap: 12,
  },
  folderIconCircle: { width: 46, height: 46, borderRadius: 14, justifyContent: 'center', alignItems: 'center' },
  openPill: { paddingHorizontal: 14, paddingVertical: 8, borderRadius: 12 },
  absenceLimitsCard: { borderRadius: 22, borderWidth: 1, padding: 18, gap: 14 },
  sectionHeading: { fontSize: 12, letterSpacing: 0.6 },
  limitTrack: { height: 7, borderRadius: 4, overflow: 'hidden' },
  limitFill: { height: '100%', borderRadius: 4 },
  activityItem: { borderRadius: 18, borderWidth: 1, padding: 14, alignItems: 'center', gap: 12 },
  activityIconWrap: { width: 42, height: 42, borderRadius: 14, justifyContent: 'center', alignItems: 'center' },
});
