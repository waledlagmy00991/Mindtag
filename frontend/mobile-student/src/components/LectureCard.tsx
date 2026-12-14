import React from 'react';
import { View, Text, StyleSheet, TouchableOpacity } from 'react-native';
import { Clock, MapPin, ChevronRight } from 'lucide-react-native';
import { usePreferences } from '../context/PreferencesContext';

interface LectureCardProps {
  courseName: string;
  startTime: string;
  endTime?: string;
  room?: string;
  instructorName?: string;
  isLive?: boolean;
  showCheckIn?: boolean;
  onPress?: () => void;
  onCheckIn?: () => void;
}

export const LectureCard: React.FC<LectureCardProps> = ({
  courseName,
  startTime,
  endTime,
  room,
  instructorName,
  isLive = false,
  showCheckIn = false,
  onPress,
  onCheckIn,
}) => {
  const { colors, fonts, isRtl } = usePreferences();

  return (
    <TouchableOpacity
      activeOpacity={0.85}
      style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}
      onPress={onPress}
      disabled={!onPress}
    >
      {isLive && (
        <View style={[styles.liveBadge, { backgroundColor: `${colors.success}16` }]}>
          <View style={[styles.liveDot, { backgroundColor: colors.success }]} />
          <Text style={{ color: colors.success, fontFamily: fonts.bold, fontSize: 10 }}>
            {isRtl ? 'شغال الآن' : 'LIVE NOW'}
          </Text>
        </View>
      )}

      <Text style={[styles.courseName, { color: colors.textDefault, fontFamily: fonts.bold, textAlign: isRtl ? 'right' : 'left' }]} numberOfLines={2}>
        {courseName}
      </Text>

      {instructorName && (
        <Text style={{ color: colors.textMuted, fontFamily: fonts.regular, fontSize: 12.5, textAlign: isRtl ? 'right' : 'left' }}>
          {instructorName}
        </Text>
      )}

      <View style={[styles.infoRow, { flexDirection: isRtl ? 'row-reverse' : 'row' }]}>
        <Clock size={13} color={colors.textMuted} />
        <Text style={{ color: colors.textMuted, fontFamily: fonts.medium, fontSize: 12.5 }}>
          {startTime}{endTime ? ` — ${endTime}` : ''}
        </Text>
      </View>

      {room && (
        <View style={[styles.infoRow, { flexDirection: isRtl ? 'row-reverse' : 'row' }]}>
          <MapPin size={13} color={colors.textMuted} />
          <Text style={{ color: colors.textMuted, fontFamily: fonts.medium, fontSize: 12.5 }}>{room}</Text>
        </View>
      )}

      {showCheckIn && (
        <TouchableOpacity
          activeOpacity={0.85}
          style={[styles.checkInBtn, { backgroundColor: colors.primary }]}
          onPress={onCheckIn}
        >
          <Text style={{ color: colors.buttonText, fontFamily: fonts.bold, fontSize: 13 }}>
            {isRtl ? 'تسجيل حضور' : 'Check-in'}
          </Text>
        </TouchableOpacity>
      )}

      {onPress && !showCheckIn && (
        <View style={styles.chevron}>
          <ChevronRight size={18} color={colors.textPlaceholder} style={isRtl ? { transform: [{ rotate: '180deg' }] } : undefined} />
        </View>
      )}
    </TouchableOpacity>
  );
};

const styles = StyleSheet.create({
  card: { borderRadius: 16, borderWidth: 1, padding: 16, gap: 6 },
  liveBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 999,
    gap: 5,
    marginBottom: 2,
  },
  liveDot: { width: 6, height: 6, borderRadius: 3 },
  courseName: { fontSize: 16 },
  infoRow: { alignItems: 'center', gap: 6 },
  checkInBtn: { borderRadius: 10, paddingVertical: 10, alignItems: 'center', marginTop: 6 },
  chevron: { position: 'absolute', right: 14, top: '50%' },
});
