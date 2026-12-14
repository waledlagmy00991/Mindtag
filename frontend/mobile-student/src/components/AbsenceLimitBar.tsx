import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { usePreferences } from '../context/PreferencesContext';

interface AbsenceLimitBarProps {
  courseName: string;
  absenceUsed: number;
  absenceLimit: number;
}

export const AbsenceLimitBar: React.FC<AbsenceLimitBarProps> = ({
  courseName,
  absenceUsed,
  absenceLimit,
}) => {
  const { colors, fonts } = usePreferences();
  const ratio = absenceLimit > 0 ? Math.min(absenceUsed / absenceLimit, 1) : 0;
  const barColor =
    absenceLimit <= 0
      ? colors.primary
      : ratio >= 0.8
      ? colors.danger
      : ratio >= 0.4
      ? colors.warning
      : colors.success;

  return (
    <View style={styles.container}>
      <View style={styles.textRow}>
        <Text style={[styles.courseName, { color: colors.textDefault, fontFamily: fonts.semiBold }]} numberOfLines={1}>
          {courseName}
        </Text>
        <Text style={[styles.ratio, { color: barColor, fontFamily: fonts.semiBold }]}>
          {absenceUsed}/{absenceLimit}
        </Text>
      </View>
      <View style={[styles.track, { backgroundColor: colors.surfaceElevated }]}>
        <View style={[styles.fill, { width: `${ratio * 100}%`, backgroundColor: barColor }]} />
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  container: { gap: 8 },
  textRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  courseName: { fontSize: 13, flex: 1, marginRight: 12 },
  ratio: { fontSize: 13 },
  track: { height: 6, borderRadius: 3, overflow: 'hidden' },
  fill: { height: '100%', borderRadius: 3 },
});
