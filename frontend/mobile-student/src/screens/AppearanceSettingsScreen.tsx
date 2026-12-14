import React from 'react';
import { View, Text, StyleSheet, TouchableOpacity, ScrollView, Switch } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { RootStackParamList } from '../../App';
import { ArrowLeft, Moon, Sun, Monitor } from 'lucide-react-native';
import { usePreferences } from '../context/PreferencesContext';

type AppearanceSettingsScreenNavigationProp = NativeStackNavigationProp<RootStackParamList, 'AppearanceSettings'>;

interface Props {
  navigation: AppearanceSettingsScreenNavigationProp;
}

export default function AppearanceSettingsScreen({ navigation }: Props) {
  const { themeMode, setThemeMode, colors, fonts, t, isRtl } = usePreferences();
  const autoTheme = themeMode === 'system';

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: colors.background }]}>
      <View style={[styles.header, { flexDirection: isRtl ? 'row-reverse' : 'row' }]}>
        <TouchableOpacity onPress={() => navigation.goBack()} style={styles.headerLeft}>
          <ArrowLeft color={colors.textDefault} size={24} style={isRtl ? { transform: [{ rotate: '180deg' }] } : undefined} />
        </TouchableOpacity>
        <Text style={[styles.headerTitle, { color: colors.textDefault, fontFamily: fonts.bold }]}>{t.appearance.title}</Text>
        <View style={{ width: 40 }} />
      </View>

      <ScrollView contentContainerStyle={styles.scrollContent}>
        <Text style={[styles.sectionTitle, { color: colors.textMuted, fontFamily: fonts.bold, textAlign: isRtl ? 'right' : 'left' }]}>
          {t.appearance.section}
        </Text>

        <View style={[styles.settingItem, { backgroundColor: colors.surface, borderColor: colors.border, flexDirection: isRtl ? 'row-reverse' : 'row' }]}>
          <View style={[styles.settingInfo, { flexDirection: isRtl ? 'row-reverse' : 'row' }]}>
            <Monitor color={colors.textMuted} size={22} />
            <View>
              <Text style={[styles.settingTitle, { color: colors.textDefault, fontFamily: fonts.bold, textAlign: isRtl ? 'right' : 'left' }]}>
                {t.appearance.matchSystem}
              </Text>
              <Text style={[styles.settingDesc, { color: colors.textMuted, fontFamily: fonts.regular, textAlign: isRtl ? 'right' : 'left' }]}>
                {t.appearance.matchSystemDesc}
              </Text>
            </View>
          </View>
          <Switch
            value={autoTheme}
            onValueChange={(val) => setThemeMode(val ? 'system' : 'dark')}
            trackColor={{ false: colors.inputBg, true: colors.primary }}
            thumbColor={colors.buttonText}
          />
        </View>

        <View style={styles.themeGrid}>
          <TouchableOpacity
            style={[
              styles.themeCard,
              { backgroundColor: colors.surface, borderColor: themeMode === 'light' ? colors.primary : colors.border },
              themeMode === 'light' && { backgroundColor: colors.transparentCyan },
            ]}
            onPress={() => setThemeMode('light')}
          >
            <Sun color={themeMode === 'light' ? colors.primary : colors.textMuted} size={34} />
            <Text style={{ color: themeMode === 'light' ? colors.primary : colors.textMuted, fontFamily: fonts.bold, fontSize: 14 }}>
              {t.appearance.light}
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[
              styles.themeCard,
              { backgroundColor: colors.surface, borderColor: themeMode === 'dark' ? colors.primary : colors.border },
              themeMode === 'dark' && { backgroundColor: colors.transparentCyan },
            ]}
            onPress={() => setThemeMode('dark')}
          >
            <Moon color={themeMode === 'dark' ? colors.primary : colors.textMuted} size={34} />
            <Text style={{ color: themeMode === 'dark' ? colors.primary : colors.textMuted, fontFamily: fonts.bold, fontSize: 14 }}>
              {t.appearance.dark}
            </Text>
          </TouchableOpacity>
        </View>

        <Text style={{ color: colors.textMuted, fontFamily: fonts.regular, fontSize: 12, textAlign: 'center', marginTop: 24 }}>
          {t.appearance.previewNote}
        </Text>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  header: { height: 64, justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: 24 },
  headerLeft: { padding: 4 },
  headerTitle: { fontSize: 18 },
  scrollContent: { padding: 24 },
  sectionTitle: { fontSize: 12, letterSpacing: 1, marginBottom: 16 },
  settingItem: {
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: 18,
    borderRadius: 20,
    borderWidth: 1,
    marginBottom: 24,
  },
  settingInfo: { alignItems: 'center', gap: 14, flex: 1 },
  settingTitle: { fontSize: 15 },
  settingDesc: { fontSize: 12, marginTop: 2 },
  themeGrid: { flexDirection: 'row', gap: 16 },
  themeCard: {
    flex: 1,
    aspectRatio: 1.05,
    borderRadius: 24,
    justifyContent: 'center',
    alignItems: 'center',
    gap: 12,
    borderWidth: 2,
  },
});
