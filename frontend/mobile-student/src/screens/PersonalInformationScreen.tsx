import React, { useEffect, useRef, useState } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, ScrollView, TextInput, ActivityIndicator, Alert, Animated } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { RootStackParamList } from '../../App';
import { ArrowLeft, Edit2, Lock, BadgeCheck, Building2, Check, GraduationCap, Layers, Users } from 'lucide-react-native';
import { useSelector, useDispatch } from 'react-redux';
import { RootState } from '../store';
import { updateUser } from '../store/authSlice';
import { authApi } from '../api/authApi';
import { courseApi } from '../api/courseApi';
import { usePreferences } from '../context/PreferencesContext';
import { isUniversityAccount } from '../utils/accountTier';

type PersonalInformationScreenNavigationProp = NativeStackNavigationProp<RootStackParamList, 'PersonalInformation'>;

interface Props {
  navigation: PersonalInformationScreenNavigationProp;
}

const YEARS = [1, 2, 3, 4, 5];

interface TreeGroup { id: string; name: string }
interface TreeDept { id: string; name: string; code?: string; groups: TreeGroup[] }
interface TreeYear { id: string; yearNumber: number; name: string; departments: TreeDept[] }
interface TreeFaculty { id: string; name: string; code: string; years: TreeYear[] }

export default function PersonalInformationScreen({ navigation }: Props) {
  const user = useSelector((state: RootState) => state.auth.user);
  const dispatch = useDispatch();
  const { colors, fonts, t, isRtl } = usePreferences();
  const isUniversity = isUniversityAccount(user);

  const [tree, setTree] = useState<TreeFaculty[]>([]);
  const [fullName, setFullName] = useState(user?.fullName || '');
  const [facultyName, setFacultyName] = useState(user?.facultyName || '');
  const [department, setDepartment] = useState(user?.department || 'Computer Science');
  const [activeYear, setActiveYear] = useState<number>(Number(user?.year) || 1);
  const [sectionGroup, setSectionGroup] = useState(user?.sectionGroup || '');
  const [facultyId, setFacultyId] = useState<string>('');
  const [academicYearId, setAcademicYearId] = useState<string>('');
  const [academicDepartmentId, setAcademicDepartmentId] = useState<string>('');
  const [studentGroupId, setStudentGroupId] = useState<string>('');
  const [loading, setLoading] = useState(false);

  // Subtle live pulse animation for the student's current academic year node on the timeline
  const pulseAnim = useRef(new Animated.Value(1)).current;
  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulseAnim, { toValue: 1.38, duration: 950, useNativeDriver: true }),
        Animated.timing(pulseAnim, { toValue: 1, duration: 950, useNativeDriver: true }),
      ])
    );
    loop.start();
    return () => loop.stop();
  }, [pulseAnim]);

  useEffect(() => {
    courseApi.getPublicAcademicTree()
      .then(res => {
        const list: TreeFaculty[] = res.data?.data || [];
        setTree(list);
        if (list.length > 0) {
          const matchedFac = list.find(f => f.name === user?.facultyName) || list[0];
          setFacultyId(matchedFac.id);
          setFacultyName(matchedFac.name);
          const matchedYr = matchedFac.years.find(y => y.yearNumber === (Number(user?.year) || 1)) || matchedFac.years[0];
          if (matchedYr) {
            setAcademicYearId(matchedYr.id);
            setActiveYear(matchedYr.yearNumber);
            const matchedDept = matchedYr.departments.find(d => d.name === user?.department) || matchedYr.departments[0];
            if (matchedDept) {
              setAcademicDepartmentId(matchedDept.id);
              setDepartment(matchedDept.name);
              const matchedGrp = matchedDept.groups.find(g => g.name === user?.sectionGroup) || matchedDept.groups[0];
              if (matchedGrp) {
                setStudentGroupId(matchedGrp.id);
                setSectionGroup(matchedGrp.name);
              }
            }
          }
        }
      })
      .catch(() => {});
  }, []);

  const currentFaculty = tree.find(f => f.id === facultyId) || null;
  const currentYear = currentFaculty?.years.find(y => y.id === academicYearId) || null;
  const currentDept = currentYear?.departments.find(d => d.id === academicDepartmentId) || null;

  const handleSave = async () => {
    if (!fullName.trim()) return Alert.alert('Validation', 'Please enter your name.');
    setLoading(true);
    try {
      // Academic hierarchy (Faculty, Year, Department, Group) is read-only and managed by Admin
      const payload = {
        fullName: fullName.trim(),
      };
      const res = await authApi.updateProfile(payload);
      dispatch(updateUser(res.data || payload));
      Alert.alert(isRtl ? 'تم الحفظ' : 'Saved', isRtl ? 'بياناتك اتحدثت تمام' : 'Profile updated successfully');
      navigation.goBack();
    } catch (err: any) {
      Alert.alert('Error', err.response?.data?.error?.message || 'Failed to update profile');
    } finally {
      setLoading(false);
    }
  };

  const timelineYears: Array<{ yearNumber: number; label: string }> =
    currentFaculty && currentFaculty.years.length > 0
      ? [...currentFaculty.years]
          .sort((a, b) => a.yearNumber - b.yearNumber)
          .map(y => ({
            yearNumber: y.yearNumber,
            label: isRtl ? `سنة ${y.yearNumber}` : `Y${y.yearNumber}`,
          }))
      : YEARS.slice(0, 4).map(num => ({
          yearNumber: num,
          label: isRtl ? `سنة ${num}` : `Y${num}`,
        }));

  const currentYearLabel =
    currentYear?.name || (isRtl ? `الفرقة ${activeYear}` : `Year ${activeYear}`);

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: colors.background }]}>
      <View style={[styles.header, { flexDirection: isRtl ? 'row-reverse' : 'row' }]}>
        <TouchableOpacity onPress={() => navigation.goBack()} style={{ padding: 4 }}>
          <ArrowLeft color={colors.textDefault} size={24} style={isRtl ? { transform: [{ rotate: '180deg' }] } : undefined} />
        </TouchableOpacity>
        <Text style={{ color: colors.textDefault, fontSize: 18, fontFamily: fonts.bold }}>
          {t.profile.personalInfo}
        </Text>
        <TouchableOpacity onPress={handleSave} disabled={loading}>
          {loading ? <ActivityIndicator size="small" color={colors.primary} /> : <Text style={{ color: colors.primary, fontSize: 15, fontFamily: fonts.bold }}>{isRtl ? 'حفظ' : 'Save'}</Text>}
        </TouchableOpacity>
      </View>

      <ScrollView contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
        <View style={styles.formContainer}>
          <View style={styles.inputGroup}>
            <Text style={[styles.inputLabel, { color: colors.textMuted, fontFamily: fonts.bold, textAlign: isRtl ? 'right' : 'left' }]}>
              {isRtl ? 'الاسم بالكامل' : 'FULL NAME'}
            </Text>
            <View style={[styles.inputBox, { backgroundColor: colors.surface, borderColor: colors.border, flexDirection: isRtl ? 'row-reverse' : 'row' }]}>
              <TextInput
                style={[styles.input, { color: colors.textDefault, fontFamily: fonts.regular, textAlign: isRtl ? 'right' : 'left' }]}
                value={fullName}
                onChangeText={setFullName}
                placeholderTextColor={colors.textPlaceholder}
              />
              <Edit2 color={colors.textMuted} size={18} />
            </View>
          </View>

          <View style={styles.inputGroup}>
            <Text style={[styles.inputLabel, { color: colors.textMuted, fontFamily: fonts.bold, textAlign: isRtl ? 'right' : 'left' }]}>
              {isUniversity
                ? (isRtl ? 'الإيميل الجامعي' : 'UNIVERSITY EMAIL')
                : (isRtl ? 'البريد الإلكتروني الشخصي' : 'PERSONAL EMAIL')}
            </Text>
            <View style={[styles.inputBox, { backgroundColor: colors.inputBg, borderColor: colors.border, flexDirection: isRtl ? 'row-reverse' : 'row' }]}>
              <TextInput style={[styles.input, { color: colors.textMuted, fontFamily: fonts.regular, textAlign: isRtl ? 'right' : 'left' }]} value={user?.email || ''} editable={false} />
              <Lock color={colors.textMuted} size={18} />
            </View>
          </View>

          {!isUniversity && (
            <View style={styles.inputGroup}>
              <Text style={[styles.inputLabel, { color: colors.textMuted, fontFamily: fonts.bold, textAlign: isRtl ? 'right' : 'left' }]}>
                {isRtl ? 'نوع الحساب' : 'ACCOUNT TYPE'}
              </Text>
              <View style={[styles.facultyCard, { backgroundColor: colors.inputBg, borderColor: colors.border, flexDirection: isRtl ? 'row-reverse' : 'row' }]}>
                <View style={[styles.facultyIconWrap, { backgroundColor: colors.transparentCyan }]}>
                  <BadgeCheck color={colors.primary} size={18} />
                </View>
                <Text style={{ flex: 1, color: colors.textDefault, fontSize: 14, fontFamily: fonts.bold, textAlign: isRtl ? 'right' : 'left' }}>
                  {isRtl ? 'حساب شخصي (غير مرتبط بجامعة)' : 'Personal Account (Standalone)'}
                </Text>
              </View>
            </View>
          )}

          {isUniversity && (
            <>
          <View style={styles.inputGroup}>
            <Text style={[styles.inputLabel, { color: colors.textMuted, fontFamily: fonts.bold, textAlign: isRtl ? 'right' : 'left' }]}>
              {t.profile.studentId.toUpperCase()}
            </Text>
            <View style={[styles.inputBox, { backgroundColor: colors.inputBg, borderColor: colors.border, flexDirection: isRtl ? 'row-reverse' : 'row' }]}>
              <TextInput style={[styles.input, { color: colors.primary, fontFamily: fonts.bold, textAlign: isRtl ? 'right' : 'left' }]} value={user?.studentId || 'Not Linked'} editable={false} />
              <BadgeCheck color={colors.primary} size={18} />
            </View>
          </View>

          {/* Read-only Assigned Faculty */}
          <View style={styles.inputGroup}>
            <Text style={[styles.inputLabel, { color: colors.textMuted, fontFamily: fonts.bold, textAlign: isRtl ? 'right' : 'left' }]}>
              {isRtl ? 'الكلية' : 'FACULTY'}
            </Text>
            <View style={[styles.facultyCard, { backgroundColor: colors.inputBg, borderColor: colors.border, flexDirection: isRtl ? 'row-reverse' : 'row' }]}>
              <View style={[styles.facultyIconWrap, { backgroundColor: colors.transparentCyan }]}>
                <Building2 color={colors.primary} size={18} />
              </View>
              <Text numberOfLines={2} style={{ flex: 1, color: colors.textDefault, fontSize: 14, fontFamily: fonts.bold, textAlign: isRtl ? 'right' : 'left' }}>
                {facultyName || user?.facultyName || (isRtl ? 'غير محدد' : 'Not Assigned')}
              </Text>
              <Lock color={colors.textMuted} size={16} />
            </View>
          </View>

          {/* Read-only Academic Year Timeline */}
          <View style={styles.inputGroup}>
            <View style={{ flexDirection: isRtl ? 'row-reverse' : 'row', justifyContent: 'space-between', alignItems: 'center' }}>
              <Text style={[styles.inputLabel, { color: colors.textMuted, fontFamily: fonts.bold }]}>
                {isRtl ? 'المسار الدراسي (السنة الحالية)' : 'ACADEMIC YEAR TIMELINE'}
              </Text>
              <View style={[styles.currentYearBadge, { backgroundColor: colors.transparentCyan, flexDirection: isRtl ? 'row-reverse' : 'row' }]}>
                <GraduationCap size={13} color={colors.primary} />
                <Text style={{ color: colors.primary, fontSize: 11, fontFamily: fonts.bold }}>{currentYearLabel}</Text>
              </View>
            </View>

            <View style={[styles.timelineCard, { backgroundColor: colors.surface, borderColor: colors.border }]}>
              <View style={[styles.timelineRow, { flexDirection: isRtl ? 'row-reverse' : 'row' }]}>
                {timelineYears.map((item, idx) => {
                  const isCompleted = item.yearNumber < activeYear;
                  const isCurrent = item.yearNumber === activeYear;
                  const isLast = idx === timelineYears.length - 1;
                  const connectorFilled = item.yearNumber < activeYear;

                  return (
                    <React.Fragment key={item.yearNumber}>
                      <View style={styles.timelineStep}>
                        <View style={styles.nodeWrapper}>
                          {isCurrent && (
                            <Animated.View
                              style={[
                                styles.pulseRing,
                                {
                                  backgroundColor: colors.transparentCyan,
                                  borderColor: colors.primary,
                                  transform: [{ scale: pulseAnim }],
                                },
                              ]}
                            />
                          )}
                          <View
                            style={[
                              styles.timelineDot,
                              isCompleted
                                ? { backgroundColor: colors.primary, borderColor: colors.primary }
                                : isCurrent
                                ? { backgroundColor: colors.primary, borderColor: colors.surface, borderWidth: 3 }
                                : { backgroundColor: colors.inputBg, borderColor: colors.border, borderWidth: 2 },
                            ]}
                          >
                            {isCompleted ? (
                              <Check size={13} color="#FFFFFF" strokeWidth={3} />
                            ) : isCurrent ? (
                              <View style={styles.activeInnerDot} />
                            ) : null}
                          </View>
                        </View>
                        <Text
                          numberOfLines={1}
                          style={{
                            marginTop: 8,
                            fontSize: 11,
                            fontFamily: isCurrent ? fonts.extraBold : fonts.medium,
                            color: isCurrent ? colors.primary : isCompleted ? colors.textDefault : colors.textMuted,
                          }}
                        >
                          {item.label}
                        </Text>
                      </View>
                      {!isLast && (
                        <View
                          style={[
                            styles.timelineConnector,
                            { backgroundColor: connectorFilled ? colors.primary : colors.border },
                          ]}
                        />
                      )}
                    </React.Fragment>
                  );
                })}
              </View>

              <View style={[styles.timelineHintRow, { flexDirection: isRtl ? 'row-reverse' : 'row' }]}>
                <Lock size={12} color={colors.textMuted} />
                <Text style={{ color: colors.textMuted, fontSize: 11, fontFamily: fonts.regular, flex: 1, textAlign: isRtl ? 'right' : 'left' }}>
                  {isRtl
                    ? 'البيانات الأكاديمية (الكلية، السنة، القسم، والجروب) محمية وتتحدّث من الأدمن فقط.'
                    : 'Academic details (Faculty, Year, Department, and Group) are locked and updated by Admin only.'}
                </Text>
              </View>
            </View>
          </View>

          {/* Read-only Assigned Department */}
          <View style={styles.inputGroup}>
            <Text style={[styles.inputLabel, { color: colors.textMuted, fontFamily: fonts.bold, textAlign: isRtl ? 'right' : 'left' }]}>
              {isRtl ? 'القسم' : 'DEPARTMENT'}
            </Text>
            <View style={[styles.facultyCard, { backgroundColor: colors.inputBg, borderColor: colors.border, flexDirection: isRtl ? 'row-reverse' : 'row' }]}>
              <View style={[styles.facultyIconWrap, { backgroundColor: colors.transparentPurple }]}>
                <Layers color={colors.secondary} size={18} />
              </View>
              <Text numberOfLines={2} style={{ flex: 1, color: colors.textDefault, fontSize: 14, fontFamily: fonts.bold, textAlign: isRtl ? 'right' : 'left' }}>
                {department || user?.department || (isRtl ? 'غير محدد' : 'Not Assigned')}
              </Text>
              <Lock color={colors.textMuted} size={16} />
            </View>
          </View>

          {/* Read-only Assigned Group / Section */}
          <View style={styles.inputGroup}>
            <Text style={[styles.inputLabel, { color: colors.textMuted, fontFamily: fonts.bold, textAlign: isRtl ? 'right' : 'left' }]}>
              {isRtl ? 'المجموعة / السكشن' : 'GROUP / SECTION'}
            </Text>
            <View style={[styles.facultyCard, { backgroundColor: colors.inputBg, borderColor: colors.border, flexDirection: isRtl ? 'row-reverse' : 'row' }]}>
              <View style={[styles.facultyIconWrap, { backgroundColor: colors.transparentCyan }]}>
                <Users color={colors.primary} size={18} />
              </View>
              <Text numberOfLines={2} style={{ flex: 1, color: colors.textDefault, fontSize: 14, fontFamily: fonts.bold, textAlign: isRtl ? 'right' : 'left' }}>
                {sectionGroup || user?.sectionGroup || (isRtl ? 'غير محدد' : 'Not Assigned')}
              </Text>
              <Lock color={colors.textMuted} size={16} />
            </View>
          </View>
            </>
          )}
        </View>

        <TouchableOpacity style={[styles.saveButton, { backgroundColor: colors.primary }]} onPress={handleSave} disabled={loading}>
          {loading ? <ActivityIndicator color={colors.buttonText} /> : <Text style={{ color: colors.buttonText, fontSize: 15, fontFamily: fonts.bold }}>{isRtl ? 'حفظ التعديلات' : 'SAVE CHANGES'}</Text>}
        </TouchableOpacity>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  header: { height: 64, justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: 20 },
  scrollContent: { padding: 20, paddingBottom: 60 },
  formContainer: { gap: 16, marginBottom: 28 },
  inputGroup: { gap: 6 },
  inputLabel: { fontSize: 11, letterSpacing: 0.6 },
  inputBox: { alignItems: 'center', borderRadius: 16, borderWidth: 1, paddingHorizontal: 14, height: 52, gap: 10 },
  input: { flex: 1, fontSize: 15, height: '100%' },
  facultyCard: { alignItems: 'center', borderRadius: 16, borderWidth: 1, paddingHorizontal: 14, paddingVertical: 12, gap: 10 },
  facultyIconWrap: { width: 34, height: 34, borderRadius: 10, justifyContent: 'center', alignItems: 'center' },
  currentYearBadge: { alignItems: 'center', gap: 5, paddingHorizontal: 10, paddingVertical: 4, borderRadius: 10 },
  timelineCard: { borderRadius: 18, borderWidth: 1, paddingHorizontal: 16, paddingVertical: 18, gap: 14, marginTop: 4 },
  timelineRow: { alignItems: 'flex-start', justifyContent: 'space-between' },
  timelineStep: { alignItems: 'center', minWidth: 44 },
  nodeWrapper: { width: 32, height: 32, justifyContent: 'center', alignItems: 'center' },
  pulseRing: { position: 'absolute', width: 28, height: 28, borderRadius: 14, borderWidth: 1.5, opacity: 0.45 },
  timelineDot: { width: 24, height: 24, borderRadius: 12, justifyContent: 'center', alignItems: 'center' },
  activeInnerDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: '#FFFFFF' },
  timelineConnector: { flex: 1, height: 3, borderRadius: 2, marginTop: 15, marginHorizontal: -4 },
  timelineHintRow: { alignItems: 'center', gap: 6, paddingTop: 4 },
  yearsGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginTop: 4 },
  yearPill: { paddingVertical: 10, paddingHorizontal: 18, borderRadius: 14, borderWidth: 1 },
  saveButton: { height: 52, borderRadius: 16, justifyContent: 'center', alignItems: 'center' },
});
