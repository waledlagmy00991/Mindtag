import React from 'react';
import { View, Text, StyleSheet, TouchableOpacity } from 'react-native';
import { Inbox, Calendar, Bell, BookOpen } from 'lucide-react-native';
import { usePreferences } from '../context/PreferencesContext';

type EmptyStateVariant = 'schedule' | 'notifications' | 'attendance' | 'courses' | 'generic';

interface EmptyStateProps {
  variant?: EmptyStateVariant;
  title?: string;
  subtitle?: string;
  icon?: React.ReactNode;
  ctaText?: string;
  onCtaPress?: () => void;
}

const VARIANT_CONFIG: Record<EmptyStateVariant, { Icon: any; title: string; subtitle: string }> = {
  schedule: {
    Icon: Calendar,
    title: 'No Lectures Today',
    subtitle: 'Your schedule is clear. Enjoy your free time.',
  },
  notifications: {
    Icon: Bell,
    title: 'All Clear',
    subtitle: 'No new notifications.',
  },
  attendance: {
    Icon: Inbox,
    title: 'No Records Yet',
    subtitle: 'Your attendance history will appear here after your first check-in.',
  },
  courses: {
    Icon: BookOpen,
    title: 'No Courses Enrolled',
    subtitle: 'Enroll in your first course to get started.',
  },
  generic: {
    Icon: Inbox,
    title: 'Nothing Here',
    subtitle: 'Check back later for updates.',
  },
};

export const EmptyState: React.FC<EmptyStateProps> = ({
  variant = 'generic',
  title,
  subtitle,
  icon,
  ctaText,
  onCtaPress,
}) => {
  const { colors, fonts } = usePreferences();
  const config = VARIANT_CONFIG[variant] || VARIANT_CONFIG.generic;
  const { Icon } = config;

  return (
    <View style={styles.container}>
      <View style={[styles.iconWrap, { backgroundColor: colors.surfaceElevated, borderColor: colors.border }]}>
        {icon || <Icon size={28} color={colors.textMuted} strokeWidth={1.6} />}
      </View>
      <Text style={[styles.title, { color: colors.textDefault, fontFamily: fonts.bold }]}>
        {title || config.title}
      </Text>
      <Text style={[styles.subtitle, { color: colors.textMuted, fontFamily: fonts.regular }]}>
        {subtitle || config.subtitle}
      </Text>
      {ctaText && onCtaPress && (
        <TouchableOpacity
          activeOpacity={0.85}
          style={[styles.ctaButton, { backgroundColor: colors.primary }]}
          onPress={onCtaPress}
        >
          <Text style={[styles.ctaText, { color: colors.buttonText, fontFamily: fonts.bold }]}>{ctaText}</Text>
        </TouchableOpacity>
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 48,
    paddingHorizontal: 28,
  },
  iconWrap: {
    width: 64,
    height: 64,
    borderRadius: 16,
    borderWidth: 1,
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 16,
  },
  title: {
    fontSize: 16,
    textAlign: 'center',
    marginBottom: 6,
  },
  subtitle: {
    fontSize: 13,
    textAlign: 'center',
    lineHeight: 20,
    maxWidth: 280,
  },
  ctaButton: {
    marginTop: 20,
    paddingHorizontal: 20,
    paddingVertical: 11,
    borderRadius: 10,
  },
  ctaText: {
    fontSize: 13,
  },
});
