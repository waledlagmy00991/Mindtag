import React, { useState } from 'react';
import {
  View, Text, StyleSheet, ScrollView, TouchableOpacity, Platform,
  KeyboardAvoidingView, ActivityIndicator, Alert
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Bell, Clock, Megaphone, ClipboardList, Lock } from 'lucide-react-native';
import { useNavigation, useRoute, RouteProp } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useDispatch } from 'react-redux';
import * as SecureStore from 'expo-secure-store';
import { RootStackParamList } from '../../App';
import { GradientBackground } from '../components/GradientBackground';
import { GradientButton } from '../components/GradientButton';
import { setCredentials } from '../store/authSlice';
import { authApi } from '../api/authApi';
import { usePreferences } from '../context/PreferencesContext';

type ProfileSetupStep3RouteProp = RouteProp<RootStackParamList, 'ProfileSetupStep3'>;

export const ProfileSetupStep3Screen = () => {
  const route = useRoute<ProfileSetupStep3RouteProp>();
  const { registrationData, academicData, selectedCourses } = route.params;
  const { colors, fonts, isRtl } = usePreferences();

  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const dispatch = useDispatch();
  const [loading, setLoading] = useState(false);

  const features = [
    {
      id: 1,
      title: isRtl ? 'تذكير المحاضرات' : 'Lecture Reminders',
      subtitle: isRtl ? 'اعرف ميعاد محاضرتك قبلها بوقت كافي.' : 'Stay ahead of every upcoming session.',
      icon: <Clock size={18} color={colors.textDefault} />,
    },
    {
      id: 2,
      title: isRtl ? 'منشورات الكلية' : 'Faculty Announcements',
      subtitle: isRtl ? 'أحدث أخبار الدكاترة وموادك أول بأول.' : 'Official updates from your professors.',
      icon: <Megaphone size={18} color={colors.textDefault} />,
    },
    {
      id: 3,
      title: isRtl ? 'تأكيد الحضور' : 'Attendance Alerts',
      subtitle: isRtl ? 'تأكيد فوري لحالتك ونسب الغياب.' : 'Instant presence and limit tracking.',
      icon: <ClipboardList size={18} color={colors.textDefault} />,
    },
  ];

  const handleFinish = async () => {
    setLoading(true);
    try {
      const yearMap: { [key: string]: number } = {
        '1st Year': 1,
        '2nd Year': 2,
        '3rd Year': 3,
        '4th Year': 4,
        Masters: 5,
      };

      const yearVal = typeof academicData.year === 'number'
        ? academicData.year
        : yearMap[academicData.year] || 1;

      const registrationPayload = {
        ...registrationData,
        studentId: academicData.studentId,
        department: academicData.department,
        year: yearVal,
        facultyId: academicData.facultyId || null,
        facultyName: academicData.facultyName || null,
        academicYearId: academicData.academicYearId || null,
        academicDepartmentId: academicData.academicDepartmentId || null,
        studentGroupId: academicData.studentGroupId || null,
        sectionGroup: academicData.sectionGroup || null,
        role: 'Student',
        courseIds: selectedCourses,
      };

      const response = await authApi.register(registrationPayload);
      const { user, accessToken, refreshToken } = response.data;

      await SecureStore.setItemAsync('accessToken', accessToken);
      await SecureStore.setItemAsync('refreshToken', refreshToken);

      dispatch(setCredentials({
        user: { ...user, isProfileComplete: true },
        accessToken,
        refreshToken,
      }));
    } catch (err: any) {
      const errorMsg =
        err.response?.data?.error?.message ||
        (err.response?.data?.errors ? 'Validation Error: ' + JSON.stringify(err.response.data.errors) : null) ||
        'Registration failed at the last step. Please try again.';
      Alert.alert(isRtl ? 'فشل التسجيل' : 'Registration Failed', errorMsg);
    } finally {
      setLoading(false);
    }
  };

  return (
    <GradientBackground>
      <SafeAreaView style={styles.safeArea}>
        <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
          <ScrollView contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
            <View style={styles.progressContainer}>
              <View style={styles.progressBarWrapper}>
                <View style={[styles.progressSegment, { backgroundColor: colors.border }]} />
                <View style={[styles.progressSegment, { backgroundColor: colors.border }]} />
                <View style={[styles.progressSegment, { backgroundColor: colors.primary }]} />
              </View>
              <Text style={[styles.stepText, { color: colors.textMuted, fontFamily: fonts.bold }]}>
                {isRtl ? 'الخطوة 3 من 3' : 'STEP 3 OF 3'}
              </Text>
            </View>

            <View style={styles.headerContainer}>
              <View style={[styles.heroIconBox, { backgroundColor: colors.surface, borderColor: colors.border }]}>
                <Bell size={28} color={colors.textDefault} />
              </View>
              <Text style={[styles.title, { color: colors.textDefault, fontFamily: fonts.extraBold }]}>
                {isRtl ? 'جاهز للانطلاق' : 'Ready to get started'}
              </Text>
            </View>

            <View style={styles.featuresContainer}>
              {features.map(feature => (
                <View
                  key={feature.id}
                  style={[styles.featureCard, { backgroundColor: colors.surface, borderColor: colors.border, flexDirection: isRtl ? 'row-reverse' : 'row' }]}
                >
                  <View style={[styles.iconBox, { backgroundColor: colors.surfaceElevated }]}>{feature.icon}</View>
                  <View style={{ flex: 1 }}>
                    <Text style={{ color: colors.textDefault, fontSize: 14, fontFamily: fonts.bold, textAlign: isRtl ? 'right' : 'left' }}>
                      {feature.title}
                    </Text>
                    <Text style={{ color: colors.textMuted, fontSize: 12, fontFamily: fonts.regular, textAlign: isRtl ? 'right' : 'left' }}>
                      {feature.subtitle}
                    </Text>
                  </View>
                </View>
              ))}
            </View>

            <View style={styles.footer}>
              <View style={styles.securityBadge}>
                <Lock size={12} color={colors.textMuted} />
                <Text style={{ color: colors.textMuted, fontSize: 10.5, fontFamily: fonts.medium }}>
                  {isRtl ? 'بياناتك مشفرة ومحمية بالكامل' : 'YOUR DATA IS ENCRYPTED AND PRIVATE'}
                </Text>
              </View>

              {loading ? (
                <ActivityIndicator size="small" color={colors.primary} />
              ) : (
                <GradientButton title={isRtl ? 'إنهاء وإنشاء الحساب' : 'Finish Setup'} onPress={handleFinish} />
              )}

              <TouchableOpacity
                style={styles.skipContainer}
                activeOpacity={0.7}
                onPress={() => navigation.goBack()}
                disabled={loading}
              >
                <Text style={{ color: colors.textMuted, fontSize: 13, fontFamily: fonts.medium }}>
                  {isRtl ? 'رجوع' : 'Go back'}
                </Text>
              </TouchableOpacity>
            </View>
          </ScrollView>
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
  headerContainer: { alignItems: 'center', marginBottom: 24, gap: 12 },
  heroIconBox: { width: 64, height: 64, borderRadius: 16, borderWidth: 1, justifyContent: 'center', alignItems: 'center' },
  title: { fontSize: 24, textAlign: 'center', letterSpacing: -0.4 },
  featuresContainer: { gap: 10, marginBottom: 28 },
  featureCard: { alignItems: 'center', borderRadius: 14, borderWidth: 1, padding: 14, gap: 12 },
  iconBox: { width: 38, height: 38, borderRadius: 10, justifyContent: 'center', alignItems: 'center' },
  footer: { gap: 12 },
  securityBadge: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, marginBottom: 4 },
  skipContainer: { alignItems: 'center', padding: 8 },
});
