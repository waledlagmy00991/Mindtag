import React from 'react';
import { View, Text, StyleSheet, TouchableOpacity, ScrollView } from 'react-native';
import { usePreferences } from '../context/PreferencesContext';

interface DayInfo {
  label: string;
  date: number;
  dateKey: string;
}

interface WeekDayPickerProps {
  days: DayInfo[];
  selectedKey: string;
  onDayPress: (day: DayInfo) => void;
}

export const WeekDayPicker: React.FC<WeekDayPickerProps> = ({
  days,
  selectedKey,
  onDayPress,
}) => {
  const { colors, fonts } = usePreferences();

  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      contentContainerStyle={styles.container}
    >
      {days.map(day => {
        const isSelected = day.dateKey === selectedKey;
        return (
          <TouchableOpacity
            key={day.dateKey}
            activeOpacity={0.8}
            style={[
              styles.dayItem,
              {
                backgroundColor: isSelected ? colors.primary : colors.surface,
                borderColor: isSelected ? colors.primary : colors.border,
              },
            ]}
            onPress={() => onDayPress(day)}
          >
            <Text style={{ color: isSelected ? colors.buttonText : colors.textMuted, fontFamily: fonts.bold, fontSize: 10 }}>
              {day.label}
            </Text>
            <Text style={{ color: isSelected ? colors.buttonText : colors.textDefault, fontFamily: fonts.extraBold, fontSize: 14 }}>
              {day.date}
            </Text>
          </TouchableOpacity>
        );
      })}
    </ScrollView>
  );
};

const DAY_LABELS = ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'];

export function getWeekDays(referenceDate: Date = new Date()): DayInfo[] {
  const start = new Date(referenceDate);
  start.setDate(start.getDate() - start.getDay());

  return Array.from({ length: 7 }, (_, i) => {
    const d = new Date(start);
    d.setDate(start.getDate() + i);
    return {
      label: DAY_LABELS[i],
      date: d.getDate(),
      dateKey: d.toISOString().slice(0, 10),
    };
  });
}

const styles = StyleSheet.create({
  container: { gap: 8, paddingVertical: 4 },
  dayItem: {
    alignItems: 'center',
    justifyContent: 'center',
    width: 48,
    paddingVertical: 10,
    borderRadius: 12,
    borderWidth: 1,
    gap: 4,
  },
});
