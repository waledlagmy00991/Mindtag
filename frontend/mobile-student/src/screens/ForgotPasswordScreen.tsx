import React, { useEffect, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TextInput,
  TouchableOpacity,
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  ArrowLeft,
  ArrowRight,
  Mail,
  ShieldCheck,
  KeyRound,
  Eye,
  EyeOff,
  CheckCircle2,
  RefreshCw,
} from 'lucide-react-native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { RouteProp } from '@react-navigation/native';
import { RootStackParamList } from '../../App';
import { usePreferences } from '../context/PreferencesContext';
import { authApi } from '../api/authApi';

type ForgotPasswordNavigationProp = NativeStackNavigationProp<RootStackParamList, 'ForgotPassword'>;
type ForgotPasswordRouteProp = RouteProp<RootStackParamList, 'ForgotPassword'>;

interface Props {
  navigation: ForgotPasswordNavigationProp;
  route: ForgotPasswordRouteProp;
}

type Step = 'email' | 'code' | 'password' | 'success';

export default function ForgotPasswordScreen({ navigation, route }: Props) {
  const insets = useSafeAreaInsets();
  const { colors, fonts, language, isRtl } = usePreferences();

  const [step, setStep] = useState<Step>('email');
  const [email, setEmail] = useState(route.params?.initialEmail || '');
  const [code, setCode] = useState('');
  const [resetToken, setResetToken] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [resending, setResending] = useState(false);
  const [cooldown, setCooldown] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [infoBanner, setInfoBanner] = useState<string | null>(null);

  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = setInterval(() => {
      setCooldown(prev => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => clearInterval(timer);
  }, [cooldown]);

  const hasMinLen = newPassword.length >= 8;
  const hasUpper = /[A-Z]/.test(newPassword);
  const hasDigit = /\d/.test(newPassword);
  const matchesConfirm = newPassword.length > 0 && newPassword === confirmPassword;

  const extractError = (err: any, fallbackAr: string, fallbackEn: string) => {
    const codeKey = err?.response?.data?.error?.code;
    if (codeKey === 'RESET_RATE_LIMITED') {
      return isRtl
        ? 'تم إرسال عدة طلبات مؤخراً. يرجى الانتظار قليلاً قبل المحاولة مرة أخرى.'
        : 'Too many requests. Please wait a moment before trying again.';
    }
    if (codeKey === 'RESET_CODE_INVALID') {
      return isRtl
        ? 'رمز التحقق غير صحيح أو انتهت صلاحيته.'
        : 'The verification code is invalid or has expired.';
    }
    if (codeKey === 'EMAIL_DELIVERY_UNAVAILABLE') {
      return isRtl
        ? 'خدمة البريد الإلكتروني غير مفعّلة حالياً. يرجى التواصل مع إدارة الجامعة.'
        : 'Email delivery service is currently unavailable. Please contact university IT.';
    }
    return err?.response?.data?.error?.message || (isRtl ? fallbackAr : fallbackEn);
  };

  const handleRequestCode = async () => {
    const trimmed = email.trim();
    if (!trimmed || !trimmed.includes('@')) {
      setError(isRtl ? 'من فضلك أدخل بريدك الجامعي بشكل صحيح.' : 'Please enter a valid university email.');
      return;
    }

    setLoading(true);
    setError(null);
    setInfoBanner(null);

    try {
      await authApi.forgotPassword(trimmed, language);
      setStep('code');
      setCooldown(60);
      setInfoBanner(
        isRtl
          ? 'إذا كان هذا البريد مسجلاً لدينا، فقد أرسلنا رمز تحقق مكوّن من 6 أرقام إلى بريدك الإلكتروني.'
          : 'If an account matches this email, we have sent a 6-digit verification code to your inbox.'
      );
    } catch (err: any) {
      setError(extractError(err, 'تعذر إرسال رمز التحقق. حاول مرة أخرى.', 'Could not send verification code. Please try again.'));
    } finally {
      setLoading(false);
    }
  };

  const handleResendCode = async () => {
    if (cooldown > 0 || resending) return;
    setResending(true);
    setError(null);
    try {
      await authApi.forgotPassword(email.trim(), language);
      setCooldown(60);
      setCode('');
      setInfoBanner(
        isRtl
          ? 'تم إرسال رمز تحقق جديد إلى بريدك الإلكتروني.'
          : 'A fresh verification code has been sent to your email.'
      );
    } catch (err: any) {
      setError(extractError(err, 'تعذر إعادة إرسال الرمز.', 'Could not resend the verification code.'));
    } finally {
      setResending(false);
    }
  };

  const handleVerifyCode = async () => {
    const digits = code.replace(/\D/g, '');
    if (digits.length !== 6) {
      setError(isRtl ? 'أدخل رمز التحقق المكوّن من 6 أرقام.' : 'Enter the 6-digit verification code.');
      return;
    }

    setLoading(true);
    setError(null);
    try {
      const response = await authApi.verifyResetCode(email.trim(), digits);
      setResetToken(response.data.resetToken);
      setStep('password');
    } catch (err: any) {
      setError(extractError(err, 'رمز التحقق غير صحيح أو منتهي الصلاحية.', 'Verification code is invalid or expired.'));
    } finally {
      setLoading(false);
    }
  };

  const handleResetPassword = async () => {
    if (!hasMinLen || !hasUpper || !hasDigit) {
      setError(
        isRtl
          ? 'كلمة السر يجب أن تكون 8 أحرف على الأقل وتحتوي على حرف كبير ورقم.'
          : 'Password must be at least 8 characters with 1 uppercase letter and 1 digit.'
      );
      return;
    }
    if (newPassword !== confirmPassword) {
      setError(isRtl ? 'كلمتا السر غير متطابقتين.' : 'Passwords do not match.');
      return;
    }

    setLoading(true);
    setError(null);
    try {
      await authApi.resetPassword(email.trim(), newPassword, resetToken, language);
      setStep('success');
    } catch (err: any) {
      setError(extractError(err, 'تعذر تحديث كلمة السر. حاول مرة أخرى.', 'Could not update your password. Please try again.'));
    } finally {
      setLoading(false);
    }
  };

  const BackIcon = isRtl ? ArrowRight : ArrowLeft;
  const SubmitArrow = isRtl ? ArrowLeft : ArrowRight;
  const stepIndex = step === 'email' ? 1 : step === 'code' ? 2 : 3;

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1 }}>
        <ScrollView
          contentContainerStyle={[
            styles.scrollContent,
            { paddingTop: Math.max(insets.top, 20), paddingBottom: Math.max(insets.bottom, 24) },
          ]}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          {/* Top Bar */}
          <View style={[styles.topBar, { flexDirection: isRtl ? 'row-reverse' : 'row' }]}>
            <TouchableOpacity
              onPress={() => {
                if (step === 'code') {
                  setStep('email');
                  setError(null);
                } else {
                  navigation.goBack();
                }
              }}
              style={[styles.backBtn, { backgroundColor: colors.surface, borderColor: colors.border }]}
              accessibilityLabel="Back"
            >
              <BackIcon size={18} color={colors.textDefault} />
            </TouchableOpacity>

            {step !== 'success' && (
              <View style={[styles.stepIndicator, { backgroundColor: colors.surface, borderColor: colors.border }]}>
                <Text style={{ color: colors.textMuted, fontFamily: fonts.semiBold, fontSize: 12 }}>
                  {isRtl ? `خطوة ${stepIndex} من 3` : `Step ${stepIndex} of 3`}
                </Text>
              </View>
            )}
          </View>

          {step === 'email' && (
            <View style={styles.bodyWrap}>
              <View style={[styles.iconBadge, { backgroundColor: colors.surface, borderColor: colors.border }]}>
                <Mail size={22} color={colors.primary} />
              </View>

              <Text style={[styles.title, { color: colors.textDefault, fontFamily: fonts.extraBold, textAlign: isRtl ? 'right' : 'left' }]}>
                {isRtl ? 'نسيت كلمة السر؟' : 'Forgot password?'}
              </Text>
              <Text style={[styles.subtitle, { color: colors.textMuted, fontFamily: fonts.regular, textAlign: isRtl ? 'right' : 'left' }]}>
                {isRtl
                  ? 'اكتب بريدك الجامعي وهنبعتلك رمز تحقق مكوّن من 6 أرقام لإعادة تعيين كلمة السر بأمان.'
                  : 'Enter your university email and we will send a 6-digit verification code to reset your password securely.'}
              </Text>

              <View style={styles.fieldGroup}>
                <Text style={[styles.fieldLabel, { color: colors.textDefault, fontFamily: fonts.semiBold, textAlign: isRtl ? 'right' : 'left' }]}>
                  {isRtl ? 'الإيميل الجامعي' : 'University Email'}
                </Text>
                <View style={[styles.inputBox, { backgroundColor: colors.surface, borderColor: colors.border }]}>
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

              {error && (
                <View style={[styles.errorBanner, { backgroundColor: `${colors.danger}14`, borderColor: `${colors.danger}35` }]}>
                  <Text style={{ color: colors.danger, fontFamily: fonts.medium, fontSize: 13, textAlign: isRtl ? 'right' : 'left' }}>
                    {error}
                  </Text>
                </View>
              )}

              <TouchableOpacity
                activeOpacity={0.86}
                onPress={handleRequestCode}
                disabled={loading}
                style={[styles.submitBtn, { backgroundColor: colors.primary, opacity: loading ? 0.65 : 1, flexDirection: isRtl ? 'row-reverse' : 'row' }]}
              >
                {loading ? (
                  <ActivityIndicator color={colors.buttonText} />
                ) : (
                  <>
                    <Text style={[styles.submitBtnText, { color: colors.buttonText, fontFamily: fonts.bold }]}>
                      {isRtl ? 'إرسال رمز التحقق' : 'Send verification code'}
                    </Text>
                    <SubmitArrow size={17} color={colors.buttonText} />
                  </>
                )}
              </TouchableOpacity>
            </View>
          )}

          {step === 'code' && (
            <View style={styles.bodyWrap}>
              <View style={[styles.iconBadge, { backgroundColor: colors.surface, borderColor: colors.border }]}>
                <ShieldCheck size={22} color={colors.primary} />
              </View>

              <Text style={[styles.title, { color: colors.textDefault, fontFamily: fonts.extraBold, textAlign: isRtl ? 'right' : 'left' }]}>
                {isRtl ? 'أدخل رمز التحقق' : 'Enter verification code'}
              </Text>
              <Text style={[styles.subtitle, { color: colors.textMuted, fontFamily: fonts.regular, textAlign: isRtl ? 'right' : 'left' }]}>
                {isRtl
                  ? `افحص بريدك الإلكتروني (${email.trim()}) واكتب الرمز المكوّن من 6 أرقام. الرمز صالح لمدة 10 دقائق.`
                  : `Check your inbox (${email.trim()}) and enter the 6-digit code. The code expires in 10 minutes.`}
              </Text>

              {infoBanner && (
                <View style={[styles.infoBanner, { backgroundColor: `${colors.success}14`, borderColor: `${colors.success}35` }]}>
                  <Text style={{ color: colors.success, fontFamily: fonts.medium, fontSize: 12.5, lineHeight: 19, textAlign: isRtl ? 'right' : 'left' }}>
                    {infoBanner}
                  </Text>
                </View>
              )}

              <View style={styles.fieldGroup}>
                <Text style={[styles.fieldLabel, { color: colors.textDefault, fontFamily: fonts.semiBold, textAlign: isRtl ? 'right' : 'left' }]}>
                  {isRtl ? 'رمز التحقق (6 أرقام)' : '6-Digit Verification Code'}
                </Text>
                <View style={[styles.otpBox, { backgroundColor: colors.surface, borderColor: colors.border }]}>
                  <TextInput
                    style={[styles.otpInput, { color: colors.textDefault, fontFamily: fonts.extraBold }]}
                    placeholder="000000"
                    placeholderTextColor={colors.textPlaceholder}
                    keyboardType="number-pad"
                    textContentType="oneTimeCode"
                    maxLength={6}
                    value={code}
                    onChangeText={v => {
                      setCode(v.replace(/\D/g, '').slice(0, 6));
                      if (error) setError(null);
                    }}
                  />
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
                onPress={handleVerifyCode}
                disabled={loading || code.length < 6}
                style={[
                  styles.submitBtn,
                  { backgroundColor: colors.primary, opacity: loading || code.length < 6 ? 0.55 : 1, flexDirection: isRtl ? 'row-reverse' : 'row' },
                ]}
              >
                {loading ? (
                  <ActivityIndicator color={colors.buttonText} />
                ) : (
                  <>
                    <Text style={[styles.submitBtnText, { color: colors.buttonText, fontFamily: fonts.bold }]}>
                      {isRtl ? 'تأكيد الرمز' : 'Verify code'}
                    </Text>
                    <SubmitArrow size={17} color={colors.buttonText} />
                  </>
                )}
              </TouchableOpacity>

              <TouchableOpacity
                disabled={cooldown > 0 || resending}
                onPress={handleResendCode}
                style={[styles.resendBtn, { opacity: cooldown > 0 ? 0.6 : 1, flexDirection: isRtl ? 'row-reverse' : 'row' }]}
              >
                <RefreshCw size={14} color={colors.textMuted} />
                <Text style={{ color: colors.textMuted, fontFamily: fonts.semiBold, fontSize: 13 }}>
                  {resending
                    ? (isRtl ? 'جارٍ الإرسال...' : 'Sending...')
                    : cooldown > 0
                      ? (isRtl ? `إعادة الإرسال خلال ${cooldown} ثانية` : `Resend code in ${cooldown}s`)
                      : (isRtl ? 'إعادة إرسال الرمز' : 'Resend verification code')}
                </Text>
              </TouchableOpacity>
            </View>
          )}

          {step === 'password' && (
            <View style={styles.bodyWrap}>
              <View style={[styles.iconBadge, { backgroundColor: colors.surface, borderColor: colors.border }]}>
                <KeyRound size={22} color={colors.primary} />
              </View>

              <Text style={[styles.title, { color: colors.textDefault, fontFamily: fonts.extraBold, textAlign: isRtl ? 'right' : 'left' }]}>
                {isRtl ? 'كلمة سر جديدة' : 'Create new password'}
              </Text>
              <Text style={[styles.subtitle, { color: colors.textMuted, fontFamily: fonts.regular, textAlign: isRtl ? 'right' : 'left' }]}>
                {isRtl
                  ? 'اختر كلمة سر قوية لحسابك الجامعي. سيتم تسجيل الخروج من الجلسات الأخرى تلقائياً.'
                  : 'Choose a strong password for your university account. Active sessions will be signed out.'}
              </Text>

              <View style={styles.fieldGroup}>
                <Text style={[styles.fieldLabel, { color: colors.textDefault, fontFamily: fonts.semiBold, textAlign: isRtl ? 'right' : 'left' }]}>
                  {isRtl ? 'كلمة السر الجديدة' : 'New Password'}
                </Text>
                <View style={[styles.inputBox, { backgroundColor: colors.surface, borderColor: colors.border, flexDirection: isRtl ? 'row-reverse' : 'row' }]}>
                  <TextInput
                    style={[styles.input, { color: colors.textDefault, fontFamily: fonts.regular, textAlign: isRtl ? 'right' : 'left' }]}
                    placeholder="••••••••"
                    placeholderTextColor={colors.textPlaceholder}
                    secureTextEntry={!showPassword}
                    value={newPassword}
                    onChangeText={v => {
                      setNewPassword(v);
                      if (error) setError(null);
                    }}
                  />
                  <TouchableOpacity onPress={() => setShowPassword(!showPassword)} style={{ paddingHorizontal: 4 }}>
                    {showPassword ? <EyeOff color={colors.textMuted} size={18} /> : <Eye color={colors.textMuted} size={18} />}
                  </TouchableOpacity>
                </View>
              </View>

              <View style={[styles.rulesWrap, { flexDirection: isRtl ? 'row-reverse' : 'row' }]}>
                <Text style={{ color: hasMinLen ? colors.success : colors.textMuted, fontSize: 11.5, fontFamily: fonts.bold }}>
                  {isRtl ? '• 8+ أحرف' : '• 8+ chars'}
                </Text>
                <Text style={{ color: hasUpper ? colors.success : colors.textMuted, fontSize: 11.5, fontFamily: fonts.bold }}>
                  {isRtl ? '• حرف كبير (A-Z)' : '• Uppercase'}
                </Text>
                <Text style={{ color: hasDigit ? colors.success : colors.textMuted, fontSize: 11.5, fontFamily: fonts.bold }}>
                  {isRtl ? '• رقم (0-9)' : '• Number'}
                </Text>
              </View>

              <View style={styles.fieldGroup}>
                <Text style={[styles.fieldLabel, { color: colors.textDefault, fontFamily: fonts.semiBold, textAlign: isRtl ? 'right' : 'left' }]}>
                  {isRtl ? 'تأكيد كلمة السر' : 'Confirm Password'}
                </Text>
                <View style={[styles.inputBox, { backgroundColor: colors.surface, borderColor: colors.border }]}>
                  <TextInput
                    style={[styles.input, { color: colors.textDefault, fontFamily: fonts.regular, textAlign: isRtl ? 'right' : 'left' }]}
                    placeholder="••••••••"
                    placeholderTextColor={colors.textPlaceholder}
                    secureTextEntry={!showPassword}
                    value={confirmPassword}
                    onChangeText={v => {
                      setConfirmPassword(v);
                      if (error) setError(null);
                    }}
                  />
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
                onPress={handleResetPassword}
                disabled={loading || !hasMinLen || !hasUpper || !hasDigit || !matchesConfirm}
                style={[
                  styles.submitBtn,
                  {
                    backgroundColor: colors.primary,
                    opacity: loading || !hasMinLen || !hasUpper || !hasDigit || !matchesConfirm ? 0.55 : 1,
                    flexDirection: isRtl ? 'row-reverse' : 'row',
                  },
                ]}
              >
                {loading ? (
                  <ActivityIndicator color={colors.buttonText} />
                ) : (
                  <Text style={[styles.submitBtnText, { color: colors.buttonText, fontFamily: fonts.bold }]}>
                    {isRtl ? 'حفظ كلمة السر الجديدة' : 'Update password'}
                  </Text>
                )}
              </TouchableOpacity>
            </View>
          )}

          {step === 'success' && (
            <View style={styles.successWrap}>
              <View style={[styles.successCircle, { backgroundColor: `${colors.success}18`, borderColor: `${colors.success}40` }]}>
                <CheckCircle2 size={36} color={colors.success} />
              </View>
              <Text style={[styles.title, { color: colors.textDefault, fontFamily: fonts.extraBold, textAlign: 'center' }]}>
                {isRtl ? 'تم تغيير كلمة السر!' : 'Password updated!'}
              </Text>
              <Text style={[styles.subtitle, { color: colors.textMuted, fontFamily: fonts.regular, textAlign: 'center' }]}>
                {isRtl
                  ? 'تم تحديث كلمة السر الخاصة بحسابك بنجاح. يمكنك الآن تسجيل الدخول بكلمة السر الجديدة.'
                  : 'Your university account password has been updated. You can now sign in with your new password.'}
              </Text>
              <TouchableOpacity
                activeOpacity={0.86}
                onPress={() => navigation.replace('Login')}
                style={[styles.submitBtn, { backgroundColor: colors.primary, width: '100%', marginTop: 12 }]}
              >
                <Text style={[styles.submitBtnText, { color: colors.buttonText, fontFamily: fonts.bold }]}>
                  {isRtl ? 'العودة لتسجيل الدخول' : 'Back to Sign in'}
                </Text>
              </TouchableOpacity>
            </View>
          )}
        </ScrollView>
      </KeyboardAvoidingView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  scrollContent: {
    flexGrow: 1,
    paddingHorizontal: 24,
  },
  topBar: {
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 28,
  },
  backBtn: {
    width: 38,
    height: 38,
    borderRadius: 11,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepIndicator: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
    borderWidth: 1,
  },
  bodyWrap: {
    gap: 16,
  },
  iconBadge: {
    width: 48,
    height: 48,
    borderRadius: 14,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 4,
  },
  title: {
    fontSize: 26,
    letterSpacing: -0.5,
  },
  subtitle: {
    fontSize: 14,
    lineHeight: 21,
    marginBottom: 4,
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
  otpBox: {
    height: 60,
    borderRadius: 14,
    borderWidth: 1.5,
    paddingHorizontal: 16,
    justifyContent: 'center',
  },
  otpInput: {
    fontSize: 28,
    letterSpacing: 12,
    textAlign: 'center',
  },
  rulesWrap: {
    flexWrap: 'wrap',
    gap: 12,
    marginTop: -4,
  },
  errorBanner: {
    borderRadius: 10,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  infoBanner: {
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
  resendBtn: {
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    paddingVertical: 10,
  },
  successWrap: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 14,
    paddingVertical: 40,
  },
  successCircle: {
    width: 72,
    height: 72,
    borderRadius: 22,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 6,
  },
});
