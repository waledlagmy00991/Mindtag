import { StyleSheet } from 'react-native';

export interface ThemePalette {
  mode: 'dark' | 'light';
  background: string;
  surface: string;
  surfaceElevated: string;
  inputBg: string;
  border: string;
  primary: string;
  secondary: string;
  purple: string;
  success: string;
  warning: string;
  danger: string;
  textDefault: string;
  textMuted: string;
  textPlaceholder: string;
  buttonText: string;
  tabBarBg: string;
  transparentPurple: string;
  transparentCyan: string;
  cardGradient: [string, string];
}

// Linear / Notion-inspired Obsidian & Ash Dark Mode
export const DARK_THEME: ThemePalette = {
  mode: 'dark',
  background: '#09090B',
  surface: '#121215',
  surfaceElevated: '#18181B',
  inputBg: '#18181B',
  border: 'rgba(255, 255, 255, 0.09)',
  primary: '#F4F4F5',
  secondary: '#A1A1AA',
  purple: '#D4D4D8',
  success: '#10B981',
  warning: '#F59E0B',
  danger: '#F43F5E',
  textDefault: '#FAFAFA',
  textMuted: '#A1A1AA',
  textPlaceholder: '#52525B',
  buttonText: '#09090B',
  tabBarBg: '#0E0E11',
  transparentPurple: 'rgba(255, 255, 255, 0.06)',
  transparentCyan: 'rgba(255, 255, 255, 0.08)',
  cardGradient: ['#18181B', '#111114'],
};

// Warm Paper Studio & Ink Light Mode
export const LIGHT_THEME: ThemePalette = {
  mode: 'light',
  background: '#FAFAFA',
  surface: '#FFFFFF',
  surfaceElevated: '#F4F4F5',
  inputBg: '#F4F4F5',
  border: '#E4E4E7',
  primary: '#18181B',
  secondary: '#52525B',
  purple: '#3F3F46',
  success: '#047857',
  warning: '#B45309',
  danger: '#BE123C',
  textDefault: '#09090B',
  textMuted: '#52525B',
  textPlaceholder: '#A1A1AA',
  buttonText: '#FFFFFF',
  tabBarBg: '#FFFFFF',
  transparentPurple: 'rgba(24, 24, 27, 0.05)',
  transparentCyan: 'rgba(24, 24, 27, 0.06)',
  cardGradient: ['#18181B', '#27272A'],
};

export const COLORS = DARK_THEME;

export const SPACING = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 20,
  xxl: 24,
} as const;

export const RADII = {
  sm: 8,
  md: 12,
  lg: 16,
  xl: 20,
  pill: 999,
} as const;

export const FONTS = {
  regular: 'Inter_400Regular',
  medium: 'Inter_500Medium',
  semiBold: 'Inter_600SemiBold',
  bold: 'Inter_700Bold',
  extraBold: 'Inter_800ExtraBold',
  black: 'Inter_900Black',
};

export const ARABIC_FONTS = {
  regular: 'Cairo_400Regular',
  medium: 'Cairo_500Medium',
  semiBold: 'Cairo_600SemiBold',
  bold: 'Cairo_700Bold',
  extraBold: 'Cairo_800ExtraBold',
  black: 'Cairo_900Black',
};

export const globalStyles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: DARK_THEME.background,
  },
});
