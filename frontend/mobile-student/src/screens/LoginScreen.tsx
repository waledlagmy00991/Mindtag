import React, { useState } from 'react';
import {
  View, Text, StyleSheet, TextInput, TouchableOpacity, ActivityIndicator,
  Alert, Modal, KeyboardAvoidingView, Platform, ScrollView
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Eye, EyeOff, Moon, Sun, Globe, Server, ArrowRight, ArrowLeft } from 'lucide-react-native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useDispatch } from 'react-redux';
import * as SecureStore from 'expo-secure-store';
import { RootStackParamList } from '../../App';
import { usePreferences } from '../context/PreferencesContext';
import { BASE_URL, resetApiBaseUrl, setApiBaseUrl } from '../api/client';
import { setCredentials } from '../store/authSlice';
import { authApi } from '../api/authApi';

type LoginScreenNavigationProp = NativeStackNavigationProp<RootStackParamList, 'Login'>;

interface Props {
  navigation: LoginScreenNavigationProp;
}

export default function LoginScreen({ navigation }: Props) {
  const insets = useSafeAreaInsets();
  const dispatch = useDispatch();
  const { colors, fonts, isDark, setThemeMode, language, setLanguage, isRtl } = usePreferences();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [serverModalOpen, setServerModalOpen] = useState(false);
  const [serverUrlInput, setServerUrlInput] = useState(BASE_URL);

  const handleSaveServerUrl = async () => {
    try {
      const updated = await setApiBaseUrl(serverUrlInput);
      setServerUrlInput(updated);
      setServerModalOpen(false);
      Alert.alert(isRtl ? 'تم الحفظ' : 'Saved', isRtl ? `عنوان السيرفر: ${updated}` : `Server URL set to ${updated}`);
    } catch (e: any) {
      Alert.alert(isRtl ? 'خطأ' : 'Error', e?.message || 'Failed to save URL');
    }
  };

  const handleResetServerUrl = async () => {
    const def = await resetApiBaseUrl();
    setServerUrlInput(def);
    setServerModalOpen(false);
  };

  const handleLogin = async () => {
    if (!email.trim() || !password) {
      setError(isRtl ? 'من فضلك اكتب الإيميل وكلمة السر' : 'Please enter both email and password');
      return;
    }

    setLoading(true);
    setError(null);

    try {
      const response = await authApi.login(email.trim(), password);
      const { user, accessToken, refreshToken } = response.data;

      await SecureStore.setItemAsync('accessToken', accessToken);
      await SecureStore.setItemAsync('refreshToken', refreshToken);
      dispatch(setCredentials({ user, accessToken, refreshToken }));
      if (user.mustChangePassword) {
        Alert.alert(
          isRtl ? 'غيّر كلمة السر المؤقتة' : 'Change your temporary password',
          isRtl
            ? 'لازم تغيّر كلمة السر قبل استخدام باقي خدمات التطبيق. افتح الملف الشخصي ثم الأمان والخصوصية.'
            : 'Change your temporary password before using the app. Open Profile, then Security & Privacy.'
        );
      }
    } catch (err: any) {
      console.error('Login error details:', err.response?.data || err.message);
      const message =
        err.response?.data?.error?.message ||
        (err.response?.data?.errors ? 'Validation Error: ' + JSON.stringify(err.response.data.errors) : null) ||
        (isRtl ? 'الإيميل أو كلمة السر غلط' : 'Invalid email or password');
      setError(message);
      Alert.alert(isRtl ? 'فشل تسجيل الدخول' : 'Login Failed', message);
    } finally {
      setLoading(false);
    }
  };

  const SubmitArrow = isRtl ? ArrowLeft : ArrowRight;

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={{ flex: 1 }}
      >
        <ScrollView
          contentContainerStyle={[
            styles.scrollContent,
            { paddingTop: Math.max(insets.top, 20), paddingBottom: Math.max(insets.bottom, 24) },
          ]}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          {/* Minimal Editorial Top Bar */}
          <View style={[styles.topBar, { flexDirection: isRtl ? 'row-reverse' : 'row' }]}>
            <View style={[styles.brandMarkRow, { flexDirection: isRtl ? 'row-reverse' : 'row' }]}>
              <View style={[styles.brandBadge, { backgroundColor: colors.primary }]}>
                <Text style={{ color: colors.buttonText, fontFamily: fonts.black, fontSize: 13 }}>M</Text>
              </View>
              <Text style={[styles.brandText, { color: colors.textDefault, fontFamily: fonts.bold }]}>
                Mindtag
              </Text>
            </View>

            <View style={[styles.utilActions, { flexDirection: isRtl ? 'row-reverse' : 'row' }]}>
              <TouchableOpacity
                onPress={() => {
                  setServerUrlInput(BASE_URL);
                  setServerModalOpen(true);
                }}
                accessibilityLabel="Server URL"
                style={[styles.utilBtn, { backgroundColor: colors.surface, borderColor: colors.border }]}
              >
                <Server size={15} color={colors.textMuted} />
              </TouchableOpacity>
              <TouchableOpacity
                onPress={() => setThemeMode(isDark ? 'light' : 'dark')}
                accessibilityLabel="Toggle theme"
                style={[styles.utilBtn, { backgroundColor: colors.surface, borderColor: colors.border }]}
              >
                {isDark ? <Sun size={15} color={colors.textMuted} /> : <Moon size={15} color={colors.textMuted} />}
              </TouchableOpacity>
              <TouchableOpacity
                onPress={() => setLanguage(language === 'en' ? 'ar' : 'en')}
                style={[styles.langBtn, { backgroundColor: colors.surface, borderColor: colors.border }]}
              >
                <Globe size={14} color={colors.textMuted} />
                <Text style={{ color: colors.textDefault, fontFamily: fonts.semiBold, fontSize: 12 }}>
                  {language === 'en' ? 'مصري' : 'EN'}
                </Text>
              </TouchableOpacity>
            </View>
          </View>

          {/* Editorial Headline */}
          <View style={styles.headlineWrap}>
            <Text style={[styles.title, { color: colors.textDefault, fontFamily: fonts.extraBold, textAlign: isRtl ? 'right' : 'left' }]}>
              {isRtl ? 'تسجيل الدخول' : 'Sign in'}
            </Text>
            <Text style={[styles.subtitle, { color: colors.textMuted, fontFamily: fonts.regular, textAlign: isRtl ? 'right' : 'left' }]}>
              {isRtl
                ? 'استخدم إيميلك الجامعي لمتابعة محاضراتك، منشورات الكلية، والحضور.'
                : 'Use your university account to access courses, feed updates, and QR check-in.'}
            </Text>
          </View>

          {/* Clean Bordered Form */}
          <View style={styles.formSection}>
            <View style={styles.fieldGroup}>
              <Text style={[styles.fieldLabel, { color: colors.textDefault, fontFamily: fonts.semiBold, textAlign: isRtl ? 'right' : 'left' }]}>
                {isRtl ? 'الإيميل الجامعي' : 'University Email'}
              </Text>
              <View style={[styles.inputBox, { backgroundColor: colors.surface, borderColor: colors.border, flexDirection: isRtl ? 'row-reverse' : 'row' }]}>
                <TextInput
                  style={[styles.input, { color: colors.textDefault, fontFamily: fonts.regular, textAlign: isRtl ? 'right' : 'left' }]}
                  placeholder="student@university.edu"
                  placeholderTextColor={colors.textPlaceholder}
                  keyboardType="email-address"
                  autoCapitalize="none"
                  autoCorrect={false}
                  value={email}
                  onChangeText={v => {
                    setEmail(v);
                    if (error) setError(null);
                  }}
                />
              </View>
            </View>

            <View style={styles.fieldGroup}>
              <View style={{ flexDirection: isRtl ? 'row-reverse' : 'row', alignItems: 'center', justifyContent: 'space-between' }}>
                <Text style={[styles.fieldLabel, { color: colors.textDefault, fontFamily: fonts.semiBold, textAlign: isRtl ? 'right' : 'left' }]}>
                  {isRtl ? 'كلمة السر' : 'Password'}
                </Text>
                <TouchableOpacity
                  onPress={() => navigation.navigate('ForgotPassword', { initialEmail: email.trim() || undefined })}
                  hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                >
                  <Text style={{ color: colors.textMuted, fontFamily: fonts.semiBold, fontSize: 12.5 }}>
                    {isRtl ? 'نسيت كلمة السر؟' : 'Forgot password?'}
                  </Text>
                </TouchableOpacity>
              </View>
              <View style={[styles.inputBox, { backgroundColor: colors.surface, borderColor: colors.border, flexDirection: isRtl ? 'row-reverse' : 'row' }]}>
                <TextInput
                  style={[styles.input, { color: colors.textDefault, fontFamily: fonts.regular, textAlign: isRtl ? 'right' : 'left' }]}
                  placeholder={isRtl ? '••••••••' : 'Enter your password'}
                  placeholderTextColor={colors.textPlaceholder}
                  secureTextEntry={!showPassword}
                  value={password}
                  onChangeText={v => {
                    setPassword(v);
                    if (error) setError(null);
                  }}
                />
                <TouchableOpacity
                  hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
                  onPress={() => setShowPassword(!showPassword)}
                  style={{ paddingHorizontal: 4 }}
                >
                  {showPassword ? <EyeOff color={colors.textMuted} size={18} /> : <Eye color={colors.textMuted} size={18} />}
                </TouchableOpacity>
              </View>
            </View>

            {error && (
              <View style={[styles.errorBanner, { backgroundColor: `${colors.danger}14`, borderColor: `${colors.danger}35` }]}>
                <Text style={{ color: colors.danger, fontFamily: fonts.medium, fontSize: 13, textAlign: isRtl ? 'right' : 'left' }}>
                  {error}
                </Text>
              </View>
            )}

            <TouchableOpacity
              activeOpacity={0.86}
              onPress={handleLogin}
              disabled={loading}
              style={[
                styles.submitBtn,
                { backgroundColor: colors.primary, opacity: loading ? 0.65 : 1, flexDirection: isRtl ? 'row-reverse' : 'row' },
              ]}
            >
              {loading ? (
                <ActivityIndicator color={colors.buttonText} />
              ) : (
                <>
                  <Text style={[styles.submitBtnText, { color: colors.buttonText, fontFamily: fonts.bold }]}>
                    {isRtl ? 'دخول' : 'Continue'}
                  </Text>
                  <SubmitArrow size={17} color={colors.buttonText} />
                </>
              )}
            </TouchableOpacity>

            <Text style={[styles.deviceNote, { color: colors.textPlaceholder, fontFamily: fonts.regular }]}>
              {isRtl ? 'يتم ربط هذا الجهاز بحسابك الجامعي تلقائياً' : 'Bound to your active university device'}
            </Text>
          </View>

          {/* Footer Action */}
          <View style={styles.footerRow}>
            <TouchableOpacity
              onPress={() => navigation.navigate('Registration')}
              style={[styles.secondaryLinkBtn, { borderColor: colors.border, backgroundColor: colors.surface }]}
            >
              <Text style={{ color: colors.textMuted, fontFamily: fonts.medium, fontSize: 13 }}>
                {isRtl ? 'طالب جديد؟ ' : 'New student? '}
                <Text style={{ color: colors.textDefault, fontFamily: fonts.bold }}>
                  {isRtl ? 'إنشاء حساب' : 'Create account'}
                </Text>
              </Text>
            </TouchableOpacity>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>

      {/* Server URL Modal */}
      <Modal visible={serverModalOpen} transparent animationType="fade" onRequestClose={() => setServerModalOpen(false)}>
        <View style={styles.modalBackdrop}>
          <View style={[styles.modalCard, { backgroundColor: colors.surface, borderColor: colors.border }]}>
            <Text style={{ color: colors.textDefault, fontFamily: fonts.bold, fontSize: 16, textAlign: isRtl ? 'right' : 'left' }}>
              {isRtl ? 'عنوان السيرفر (Backend API)' : 'Server URL'}
            </Text>
            <Text style={{ color: colors.textMuted, fontFamily: fonts.regular, fontSize: 12, textAlign: isRtl ? 'right' : 'left', lineHeight: 18 }}>
              {isRtl
                ? 'لو IP الكمبيوتر اتغير على الواي فاي، اكتب العنوان الجديد هنا (مثال: http://192.168.1.9:5000).'
                : 'Update the local server URL if your PC Wi-Fi IP changes (e.g. http://192.168.1.9:5000).'}
            </Text>
            <TextInput
              value={serverUrlInput}
              onChangeText={setServerUrlInput}
              autoCapitalize="none"
              autoCorrect={false}
              placeholder="http://192.168.1.9:5000"
              placeholderTextColor={colors.textPlaceholder}
              style={[styles.modalInput, { backgroundColor: colors.inputBg, borderColor: colors.border, color: colors.textDefault, fontFamily: fonts.regular }]}
            />
            <View style={{ flexDirection: 'row', justifyContent: 'flex-end', gap: 10, marginTop: 4 }}>
              <TouchableOpacity onPress={handleResetServerUrl} style={styles.modalTextBtn}>
                <Text style={{ color: colors.textMuted, fontFamily: fonts.medium }}>{isRtl ? 'افتراضي' : 'Reset'}</Text>
              </TouchableOpacity>
              <TouchableOpacity onPress={() => setServerModalOpen(false)} style={styles.modalTextBtn}>
                <Text style={{ color: colors.textMuted, fontFamily: fonts.medium }}>{isRtl ? 'إلغاء' : 'Cancel'}</Text>
              </TouchableOpacity>
              <TouchableOpacity
                onPress={handleSaveServerUrl}
                style={[styles.modalSaveBtn, { backgroundColor: colors.primary }]}
              >
                <Text style={{ color: colors.buttonText, fontFamily: fonts.bold }}>{isRtl ? 'حفظ' : 'Save'}</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  scrollContent: {
    flexGrow: 1,
    paddingHorizontal: 24,
    justifyContent: 'space-between',
  },
  topBar: {
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 32,
  },
  brandMarkRow: {
    alignItems: 'center',
    gap: 10,
  },
  brandBadge: {
    width: 28,
    height: 28,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  brandText: {
    fontSize: 17,
    letterSpacing: -0.3,
  },
  utilActions: {
    alignItems: 'center',
    gap: 8,
  },
  utilBtn: {
    width: 34,
    height: 34,
    borderRadius: 10,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  langBtn: {
    height: 34,
    paddingHorizontal: 10,
    borderRadius: 10,
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  headlineWrap: {
    gap: 8,
    marginBottom: 28,
  },
  title: {
    fontSize: 30,
    letterSpacing: -0.6,
  },
  subtitle: {
    fontSize: 14,
    lineHeight: 21,
  },
  formSection: {
    gap: 16,
  },
  fieldGroup: {
    gap: 7,
  },
  fieldLabel: {
    fontSize: 13,
  },
  inputBox: {
    height: 50,
    borderRadius: 12,
    borderWidth: 1,
    paddingHorizontal: 14,
    alignItems: 'center',
  },
  input: {
    flex: 1,
    fontSize: 15,
    height: '100%',
  },
  errorBanner: {
    borderRadius: 10,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  submitBtn: {
    height: 50,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    marginTop: 6,
  },
  submitBtnText: {
    fontSize: 15,
  },
  deviceNote: {
    fontSize: 12,
    textAlign: 'center',
    marginTop: 4,
  },
  footerRow: {
    marginTop: 32,
  },
  secondaryLinkBtn: {
    height: 46,
    borderRadius: 12,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.55)',
    justifyContent: 'center',
    padding: 24,
  },
  modalCard: {
    borderRadius: 16,
    padding: 20,
    borderWidth: 1,
    gap: 12,
  },
  modalInput: {
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
  },
  modalTextBtn: {
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  modalSaveBtn: {
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 10,
  },
});
