import React, { useEffect, useState } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, ScrollView, ActivityIndicator, RefreshControl } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ArrowLeft } from 'lucide-react-native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { RouteProp } from '@react-navigation/native';
import { RootStackParamList } from '../../App';
import { attendanceApi } from '../api/attendanceApi';
import { usePreferences } from '../context/PreferencesContext';

type AttendanceHistoryScreenNavigationProp = NativeStackNavigationProp<RootStackParamList, 'AttendanceHistory'>;
type AttendanceHistoryScreenRouteProp = RouteProp<RootStackParamList, 'AttendanceHistory'>;

interface Props {
  navigation: AttendanceHistoryScreenNavigationProp;
  route: AttendanceHistoryScreenRouteProp;
}

const normalizeStatus = (s: any): 'Present' | 'Late' | 'Absent' => {
  if (s === 0 || s === 'Present') return 'Present';
  if (s === 1 || s === 'Late') return 'Late';
  return 'Absent';
};

export default function AttendanceHistoryScreen({ navigation }: Props) {
  const { colors, fonts, isRtl, language } = usePreferences();
  const [activeFilter, setActiveFilter] = useState('ALL');
  const [history, setHistory] = useState<any[]>([]);
  const [summary, setSummary] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const fetchData = async () => {
    try {
      const [historyRes, summaryRes] = await Promise.all([
        attendanceApi.getMyAttendance({ page: 1, limit: 100 }),
        attendanceApi.getMySummary(),
      ]);
      setHistory(Array.isArray(historyRes.data) ? historyRes.data : []);
      setSummary(Array.isArray(summaryRes.data) ? summaryRes.data : []);
    } catch (err) {
      console.error('History Fetch Error:', err);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    fetchData();
  }, []);

  const courseFilters = Array.from(new Set(history.map(h => h.courseName).filter(Boolean)));
  const filteredHistory = history.filter(item =>
    activeFilter === 'ALL' ? true : item.courseName === activeFilter
  );

  const totalSessions = summary.reduce((acc, c) => acc + (c.totalSessions || 0), 0);
  const totalPresent = summary.reduce((acc, c) => acc + (c.attended || 0), 0);
  const totalMissed = summary.reduce((acc, c) => acc + (c.missed || 0), 0);
  const overallPct =
    totalSessions > 0
      ? Math.round((totalPresent / totalSessions) * 100)
      : summary.length > 0
      ? Math.round(summary.reduce((acc, c) => acc + (c.percentage ?? 100), 0) / summary.length)
      : 100;

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: colors.background }]}>
      <View style={[styles.header, { backgroundColor: colors.surface, borderBottomColor: colors.border, flexDirection: isRtl ? 'row-reverse' : 'row' }]}>
        <TouchableOpacity style={styles.headerBtn} onPress={() => navigation.goBack()}>
          <ArrowLeft color={colors.primary} size={22} style={isRtl ? { transform: [{ rotate: '180deg' }] } : undefined} />
        </TouchableOpacity>
        <Text style={{ color: colors.textDefault, fontSize: 18, fontFamily: fonts.bold }}>
          {isRtl ? 'سجل الحضور والغياب' : 'Attendance History'}
        </Text>
        <View style={{ width: 38 }} />
      </View>

      {loading && !refreshing ? (
        <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center' }}>
          <ActivityIndicator size="large" color={colors.primary} />
        </View>
      ) : (
        <ScrollView
          contentContainerStyle={styles.scrollContent}
          showsVerticalScrollIndicator={false}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => { setRefreshing(true); fetchData(); }} tintColor={colors.primary} />}
        >
          {/* Stats Card */}
          <View style={[styles.statsCard, { backgroundColor: colors.surface, borderColor: colors.border }]}>
            <View style={styles.statCol}>
              <Text style={[styles.statLabel, { color: colors.textMuted, fontFamily: fonts.bold }]}>
                {isRtl ? 'النسبة' : 'OVERALL'}
              </Text>
              <Text style={[styles.statValue, { color: colors.primary, fontFamily: fonts.black }]}>{overallPct}%</Text>
            </View>
            <View style={[styles.statDivider, { backgroundColor: colors.border }]} />
            <View style={styles.statCol}>
              <Text style={[styles.statLabel, { color: colors.textMuted, fontFamily: fonts.bold }]}>
                {isRtl ? 'حضرت' : 'PRESENT'}
              </Text>
              <Text style={[styles.statValue, { color: colors.success, fontFamily: fonts.black }]}>{totalPresent}</Text>
            </View>
            <View style={[styles.statDivider, { backgroundColor: colors.border }]} />
            <View style={styles.statCol}>
              <Text style={[styles.statLabel, { color: colors.textMuted, fontFamily: fonts.bold }]}>
                {isRtl ? 'غبت' : 'MISSED'}
              </Text>
              <Text style={[styles.statValue, { color: colors.danger, fontFamily: fonts.black }]}>{totalMissed}</Text>
            </View>
          </View>

          {/* Dynamic Course Filter Chips */}
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, marginBottom: 20 }}>
            <TouchableOpacity
              onPress={() => setActiveFilter('ALL')}
              style={[
                styles.filterChip,
                { backgroundColor: activeFilter === 'ALL' ? colors.primary : colors.surface, borderColor: colors.border },
              ]}
            >
              <Text style={{ color: activeFilter === 'ALL' ? colors.buttonText : colors.textMuted, fontFamily: fonts.bold, fontSize: 12 }}>
                {isRtl ? 'كل المواد' : 'ALL COURSES'}
              </Text>
            </TouchableOpacity>
            {courseFilters.map(courseName => (
              <TouchableOpacity
                key={courseName}
                onPress={() => setActiveFilter(courseName)}
                style={[
                  styles.filterChip,
                  { backgroundColor: activeFilter === courseName ? colors.primary : colors.surface, borderColor: colors.border },
                ]}
              >
                <Text style={{ color: activeFilter === courseName ? colors.buttonText : colors.textMuted, fontFamily: fonts.bold, fontSize: 12 }}>
                  {courseName}
                </Text>
              </TouchableOpacity>
            ))}
          </ScrollView>

          {/* Grouped History */}
          {Object.entries(
            filteredHistory.reduce((groups: Record<string, any[]>, item: any) => {
              const date = new Date(item.scannedAt);
              const month = date.toLocaleString(language === 'ar' ? 'ar-EG' : 'en-US', { month: 'long', year: 'numeric' });
              if (!groups[month]) groups[month] = [];
              groups[month].push(item);
              return groups;
            }, {})
          ).map(([month, items]) => (
            <View key={month} style={{ marginBottom: 24 }}>
              <Text style={{ color: colors.textMuted, fontSize: 12, fontFamily: fonts.bold, marginBottom: 10, textAlign: isRtl ? 'right' : 'left' }}>
                {month}
              </Text>
              {items.map((item: any, idx: number) => {
                const status = normalizeStatus(item.status);
                const statusColor = status === 'Present' ? colors.success : status === 'Late' ? colors.warning : colors.danger;
                const statusLabel = isRtl
                  ? status === 'Present' ? 'حاضر' : status === 'Late' ? 'متأخر' : 'غائب'
                  : status.toUpperCase();

                return (
                  <View key={item.id || idx} style={[styles.historyCard, { backgroundColor: colors.surface, borderColor: colors.border, flexDirection: isRtl ? 'row-reverse' : 'row' }]}>
                    <View style={[styles.cardBorderLeft, { backgroundColor: statusColor }]} />
                    <View style={{ flex: 1, padding: 16 }}>
                      <View style={{ flexDirection: isRtl ? 'row-reverse' : 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 }}>
                        <View style={{ backgroundColor: `${statusColor}22`, paddingHorizontal: 8, paddingVertical: 4, borderRadius: 8 }}>
                          <Text style={{ color: statusColor, fontSize: 11, fontFamily: fonts.bold }}>{statusLabel}</Text>
                        </View>
                        <Text style={{ color: colors.textMuted, fontSize: 12, fontFamily: fonts.medium }}>
                          {new Date(item.scannedAt).toLocaleDateString(language === 'ar' ? 'ar-EG' : 'en-US', { month: 'short', day: 'numeric', year: 'numeric' })} • {new Date(item.scannedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                        </Text>
                      </View>
                      <Text style={{ color: colors.textDefault, fontSize: 15, fontFamily: fonts.bold, textAlign: isRtl ? 'right' : 'left' }}>
                        {item.courseName}
                      </Text>
                      <Text style={{ color: colors.textMuted, fontSize: 12, fontFamily: fonts.regular, marginTop: 2, textAlign: isRtl ? 'right' : 'left' }}>
                        {item.professorName}
                      </Text>
                    </View>
                  </View>
                );
              })}
            </View>
          ))}

          {filteredHistory.length === 0 && (
            <View style={{ alignItems: 'center', marginTop: 40 }}>
              <Text style={{ color: colors.textMuted, fontFamily: fonts.medium }}>
                {isRtl ? 'مفيش سجلات حضور متسجلة لسة.' : 'No attendance records found.'}
              </Text>
            </View>
          )}
        </ScrollView>
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  header: { alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 20, paddingVertical: 14, borderBottomWidth: 1 },
  headerBtn: { padding: 6 },
  scrollContent: { padding: 20, paddingBottom: 100 },
  statsCard: { flexDirection: 'row', borderRadius: 22, borderWidth: 1, paddingVertical: 20, paddingHorizontal: 12, alignItems: 'center', marginBottom: 20 },
  statCol: { flex: 1, alignItems: 'center', gap: 4 },
  statLabel: { fontSize: 10, letterSpacing: 0.8 },
  statValue: { fontSize: 22 },
  statDivider: { width: 1, height: 36 },
  filterChip: { paddingHorizontal: 16, paddingVertical: 8, borderRadius: 16, borderWidth: 1 },
  historyCard: { borderRadius: 20, borderWidth: 1, marginBottom: 10, overflow: 'hidden' },
  cardBorderLeft: { width: 5 },
});
