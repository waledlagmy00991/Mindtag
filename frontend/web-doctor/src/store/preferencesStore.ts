import { create } from 'zustand';

export type ThemeMode = 'dark' | 'light';
export type LanguageCode = 'en' | 'ar';

interface PreferencesState {
  theme: ThemeMode;
  language: LanguageCode;
  setTheme: (theme: ThemeMode) => void;
  toggleTheme: () => void;
  setLanguage: (lang: LanguageCode) => void;
  toggleLanguage: () => void;
  hydrate: () => void;
}

const applyPreferencesToDom = (theme: ThemeMode, language: LanguageCode) => {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  root.classList.toggle('dark', theme === 'dark');
  root.dir = language === 'ar' ? 'rtl' : 'ltr';
  root.lang = language === 'ar' ? 'ar-EG' : 'en';
};

const savedTheme = (typeof localStorage !== 'undefined' && localStorage.getItem('mindtag_theme')) as ThemeMode | null;
const savedLang = (typeof localStorage !== 'undefined' && localStorage.getItem('mindtag_lang')) as LanguageCode | null;

const initialTheme: ThemeMode = savedTheme === 'light' || savedTheme === 'dark' ? savedTheme : 'dark';
const initialLang: LanguageCode = savedLang === 'ar' || savedLang === 'en' ? savedLang : 'en';

applyPreferencesToDom(initialTheme, initialLang);

export const usePreferencesStore = create<PreferencesState>((set, get) => ({
  theme: initialTheme,
  language: initialLang,
  setTheme: (theme) => {
    localStorage.setItem('mindtag_theme', theme);
    applyPreferencesToDom(theme, get().language);
    set({ theme });
  },
  toggleTheme: () => {
    const next: ThemeMode = get().theme === 'dark' ? 'light' : 'dark';
    get().setTheme(next);
  },
  setLanguage: (language) => {
    localStorage.setItem('mindtag_lang', language);
    applyPreferencesToDom(get().theme, language);
    set({ language });
  },
  toggleLanguage: () => {
    const next: LanguageCode = get().language === 'en' ? 'ar' : 'en';
    get().setLanguage(next);
  },
  hydrate: () => {
    applyPreferencesToDom(get().theme, get().language);
  },
}));
