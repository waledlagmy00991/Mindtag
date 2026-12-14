import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import Svg, { Circle } from 'react-native-svg';
import { usePreferences } from '../context/PreferencesContext';

interface AttendanceRingProps {
  percentage: number;
  size?: number;
  strokeWidth?: number;
  label?: string;
  status?: 'Safe' | 'Warning' | 'Danger';
}

export const AttendanceRing: React.FC<AttendanceRingProps> = ({
  percentage,
  size = 180,
  strokeWidth = 12,
  label = 'ATTENDANCE',
  status = 'Safe',
}) => {
  const { colors, fonts } = usePreferences();
  const radius = (size - strokeWidth) / 2;
  const circumference = radius * 2 * Math.PI;
  const clampedPercent = Math.min(Math.max(percentage, 0), 100);
  const strokeDashoffset = circumference - (clampedPercent / 100) * circumference;

  const statusColor =
    status === 'Danger' ? colors.danger :
    status === 'Warning' ? colors.warning :
    colors.primary;

  return (
    <View style={[styles.container, { width: size, height: size }]}>
      <Svg width={size} height={size}>
        <Circle
          stroke={colors.surfaceElevated}
          fill="none"
          cx={size / 2}
          cy={size / 2}
          r={radius}
          strokeWidth={strokeWidth}
        />
        <Circle
          stroke={statusColor}
          fill="none"
          cx={size / 2}
          cy={size / 2}
          r={radius}
          strokeWidth={strokeWidth}
          strokeLinecap="round"
          strokeDasharray={`${circumference} ${circumference}`}
          strokeDashoffset={strokeDashoffset}
          rotation="-90"
          originX={size / 2}
          originY={size / 2}
        />
      </Svg>
      <View style={styles.content}>
        <View style={styles.valueRow}>
          <Text style={[{ color: colors.textDefault, fontFamily: fonts.black, fontSize: size * 0.22 }]}>
            {Math.round(clampedPercent * 10) / 10}
          </Text>
          <Text style={[{ color: colors.textMuted, fontFamily: fonts.bold, fontSize: size * 0.12, marginTop: 4 }]}>%</Text>
        </View>
        <Text style={[styles.label, { color: colors.textMuted, fontFamily: fonts.bold }]}>{label}</Text>
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  container: { alignItems: 'center', justifyContent: 'center' },
  content: { position: 'absolute', alignItems: 'center', justifyContent: 'center' },
  valueRow: { flexDirection: 'row', alignItems: 'flex-start' },
  label: { fontSize: 10, letterSpacing: 1, marginTop: 4 },
});
