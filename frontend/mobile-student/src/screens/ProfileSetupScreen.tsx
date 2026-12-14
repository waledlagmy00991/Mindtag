import React, { useEffect, useState } from 'react';
import {
  View, Text, StyleSheet, ScrollView, TouchableOpacity, ActivityIndicator, Alert
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Lock, Info } from 'lucide-react-native';
import { useNavigation, useRoute, RouteProp } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { RootStackParamList } from '../../App';
import { GradientBackground } from '../components/GradientBackground';
import { Input } from '../components/Input';
import { GradientButton } from '../components/GradientButton';
import { usePreferences } from '../context/PreferencesContext';
import { courseApi } from '../api/courseApi';

const FALLBACK_YEARS = [1, 2, 3, 4, 5];
const FALLBACK_DEPARTMENTS = ['Computer Science', 'Information Systems', 'Artificial Intelligence', 'Engineering', 'Medicine', 'Pharmacy'];

interface TreeGroup { id: string; name: string }
interface TreeDept { id: string; name: string; code?: string; groups: TreeGroup[] }
interface TreeYear { id: string; yearNumber: number; name: string; departments: TreeDept[] }
interface TreeFaculty { id: string; name: string; code: string; years: TreeYear[] }

type ProfileSetupRouteProp = RouteProp<RootStackParamList, 'ProfileSetup'>;

export const ProfileSetupScreen = () => {
  const route = useRoute<ProfileSetupRouteProp>();
  const { registrationData } = route.params;
  const { colors, fonts, isRtl } = usePreferences();

  const [tree, setTree] = useState<TreeFaculty[]>([]);
  const [loadingTree, setLoadingTree] = useState(true);
  const [studentId, setStudentId] = useState('');
  const [selectedFacultyId, setSelectedFacultyId] = useState<string>('');
  const [selectedYearId, setSelectedYearId] = useState<string>('');
  const [selectedDeptId, setSelectedDeptId] = useState<string>('');
  const [selectedGroupId, setSelectedGroupId] = useState<string>('');
  const [fallbackDept, setFallbackDept] = useState(FALLBACK_DEPARTMENTS[0]);
  const [fallbackYear, setFallbackYear] = useState<number>(1);
  const [loading, setLoading] = useState(false);

  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();

  useEffect(() => {
    courseApi.getPublicAcademicTree()
      .then(res => {
        const list: TreeFaculty[] = res.data?.data || [];
        setTree(list);
        if (list.length > 0) {
          const f = list[0];
          const y = f.years?.[0];
          const d = y?.departments?.[0];
          const g = d?.groups?.[0];
          setSelectedFacultyId(f.id);
          if (y) {
            setSelectedYearId(y.id);
            setFallbackYear(y.yearNumber);
          }
          if (d) {
            setSelectedDeptId(d.id);
            setFallbackDept(d.name);
          }
          if (g) setSelectedGroupId(g.id);
        }
      })
      .catch(() => setTree([]))
      .finally(() => setLoadingTree(false));
  }, []);

  const currentFaculty = tree.find(f => f.id === selectedFacultyId) || null;
  const currentYear = currentFaculty?.years.find(y => y.id === selectedYearId) || null;
  const currentDept = currentYear?.departments.find(d => d.id === selectedDeptId) || null;
  const currentGroup = currentDept?.groups.find(g => g.id === selectedGroupId) || null;

  const handleSelectFaculty = (fac: TreeFaculty) => {
    setSelectedFacultyId(fac.id);
    const firstY = fac.years?.[0];
    setSelectedYearId(firstY?.id || '');
    if (firstY) setFallbackYear(firstY.yearNumber);
    const firstD = firstY?.departments?.[0];
    setSelectedDeptId(firstD?.id || '');
    if (firstD) setFallbackDept(firstD.name);
    const firstG = firstD?.groups?.[0];
    setSelectedGroupId(firstG?.id || '');
  };

  const handleSelectYear = (yr: TreeYear) => {
    setSelectedYearId(yr.id);
    setFallbackYear(yr.yearNumber);
    const firstD = yr.departments?.[0];
    setSelectedDeptId(firstD?.id || '');
    if (firstD) setFallbackDept(firstD.name);
    const firstG = firstD?.groups?.[0];
    setSelectedGroupId(firstG?.id || '');
  };

  const handleSelectDept = (dept: TreeDept) => {
    setSelectedDeptId(dept.id);
    setFallbackDept(dept.name);
    const firstG = dept.groups?.[0];
    setSelectedGroupId(firstG?.id || '');
  };

  const handleContinue = () => {
    if (!studentId.trim()) {
      Alert.alert(isRtl ? 'خطأ' : 'Error', isRtl ? 'اكتب رقمك الجامعي لو سمحت' : 'Please enter your Student ID');
      return;
    }

    setLoading(true);
    setTimeout(() => {
      setLoading(false);
      navigation.navigate('ProfileSetupStep2', {
        registrationData,
        academicData: {
          studentId: studentId.trim(),
          facultyId: currentFaculty?.id || null,
          facultyName: currentFaculty?.name || null,
          academicYearId: currentYear?.id || null,
          year: currentYear?.yearNumber || fallbackYear,
          academicDepartmentId: currentDept?.id || null,
          department: currentDept?.name || fallbackDept,
          studentGroupId: currentGroup?.id || null,
          sectionGroup: currentGroup?.name || null,
        },
      });
    }, 150);
  };

  return (
    <GradientBackground>
      <SafeAreaView style={styles.safeArea}>
        <View style={[styles.navbar, { flexDirection: isRtl ? 'row-reverse' : 'row' }]}>
          <View style={[styles.brandRow, { flexDirection: isRtl ? 'row-reverse' : 'row' }]}>
            <View style={[styles.brandMark, { backgroundColor: colors.primary }]}>
              <Text style={{ color: colors.buttonText, fontFamily: fonts.black, fontSize: 12 }}>M</Text>
            </View>
            <Text style={{ color: colors.textDefault, fontFamily: fonts.bold, fontSize: 16 }}>Mindtag</Text>
          </View>
          <TouchableOpacity onPress={() => navigation.goBack()}>
            <Text style={{ color: colors.textMuted, fontSize: 13, fontFamily: fonts.semiBold }}>
              {isRtl ? 'رجوع' : 'Back'}
            </Text>
          </TouchableOpacity>
        </View>

        <View style={styles.progressContainer}>
          <View style={styles.progressBarWrapper}>
            <View style={[styles.progressSegment, { backgroundColor: colors.primary }]} />
            <View style={[styles.progressSegment, { backgroundColor: colors.border }]} />
            <View style={[styles.progressSegment, { backgroundColor: colors.border }]} />
          </View>
          <Text style={[styles.stepText, { color: colors.textMuted, fontFamily: fonts.bold }]}>
            {isRtl ? 'الخطوة 1 من 3' : 'STEP 1 OF 3'}
          </Text>
        </View>

        <ScrollView contentContainerStyle={styles.stepContainer} showsVerticalScrollIndicator={false}>
          <View style={styles.header}>
            <Text style={[styles.title, { color: colors.textDefault, fontFamily: fonts.extraBold, textAlign: isRtl ? 'right' : 'left' }]}>
              {isRtl ? 'بياناتك الأكاديمية' : 'Academic profile'}
            </Text>
            <Text style={[styles.subtitle, { color: colors.textMuted, fontFamily: fonts.regular, textAlign: isRtl ? 'right' : 'left' }]}>
              {isRtl ? 'اختار كليتك والفرقة والتخصص والمجموعة من القائمة الرسمية.' : 'Select your official faculty, academic year, department, and group.'}
            </Text>
          </View>

          <View style={styles.form}>
            <Input
              label={isRtl ? 'الرقم الجامعي' : 'STUDENT ID'}
              placeholder="2025001"
              value={studentId}
              onChangeText={setStudentId}
              rightIcon={<Lock color={colors.textMuted} size={18} />}
            />

            {loadingTree ? (
              <View style={{ paddingVertical: 16, alignItems: 'center' }}>
                <ActivityIndicator size="small" color={colors.primary} />
              </View>
            ) : tree.length > 0 ? (
              <>
                <View style={styles.fieldContainer}>
                  <Text style={[styles.fieldLabel, { color: colors.textMuted, fontFamily: fonts.bold, textAlign: isRtl ? 'right' : 'left' }]}>
                    {isRtl ? 'الكلية' : 'FACULTY'}
                  </Text>
                  <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.deptPillWrapper}>
                    {tree.map(fac => {
                      const active = selectedFacultyId === fac.id;
                      return (
                        <TouchableOpacity
                          key={fac.id}
                          style={[
                            styles.pill,
                            { backgroundColor: active ? colors.primary : colors.surface, borderColor: active ? colors.primary : colors.border },
                          ]}
                          onPress={() => handleSelectFaculty(fac)}
                        >
                          <Text style={{ color: active ? colors.buttonText : colors.textDefault, fontSize: 13, fontFamily: fonts.semiBold }}>
                            {fac.name}
                          </Text>
                        </TouchableOpacity>
                      );
                    })}
                  </ScrollView>
                </View>

                {currentFaculty && currentFaculty.years.length > 0 && (
                  <View style={styles.yearContainer}>
                    <Text style={[styles.fieldLabel, { color: colors.textMuted, fontFamily: fonts.bold, textAlign: isRtl ? 'right' : 'left' }]}>
                      {isRtl ? 'الفرقة الدراسية' : 'ACADEMIC YEAR'}
                    </Text>
                    <View style={styles.pillWrapper}>
                      {currentFaculty.years.map(yr => {
                        const active = selectedYearId === yr.id;
                        return (
                          <TouchableOpacity
                            key={yr.id}
                            style={[
                              styles.pill,
                              { backgroundColor: active ? colors.primary : colors.surface, borderColor: active ? colors.primary : colors.border },
                            ]}
                            onPress={() => handleSelectYear(yr)}
                          >
                            <Text style={{ color: active ? colors.buttonText : colors.textDefault, fontSize: 13, fontFamily: fonts.semiBold }}>
                              {yr.name}
                            </Text>
                          </TouchableOpacity>
                        );
                      })}
                    </View>
                  </View>
                )}

                {currentYear && currentYear.departments.length > 0 && (
                  <View style={styles.fieldContainer}>
                    <Text style={[styles.fieldLabel, { color: colors.textMuted, fontFamily: fonts.bold, textAlign: isRtl ? 'right' : 'left' }]}>
                      {isRtl ? 'التخصص / القسم' : 'DEPARTMENT'}
                    </Text>
                    <View style={styles.pillWrapper}>
                      {currentYear.departments.map(dept => {
                        const active = selectedDeptId === dept.id;
                        return (
                          <TouchableOpacity
                            key={dept.id}
                            style={[
                              styles.pill,
                              { backgroundColor: active ? colors.primary : colors.surface, borderColor: active ? colors.primary : colors.border },
                            ]}
                            onPress={() => handleSelectDept(dept)}
                          >
                            <Text style={{ color: active ? colors.buttonText : colors.textDefault, fontSize: 13, fontFamily: fonts.semiBold }}>
                              {dept.name}
                            </Text>
                          </TouchableOpacity>
                        );
                      })}
                    </View>
                  </View>
                )}

                {currentDept && currentDept.groups.length > 0 && (
                  <View style={styles.fieldContainer}>
                    <Text style={[styles.fieldLabel, { color: colors.textMuted, fontFamily: fonts.bold, textAlign: isRtl ? 'right' : 'left' }]}>
                      {isRtl ? 'المجموعة / السكشن' : 'GROUP / SECTION'}
                    </Text>
                    <View style={styles.pillWrapper}>
                      {currentDept.groups.map(grp => {
                        const active = selectedGroupId === grp.id;
                        return (
                          <TouchableOpacity
                            key={grp.id}
                            style={[
                              styles.pill,
                              { backgroundColor: active ? colors.primary : colors.surface, borderColor: active ? colors.primary : colors.border },
                            ]}
                            onPress={() => setSelectedGroupId(grp.id)}
                          >
                            <Text style={{ color: active ? colors.buttonText : colors.textDefault, fontSize: 13, fontFamily: fonts.semiBold }}>
                              {grp.name}
                            </Text>
                          </TouchableOpacity>
                        );
                      })}
                    </View>
                  </View>
                )}
              </>
            ) : (
              <>
                <View style={styles.fieldContainer}>
                  <Text style={[styles.fieldLabel, { color: colors.textMuted, fontFamily: fonts.bold, textAlign: isRtl ? 'right' : 'left' }]}>
                    {isRtl ? 'التخصص' : 'DEPARTMENT'}
                  </Text>
                  <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.deptPillWrapper}>
                    {FALLBACK_DEPARTMENTS.map(dept => {
                      const active = fallbackDept === dept;
                      return (
                        <TouchableOpacity
                          key={dept}
                          style={[styles.pill, { backgroundColor: active ? colors.primary : colors.surface, borderColor: active ? colors.primary : colors.border }]}
                          onPress={() => setFallbackDept(dept)}
                        >
                          <Text style={{ color: active ? colors.buttonText : colors.textDefault, fontSize: 13, fontFamily: fonts.semiBold }}>{dept}</Text>
                        </TouchableOpacity>
                      );
                    })}
                  </ScrollView>
                </View>
                <View style={styles.yearContainer}>
                  <Text style={[styles.fieldLabel, { color: colors.textMuted, fontFamily: fonts.bold, textAlign: isRtl ? 'right' : 'left' }]}>
                    {isRtl ? 'الفرقة الدراسية' : 'ACADEMIC YEAR'}
                  </Text>
                  <View style={styles.pillWrapper}>
                    {FALLBACK_YEARS.map(yr => {
                      const active = fallbackYear === yr;
                      return (
                        <TouchableOpacity
                          key={yr}
                          style={[styles.pill, { backgroundColor: active ? colors.primary : colors.surface, borderColor: active ? colors.primary : colors.border }]}
                          onPress={() => setFallbackYear(yr)}
                        >
                          <Text style={{ color: active ? colors.buttonText : colors.textDefault, fontSize: 13, fontFamily: fonts.semiBold }}>
                            {isRtl ? `الفرقة ${yr}` : `Year ${yr}`}
                          </Text>
                        </TouchableOpacity>
                      );
                    })}
                  </View>
                </View>
              </>
            )}
          </View>

          <View style={[styles.securityBox, { backgroundColor: colors.surface, borderColor: colors.border, flexDirection: isRtl ? 'row-reverse' : 'row' }]}>
            <Info color={colors.textMuted} size={18} />
            <View style={{ flex: 1 }}>
              <Text style={{ color: colors.textDefault, fontSize: 13, fontFamily: fonts.bold, marginBottom: 2, textAlign: isRtl ? 'right' : 'left' }}>
                {isRtl ? 'الخصوصية والأمان' : 'Security & Privacy'}
              </Text>
              <Text style={{ color: colors.textMuted, fontSize: 12.5, fontFamily: fonts.regular, lineHeight: 18, textAlign: isRtl ? 'right' : 'left' }}>
                {isRtl ? 'بيتم التحقق من رقمك الجامعي وربطه بحسابك بشكل آمن.' : 'Your Student ID is linked privately to your university account.'}
              </Text>
            </View>
          </View>
        </ScrollView>

        <View style={styles.footer}>
          {loading ? (
            <ActivityIndicator size="small" color={colors.primary} />
          ) : (
            <GradientButton title={isRtl ? 'التالي' : 'Continue'} onPress={handleContinue} />
          )}
        </View>
      </SafeAreaView>
    </GradientBackground>
  );
};

const styles = StyleSheet.create({
  safeArea: { flex: 1 },
  navbar: { justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: 20, paddingVertical: 14 },
  brandRow: { alignItems: 'center', gap: 8 },
  brandMark: { width: 26, height: 26, borderRadius: 7, alignItems: 'center', justifyContent: 'center' },
  progressContainer: { alignItems: 'center', marginVertical: 12 },
  progressBarWrapper: { flexDirection: 'row', gap: 8, marginBottom: 8 },
  progressSegment: { width: 44, height: 4, borderRadius: 2 },
  stepText: { fontSize: 10.5, letterSpacing: 0.8 },
  stepContainer: { paddingHorizontal: 20, paddingBottom: 24 },
  header: { marginBottom: 24, gap: 6 },
  title: { fontSize: 26, letterSpacing: -0.4 },
  subtitle: { fontSize: 14, lineHeight: 20 },
  form: { marginBottom: 20 },
  fieldContainer: { marginTop: 12, marginBottom: 8 },
  fieldLabel: { fontSize: 11.5, marginBottom: 8 },
  deptPillWrapper: { gap: 8, paddingRight: 16 },
  yearContainer: { marginTop: 14 },
  pillWrapper: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  pill: { paddingHorizontal: 14, paddingVertical: 8, borderRadius: 9, borderWidth: 1 },
  securityBox: { padding: 16, borderRadius: 14, borderWidth: 1, gap: 12, alignItems: 'flex-start' },
  footer: { padding: 20 },
});
