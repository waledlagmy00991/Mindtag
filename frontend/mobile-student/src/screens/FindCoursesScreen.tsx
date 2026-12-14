import React, { useState, useEffect, useCallback } from 'react';
import { View, Text, StyleSheet, ScrollView, TouchableOpacity, TextInput, ActivityIndicator, RefreshControl } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Search, Clock, BookOpen, ArrowLeft } from 'lucide-react-native';
import { courseApi } from '../api/courseApi';
import { usePreferences } from '../context/PreferencesContext';
import { EmptyState } from '../components/EmptyState';

export const FindCoursesScreen = ({ navigation }: any) => {
  const insets = useSafeAreaInsets();
  const { colors, fonts, isRtl } = usePreferences();

  const [courses, setCourses] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');

  const fetchCourses = useCallback(async () => {
    try {
      const params: any = { limit: 100 };
      if (searchQuery.trim()) params.search = searchQuery.trim();

      const response = await courseApi.getCourses(params);
      const body = response.data;
      let items: any[] = [];
      if (body?.data?.items) items = body.data.items;
      else if (body?.data && Array.isArray(body.data)) items = body.data;
      else if (Array.isArray(body)) items = body;

      setCourses(items);
    } catch (err: any) {
      console.error('FindCourses fetch error:', err?.response?.status, err?.response?.data || err.message);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [searchQuery]);

  useEffect(() => {
    fetchCourses();
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => {
      setLoading(true);
      fetchCourses();
    }, 450);
    return () => clearTimeout(timer);
  }, [searchQuery]);

  const onRefresh = () => {
    setRefreshing(true);
    fetchCourses();
  };

  const displayedCourses = courses;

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
          style={[styles.backBtn, { backgroundColor: colors.surface, borderColor: colors.border }]}
        >
          <ArrowLeft color={colors.textDefault} size={18} style={isRtl ? { transform: [{ rotate: '180deg' }] } : undefined} />
        </TouchableOpacity>
        <Text style={{ color: colors.textDefault, fontFamily: fonts.extraBold, fontSize: 18 }}>
          {isRtl ? 'استكشاف المواد' : 'Find Courses'}
        </Text>
        <View style={{ width: 36 }} />
      </View>

      <ScrollView
        contentContainerStyle={[styles.scrollContent, { paddingBottom: Math.max(insets.bottom, 24) }]}
        showsVerticalScrollIndicator={false}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.primary} />}
      >
        {/* Search */}
        <View style={[styles.searchBox, { backgroundColor: colors.surface, borderColor: colors.border, flexDirection: isRtl ? 'row-reverse' : 'row' }]}>
          <Search color={colors.textPlaceholder} size={17} />
          <TextInput
            style={[styles.searchInput, { color: colors.textDefault, fontFamily: fonts.regular, textAlign: isRtl ? 'right' : 'left' }]}
            placeholder={isRtl ? 'ابحث باسم أو كود المادة...' : 'Search courses...'}
            placeholderTextColor={colors.textPlaceholder}
            value={searchQuery}
            onChangeText={setSearchQuery}
          />
        </View>

        {/* Course List */}
        {loading && !refreshing ? (
          <View style={{ paddingVertical: 60, alignItems: 'center' }}>
            <ActivityIndicator size="large" color={colors.primary} />
          </View>
        ) : displayedCourses.length === 0 ? (
          <EmptyState
            icon={<BookOpen color={colors.textMuted} size={28} strokeWidth={1.6} />}
            title={isRtl ? 'مفيش مواد' : 'No courses found'}
            subtitle={isRtl ? 'جرّب تغير كلمة البحث أو اضغط على كل المواد.' : 'Try adjusting your search or browse All Courses.'}
          />
        ) : (
          <View style={{ gap: 12 }}>
            {displayedCourses.map((course: any) => {
              return (
                <View key={course.id} style={[styles.courseCard, { backgroundColor: colors.surface, borderColor: colors.border }]}>
                  <View style={[styles.courseCardHeader, { flexDirection: isRtl ? 'row-reverse' : 'row' }]}>
                    <View style={[styles.courseIconWrap, { backgroundColor: colors.surfaceElevated }]}>
                      <BookOpen size={19} color={colors.textDefault} />
                    </View>
                    {course.code && (
                      <View style={[styles.codeBadge, { backgroundColor: colors.surfaceElevated }]}>
                        <Text style={{ color: colors.textDefault, fontFamily: fonts.bold, fontSize: 11.5 }}>{course.code}</Text>
                      </View>
                    )}
                  </View>

                  <View style={{ gap: 4, marginBottom: 14 }}>
                    <Text style={{ color: colors.textMuted, fontFamily: fonts.bold, fontSize: 10.5, letterSpacing: 0.7, textAlign: isRtl ? 'right' : 'left' }}>
                      {(course.department || 'COURSE').toUpperCase()}
                    </Text>
                    <Text style={{ color: colors.textDefault, fontFamily: fonts.bold, fontSize: 17, textAlign: isRtl ? 'right' : 'left' }}>
                      {course.name}
                    </Text>
                    {course.description ? (
                      <Text style={{ color: colors.textMuted, fontFamily: fonts.regular, fontSize: 13, lineHeight: 19, textAlign: isRtl ? 'right' : 'left' }} numberOfLines={2}>
                        {course.description}
                      </Text>
                    ) : null}
                    <View style={{ flexDirection: isRtl ? 'row-reverse' : 'row', alignItems: 'center', gap: 6, marginTop: 4 }}>
                      <Clock size={12} color={colors.textMuted} />
                      <Text style={{ color: colors.textMuted, fontFamily: fonts.medium, fontSize: 12 }}>
                        {course.creditHours || 3} {isRtl ? 'ساعات معتمدة' : 'Credit Hours'}
                        {course.locationName ? ` · ${course.locationName}` : ''}
                      </Text>
                    </View>
                  </View>

                </View>
              );
            })}
          </View>
        )}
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
  scrollContent: {
    paddingHorizontal: 18,
    paddingTop: 14,
    gap: 14,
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
  courseCard: {
    borderRadius: 16,
    borderWidth: 1,
    padding: 16,
  },
  courseCardHeader: {
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 12,
  },
  courseIconWrap: {
    width: 38,
    height: 38,
    borderRadius: 10,
    justifyContent: 'center',
    alignItems: 'center',
  },
  codeBadge: {
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 7,
  },
});
