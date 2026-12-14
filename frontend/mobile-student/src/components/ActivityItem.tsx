import React from 'react';
import { View, Text, StyleSheet, TouchableOpacity } from 'react-native';
import { CheckCircle2, Mail, AlertTriangle, ChevronRight } from 'lucide-react-native';
import { usePreferences } from '../context/PreferencesContext';

type ActivityType = 'checkin' | 'absence' | 'alert' | 'default';

interface ActivityItemProps {
  title: string;
  subtitle: string;
  type?: ActivityType;
  icon?: React.ReactNode;
  onPress?: () => void;
}

export const ActivityItem: React.FC<ActivityItemProps> = ({
  title,
  subtitle,
  type = 'default',
  icon,
  onPress,
}) => {
  const { colors, fonts, isRtl } = usePreferences();

  const typeMap: Record<ActivityType, { Icon: any; color: string }> = {
    checkin: { Icon: CheckCircle2, color: colors.success },
    absence: { Icon: Mail, color: colors.warning },
    alert: { Icon: AlertTriangle, color: colors.danger },
    default: { Icon: CheckCircle2, color: colors.textMuted },
  };

  const { Icon, color } = typeMap[type] || typeMap.default;

  return (
    <TouchableOpacity
      activeOpacity={0.8}
      style={[
        styles.container,
        {
          backgroundColor: colors.surface,
          borderColor: colors.border,
          flexDirection: isRtl ? 'row-reverse' : 'row',
        },
      ]}
      onPress={onPress}
      disabled={!onPress}
    >
      <View style={[styles.iconWrap, { backgroundColor: colors.surfaceElevated }]}>
        {icon || <Icon size={19} color={color} />}
      </View>
      <View style={styles.content}>
        <Text style={[styles.title, { color: colors.textDefault, fontFamily: fonts.bold, textAlign: isRtl ? 'right' : 'left' }]} numberOfLines={1}>
          {title}
        </Text>
        <Text style={[styles.subtitle, { color: colors.textMuted, fontFamily: fonts.regular, textAlign: isRtl ? 'right' : 'left' }]} numberOfLines={1}>
          {subtitle}
        </Text>
      </View>
      {onPress && (
        <ChevronRight size={17} color={colors.textPlaceholder} style={isRtl ? { transform: [{ rotate: '180deg' }] } : undefined} />
      )}
    </TouchableOpacity>
  );
};

const styles = StyleSheet.create({
  container: {
    alignItems: 'center',
    padding: 14,
    borderRadius: 14,
    borderWidth: 1,
    gap: 12,
  },
  iconWrap: {
    width: 38,
    height: 38,
    borderRadius: 10,
    justifyContent: 'center',
    alignItems: 'center',
  },
  content: { flex: 1, gap: 2 },
  title: { fontSize: 13.5 },
  subtitle: { fontSize: 12 },
});
