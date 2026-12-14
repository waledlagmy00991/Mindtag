import React, { useCallback, useEffect, useState } from 'react';
import {
  View, Text, StyleSheet, FlatList, TouchableOpacity, ActivityIndicator,
  RefreshControl, ScrollView
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { Bell, Bookmark, Megaphone } from 'lucide-react-native';
import { useSelector } from 'react-redux';
import { RootStackParamList } from '../../App';
import { RootState } from '../store';
import { announcementsApi, CampusPost } from '../api/announcementsApi';
import { PostCard } from '../components/PostCard';
import { OfflineBanner } from '../components/OfflineBanner';
import { EmptyState } from '../components/EmptyState';
import { usePreferences } from '../context/PreferencesContext';

const CATEGORIES = ['All', 'General', 'Exams', 'Schedules', 'Academic', 'Activities', 'Urgent'] as const;

export default function CampusFeedScreen() {
  const insets = useSafeAreaInsets();
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const user = useSelector((state: RootState) => state.auth.user);
  const { colors, fonts, t, isRtl } = usePreferences();

  const [category, setCategory] = useState<string>('All');
  const [posts, setPosts] = useState<CampusPost[]>([]);
  const [bookmarkIds, setBookmarkIds] = useState<string[]>([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);

  const loadFeedHead = async (cat: string, forceRefresh = false) => {
    try {
      const cached = await announcementsApi.getCachedHeadFeed(cat);
      if (cached?.data && !forceRefresh) {
        setPosts(cached.data.items);
        setNextCursor(cached.data.nextCursor || null);
        setHasMore(cached.data.hasMore);
        setLoading(false);
      }

      const cachedBookmarks = await announcementsApi.getCachedBookmarkIds();
      if (cachedBookmarks.length > 0) setBookmarkIds(cachedBookmarks);

      const [feedRes, bmIds] = await Promise.all([
        announcementsApi.fetchFeed({
          category: cat,
          etag: forceRefresh ? undefined : cached?.etag,
        }),
        announcementsApi.fetchBookmarkIds(),
      ]);

      setBookmarkIds(bmIds);
      if (!feedRes.notModified && feedRes.data) {
        setPosts(feedRes.data.items);
        setNextCursor(feedRes.data.nextCursor || null);
        setHasMore(feedRes.data.hasMore);
      }
    } catch (err) {
      console.error('Campus feed fetch failed:', err);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useFocusEffect(
    useCallback(() => {
      loadFeedHead(category, false);
    }, [category])
  );

  useEffect(() => {
    setLoading(true);
    loadFeedHead(category, false);
  }, [category]);

  const loadMore = async () => {
    if (!hasMore || !nextCursor || loadingMore) return;
    try {
      setLoadingMore(true);
      const res = await announcementsApi.fetchFeed({
        category,
        cursor: nextCursor,
        limit: 15,
      });
      if (res.data) {
        setPosts(prev => {
          const existing = new Set(prev.map(p => p.id));
          const fresh = res.data!.items.filter(p => !existing.has(p.id));
          return [...prev, ...fresh];
        });
        setNextCursor(res.data.nextCursor || null);
        setHasMore(res.data.hasMore);
      }
    } catch {
    } finally {
      setLoadingMore(false);
    }
  };

  const handleToggleBookmark = async (post: CampusPost) => {
    const isSaved = bookmarkIds.includes(post.id);
    const optimistic = isSaved
      ? bookmarkIds.filter(id => id !== post.id)
      : [post.id, ...bookmarkIds];
    setBookmarkIds(optimistic);
    try {
      await announcementsApi.toggleBookmark(post.id, isSaved);
    } catch {
      setBookmarkIds(bookmarkIds);
    }
  };

  const initials = (user?.fullName || 'S')
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((w: string) => w.charAt(0).toUpperCase())
    .join('');

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      <OfflineBanner />

      {/* Clean Editorial Header */}
      <View
        style={[
          styles.header,
          {
            paddingTop: Math.max(insets.top, 14),
            backgroundColor: colors.background,
            borderBottomColor: colors.border,
            flexDirection: isRtl ? 'row-reverse' : 'row',
          },
        ]}
      >
        <View style={[styles.brandRow, { flexDirection: isRtl ? 'row-reverse' : 'row' }]}>
          <View style={[styles.brandMark, { backgroundColor: colors.primary }]}>
            <Text style={{ color: colors.buttonText, fontFamily: fonts.black, fontSize: 13 }}>M</Text>
          </View>
          <View>
            <Text style={[styles.logoText, { color: colors.textDefault, fontFamily: fonts.extraBold, textAlign: isRtl ? 'right' : 'left' }]}>
              Mindtag
            </Text>
            <Text style={{ color: colors.textMuted, fontFamily: fonts.regular, fontSize: 11.5, textAlign: isRtl ? 'right' : 'left' }}>
              {t.posts.feedSubtitle}
            </Text>
          </View>
        </View>

        <View style={[styles.headerActions, { flexDirection: isRtl ? 'row-reverse' : 'row' }]}>
          <TouchableOpacity
            style={[styles.iconButton, { backgroundColor: colors.surface, borderColor: colors.border }]}
            onPress={() => navigation.navigate('SavedPosts')}
          >
            <Bookmark size={17} color={colors.textDefault} />
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.iconButton, { backgroundColor: colors.surface, borderColor: colors.border }]}
            onPress={() => navigation.navigate('Notifications')}
          >
            <Bell size={17} color={colors.textDefault} />
          </TouchableOpacity>
          <TouchableOpacity
            onPress={() => (navigation as any).navigate('ProfileTab')}
            style={[styles.avatarChip, { backgroundColor: colors.surfaceElevated, borderColor: colors.border }]}
          >
            <Text style={{ color: colors.textDefault, fontFamily: fonts.bold, fontSize: 12 }}>
              {initials}
            </Text>
          </TouchableOpacity>
        </View>
      </View>

      {/* Segmented Category Filter */}
      <View style={[styles.chipsBarWrap, { borderBottomColor: colors.border }]}>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={[
            styles.chipsScroll,
            isRtl && { flexDirection: 'row-reverse' },
          ]}
        >
          {CATEGORIES.map(cat => {
            const active = category === cat;
            const label = (t.posts.categories as any)[cat] || cat;
            return (
              <TouchableOpacity
                key={cat}
                activeOpacity={0.85}
                onPress={() => setCategory(cat)}
                style={[
                  styles.chip,
                  {
                    backgroundColor: active ? colors.primary : colors.surface,
                    borderColor: active ? colors.primary : colors.border,
                  },
                ]}
              >
                <Text
                  style={{
                    color: active ? colors.buttonText : colors.textMuted,
                    fontFamily: active ? fonts.bold : fonts.medium,
                    fontSize: 12.5,
                  }}
                >
                  {label}
                </Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>
      </View>

      {/* Feed List */}
      {loading && posts.length === 0 ? (
        <View style={styles.center}>
          <ActivityIndicator size="large" color={colors.primary} />
        </View>
      ) : (
        <FlatList
          data={posts}
          keyExtractor={item => item.id}
          contentContainerStyle={styles.feedList}
          showsVerticalScrollIndicator={false}
          removeClippedSubviews
          initialNumToRender={4}
          windowSize={5}
          onEndReached={loadMore}
          onEndReachedThreshold={0.4}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => {
                setRefreshing(true);
                loadFeedHead(category, true);
              }}
              tintColor={colors.primary}
            />
          }
          renderItem={({ item, index }) => (
            <PostCard
              post={item}
              index={index}
              isBookmarked={bookmarkIds.includes(item.id)}
              onToggleBookmark={handleToggleBookmark}
              onOpenDetail={p => navigation.navigate('Announcement', { announcementId: p.id, post: p })}
            />
          )}
          ListHeaderComponent={
            posts.length > 0 ? (
              <View style={[styles.feedSectionHeader, { flexDirection: isRtl ? 'row-reverse' : 'row' }]}>
                <Text style={{ color: colors.textMuted, fontFamily: fonts.bold, fontSize: 11.5 }}>
                  {isRtl ? 'أحدث التحديثات والإعلانات' : 'LATEST CAMPUS UPDATES'}
                </Text>
                <Text style={{ color: colors.textPlaceholder, fontFamily: fonts.semiBold, fontSize: 11.5 }}>
                  {posts.length} {isRtl ? 'منشور' : posts.length === 1 ? 'post' : 'posts'}
                </Text>
              </View>
            ) : null
          }
          ListEmptyComponent={
            <EmptyState
              icon={<Megaphone size={28} color={colors.textMuted} strokeWidth={1.6} />}
              title={t.posts.emptyTitle}
              subtitle={t.posts.emptySub}
            />
          }
          ListFooterComponent={
            loadingMore ? (
              <View style={{ paddingVertical: 16 }}>
                <ActivityIndicator size="small" color={colors.primary} />
              </View>
            ) : null
          }
        />
      )}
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
  },
  brandRow: { alignItems: 'center', gap: 10 },
  brandMark: {
    width: 30,
    height: 30,
    borderRadius: 8,
    justifyContent: 'center',
    alignItems: 'center',
  },
  logoText: { fontSize: 18, letterSpacing: -0.3 },
  headerActions: { alignItems: 'center', gap: 8 },
  iconButton: {
    width: 36,
    height: 36,
    borderRadius: 10,
    borderWidth: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  avatarChip: {
    width: 36,
    height: 36,
    borderRadius: 10,
    borderWidth: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  chipsBarWrap: {
    paddingBottom: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  chipsScroll: { paddingHorizontal: 18, gap: 8 },
  chip: {
    paddingHorizontal: 13,
    paddingVertical: 7,
    borderRadius: 9,
    borderWidth: 1,
  },
  feedSectionHeader: {
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 2,
  },
  feedList: {
    paddingHorizontal: 18,
    paddingTop: 14,
    paddingBottom: 96,
    gap: 14,
  },
  center: { flex: 1, justifyContent: 'center', alignItems: 'center' },
});
