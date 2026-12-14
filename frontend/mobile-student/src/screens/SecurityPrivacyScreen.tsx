import React, { useState } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, ScrollView, TextInput, Alert, ActivityIndicator } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ArrowLeft, Smartphone } from 'lucide-react-native';
import * as Device from 'expo-device';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { RootStackParamList } from '../../App';
import { usePreferences } from '../context/PreferencesContext';
import { authApi } from '../api/authApi';
import { logout } from '../store/authSlice';
import { useDispatch } from 'react-redux';
import * as SecureStore from 'expo-secure-store';
import { getDeviceFingerprint, getOrCreateDeviceId } from '../utils/device';

type SecurityPrivacyScreenNavigationProp = NativeStackNavigationProp<RootStackParamList, 'SecurityPrivacy'>;

interface Props {
  navigation: SecurityPrivacyScreenNavigationProp;
}

export default function SecurityPrivacyScreen({ navigation }: Props) {
  const { colors, fonts, t, isRtl } = usePreferences();
  const dispatch = useDispatch();

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [saving, setSaving] = useState(false);
  const [requestingDevice, setRequestingDevice] = useState(false);

  const hasMinLen = newPassword.length >= 8;
  const hasUpper = /[A-Z]/.test(newPassword);
  const hasDigit = /\d/.test(newPassword);

  const handleChangePassword = async () => {
    if (!currentPassword || !newPassword) return Alert.alert('Error', 'Please fill password fields.');
    if (newPassword !== confirmPassword) return Alert.alert('Mismatch', 'New password and confirm password do not match.');
    if (!hasMinLen || !hasUpper || !hasDigit) {
      return Alert.alert('Weak Password', 'Use at least 8 characters with 1 uppercase letter and 1 digit.');
    }
    try {
      setSaving(true);
      await authApi.changePassword(currentPassword, newPassword);
      await Promise.all([
        SecureStore.deleteItemAsync('accessToken'),
        SecureStore.deleteItemAsync('refreshToken'),
      ]);
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      dispatch(logout());
      Alert.alert(isRtl ? 'تم' : 'Success', isRtl ? 'تم تغيير الباسورد. سجّل الدخول بكلمة السر الجديدة.' : 'Password changed. Sign in with your new password.');
    } catch (err: any) {
      Alert.alert('Error', err.response?.data?.error?.message || 'Could not change password.');
    } finally {
      setSaving(false);
    }
  };

  const handleDeviceReset = async () => {
    Alert.alert(isRtl ? 'تأكيد طلب تغيير الجهاز' : 'Request device change', isRtl ? 'سيظل جهازك الحالي فعالًا إلى أن يراجع الأدمن الطلب.' : 'Your current device stays active until an administrator reviews the request.', [
      { text: isRtl ? 'إلغاء' : 'Cancel', style: 'cancel' },
      { text: isRtl ? 'إرسال الطلب' : 'Submit request', onPress: async () => {
        try {
          setRequestingDevice(true);
          const deviceId = await getOrCreateDeviceId();
          const fingerprint = JSON.stringify(getDeviceFingerprint());
          await authApi.requestDeviceReset(deviceId, fingerprint, Device.osName || 'Unknown');
          Alert.alert(isRtl ? 'تم إرسال الطلب' : 'Request submitted', isRtl ? 'ستتم مراجعة الطلب من إدارة الجامعة.' : 'University administration will review your request.');
        } catch (error: any) {
          Alert.alert(isRtl ? 'تعذر إرسال الطلب' : 'Request failed', error.response?.data?.error?.message || error.message || 'Please try again.');
        } finally { setRequestingDevice(false); }
      } },
    ]);
  };

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: colors.background }]}>
      <View style={[styles.header, { backgroundColor: colors.surface, borderBottomColor: colors.border, flexDirection: isRtl ? 'row-reverse' : 'row' }]}>
        <TouchableOpacity style={[styles.backButton, { backgroundColor: colors.inputBg }]} onPress={() => navigation.goBack()}>
          <ArrowLeft color={colors.textDefault} size={20} style={isRtl ? { transform: [{ rotate: '180deg' }] } : undefined} />
        </TouchableOpacity>
        <Text style={{ color: colors.textDefault, fontSize: 18, fontFamily: fonts.bold }}>{t.profile.security}</Text>
        <View style={{ width: 38 }} />
      </View>

      <ScrollView contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
        <Text style={[styles.sectionTitle, { color: colors.textMuted, fontFamily: fonts.bold, textAlign: isRtl ? 'right' : 'left' }]}>
          {isRtl ? 'تغيير كلمة السر' : 'CHANGE PASSWORD'}
        </Text>

        <View style={[styles.formContainer, { backgroundColor: colors.surface, borderColor: colors.border }]}>
          <TextInput
            style={[styles.input, { backgroundColor: colors.inputBg, color: colors.textDefault, fontFamily: fonts.regular, textAlign: isRtl ? 'right' : 'left' }]}
            placeholder={isRtl ? 'كلمة السر الحالية' : 'Current Password'}
            placeholderTextColor={colors.textPlaceholder}
            secureTextEntry
            value={currentPassword}
            onChangeText={setCurrentPassword}
          />
          <TextInput
            style={[styles.input, { backgroundColor: colors.inputBg, color: colors.textDefault, fontFamily: fonts.regular, textAlign: isRtl ? 'right' : 'left' }]}
            placeholder={isRtl ? 'كلمة السر الجديدة' : 'New Password'}
            placeholderTextColor={colors.textPlaceholder}
            secureTextEntry
            value={newPassword}
            onChangeText={setNewPassword}
          />
          <View style={styles.rulesRow}>
            <Text style={{ color: hasMinLen ? colors.success : colors.textMuted, fontSize: 11, fontFamily: fonts.bold }}>• 8+ CHARS</Text>
            <Text style={{ color: hasUpper ? colors.success : colors.textMuted, fontSize: 11, fontFamily: fonts.bold }}>• UPPERCASE</Text>
            <Text style={{ color: hasDigit ? colors.success : colors.textMuted, fontSize: 11, fontFamily: fonts.bold }}>• NUMBER</Text>
          </View>
          <TextInput
            style={[styles.input, { backgroundColor: colors.inputBg, color: colors.textDefault, fontFamily: fonts.regular, textAlign: isRtl ? 'right' : 'left' }]}
            placeholder={isRtl ? 'تأكيد كلمة السر الجديدة' : 'Confirm Password'}
            placeholderTextColor={colors.textPlaceholder}
            secureTextEntry
            value={confirmPassword}
            onChangeText={setConfirmPassword}
          />

          <TouchableOpacity
            style={[styles.primaryBtn, { backgroundColor: colors.primary }]}
            onPress={handleChangePassword}
            disabled={saving}
          >
            {saving ? <ActivityIndicator color={colors.buttonText} /> : <Text style={{ color: colors.buttonText, fontFamily: fonts.bold, fontSize: 14 }}>{isRtl ? 'تحديث كلمة السر' : 'UPDATE PASSWORD'}</Text>}
          </TouchableOpacity>
        </View>

        <Text style={[styles.sectionTitle, { color: colors.textMuted, fontFamily: fonts.bold, marginTop: 28, textAlign: isRtl ? 'right' : 'left' }]}>
          {isRtl ? 'أمان الجهاز' : 'DEVICE BINDING'}
        </Text>
        <View style={[styles.deviceCard, { backgroundColor: colors.surface, borderColor: colors.border }]}>
          <View style={{ flexDirection: isRtl ? 'row-reverse' : 'row', alignItems: 'center', gap: 12 }}>
            <View style={[styles.deviceIconWrap, { backgroundColor: colors.transparentCyan }]}>
              <Smartphone color={colors.primary} size={22} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={{ color: colors.textDefault, fontFamily: fonts.bold, fontSize: 16 }}>
                {Device.modelName || Device.deviceName || 'Registered Device'}
              </Text>
              <Text style={{ color: colors.success, fontFamily: fonts.bold, fontSize: 11, marginTop: 2 }}>● ACTIVE</Text>
            </View>
          </View>
          <TouchableOpacity style={[styles.outlineBtn, { borderColor: colors.border }]} onPress={handleDeviceReset} disabled={requestingDevice}>
            {requestingDevice ? <ActivityIndicator color={colors.primary} /> : <Text style={{ color: colors.primary, fontFamily: fonts.bold, fontSize: 12 }}>
              {isRtl ? 'طلب تغيير الموبايل المربوط' : 'REQUEST DEVICE RESET'}
            </Text>}
          </TouchableOpacity>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  header: { height: 64, justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: 20, borderBottomWidth: 1 },
  backButton: { width: 38, height: 38, borderRadius: 12, justifyContent: 'center', alignItems: 'center' },
  scrollContent: { padding: 20, paddingBottom: 60 },
  sectionTitle: { fontSize: 12, letterSpacing: 0.8, marginBottom: 12 },
  formContainer: { borderRadius: 22, borderWidth: 1, padding: 18, gap: 12 },
  input: { borderRadius: 14, paddingHorizontal: 14, height: 48, fontSize: 14 },
  rulesRow: { flexDirection: 'row', gap: 12, paddingHorizontal: 4 },
  primaryBtn: { height: 48, borderRadius: 14, justifyContent: 'center', alignItems: 'center', marginTop: 4 },
  deviceCard: { borderRadius: 22, borderWidth: 1, padding: 18, gap: 14 },
  deviceIconWrap: { width: 48, height: 48, borderRadius: 14, justifyContent: 'center', alignItems: 'center' },
  outlineBtn: { borderWidth: 1, borderRadius: 14, paddingVertical: 12, alignItems: 'center' },
});
