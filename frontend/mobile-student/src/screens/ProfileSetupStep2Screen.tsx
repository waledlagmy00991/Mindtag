import React, { useState, useEffect } from 'react';
import {
  View, Text, StyleSheet, ScrollView, TextInput, TouchableOpacity,
  KeyboardAvoidingView, Platform, ActivityIndicator, Alert
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Search } from 'lucide-react-native';
import { useNavigation, useRoute, RouteProp } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { RootStackParamList } from '../../App';
import { GradientBackground } from '../components/GradientBackground';
import { courseApi } from '../api/courseApi';
import { usePreferences } from '../context/PreferencesContext';

type ProfileSetupStep2RouteProp = RouteProp<RootStackParamList, 'ProfileSetupStep2'>;

export const ProfileSetupStep2Screen = () => {
  const route = useRoute<ProfileSetupStep2RouteProp>();
  const { registrationData, academicData } = route.params;
  const { colors, fonts, isRtl } = usePreferences();

  const [searchQuery, setSearchQuery] = useState('');
  const [allCourses, setAllCourses] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();

  const fetchCourses = async () => {
    try {
      const response = await courseApi.getPublicCourses({ limit: 100 });
      const body = response.data;
      let courses: any[] = [];
      if (body?.data?.items) courses = body.data.items;
      else if (body?.data && Array.isArray(body.data)) courses = body.data;
      else if (Array.isArray(body)) courses = body;
      setAllCourses(courses);
    } catch (err: any) {
      Alert.alert(isRtl ? 'خطأ' : 'Error', err?.message || (isRtl ? 'فشل تحميل قائمة المواد.' : 'Failed to load courses.'));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchCourses();
  }, []);

  const filteredCourses = allCourses.filter(c =>
    c.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
    c.code.toLowerCase().includes(searchQuery.toLowerCase())
  );
  return (
    <GradientBackground>
      <SafeAreaView style={styles.safeArea}>
        <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
          {loading ? (
            <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center' }}>
              <ActivityIndicator size="large" color={colors.primary} />
            </View>
          ) : (
            <ScrollView contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
              <View style={styles.progressContainer}>
                <View style={styles.progressBarWrapper}>
                  <View style={[styles.progressSegment, { backgroundColor: colors.border }]} />
                  <View style={[styles.progressSegment, { backgroundColor: colors.primary }]} />
                  <View style={[styles.progressSegment, { backgroundColor: colors.border }]} />
                </View>
                <Text style={[styles.stepText, { color: colors.textMuted, fontFamily: fonts.bold }]}>
                  {isRtl ? 'الخطوة 2 من 3' : 'STEP 2 OF 3'}
                </Text>
              </View>

              <View style={styles.headerContainer}>
                <Text style={[styles.title, { color: colors.textDefault, fontFamily: fonts.extraBold, textAlign: isRtl ? 'right' : 'left' }]}>
                  {isRtl ? 'استعرض المواد' : 'Browse courses'}
                </Text>
                <Text style={[styles.subtitle, { color: colors.textMuted, fontFamily: fonts.regular, textAlign: isRtl ? 'right' : 'left' }]}>
                  {isRtl ? 'المواد المعروضة للتعرّف فقط. تُضاف المواد إلى حسابك من خلال الجامعة أو الإدارة.' : 'Browse the catalog. Your university or an administrator assigns courses to your account.'}
                </Text>
              </View>

              <View style={[styles.searchContainer, { backgroundColor: colors.surface, borderColor: colors.border, flexDirection: isRtl ? 'row-reverse' : 'row' }]}>
                <Search size={17} color={colors.textPlaceholder} />
                <TextInput
                  style={[styles.searchInput, { color: colors.textDefault, fontFamily: fonts.regular, textAlign: isRtl ? 'right' : 'left' }]}
                  placeholder={isRtl ? 'ابحث بكود أو اسم المادة...' : 'Search course code or name...'}
                  placeholderTextColor={colors.textPlaceholder}
                  value={searchQuery}
                  onChangeText={setSearchQuery}
                />
              </View>

              <View style={styles.section}>
                <Text style={[styles.sectionTitle, { color: colors.textMuted, fontFamily: fonts.bold, textAlign: isRtl ? 'right' : 'left' }]}>
                  {isRtl ? 'مواد للتصفح' : 'BROWSE COURSES'}
                </Text>
                <View style={styles.suggestedContainer}>
                  {filteredCourses.map(course => (
                    <View
                      key={course.id}
                      style={[styles.suggestedCard, { backgroundColor: colors.surface, borderColor: colors.border, flexDirection: isRtl ? 'row-reverse' : 'row' }]}
                    >
                      <View style={[styles.suggestedLeft, { flexDirection: isRtl ? 'row-reverse' : 'row' }]}>
                        <View style={[styles.deptBox, { backgroundColor: colors.surfaceElevated }]}>
                          <Text style={{ color: colors.textDefault, fontSize: 11, fontFamily: fonts.bold }}>
                            {course.code.substring(0, 4)}
                          </Text>
                        </View>
                        <View>
                          <Text style={{ color: colors.textDefault, fontSize: 13.5, fontFamily: fonts.bold, textAlign: isRtl ? 'right' : 'left' }}>{course.code}</Text>
                          <Text style={{ color: colors.textMuted, fontSize: 12, fontFamily: fonts.regular, textAlign: isRtl ? 'right' : 'left' }}>{course.name}</Text>
                        </View>
                      </View>
                    </View>
                  ))}
                </View>
              </View>

              <View style={styles.footer}>
                <Text style={{ color: colors.textMuted, fontSize: 13, fontFamily: fonts.medium, textAlign: 'center' }}>
                  {isRtl ? 'المواد تُسند من الجامعة أو الإدارة.' : 'Courses are assigned by your university or an administrator.'}
                </Text>
                <TouchableOpacity style={styles.skipContainer} onPress={() => navigation.navigate('ProfileSetupStep3', { registrationData, academicData, selectedCourses: [] })}>
                  <Text style={{ color: colors.primary, fontFamily: fonts.bold }}>{isRtl ? 'متابعة' : 'Continue'}</Text>
                </TouchableOpacity>
              </View>
            </ScrollView>
          )}
        </KeyboardAvoidingView>
      </SafeAreaView>
    </GradientBackground>
  );
};

const styles = StyleSheet.create({
  safeArea: { flex: 1 },
  scrollContent: { padding: 20, paddingBottom: 40 },
  progressContainer: { alignItems: 'center', marginBottom: 24, marginTop: 8 },
  progressBarWrapper: { flexDirection: 'row', gap: 8, marginBottom: 8 },
  progressSegment: { width: 44, height: 4, borderRadius: 2 },
  stepText: { fontSize: 10.5, letterSpacing: 0.8 },
  headerContainer: { marginBottom: 20, gap: 6 },
  title: { fontSize: 26, letterSpacing: -0.4 },
  subtitle: { fontSize: 14, lineHeight: 20 },
  searchContainer: {
    borderRadius: 12,
    borderWidth: 1,
    paddingHorizontal: 14,
    height: 46,
    alignItems: 'center',
    gap: 10,
    marginBottom: 20,
  },
  searchInput: { flex: 1, fontSize: 14 },
  section: { marginBottom: 20 },
  sectionTitle: { fontSize: 11, letterSpacing: 0.7, marginBottom: 10 },
  suggestedContainer: { gap: 10 },
  suggestedCard: {
    alignItems: 'center',
    justifyContent: 'space-between',
    borderRadius: 14,
    borderWidth: 1,
    padding: 12,
  },
  suggestedLeft: { alignItems: 'center', gap: 12 },
  deptBox: { width: 38, height: 38, borderRadius: 10, justifyContent: 'center', alignItems: 'center' },
  footer: { marginTop: 12, gap: 10 },
  skipContainer: { alignItems: 'center', padding: 8 },
});
