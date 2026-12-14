import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { usePreferences } from '../context/PreferencesContext';

type BadgeStatus = 'Safe' | 'Warning' | 'Danger';

interface StatusBadgeProps {
  status: BadgeStatus;
  label?: string;
}

export const StatusBadge: React.FC<StatusBadgeProps> = ({ status, label }) => {
  const { colors, fonts } = usePreferences();

  const colorMap: Record<BadgeStatus, string> = {
    Safe: colors.success,
    Warning: colors.warning,
    Danger: colors.danger,
  };
  const activeColor = colorMap[status] || colors.success;

  return (
    <View
      style={[
        styles.badge,
        {
          backgroundColor: `${activeColor}15`,
          borderColor: `${activeColor}35`,
        },
      ]}
    >
      <Text style={[styles.text, { color: activeColor, fontFamily: fonts.bold }]}>
        {(label || status).toUpperCase()}
      </Text>
    </View>
  );
};

const styles = StyleSheet.create({
  badge: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
    borderWidth: 1,
    alignSelf: 'flex-start',
  },
  text: {
    fontSize: 10,
    letterSpacing: 0.6,
  },
});
