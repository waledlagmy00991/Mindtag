import React, { createContext, useContext, useEffect, useState } from 'react';
import { useColorScheme, I18nManager } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { DARK_THEME, LIGHT_THEME, ThemePalette, FONTS, ARABIC_FONTS } from '../theme/theme';
import { mobileTranslations, MobileLanguage } from '../i18n/mobileTranslations';

export type ThemePreference = 'dark' | 'light' | 'system';

interface PreferencesContextValue {
  themeMode: ThemePreference;
  resolvedTheme: 'dark' | 'light';
  isDark: boolean;
  colors: ThemePalette;
  language: MobileLanguage;
  isRtl: boolean;
  fonts: typeof FONTS;
  t: typeof mobileTranslations.en;
  setThemeMode: (mode: ThemePreference) => Promise<void>;
  setLanguage: (lang: MobileLanguage) => Promise<void>;
}

const PreferencesContext = createContext<PreferencesContextValue>({
  themeMode: 'dark',
  resolvedTheme: 'dark',
  isDark: true,
  colors: DARK_THEME,
  language: 'en',
  isRtl: false,
  fonts: FONTS,
  t: mobileTranslations.en,
  setThemeMode: async () => {},
  setLanguage: async () => {},
});

const THEME_KEY = '@mindtag_theme_mode';
const LANG_KEY = '@mindtag_language';

export const PreferencesProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const systemScheme = useColorScheme();
  const [themeMode, setThemeModeState] = useState<ThemePreference>('dark');
  const [language, setLanguageState] = useState<MobileLanguage>('en');

  useEffect(() => {
    const load = async () => {
      try {
        const [savedTheme, savedLang] = await Promise.all([
          AsyncStorage.getItem(THEME_KEY),
          AsyncStorage.getItem(LANG_KEY),
        ]);
        if (savedTheme === 'dark' || savedTheme === 'light' || savedTheme === 'system') {
          setThemeModeState(savedTheme);
        }
        if (savedLang === 'en' || savedLang === 'ar') {
          setLanguageState(savedLang);
        }
      } catch (e) {
        console.warn('Preferences load error', e);
      }
    };
    load();
  }, []);

  const setThemeMode = async (mode: ThemePreference) => {
    setThemeModeState(mode);
    try {
      await AsyncStorage.setItem(THEME_KEY, mode);
    } catch {}
  };

  const setLanguage = async (lang: MobileLanguage) => {
    setLanguageState(lang);
    try {
      await AsyncStorage.setItem(LANG_KEY, lang);
      const shouldBeRtl = lang === 'ar';
      if (I18nManager.isRTL !== shouldBeRtl) {
        I18nManager.allowRTL(shouldBeRtl);
      }
    } catch {}
  };

  const resolvedTheme: 'dark' | 'light' =
    themeMode === 'system' ? (systemScheme === 'light' ? 'light' : 'dark') : themeMode;
  const isDark = resolvedTheme === 'dark';
  const colors = isDark ? DARK_THEME : LIGHT_THEME;
  const isRtl = language === 'ar';
  const fonts = isRtl ? ARABIC_FONTS : FONTS;
  const t = mobileTranslations[language];

  return (
    <PreferencesContext.Provider
      value={{
        themeMode,
        resolvedTheme,
        isDark,
        colors,
        language,
        isRtl,
        fonts,
        t,
        setThemeMode,
        setLanguage,
      }}
    >
      {children}
    </PreferencesContext.Provider>
  );
};

export const usePreferences = () => useContext(PreferencesContext);
