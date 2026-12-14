import React, { useCallback, useState } from 'react';
import {
  View, Text, StyleSheet, TouchableOpacity, FlatList,
  ActivityIndicator, RefreshControl
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { ArrowLeft, Bookmark, BookmarkX } from 'lucide-react-native';
import { RootStackParamList } from '../../App';
import { announcementsApi, CampusPost } from '../api/announcementsApi';
import { PostCard } from '../components/PostCard';
import { EmptyState } from '../components/EmptyState';
import { usePreferences } from '../context/PreferencesContext';

export default function SavedPostsScreen() {
  const insets = useSafeAreaInsets();
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const { colors, fonts, t, isRtl } = usePreferences();

  const [posts, setPosts] = useState<CampusPost[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const loadSaved = async () => {
    try {
      const cached = await announcementsApi.getCachedSavedPosts();
      if (cached.length > 0 && loading) {
        setPosts(cached);
        setLoading(false);
      }
      const items = await announcementsApi.fetchSavedPosts(1, 50);
      setPosts(items);
    } catch (err) {
      console.error('Saved posts load failed:', err);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useFocusEffect(
    useCallback(() => {
      loadSaved();
    }, [])
  );

  const handleUnsave = async (post: CampusPost) => {
    setPosts(prev => prev.filter(p => p.id !== post.id));
    try {
      await announcementsApi.toggleBookmark(post.id, true);
    } catch {
      loadSaved();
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
        <View style={{ flex: 1 }}>
          <Text style={{ color: colors.textDefault, fontFamily: fonts.extraBold, fontSize: 17, textAlign: isRtl ? 'right' : 'left' }}>
            {t.posts.savedTitle}
          </Text>
          <Text style={{ color: colors.textMuted, fontFamily: fonts.regular, fontSize: 12, textAlign: isRtl ? 'right' : 'left' }}>
            {t.posts.savedSubtitle}
          </Text>
        </View>
        <View style={[styles.countPill, { backgroundColor: colors.surfaceElevated, borderColor: colors.border }]}>
          <Bookmark size={13} color={colors.textDefault} fill={colors.textDefault} />
          <Text style={{ color: colors.textDefault, fontFamily: fonts.bold, fontSize: 12 }}>{posts.length}</Text>
        </View>
      </View>

      {loading && !refreshing ? (
        <View style={styles.center}>
          <ActivityIndicator size="large" color={colors.primary} />
        </View>
      ) : (
        <FlatList
          data={posts}
          keyExtractor={item => item.id}
          contentContainerStyle={[styles.list, { paddingBottom: Math.max(insets.bottom, 24) }]}
          showsVerticalScrollIndicator={false}
          refreshControl={
            <RefreshControl refreshing={refreshing} onRefresh={() => { setRefreshing(true); loadSaved(); }} tintColor={colors.primary} />
          }
          renderItem={({ item, index }) => (
            <PostCard
              post={item}
              index={index}
              isBookmarked={true}
              onToggleBookmark={handleUnsave}
              onOpenDetail={p => navigation.navigate('Announcement', { announcementId: p.id, post: p })}
            />
          )}
          ListEmptyComponent={
            <EmptyState
              icon={<BookmarkX size={28} color={colors.textMuted} strokeWidth={1.6} />}
              title={t.posts.noSavedTitle}
              subtitle={t.posts.noSavedSub}
            />
          }
        />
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
    alignItems: 'center',
    gap: 12,
  },
  backBtn: {
    width: 36,
    height: 36,
    borderRadius: 10,
    borderWidth: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  countPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 9,
    borderWidth: 1,
  },
  center: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  list: { padding: 18, gap: 12 },
});
