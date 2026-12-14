import React from 'react';
import { View, Text, StyleSheet, TouchableOpacity } from 'react-native';
import { Calendar, MessageSquare, Shield, Clock } from 'lucide-react-native';
import { usePreferences } from '../context/PreferencesContext';

type NotificationType = 'LectureReminder' | 'DailySchedule' | 'Announcement' | 'AttendanceUpdate';

interface NotificationItemProps {
  title: string;
  body: string;
  type: NotificationType;
  createdAt: string;
  isRead: boolean;
  isRecent?: boolean;
  onPress?: () => void;
}

function formatTime(isoDate: string): string {
  const date = new Date(isoDate);
  const diffMins = Math.floor((Date.now() - date.getTime()) / 60000);
  if (diffMins < 1) return 'Just now';
  if (diffMins < 60) return `${diffMins}m ago`;
  return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

export const NotificationItem: React.FC<NotificationItemProps> = ({
  title,
  body,
  type,
  createdAt,
  isRead,
  isRecent = false,
  onPress,
}) => {
  const { colors, fonts, isRtl } = usePreferences();

  const typeMap: Record<NotificationType, { Icon: any; color: string }> = {
    LectureReminder: { Icon: Clock, color: colors.textDefault },
    DailySchedule: { Icon: Calendar, color: colors.textDefault },
    Announcement: { Icon: MessageSquare, color: colors.warning },
    AttendanceUpdate: { Icon: Shield, color: colors.success },
  };

  const { Icon, color } = typeMap[type] || typeMap.LectureReminder;

  return (
    <TouchableOpacity
      activeOpacity={0.8}
      style={[
        styles.container,
        {
          backgroundColor: colors.surface,
          borderColor: !isRead ? colors.textMuted : colors.border,
          flexDirection: isRtl ? 'row-reverse' : 'row',
        },
      ]}
      onPress={onPress}
    >
      <View style={[styles.iconWrap, { backgroundColor: colors.surfaceElevated }]}>
        <Icon size={18} color={color} />
      </View>

      <View style={styles.content}>
        <View style={[styles.titleRow, isRtl && { flexDirection: 'row-reverse' }]}>
          <Text
            style={[
              { flex: 1, fontSize: 13.5, color: colors.textDefault, fontFamily: isRead ? fonts.semiBold : fonts.bold, textAlign: isRtl ? 'right' : 'left' },
            ]}
            numberOfLines={1}
          >
            {title}
          </Text>
          {isRecent ? (
            <View style={[styles.nowBadge, { backgroundColor: colors.primary }]}>
              <Text style={{ fontFamily: fonts.bold, fontSize: 9, color: colors.buttonText }}>NOW</Text>
            </View>
          ) : (
            <Text style={{ color: colors.textPlaceholder, fontFamily: fonts.regular, fontSize: 11 }}>
              {formatTime(createdAt)}
            </Text>
          )}
        </View>
        <Text style={{ color: colors.textMuted, fontFamily: fonts.regular, fontSize: 12.5, lineHeight: 18, textAlign: isRtl ? 'right' : 'left' }} numberOfLines={2}>
          {body}
        </Text>
      </View>

      {!isRead && <View style={[styles.unreadDot, { backgroundColor: colors.primary }]} />}
    </TouchableOpacity>
  );
};

const styles = StyleSheet.create({
  container: { padding: 14, borderRadius: 14, borderWidth: 1, gap: 12, alignItems: 'flex-start' },
  iconWrap: { width: 38, height: 38, borderRadius: 10, justifyContent: 'center', alignItems: 'center' },
  content: { flex: 1, gap: 3 },
  titleRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 },
  nowBadge: { paddingHorizontal: 6, paddingVertical: 2, borderRadius: 5 },
  unreadDot: { width: 7, height: 7, borderRadius: 4, marginTop: 5 },
});
