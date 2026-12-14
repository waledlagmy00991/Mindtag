import React, { useState, useEffect } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, ScrollView, ActivityIndicator, RefreshControl } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { RootStackParamList } from '../../App';
import { Bell, Clock, MessageCircle, ShieldCheck, History, X, CheckCheck, AlertTriangle } from 'lucide-react-native';
import { notificationApi } from '../api/notificationApi';
import { usePreferences } from '../context/PreferencesContext';
import { BrandedLinkButton } from '../components/BrandedLinkButton';
import { EmptyState } from '../components/EmptyState';

type NotificationsScreenNavigationProp = NativeStackNavigationProp<RootStackParamList, 'Notifications'>;

interface Props {
  navigation: NotificationsScreenNavigationProp;
}

export default function NotificationsScreen({ navigation }: Props) {
  const insets = useSafeAreaInsets();
  const { colors, fonts, isRtl, language } = usePreferences();
  const [notifications, setNotifications] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const fetchNotifications = async () => {
    try {
      const response = await notificationApi.getNotifications();
      const items = response?.data?.items || response?.data || [];
      setNotifications(Array.isArray(items) ? items : []);
    } catch {
      setNotifications([]);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    fetchNotifications();
  }, []);

  if (loading && !refreshing) {
    return (
      <View style={[styles.container, { backgroundColor: colors.background, justifyContent: 'center', alignItems: 'center' }]}>
        <ActivityIndicator size="large" color={colors.primary} />
      </View>
    );
  }

  const today = new Date().toDateString();
  const yesterday = new Date(Date.now() - 86400000).toDateString();
  const grouped: Record<string, any[]> = {};
  notifications.forEach((n: any) => {
    const dateStr = new Date(n.createdAt).toDateString();
    const label =
      dateStr === today
        ? isRtl ? 'النهاردة' : 'TODAY'
        : dateStr === yesterday
        ? isRtl ? 'امبارح' : 'YESTERDAY'
        : new Date(n.createdAt).toLocaleDateString(language === 'ar' ? 'ar-EG' : 'en-US', { month: 'short', day: 'numeric' });
    if (!grouped[label]) grouped[label] = [];
    grouped[label].push(n);
  });

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      <View
        style={[
          styles.header,
          {
            paddingTop: Math.max(insets.top, 14),
            borderBottomColor: colors.border,
            flexDirection: isRtl ? 'row-reverse' : 'row',
          },
        ]}
      >
        <Text style={[styles.headerTitle, { color: colors.textDefault, fontFamily: fonts.extraBold }]}>
          {isRtl ? 'التنبيهات' : 'Alerts'}
        </Text>
        <View style={{ flexDirection: isRtl ? 'row-reverse' : 'row', alignItems: 'center', gap: 8 }}>
          {notifications.some(n => !n.isRead) && (
            <TouchableOpacity
              onPress={async () => {
                try {
                  await notificationApi.markAllAsRead();
                  setNotifications(prev => prev.map(x => ({ ...x, isRead: true })));
                } catch {}
              }}
              style={[styles.readAllBtn, { backgroundColor: colors.surfaceElevated, borderColor: colors.border, flexDirection: isRtl ? 'row-reverse' : 'row' }]}
            >
              <CheckCheck size={14} color={colors.textDefault} />
              <Text style={{ color: colors.textDefault, fontFamily: fonts.semiBold, fontSize: 11.5 }}>
                {isRtl ? 'قراءة الكل' : 'Read All'}
              </Text>
            </TouchableOpacity>
          )}
          <TouchableOpacity
            onPress={() => navigation.goBack()}
            style={[styles.closeBtn, { backgroundColor: colors.surface, borderColor: colors.border }]}
          >
            <X color={colors.textDefault} size={18} />
          </TouchableOpacity>
        </View>
      </View>

      <ScrollView
        contentContainerStyle={[styles.scrollContent, { paddingBottom: Math.max(insets.bottom, 24) }]}
        showsVerticalScrollIndicator={false}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => { setRefreshing(true); fetchNotifications(); }} tintColor={colors.primary} />}
      >
        {notifications.length === 0 ? (
          <EmptyState
            icon={<Bell color={colors.textMuted} size={28} strokeWidth={1.6} />}
            title={isRtl ? 'كل شيء تمام' : 'All Clear'}
            subtitle={isRtl ? 'مفيش تنبيهات جديدة دلوقتي.' : 'No new notifications.'}
          />
        ) : (
          Object.entries(grouped).map(([label, items]) => (
            <View key={label} style={styles.section}>
              <Text style={[styles.sectionTitle, { color: colors.textMuted, fontFamily: fonts.bold, textAlign: isRtl ? 'right' : 'left' }]}>
                {label}
              </Text>
              {items.map((notif: any) => {
                let extra: any = null;
                try {
                  extra = notif.data ? JSON.parse(notif.data) : null;
                } catch {}

                return (
                  <TouchableOpacity
                    key={notif.id}
                    style={[
                      styles.card,
                      {
                        backgroundColor: colors.surface,
                        borderColor: extra?.urgent ? colors.danger : !notif.isRead ? colors.textMuted : colors.border,
                        flexDirection: isRtl ? 'row-reverse' : 'row',
                      },
                    ]}
                    activeOpacity={0.85}
                    onPress={async () => {
                      if (!notif.isRead) {
                        try {
                          await notificationApi.markAsRead(notif.id);
                          setNotifications(prev => prev.map(x => (x.id === notif.id ? { ...x, isRead: true } : x)));
                        } catch {}
                      }
                      if (extra?.announcementId && extra?.kind !== 'QuickAlert') {
                        navigation.navigate('Announcement', { announcementId: extra.announcementId });
                      }
                    }}
                  >
                    <View style={[styles.iconBox, { backgroundColor: extra?.urgent ? `${colors.danger}16` : colors.surfaceElevated }]}>
                      {extra?.urgent ? (
                        <AlertTriangle color={colors.danger} size={18} />
                      ) : notif.type === 'Announcement' ? (
                        <MessageCircle color={colors.textDefault} size={18} />
                      ) : notif.type === 'Attendance' || notif.type === 'AttendanceUpdate' ? (
                        <ShieldCheck color={colors.warning} size={18} />
                      ) : (
                        <Clock color={colors.textDefault} size={18} />
                      )}
                    </View>
                    <View style={{ flex: 1, gap: 5 }}>
                      <View style={{ flexDirection: isRtl ? 'row-reverse' : 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                        <Text style={{ color: colors.textDefault, fontFamily: fonts.bold, fontSize: 14, flex: 1, textAlign: isRtl ? 'right' : 'left' }}>
                          {notif.title}
                        </Text>
                        <Text style={{ color: colors.textPlaceholder, fontFamily: fonts.regular, fontSize: 11 }}>
                          {new Date(notif.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                        </Text>
                      </View>
                      <Text style={{ color: colors.textMuted, fontFamily: fonts.regular, fontSize: 13, lineHeight: 19, textAlign: isRtl ? 'right' : 'left' }}>
                        {notif.body}
                      </Text>

                      {extra?.senderName && (
                        <Text style={{ color: colors.textDefault, fontFamily: fonts.semiBold, fontSize: 11.5, textAlign: isRtl ? 'right' : 'left' }}>
                          {extra.senderName}{Array.isArray(extra.courseCodes) && extra.courseCodes.length > 0 ? ` · ${extra.courseCodes.join(', ')}` : ''}
                        </Text>
                      )}

                      {extra?.actionUrl && (
                        <View style={{ marginTop: 4 }}>
                          <BrandedLinkButton url={extra.actionUrl} label={extra.actionLabel} />
                        </View>
                      )}
                    </View>
                  </TouchableOpacity>
                );
              })}
            </View>
          ))
        )}

        <TouchableOpacity
          style={[styles.archiveButton, { backgroundColor: colors.surface, borderColor: colors.border }]}
          onPress={() => navigation.navigate('AttendanceHistory')}
        >
          <History color={colors.textDefault} size={16} />
          <Text style={{ color: colors.textDefault, fontFamily: fonts.semiBold, fontSize: 13 }}>
            {isRtl ? 'عرض أرشيف الحضور' : 'View Attendance Archive'}
          </Text>
        </TouchableOpacity>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  header: {
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 18,
    paddingBottom: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  headerTitle: { fontSize: 19, letterSpacing: -0.3 },
  readAllBtn: {
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    height: 36,
    borderRadius: 10,
    borderWidth: 1,
  },
  closeBtn: {
    width: 36,
    height: 36,
    borderRadius: 10,
    borderWidth: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  scrollContent: { padding: 18 },
  section: { marginBottom: 20, gap: 10 },
  sectionTitle: { fontSize: 11, letterSpacing: 0.7 },
  card: { borderRadius: 14, borderWidth: 1, padding: 14, gap: 12, alignItems: 'flex-start' },
  iconBox: { width: 38, height: 38, borderRadius: 10, justifyContent: 'center', alignItems: 'center' },
  archiveButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 13,
    borderRadius: 12,
    borderWidth: 1,
    marginTop: 8,
  },
});
