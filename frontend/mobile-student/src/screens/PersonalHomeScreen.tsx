import React from 'react';
import { View, Text, StyleSheet, ScrollView, TouchableOpacity } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useNavigation } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useSelector } from 'react-redux';
import {
  Sparkles, Calendar, Bot, User, ChevronRight, ShieldCheck, Layers
} from 'lucide-react-native';
import { RootState } from '../store';
import { RootStackParamList } from '../../App';
import { usePreferences } from '../context/PreferencesContext';

export default function PersonalHomeScreen() {
  const insets = useSafeAreaInsets();
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const user = useSelector((state: RootState) => state.auth.user);
  const { colors, fonts, isRtl } = usePreferences();

  const firstName = (user?.fullName || (isRtl ? 'صديقنا' : 'Friend')).trim().split(/\s+/)[0];

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      {/* Header */}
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
          <Text style={[styles.brandText, { color: colors.textDefault, fontFamily: fonts.extraBold }]}>
            Mindtag
          </Text>
        </View>

        <View
          style={[
            styles.modeBadge,
            {
              backgroundColor: colors.transparentCyan,
              borderColor: `${colors.primary}35`,
              flexDirection: isRtl ? 'row-reverse' : 'row',
            },
          ]}
        >
          <Sparkles size={13} color={colors.primary} />
          <Text style={{ color: colors.primary, fontFamily: fonts.bold, fontSize: 11.5 }}>
            {isRtl ? 'حساب شخصي' : 'Personal'}
          </Text>
        </View>
      </View>

      <ScrollView
        contentContainerStyle={[styles.scrollContent, { paddingBottom: Math.max(insets.bottom, 24) + 72 }]}
        showsVerticalScrollIndicator={false}
      >
        {/* Welcome Hero */}
        <View style={[styles.heroCard, { backgroundColor: colors.surface, borderColor: colors.border }]}>
          <Text style={[styles.greeting, { color: colors.textMuted, fontFamily: fonts.medium, textAlign: isRtl ? 'right' : 'left' }]}>
            {isRtl ? 'مساحتك الشخصية' : 'Your personal workspace'}
          </Text>
          <Text style={[styles.heroTitle, { color: colors.textDefault, fontFamily: fonts.extraBold, textAlign: isRtl ? 'right' : 'left' }]}>
            {isRtl ? `أهلاً يا ${firstName}` : `Welcome, ${firstName}`}
          </Text>
          <Text style={[styles.heroSub, { color: colors.textMuted, fontFamily: fonts.regular, textAlign: isRtl ? 'right' : 'left' }]}>
            {isRtl
              ? 'حسابك الشخصي منفصل تماماً عن بوابة الجامعة. نظّم وقتك ومذاكرتك واستخدم أدواتك الشخصية بسهولة.'
              : 'Your personal account is cleanly separated from university portals. Organize your study routine and personal tools here.'}
          </Text>
        </View>

        {/* Quick Personal Actions */}
        <Text style={[styles.sectionTitle, { color: colors.textMuted, fontFamily: fonts.bold, textAlign: isRtl ? 'right' : 'left' }]}>
          {isRtl ? 'أدواتك المتاحة دلوقتي' : 'Available Personal Tools'}
        </Text>

        <TouchableOpacity
          activeOpacity={0.85}
          style={[styles.actionCard, { backgroundColor: colors.surface, borderColor: colors.border, flexDirection: isRtl ? 'row-reverse' : 'row' }]}
          onPress={() => (navigation as any).navigate('ScheduleTab')}
        >
          <View style={[styles.actionIcon, { backgroundColor: colors.transparentCyan }]}>
            <Calendar size={20} color={colors.primary} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={[styles.actionTitle, { color: colors.textDefault, fontFamily: fonts.bold, textAlign: isRtl ? 'right' : 'left' }]}>
              {isRtl ? 'جدولي الشخصي' : 'My Personal Schedule'}
            </Text>
            <Text style={[styles.actionSub, { color: colors.textMuted, fontFamily: fonts.regular, textAlign: isRtl ? 'right' : 'left' }]}>
              {isRtl ? 'رتّب مواعيد مذاكرتك ومهامك الأسبوعية بنفسك' : 'Plan your weekly personal sessions and tasks'}
            </Text>
          </View>
          <ChevronRight
            size={18}
            color={colors.textPlaceholder}
            style={isRtl ? { transform: [{ rotate: '180deg' }] } : undefined}
          />
        </TouchableOpacity>

        <TouchableOpacity
          activeOpacity={0.85}
          style={[styles.actionCard, { backgroundColor: colors.surface, borderColor: colors.border, flexDirection: isRtl ? 'row-reverse' : 'row' }]}
          onPress={() => navigation.navigate('AIChat')}
        >
          <View style={[styles.actionIcon, { backgroundColor: `${colors.success}1A` }]}>
            <Bot size={20} color={colors.success} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={[styles.actionTitle, { color: colors.textDefault, fontFamily: fonts.bold, textAlign: isRtl ? 'right' : 'left' }]}>
              {isRtl ? 'المساعد الذكي الشخصي' : 'Personal AI Assistant'}
            </Text>
            <Text style={[styles.actionSub, { color: colors.textMuted, fontFamily: fonts.regular, textAlign: isRtl ? 'right' : 'left' }]}>
              {isRtl ? 'اسأله في المذاكرة أو التلخيص أو تنظيم جدولك' : 'Ask for study help, summaries, and planning'}
            </Text>
          </View>
          <ChevronRight
            size={18}
            color={colors.textPlaceholder}
            style={isRtl ? { transform: [{ rotate: '180deg' }] } : undefined}
          />
        </TouchableOpacity>

        <TouchableOpacity
          activeOpacity={0.85}
          style={[styles.actionCard, { backgroundColor: colors.surface, borderColor: colors.border, flexDirection: isRtl ? 'row-reverse' : 'row' }]}
          onPress={() => (navigation as any).navigate('ProfileTab')}
        >
          <View style={[styles.actionIcon, { backgroundColor: colors.surfaceElevated }]}>
            <User size={20} color={colors.textDefault} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={[styles.actionTitle, { color: colors.textDefault, fontFamily: fonts.bold, textAlign: isRtl ? 'right' : 'left' }]}>
              {isRtl ? 'الملف الشخصي والإعدادات' : 'Account & Preferences'}
            </Text>
            <Text style={[styles.actionSub, { color: colors.textMuted, fontFamily: fonts.regular, textAlign: isRtl ? 'right' : 'left' }]}>
              {isRtl ? 'تغيير الاسم، اللغة، الوضع الداكن، وأمان الحساب' : 'Update your name, language, theme, and password'}
            </Text>
          </View>
          <ChevronRight
            size={18}
            color={colors.textPlaceholder}
            style={isRtl ? { transform: [{ rotate: '180deg' }] } : undefined}
          />
        </TouchableOpacity>

        {/* Dedicated Personal Features Hub Placeholder (ready for upcoming personal-only features) */}
        <View style={[styles.personalHubCard, { backgroundColor: colors.surface, borderColor: colors.border }]}>
          <View style={[styles.hubHeader, { flexDirection: isRtl ? 'row-reverse' : 'row' }]}>
            <View style={[styles.hubIcon, { backgroundColor: colors.transparentCyan }]}>
              <Layers size={18} color={colors.primary} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={[styles.hubTitle, { color: colors.textDefault, fontFamily: fonts.bold, textAlign: isRtl ? 'right' : 'left' }]}>
                {isRtl ? 'مساحة المميزات الشخصية' : 'Personal Features Space'}
              </Text>
              <Text style={[styles.hubSub, { color: colors.textMuted, fontFamily: fonts.regular, textAlign: isRtl ? 'right' : 'left' }]}>
                {isRtl
                  ? 'المساحة دي مخصصة للمميزات الجديدة الخاصة بالحسابات الشخصية — بدون أي تداخل مع مواد الجامعة أو الـ QR.'
                  : 'Dedicated space reserved for personal-tier features, completely separate from university attendance and courses.'}
              </Text>
            </View>
          </View>
        </View>

        {/* Info Banner about University Linking */}
        <View
          style={[
            styles.infoBanner,
            {
              backgroundColor: colors.surfaceElevated,
              borderColor: colors.border,
              flexDirection: isRtl ? 'row-reverse' : 'row',
            },
          ]}
        >
          <ShieldCheck size={18} color={colors.textMuted} style={{ marginTop: 2 }} />
          <Text style={[styles.infoBannerText, { color: colors.textMuted, fontFamily: fonts.regular, textAlign: isRtl ? 'right' : 'left' }]}>
            {isRtl
              ? 'مواد الجامعة ومسح الـ QR وإعلانات الدكاترة بتظهر فقط للحسابات المسجلة من خلال إدارة الجامعة أو الدكتور.'
              : 'University courses, QR attendance, and campus posts are exclusively enabled for accounts registered by your university administrator or doctor.'}
          </Text>
        </View>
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
  brandMark: {
    width: 30,
    height: 30,
    borderRadius: 8,
    justifyContent: 'center',
    alignItems: 'center',
  },
  brandText: { fontSize: 18, letterSpacing: -0.3 },
  modeBadge: {
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
    borderWidth: 1,
  },
  scrollContent: {
    paddingHorizontal: 18,
    paddingTop: 18,
    gap: 12,
  },
  heroCard: {
    borderRadius: 18,
    borderWidth: 1,
    padding: 18,
    gap: 6,
  },
  greeting: { fontSize: 12.5 },
  heroTitle: { fontSize: 23, letterSpacing: -0.4 },
  heroSub: { fontSize: 13.5, lineHeight: 20, marginTop: 2 },
  sectionTitle: {
    fontSize: 12,
    textTransform: 'uppercase',
    marginTop: 8,
    marginBottom: 2,
    paddingHorizontal: 4,
  },
  actionCard: {
    alignItems: 'center',
    gap: 14,
    padding: 15,
    borderRadius: 16,
    borderWidth: 1,
  },
  actionIcon: {
    width: 44,
    height: 44,
    borderRadius: 12,
    justifyContent: 'center',
    alignItems: 'center',
  },
  actionTitle: { fontSize: 15 },
  actionSub: { fontSize: 12.5, marginTop: 2, lineHeight: 17 },
  personalHubCard: {
    marginTop: 6,
    borderRadius: 16,
    borderWidth: 1,
    borderStyle: 'dashed',
    padding: 16,
  },
  hubHeader: { alignItems: 'flex-start', gap: 12 },
  hubIcon: {
    width: 38,
    height: 38,
    borderRadius: 10,
    justifyContent: 'center',
    alignItems: 'center',
  },
  hubTitle: { fontSize: 14.5 },
  hubSub: { fontSize: 12.5, lineHeight: 18, marginTop: 3 },
  infoBanner: {
    marginTop: 4,
    padding: 14,
    borderRadius: 14,
    borderWidth: 1,
    alignItems: 'flex-start',
    gap: 10,
  },
  infoBannerText: {
    flex: 1,
    fontSize: 12,
    lineHeight: 18,
  },
});
