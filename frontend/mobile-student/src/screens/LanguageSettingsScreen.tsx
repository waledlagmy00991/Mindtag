import React from 'react';
import { View, Text, StyleSheet, TouchableOpacity, ScrollView } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { RootStackParamList } from '../../App';
import { ArrowLeft, Check } from 'lucide-react-native';
import { usePreferences } from '../context/PreferencesContext';
import { MobileLanguage } from '../i18n/mobileTranslations';

type LanguageSettingsScreenNavigationProp = NativeStackNavigationProp<RootStackParamList, 'LanguageSettings'>;

interface Props {
  navigation: LanguageSettingsScreenNavigationProp;
}

const LANGUAGES: Array<{ id: MobileLanguage; name: string; sub: string; code: string }> = [
  { id: 'en', name: 'English (US)', sub: 'Standard Academic English', code: 'EN' },
  { id: 'ar', name: 'مصري (عامية مصرية)', sub: 'واجهة بالعامية المصرية وخط Cairo', code: 'AR' },
];

export default function LanguageSettingsScreen({ navigation }: Props) {
  const { language, setLanguage, colors, fonts, t, isRtl } = usePreferences();

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: colors.background }]}>
      <View style={[styles.header, { borderBottomColor: colors.border, flexDirection: isRtl ? 'row-reverse' : 'row' }]}>
        <TouchableOpacity
          onPress={() => navigation.goBack()}
          style={[styles.backBtn, { backgroundColor: colors.surface, borderColor: colors.border }]}
        >
          <ArrowLeft color={colors.textDefault} size={18} style={isRtl ? { transform: [{ rotate: '180deg' }] } : undefined} />
        </TouchableOpacity>
        <Text style={[styles.headerTitle, { color: colors.textDefault, fontFamily: fonts.extraBold }]}>
          {t.languageScreen.title}
        </Text>
        <View style={{ width: 36 }} />
      </View>

      <ScrollView contentContainerStyle={styles.scrollContent}>
        <Text style={[styles.sectionTitle, { color: colors.textMuted, fontFamily: fonts.bold, textAlign: isRtl ? 'right' : 'left' }]}>
          {t.languageScreen.section}
        </Text>

        {LANGUAGES.map(lang => {
          const active = language === lang.id;
          return (
            <TouchableOpacity
              key={lang.id}
              style={[
                styles.langItem,
                {
                  backgroundColor: colors.surface,
                  borderColor: active ? colors.primary : colors.border,
                  flexDirection: isRtl ? 'row-reverse' : 'row',
                },
              ]}
              onPress={() => setLanguage(lang.id)}
            >
              <View style={[styles.langInfo, { flexDirection: isRtl ? 'row-reverse' : 'row' }]}>
                <View style={[styles.codeBadge, { backgroundColor: active ? colors.primary : colors.surfaceElevated }]}>
                  <Text style={{ color: active ? colors.buttonText : colors.textDefault, fontFamily: fonts.bold, fontSize: 13 }}>
                    {lang.code}
                  </Text>
                </View>
                <View>
                  <Text style={{ color: colors.textDefault, fontSize: 15, fontFamily: fonts.bold, textAlign: isRtl ? 'right' : 'left' }}>
                    {lang.name}
                  </Text>
                  <Text style={{ color: colors.textMuted, fontSize: 12, fontFamily: fonts.regular, marginTop: 2, textAlign: isRtl ? 'right' : 'left' }}>
                    {lang.sub}
                  </Text>
                </View>
              </View>
              {active && <Check color={colors.primary} size={20} />}
            </TouchableOpacity>
          );
        })}

        <Text style={{ color: colors.textMuted, fontFamily: fonts.regular, fontSize: 12, textAlign: 'center', marginTop: 18 }}>
          {t.languageScreen.note}
        </Text>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  header: {
    height: 58,
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 18,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  backBtn: {
    width: 36,
    height: 36,
    borderRadius: 10,
    borderWidth: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  headerTitle: { fontSize: 17 },
  scrollContent: { padding: 18 },
  sectionTitle: { fontSize: 11, letterSpacing: 0.7, marginBottom: 12 },
  langItem: {
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: 15,
    borderRadius: 14,
    borderWidth: 1,
    marginBottom: 10,
  },
  langInfo: { alignItems: 'center', gap: 12 },
  codeBadge: {
    width: 40,
    height: 40,
    borderRadius: 10,
    justifyContent: 'center',
    alignItems: 'center',
  },
});
