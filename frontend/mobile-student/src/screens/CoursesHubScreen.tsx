import React, { useCallback, useState } from 'react';
import {
  View, Text, StyleSheet, ScrollView, TouchableOpacity, TextInput,
  ActivityIndicator, RefreshControl,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import {
  FolderOpen, FileText, NotebookPen, Search, ChevronRight,
  Bell, ScanLine, Clock, History
} from 'lucide-react-native';
import Svg, { Circle } from 'react-native-svg';
import { useSelector } from 'react-redux';
import { RootStackParamList } from '../../App';
import { RootState } from '../store';
import { workspaceApi } from '../api/workspaceApi';
import { scheduleApi } from '../api/scheduleApi';
import { attendanceApi } from '../api/attendanceApi';
import { useSignalR } from '../hooks/useSignalR';
import { usePreferences } from '../context/PreferencesContext';
import { OfflineBanner } from '../components/OfflineBanner';
import { EmptyState } from '../components/EmptyState';

const CircularProgress = ({ progress, colors, fonts, label }: { progress: number; colors: any; fonts: any; label: string }) => {
  const size = 132;
  const strokeWidth = 10;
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
          <Text style={[styles.progressPercent, { color: colors.textMuted, fontFamily: fonts.bold }]}>%</Text>
        </View>
        <Text style={[styles.progressLabel, { color: colors.textMuted, fontFamily: fonts.semiBold }]}>{label}</Text>
      </View>
    </View>
  );
};

export default function CoursesHubScreen() {
  const insets = useSafeAreaInsets();
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const user = useSelector((state: RootState) => state.auth.user);
  const { colors, fonts, t, isRtl, language } = usePreferences();

  const [courses, setCourses] = useState<any[]>([]);
  const [summaryItems, setSummaryItems] = useState<any[]>([]);
  const [nextLecture, setNextLecture] = useState<any>(null);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const { connection } = useSignalR('student');

  React.useEffect(() => {
    if (connection) {
      connection.on('AttendanceUpdate', () => {
        loadAll();
      });
    }
  }, [connection]);

  const loadAll = async () => {
    try {
      const isStudent = user?.role === 'Student';
      const [coursesRes, summaryRes, lectureRes] = await Promise.all([
        workspaceApi.getMyCourses().catch(() => ({ data: [] })),
        isStudent ? attendanceApi.getMySummary().catch(() => ({ data: [] })) : Promise.resolve({ data: [] }),
        scheduleApi.getNextLecture().catch(() => ({ data: null })),
      ]);

      setCourses(coursesRes.data || []);
      setSummaryItems(Array.isArray(summaryRes?.data) ? summaryRes.data : []);
      setNextLecture(lectureRes?.data || null);
    } catch (err) {
      console.error('Failed to load courses dashboard', err);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useFocusEffect(
    useCallback(() => {
      loadAll();
    }, [])
  );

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

  const filtered = courses.filter(c => {
    if (!search.trim()) return true;
    const q = search.toLowerCase();
    return c.name?.toLowerCase().includes(q) || c.code?.toLowerCase().includes(q) || c.doctorName?.toLowerCase().includes(q);
  });

  const formattedToday = new Date().toLocaleDateString(language === 'ar' ? 'ar-EG' : 'en-US', {
    weekday: 'long',
    month: 'short',
    day: 'numeric',
  });

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      <OfflineBanner />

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
            {formattedToday}{user?.studentId ? ` · ${user.studentId}` : ''}
          </Text>
          <Text style={[styles.title, { color: colors.textDefault, fontFamily: fonts.extraBold, textAlign: isRtl ? 'right' : 'left' }]}>
            {t.courses.title}
          </Text>
        </View>

        <View style={[styles.headerRight, { flexDirection: isRtl ? 'row-reverse' : 'row' }]}>
          <TouchableOpacity
            style={[styles.iconButton, { backgroundColor: colors.surface, borderColor: colors.border }]}
            onPress={() => navigation.navigate('Notifications')}
          >
            <Bell size={17} color={colors.textDefault} />
          </TouchableOpacity>
        </View>
      </View>

      {loading && !refreshing ? (
        <View style={styles.center}>
          <ActivityIndicator size="large" color={colors.primary} />
        </View>
      ) : (
        <ScrollView
          contentContainerStyle={styles.scroll}
          showsVerticalScrollIndicator={false}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => { setRefreshing(true); loadAll(); }} tintColor={colors.primary} />}
        >
          {/* Matte Ink Next Lecture + Scan QR Card */}
          <View style={[styles.upNextCard, { backgroundColor: '#141417', borderColor: 'rgba(255,255,255,0.1)' }]}>
            <View style={{ flexDirection: isRtl ? 'row-reverse' : 'row', justifyContent: 'space-between', alignItems: 'center' }}>
              <Text style={[styles.upNextLabel, { color: '#A1A1AA', fontFamily: fonts.bold }]}>
                {t.home.upNext}
              </Text>
              <TouchableOpacity
                onPress={() => navigation.navigate('AttendanceHistory')}
                style={styles.historyChip}
              >
                <History size={12} color="#E4E4E7" />
                <Text style={{ color: '#E4E4E7', fontFamily: fonts.semiBold, fontSize: 11 }}>{t.home.viewAll}</Text>
              </TouchableOpacity>
            </View>

            <Text style={[styles.upNextTitle, { fontFamily: fonts.extraBold, textAlign: isRtl ? 'right' : 'left' }]}>
              {nextLecture?.subjectName || t.home.noClasses}
            </Text>
            <View style={[styles.timeLocationRow, { flexDirection: isRtl ? 'row-reverse' : 'row' }]}>
              <Clock size={13} color="#A1A1AA" />
              <Text style={[styles.timeLocationText, { fontFamily: fonts.regular }]}>
                {nextLecture ? `${nextLecture.startTime} — ${nextLecture.location || 'Hall'}` : t.home.restNow}
              </Text>
            </View>

            <TouchableOpacity
              activeOpacity={0.88}
              style={styles.scanButton}
              onPress={() => navigation.navigate('ScanQR')}
            >
              <ScanLine size={18} color="#09090B" />
              <Text style={[styles.scanButtonText, { fontFamily: fonts.bold }]}>{t.home.scanButton}</Text>
            </TouchableOpacity>
          </View>

          {user?.role === 'Student' && (
            <TouchableOpacity
              activeOpacity={0.9}
              style={[styles.overviewCard, { backgroundColor: colors.surface, borderColor: colors.border }]}
              onPress={() => navigation.navigate('AttendanceHistory')}
            >
              <View style={[styles.safeBadge, { backgroundColor: `${badgeColor}14`, borderColor: `${badgeColor}35` }]}>
                <Text style={[styles.safeBadgeText, { color: badgeColor, fontFamily: fonts.bold }]}>{badgeText}</Text>
              </View>

              <CircularProgress progress={attendancePercentage} colors={colors} fonts={fonts} label={t.home.attendance} />

              <View style={styles.statsGrid}>
                <View style={[styles.statBox, { backgroundColor: colors.surfaceElevated }]}>
                  <Text style={[styles.statLabel, { color: colors.textMuted, fontFamily: fonts.medium }]}>{t.home.attended}</Text>
                  <Text style={[styles.statValue, { color: colors.success, fontFamily: fonts.bold }]}>{presentDays}</Text>
                </View>
                <View style={[styles.statBox, { backgroundColor: colors.surfaceElevated }]}>
                  <Text style={[styles.statLabel, { color: colors.textMuted, fontFamily: fonts.medium }]}>{t.home.missed}</Text>
                  <Text style={[styles.statValue, { color: colors.danger, fontFamily: fonts.bold }]}>{missedDays}</Text>
                </View>
                <View style={[styles.statBox, { backgroundColor: colors.surfaceElevated }]}>
                  <Text style={[styles.statLabel, { color: colors.textMuted, fontFamily: fonts.medium }]}>{t.home.totalLectures}</Text>
                  <Text style={[styles.statValue, { color: colors.textDefault, fontFamily: fonts.bold }]}>{totalSessions}</Text>
                </View>
                <View style={[styles.statBox, { backgroundColor: colors.surfaceElevated }]}>
                  <Text style={[styles.statLabel, { color: colors.textMuted, fontFamily: fonts.medium }]}>{t.home.coursesCount}</Text>
                  <Text style={[styles.statValue, { color: colors.textDefault, fontFamily: fonts.bold }]}>{courses.length}</Text>
                </View>
              </View>
            </TouchableOpacity>
          )}

          {/* Search Courses */}
          <View style={[styles.searchBox, { backgroundColor: colors.surface, borderColor: colors.border, flexDirection: isRtl ? 'row-reverse' : 'row' }]}>
            <Search size={16} color={colors.textPlaceholder} />
            <TextInput
              value={search}
              onChangeText={setSearch}
              placeholder={t.courses.searchPlaceholder}
              placeholderTextColor={colors.textPlaceholder}
              style={[styles.searchInput, { color: colors.textDefault, fontFamily: fonts.regular, textAlign: isRtl ? 'right' : 'left' }]}
            />
          </View>

          {/* Courses Folders List */}
          {filtered.length === 0 ? (
            <EmptyState
              icon={<FolderOpen size={28} color={colors.textMuted} strokeWidth={1.6} />}
              title={t.courses.empty}
              subtitle={isRtl ? 'استخدم زر + فوق للبحث عن موادك.' : 'Tap Browse above to enroll in courses.'}
            />
          ) : (
            filtered.map(course => {
              const riskColor =
                course.riskStatus === 'Danger' ? colors.danger :
                course.riskStatus === 'Warning' ? colors.warning :
                colors.success;

              return (
                <TouchableOpacity
                  key={course.id}
                  activeOpacity={0.85}
                  onPress={() => navigation.navigate('CourseFolder', { courseId: course.id, courseName: course.name, courseCode: course.code })}
                  style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}
                >
                  <View style={[styles.cardTop, { flexDirection: isRtl ? 'row-reverse' : 'row' }]}>
                    <View style={[styles.codeBadge, { backgroundColor: colors.surfaceElevated }]}>
                      <Text style={{ color: colors.textDefault, fontFamily: fonts.bold, fontSize: 11.5 }}>{course.code}</Text>
                    </View>
                    <View style={[styles.attBadge, { backgroundColor: `${riskColor}15` }]}>
                      <Text style={{ color: riskColor, fontFamily: fonts.bold, fontSize: 11.5 }}>
                        {Math.round(course.attendancePercentage ?? 100)}% {t.courses.attendanceLabel}
                      </Text>
                    </View>
                  </View>

                  <Text style={[styles.courseName, { color: colors.textDefault, fontFamily: fonts.bold, textAlign: isRtl ? 'right' : 'left' }]}>
                    {course.name}
                  </Text>
                  <Text style={[styles.doctorName, { color: colors.textMuted, fontFamily: fonts.regular, textAlign: isRtl ? 'right' : 'left' }]}>
                    {course.doctorTitle ? `${course.doctorTitle} ` : ''}{course.doctorName}
                  </Text>

                  <View style={[styles.statsRow, { flexDirection: isRtl ? 'row-reverse' : 'row' }]}>
                    <View style={[styles.pill, { backgroundColor: colors.surfaceElevated }]}>
                      <FolderOpen size={13} color={colors.textMuted} />
                      <Text style={{ color: colors.textDefault, fontFamily: fonts.medium, fontSize: 12 }}>
                        {course.folderCount} {t.courses.folders}
                      </Text>
                    </View>
                    <View style={[styles.pill, { backgroundColor: colors.surfaceElevated }]}>
                      <FileText size={13} color={colors.textMuted} />
                      <Text style={{ color: colors.textDefault, fontFamily: fonts.medium, fontSize: 12 }}>
                        {course.materialCount} {t.courses.files}
                      </Text>
                    </View>
                    <View style={[styles.pill, { backgroundColor: colors.surfaceElevated }]}>
                      <NotebookPen size={13} color={colors.textMuted} />
                      <Text style={{ color: colors.textDefault, fontFamily: fonts.medium, fontSize: 12 }}>
                        {course.notesCount} {t.courses.notes}
                      </Text>
                    </View>
                    <ChevronRight size={17} color={colors.textPlaceholder} style={isRtl ? { transform: [{ rotate: '180deg' }] } : undefined} />
                  </View>
                </TouchableOpacity>
              );
            })
          )}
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
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  title: { fontSize: 20, letterSpacing: -0.3 },
  headerRight: { alignItems: 'center', gap: 8 },
  iconButton: {
    width: 36,
    height: 36,
    borderRadius: 10,
    borderWidth: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  browseBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    height: 36,
    borderRadius: 10,
    borderWidth: 1,
  },
  searchBox: {
    borderRadius: 12,
    borderWidth: 1,
    paddingHorizontal: 12,
    height: 44,
    alignItems: 'center',
    gap: 10,
  },
  searchInput: { flex: 1, fontSize: 14 },
  center: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  scroll: { paddingHorizontal: 18, paddingTop: 14, paddingBottom: 28, gap: 14 },
  overviewCard: {
    borderRadius: 16,
    borderWidth: 1,
    padding: 16,
    alignItems: 'center',
    position: 'relative',
  },
  safeBadge: {
    position: 'absolute',
    top: 14,
    right: 14,
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 999,
    borderWidth: 1,
  },
  safeBadgeText: { fontSize: 10 },
  progressRingContainer: { alignItems: 'center', justifyContent: 'center', marginVertical: 4 },
  progressContent: { position: 'absolute', alignItems: 'center' },
  progressTextRow: { flexDirection: 'row', alignItems: 'flex-start' },
  progressValue: { fontSize: 30 },
  progressPercent: { fontSize: 15, marginTop: 4 },
  progressLabel: { fontSize: 9, letterSpacing: 0.8 },
  statsGrid: { flexDirection: 'row', gap: 8, width: '100%', marginTop: 12 },
  statBox: { flex: 1, borderRadius: 10, padding: 9, alignItems: 'center', gap: 2 },
  statLabel: { fontSize: 10 },
  statValue: { fontSize: 15 },
  upNextCard: {
    borderRadius: 16,
    borderWidth: 1,
    padding: 18,
  },
  upNextLabel: { fontSize: 10.5, letterSpacing: 0.8 },
  historyChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: 'rgba(255,255,255,0.1)',
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 8,
  },
  upNextTitle: { color: '#FAFAFA', fontSize: 19, marginTop: 8, marginBottom: 4 },
  timeLocationRow: { alignItems: 'center', gap: 6, marginBottom: 16 },
  timeLocationText: { color: '#A1A1AA', fontSize: 12.5 },
  scanButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#FAFAFA',
    height: 46,
    borderRadius: 11,
    gap: 8,
  },
  scanButtonText: { color: '#09090B', fontSize: 14 },
  card: {
    borderRadius: 16,
    borderWidth: 1,
    padding: 16,
    gap: 8,
  },
  cardTop: { justifyContent: 'space-between', alignItems: 'center' },
  codeBadge: { paddingHorizontal: 9, paddingVertical: 4, borderRadius: 7 },
  attBadge: { paddingHorizontal: 9, paddingVertical: 4, borderRadius: 7 },
  courseName: { fontSize: 16.5, marginTop: 2 },
  doctorName: { fontSize: 13 },
  statsRow: {
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 6,
    gap: 6,
  },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 9,
    paddingVertical: 5,
    borderRadius: 8,
  },
});
