import React, { useEffect, useState } from 'react';
import {
  View, Text, StyleSheet, TouchableOpacity, ScrollView, ActivityIndicator
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { NativeStackScreenProps } from '@react-navigation/native-stack';
import { ArrowLeft } from 'lucide-react-native';
import { RootStackParamList } from '../../App';
import { announcementsApi, CampusPost } from '../api/announcementsApi';
import { PostCard } from '../components/PostCard';
import { usePreferences } from '../context/PreferencesContext';

type Props = NativeStackScreenProps<RootStackParamList, 'Announcement'>;

export default function AnnouncementScreen({ navigation, route }: Props) {
  const insets = useSafeAreaInsets();
  const { colors, fonts, isRtl, t } = usePreferences();
  const initialPost = route.params?.post || null;
  const announcementId = route.params?.announcementId || initialPost?.id;

  const [post, setPost] = useState<CampusPost | null>(initialPost);
  const [isBookmarked, setIsBookmarked] = useState(false);
  const [loading, setLoading] = useState(!initialPost);

  useEffect(() => {
    let mounted = true;
    const load = async () => {
      try {
        const ids = await announcementsApi.fetchBookmarkIds();
        if (mounted && announcementId) {
          setIsBookmarked(ids.includes(announcementId));
        }
        if (announcementId) {
          const fresh = await announcementsApi.getPostById(announcementId);
          if (mounted) setPost(fresh);
        }
      } catch (err) {
        console.error('Failed to load post detail:', err);
      } finally {
        if (mounted) setLoading(false);
      }
    };
    load();
    return () => {
      mounted = false;
    };
  }, [announcementId]);

  const handleToggleBookmark = async (target: CampusPost) => {
    const prev = isBookmarked;
    setIsBookmarked(!prev);
    try {
      await announcementsApi.toggleBookmark(target.id, prev);
    } catch {
      setIsBookmarked(prev);
    }
  };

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
        <TouchableOpacity
          onPress={() => navigation.goBack()}
          style={[styles.backBtn, { backgroundColor: colors.surface, borderColor: colors.border }]}
        >
          <ArrowLeft size={18} color={colors.textDefault} style={isRtl ? { transform: [{ rotate: '180deg' }] } : undefined} />
        </TouchableOpacity>
        <Text style={{ color: colors.textDefault, fontFamily: fonts.extraBold, fontSize: 17 }}>
          {t.posts.heroTitle}
        </Text>
        <View style={{ width: 36 }} />
      </View>

      {loading ? (
        <View style={styles.center}>
          <ActivityIndicator size="large" color={colors.primary} />
        </View>
      ) : !post ? (
        <View style={styles.center}>
          <Text style={{ color: colors.textMuted, fontFamily: fonts.medium }}>{t.posts.emptyTitle}</Text>
        </View>
      ) : (
        <ScrollView
          contentContainerStyle={[styles.scrollContent, { paddingBottom: Math.max(insets.bottom, 24) }]}
          showsVerticalScrollIndicator={false}
        >
          <PostCard
            post={post}
            isBookmarked={isBookmarked}
            onToggleBookmark={handleToggleBookmark}
          />
        </ScrollView>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  header: {
    paddingHorizontal: 18,
    paddingBottom: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  backBtn: {
    width: 36,
    height: 36,
    borderRadius: 10,
    borderWidth: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  center: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  scrollContent: { padding: 18 },
});
