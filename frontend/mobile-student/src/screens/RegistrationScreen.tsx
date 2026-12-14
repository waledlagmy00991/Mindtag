import React, { useState } from 'react';
import {
  View, Text, StyleSheet, KeyboardAvoidingView, Platform,
  ScrollView, TouchableOpacity, ActivityIndicator, Alert
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useNavigation } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useDispatch } from 'react-redux';
import * as SecureStore from 'expo-secure-store';
import { Info } from 'lucide-react-native';
import { RootStackParamList } from '../../App';
import { GradientBackground } from '../components/GradientBackground';
import { Input } from '../components/Input';
import { GradientButton } from '../components/GradientButton';
import { usePreferences } from '../context/PreferencesContext';
import { authApi } from '../api/authApi';
import { setCredentials } from '../store/authSlice';

export const RegistrationScreen = () => {
  const insets = useSafeAreaInsets();
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const dispatch = useDispatch();
  const { colors, fonts, isRtl } = usePreferences();

  const [email, setEmail] = useState('');
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);

  const handleRegister = async () => {
    const trimmedEmail = email.trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
      Alert.alert(
        isRtl ? 'إيميل غير صالح' : 'Invalid Email',
        isRtl ? 'من فضلك اكتب بريد إلكتروني صحيح (مثال: name@gmail.com)' : 'Please enter a valid email address (e.g. name@gmail.com)'
      );
      return;
    }
    if (!firstName.trim() || !lastName.trim() || !password) {
      Alert.alert(isRtl ? 'بيانات ناقصة' : 'Missing Info', isRtl ? 'كمّل كل الخانات لو سمحت' : 'Please fill all fields');
      return;
    }
    if (password.length < 8 || !/[A-Z]/.test(password) || !/\d/.test(password)) {
      Alert.alert(
        isRtl ? 'كلمة السر ضعيفة' : 'Weak Password',
        isRtl
          ? 'استخدم على الأقل 8 حروف وفيها حرف كبير ورقم.'
          : 'Password must be at least 8 characters with 1 uppercase letter and 1 digit.'
      );
      return;
    }

    setLoading(true);
    try {
      const response = await authApi.register({
        email: trimmedEmail,
        password,
        fullName: `${firstName.trim()} ${lastName.trim()}`,
        role: 'Student',
      });
      const { user, accessToken, refreshToken } = response.data;
      await SecureStore.setItemAsync('accessToken', accessToken);
      await SecureStore.setItemAsync('refreshToken', refreshToken);
      dispatch(setCredentials({ user, accessToken, refreshToken }));
    } catch (err: any) {
      const msg =
        err.response?.data?.error?.message ||
        (isRtl ? 'تعذر إنشاء الحساب، تأكد من البيانات وحاول تاني.' : 'Could not create account. Please try again.');
      Alert.alert(isRtl ? 'خطأ' : 'Error', msg);
    } finally {
      setLoading(false);
    }
  };

  return (
    <GradientBackground>
      <KeyboardAvoidingView style={styles.container} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView
          contentContainerStyle={[
            styles.scrollContent,
            { paddingTop: Math.max(insets.top, 20), paddingBottom: Math.max(insets.bottom, 28) },
          ]}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
        >
          {/* Top Brand */}
          <View style={[styles.brandRow, { flexDirection: isRtl ? 'row-reverse' : 'row' }]}>
            <View style={[styles.brandMark, { backgroundColor: colors.primary }]}>
              <Text style={{ color: colors.buttonText, fontFamily: fonts.black, fontSize: 13 }}>M</Text>
            </View>
            <Text style={{ color: colors.textDefault, fontFamily: fonts.bold, fontSize: 17 }}>Mindtag</Text>
          </View>

          <View style={styles.header}>
            <Text style={[styles.title, { color: colors.textDefault, fontFamily: fonts.extraBold, textAlign: isRtl ? 'right' : 'left' }]}>
              {isRtl ? 'إنشاء حساب شخصي' : 'Create personal account'}
            </Text>
            <Text style={[styles.subtitle, { color: colors.textMuted, fontFamily: fonts.regular, textAlign: isRtl ? 'right' : 'left' }]}>
              {isRtl
                ? 'سجّل بأي إيميل شخصي لاستخدام مساحة Mindtag الشخصية (حسابات الجامعة بتتفعل فقط لما الأدمن أو الدكتور يسجل بياناتك).'
                : 'Sign up with any personal email for your personal workspace. University portals are provisioned by your institution.'}
            </Text>
          </View>

          {/* Form */}
          <View style={styles.form}>
            <Input
              label={isRtl ? 'البريد الإلكتروني الشخصي' : 'Personal Email'}
              placeholder="name@gmail.com"
              keyboardType="email-address"
              autoCapitalize="none"
              value={email}
              onChangeText={setEmail}
            />
            <Input
              label={isRtl ? 'الاسم الأول' : 'First Name'}
              placeholder={isRtl ? 'أحمد' : 'First name'}
              value={firstName}
              onChangeText={setFirstName}
            />
            <Input
              label={isRtl ? 'اسم العائلة' : 'Last Name'}
              placeholder={isRtl ? 'محمد' : 'Last name'}
              value={lastName}
              onChangeText={setLastName}
            />
            <Input
              label={isRtl ? 'كلمة السر' : 'Password'}
              placeholder="••••••••"
              isPassword
              value={password}
              onChangeText={setPassword}
            />

            <View style={[styles.infoBox, { flexDirection: isRtl ? 'row-reverse' : 'row' }]}>
              <Info color={colors.textMuted} size={15} />
              <Text style={[styles.infoText, { color: colors.textMuted, fontFamily: fonts.regular, textAlign: isRtl ? 'right' : 'left' }]}>
                {isRtl
                  ? 'الحساب الشخصي منفصل عن مواد الجامعة ومسح الـ QR. لو كليتك مسجلاك على المنصة سجّل دخول بإيميلك الجامعي من شاشة الدخول.'
                  : 'Personal accounts do not include university courses or QR attendance. Sign in with your university-issued account if your college uses Mindtag.'}
              </Text>
            </View>

            <View style={styles.buttonContainer}>
              {loading ? (
                <ActivityIndicator color={colors.primary} size="small" />
              ) : (
                <GradientButton
                  title={isRtl ? 'إنشاء الحساب' : 'Continue'}
                  onPress={handleRegister}
                />
              )}
            </View>

            <TouchableOpacity
              style={[styles.loginLinkBox, { borderColor: colors.border, backgroundColor: colors.surface }]}
              onPress={() => navigation.navigate('Login')}
            >
              <Text style={{ color: colors.textMuted, fontFamily: fonts.medium, fontSize: 13 }}>
                {isRtl ? 'عندك حساب بالفعل؟ ' : 'Already have an account? '}
                <Text style={{ color: colors.textDefault, fontFamily: fonts.bold }}>
                  {isRtl ? 'تسجيل الدخول' : 'Sign in'}
                </Text>
              </Text>
            </TouchableOpacity>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </GradientBackground>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1 },
  scrollContent: {
    paddingHorizontal: 24,
  },
  brandRow: {
    alignItems: 'center',
    gap: 10,
    marginBottom: 28,
  },
  brandMark: {
    width: 28,
    height: 28,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  header: {
    marginBottom: 24,
    gap: 6,
  },
  title: {
    fontSize: 28,
    letterSpacing: -0.5,
  },
  subtitle: {
    fontSize: 14,
    lineHeight: 20,
  },
  form: {
    marginTop: 4,
  },
  infoBox: {
    alignItems: 'flex-start',
    gap: 8,
    marginBottom: 20,
    marginTop: 4,
  },
  infoText: {
    flex: 1,
    fontSize: 12,
    lineHeight: 18,
  },
  buttonContainer: {
    marginBottom: 16,
  },
  loginLinkBox: {
    height: 46,
    borderRadius: 12,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
