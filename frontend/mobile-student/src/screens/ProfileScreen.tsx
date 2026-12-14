import React from 'react';
import { View, Text, StyleSheet, TouchableOpacity, ScrollView } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { RootStackParamList } from '../../App';
import { Bell, User, ChevronRight, Shield, Globe, Moon, LogOut, Calendar, FolderOpen, Bookmark } from 'lucide-react-native';
import { useSelector, useDispatch } from 'react-redux';
import { RootState } from '../store';
import { logout } from '../store/authSlice';
import { authApi } from '../api/authApi';
import * as SecureStore from 'expo-secure-store';
import { usePreferences } from '../context/PreferencesContext';
import { isUniversityAccount } from '../utils/accountTier';

type ProfileScreenNavigationProp = NativeStackNavigationProp<RootStackParamList, 'Profile'>;

interface Props {
  navigation: ProfileScreenNavigationProp;
}

export default function ProfileScreen({ navigation }: Props) {
  const insets = useSafeAreaInsets();
  const user = useSelector((state: RootState) => state.auth.user);
  const refreshToken = useSelector((state: RootState) => state.auth.refreshToken);
  const dispatch = useDispatch();
  const { colors, fonts, t, isRtl, isDark, language } = usePreferences();
  const isUniversity = isUniversityAccount(user);

  const handleLogout = async () => {
    try {
      if (refreshToken) await authApi.logout(refreshToken);
    } catch {}
    await SecureStore.deleteItemAsync('accessToken');
    await SecureStore.deleteItemAsync('refreshToken');
    await SecureStore.deleteItemAsync('user');
    dispatch(logout());
  };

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
        <View style={[styles.headerLeft, { flexDirection: isRtl ? 'row-reverse' : 'row' }]}>
          <View style={[styles.brandMark, { backgroundColor: colors.primary }]}>
            <Text style={{ color: colors.buttonText, fontFamily: fonts.black, fontSize: 13 }}>M</Text>
          </View>
          <Text style={[styles.headerLogoText, { color: colors.textDefault, fontFamily: fonts.extraBold }]}>
            {t.tabs.profile}
          </Text>
        </View>
        <TouchableOpacity
          style={[styles.iconButton, { backgroundColor: colors.surface, borderColor: colors.border }]}
          onPress={() => navigation.navigate('Notifications')}
        >
          <Bell color={colors.textDefault} size={17} />
        </TouchableOpacity>
      </View>

      <ScrollView contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
        <View style={[styles.profileCard, { backgroundColor: colors.surface, borderColor: colors.border }]}>
          <View style={[styles.avatarBox, { backgroundColor: colors.surfaceElevated, borderColor: colors.border }]}>
            <Text style={{ color: colors.textDefault, fontFamily: fonts.extraBold, fontSize: 24 }}>
              {(user?.fullName || 'S').charAt(0).toUpperCase()}
            </Text>
          </View>
          <Text style={[styles.profileName, { color: colors.textDefault, fontFamily: fonts.extraBold }]}>
            {user?.fullName || 'Student'}
          </Text>
          <Text style={[styles.profileId, { color: colors.textMuted, fontFamily: fonts.medium }]}>
            {user?.email} {user?.studentId ? `· ${user.studentId}` : ''}
          </Text>

          <View style={styles.tagsContainer}>
            {isUniversity ? (
              <>
                <View style={[styles.tag, { backgroundColor: colors.surfaceElevated }]}>
                  <Text style={[styles.tagText, { color: colors.textDefault, fontFamily: fonts.semiBold }]}>
                    {user?.department || 'Computer Science'}
                  </Text>
                </View>
                <View style={[styles.tag, { backgroundColor: colors.surfaceElevated }]}>
                  <Text style={[styles.tagText, { color: colors.textDefault, fontFamily: fonts.semiBold }]}>
                    {isRtl ? `الفرقة ${user?.year || 1}` : `Year ${user?.year || 1}`}
                  </Text>
                </View>
              </>
            ) : (
              <View style={[styles.tag, { backgroundColor: colors.transparentCyan }]}>
                <Text style={[styles.tagText, { color: colors.primary, fontFamily: fonts.bold }]}>
                  {isRtl ? 'حساب شخصي' : 'Personal Account'}
                </Text>
              </View>
            )}
          </View>
        </View>

        {/* Routine Card */}
        <TouchableOpacity
          style={[styles.routineCard, { backgroundColor: colors.surface, borderColor: colors.border, flexDirection: isRtl ? 'row-reverse' : 'row' }]}
          onPress={() => (navigation as any).navigate('ScheduleTab')}
        >
          <View style={[styles.routineIconBox, { backgroundColor: colors.surfaceElevated }]}>
            <Calendar color={colors.textDefault} size={19} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={{ color: colors.textDefault, fontSize: 15, fontFamily: fonts.bold, textAlign: isRtl ? 'right' : 'left' }}>
              {t.profile.routineTitle}
            </Text>
            <Text style={{ color: colors.textMuted, fontSize: 12, fontFamily: fonts.regular, marginTop: 2, textAlign: isRtl ? 'right' : 'left' }}>
              {t.profile.routineDesc}
            </Text>
          </View>
          <ChevronRight color={colors.textPlaceholder} size={18} style={isRtl ? { transform: [{ rotate: '180deg' }] } : undefined} />
        </TouchableOpacity>

        {/* Account Section */}
        <View style={styles.listSection}>
          <Text style={[styles.sectionTitle, { color: colors.textMuted, fontFamily: fonts.bold, textAlign: isRtl ? 'right' : 'left' }]}>
            {t.profile.accountSection}
          </Text>

          {isUniversity && (
            <>
              <TouchableOpacity
                style={[styles.listItem, { backgroundColor: colors.surface, borderColor: colors.border, flexDirection: isRtl ? 'row-reverse' : 'row' }]}
                onPress={() => navigation.navigate('SavedPosts')}
              >
                <View style={[styles.listIconBox, { backgroundColor: colors.surfaceElevated }]}>
                  <Bookmark color={colors.textDefault} size={18} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={{ color: colors.textDefault, fontSize: 14.5, fontFamily: fonts.semiBold, textAlign: isRtl ? 'right' : 'left' }}>
                    {t.profile.savedPosts}
                  </Text>
                  <Text style={{ color: colors.textMuted, fontSize: 12, fontFamily: fonts.regular, textAlign: isRtl ? 'right' : 'left' }}>
                    {t.profile.savedPostsDesc}
                  </Text>
                </View>
                <ChevronRight color={colors.textPlaceholder} size={18} style={isRtl ? { transform: [{ rotate: '180deg' }] } : undefined} />
              </TouchableOpacity>

              <TouchableOpacity
                style={[styles.listItem, { backgroundColor: colors.surface, borderColor: colors.border, flexDirection: isRtl ? 'row-reverse' : 'row' }]}
                onPress={() => (navigation as any).navigate('CoursesTab')}
              >
                <View style={[styles.listIconBox, { backgroundColor: colors.surfaceElevated }]}>
                  <FolderOpen color={colors.textDefault} size={18} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={{ color: colors.textDefault, fontSize: 14.5, fontFamily: fonts.semiBold, textAlign: isRtl ? 'right' : 'left' }}>
                    {t.profile.coursesShortcut}
                  </Text>
                  <Text style={{ color: colors.textMuted, fontSize: 12, fontFamily: fonts.regular, textAlign: isRtl ? 'right' : 'left' }}>
                    {t.profile.coursesShortcutDesc}
                  </Text>
                </View>
                <ChevronRight color={colors.textPlaceholder} size={18} style={isRtl ? { transform: [{ rotate: '180deg' }] } : undefined} />
              </TouchableOpacity>
            </>
          )}

          <TouchableOpacity
            style={[styles.listItem, { backgroundColor: colors.surface, borderColor: colors.border, flexDirection: isRtl ? 'row-reverse' : 'row' }]}
            onPress={() => navigation.navigate('PersonalInformation')}
          >
            <View style={[styles.listIconBox, { backgroundColor: colors.surfaceElevated }]}>
              <User color={colors.textDefault} size={18} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={{ color: colors.textDefault, fontSize: 14.5, fontFamily: fonts.semiBold, textAlign: isRtl ? 'right' : 'left' }}>
                {t.profile.personalInfo}
              </Text>
              <Text style={{ color: colors.textMuted, fontSize: 12, fontFamily: fonts.regular, textAlign: isRtl ? 'right' : 'left' }}>
                {t.profile.personalInfoDesc}
              </Text>
            </View>
            <ChevronRight color={colors.textPlaceholder} size={18} style={isRtl ? { transform: [{ rotate: '180deg' }] } : undefined} />
          </TouchableOpacity>

          <TouchableOpacity
            style={[styles.listItem, { backgroundColor: colors.surface, borderColor: colors.border, flexDirection: isRtl ? 'row-reverse' : 'row' }]}
            onPress={() => navigation.navigate('SecurityPrivacy')}
          >
            <View style={[styles.listIconBox, { backgroundColor: colors.surfaceElevated }]}>
              <Shield color={colors.textDefault} size={18} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={{ color: colors.textDefault, fontSize: 14.5, fontFamily: fonts.semiBold, textAlign: isRtl ? 'right' : 'left' }}>
                {t.profile.security}
              </Text>
              <Text style={{ color: colors.textMuted, fontSize: 12, fontFamily: fonts.regular, textAlign: isRtl ? 'right' : 'left' }}>
                {t.profile.securityDesc}
              </Text>
            </View>
            <ChevronRight color={colors.textPlaceholder} size={18} style={isRtl ? { transform: [{ rotate: '180deg' }] } : undefined} />
          </TouchableOpacity>
        </View>

        {/* Preferences */}
        <View style={styles.listSection}>
          <Text style={[styles.sectionTitle, { color: colors.textMuted, fontFamily: fonts.bold, textAlign: isRtl ? 'right' : 'left' }]}>
            {t.profile.prefsSection}
          </Text>

          <TouchableOpacity
            style={[styles.listItem, { backgroundColor: colors.surface, borderColor: colors.border, flexDirection: isRtl ? 'row-reverse' : 'row' }]}
            onPress={() => navigation.navigate('LanguageSettings')}
          >
            <View style={[styles.listIconBox, { backgroundColor: colors.surfaceElevated }]}>
              <Globe color={colors.textDefault} size={18} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={{ color: colors.textDefault, fontSize: 14.5, fontFamily: fonts.semiBold, textAlign: isRtl ? 'right' : 'left' }}>
                {t.profile.language}
              </Text>
              <Text style={{ color: colors.textMuted, fontSize: 12, fontFamily: fonts.regular, textAlign: isRtl ? 'right' : 'left' }}>
                {language === 'ar' ? 'مصري (عامية مصرية)' : 'English (United States)'}
              </Text>
            </View>
            <ChevronRight color={colors.textPlaceholder} size={18} style={isRtl ? { transform: [{ rotate: '180deg' }] } : undefined} />
          </TouchableOpacity>

          <TouchableOpacity
            style={[styles.listItem, { backgroundColor: colors.surface, borderColor: colors.border, flexDirection: isRtl ? 'row-reverse' : 'row' }]}
            onPress={() => navigation.navigate('AppearanceSettings')}
          >
            <View style={[styles.listIconBox, { backgroundColor: colors.surfaceElevated }]}>
              <Moon color={colors.textDefault} size={18} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={{ color: colors.textDefault, fontSize: 14.5, fontFamily: fonts.semiBold, textAlign: isRtl ? 'right' : 'left' }}>
                {t.profile.appearance}
              </Text>
              <Text style={{ color: colors.textMuted, fontSize: 12, fontFamily: fonts.regular, textAlign: isRtl ? 'right' : 'left' }}>
                {isDark ? t.profile.appearanceDescDark : t.profile.appearanceDescLight}
              </Text>
            </View>
            <ChevronRight color={colors.textPlaceholder} size={18} style={isRtl ? { transform: [{ rotate: '180deg' }] } : undefined} />
          </TouchableOpacity>
        </View>

        <TouchableOpacity
          style={[styles.logoutButton, { backgroundColor: `${colors.danger}14`, borderColor: `${colors.danger}30` }]}
          onPress={handleLogout}
        >
          <LogOut color={colors.danger} size={18} />
          <Text style={[styles.logoutText, { color: colors.danger, fontFamily: fonts.bold }]}>{t.profile.logout}</Text>
        </TouchableOpacity>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  header: {
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 18,
    paddingBottom: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  headerLeft: { alignItems: 'center', gap: 10 },
  brandMark: { width: 30, height: 30, borderRadius: 8, justifyContent: 'center', alignItems: 'center' },
  headerLogoText: { fontSize: 18, letterSpacing: -0.3 },
  iconButton: {
    width: 36,
    height: 36,
    borderRadius: 10,
    borderWidth: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  scrollContent: { paddingHorizontal: 18, paddingTop: 14, paddingBottom: 28 },
  profileCard: {
    borderRadius: 16,
    borderWidth: 1,
    padding: 20,
    alignItems: 'center',
    marginBottom: 16,
  },
  avatarBox: {
    width: 64,
    height: 64,
    borderRadius: 16,
    borderWidth: 1,
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 10,
  },
  profileName: { fontSize: 20, marginBottom: 3 },
  profileId: { fontSize: 12.5, marginBottom: 12 },
  tagsContainer: { flexDirection: 'row', gap: 8, flexWrap: 'wrap', justifyContent: 'center' },
  tag: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: 7 },
  tagText: { fontSize: 11.5 },
  routineCard: {
    borderRadius: 14,
    padding: 14,
    alignItems: 'center',
    marginBottom: 20,
    borderWidth: 1,
    gap: 12,
  },
  routineIconBox: { width: 40, height: 40, borderRadius: 10, justifyContent: 'center', alignItems: 'center' },
  listSection: { marginBottom: 18 },
  sectionTitle: { fontSize: 11, letterSpacing: 0.7, marginBottom: 8, marginHorizontal: 4 },
  listItem: { alignItems: 'center', padding: 13, borderRadius: 14, borderWidth: 1, marginBottom: 8, gap: 12 },
  listIconBox: { width: 38, height: 38, borderRadius: 10, justifyContent: 'center', alignItems: 'center' },
  logoutButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 13,
    borderRadius: 12,
    borderWidth: 1,
    marginTop: 4,
    gap: 8,
  },
  logoutText: { fontSize: 14 },
});
