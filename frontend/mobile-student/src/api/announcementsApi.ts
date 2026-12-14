import AsyncStorage from '@react-native-async-storage/async-storage';
import { apiClient, BASE_URL } from './client';

export interface PostTargetCourse {
  courseId: string;
  code: string;
  name: string;
}

export interface PostMediaItem {
  id: string;
  orderIndex: number;
  url: string;
  fileName: string;
  contentType: string;
  fileSizeBytes: number;
  width?: number | null;
  height?: number | null;
}

export interface PostLinkItem {
  id: string;
  orderIndex: number;
  label: string;
  url: string;
}

export interface CampusPost {
  id: string;
  courseId?: string | null;
  courseCode?: string | null;
  courseName?: string | null;
  isGlobal: boolean;
  category: string;
  showAuthorInfo: boolean;
  authorId?: string | null;
  authorName?: string | null;
  authorRoleLabel?: string | null;
  targetDepartment?: string | null;
  targetYear?: number | null;
  targetGroupLabel?: string | null;
  isPinned: boolean;
  sortOrder: number;
  isPublished: boolean;
  title: string;
  body: string;
  createdAt: string;
  updatedAt: string;
  targetCourses: PostTargetCourse[];
  mediaItems: PostMediaItem[];
  links: PostLinkItem[];
}

export interface CursorFeedPayload {
  items: CampusPost[];
  nextCursor?: string | null;
  hasMore: boolean;
  feedVersion: number;
}

interface CachedFeedEnvelope {
  etag?: string;
  data: CursorFeedPayload;
  cachedAt: number;
}

const FEED_CACHE_PREFIX = '@mindtag_posts_feed_v2:';
const BOOKMARK_IDS_KEY = '@mindtag_bookmark_ids_v1';
const SAVED_POSTS_CACHE_KEY = '@mindtag_saved_posts_v1';

export function resolvePostAssetUrl(rawUrl?: string | null): string {
  if (!rawUrl) return '';
  if (/^https?:\/\//i.test(rawUrl)) return rawUrl;
  const base = BASE_URL.replace(/\/+$/, '');
  const rel = rawUrl.startsWith('/') ? rawUrl : `/${rawUrl}`;
  return `${base}${rel}`;
}

export const announcementsApi = {
  async getCachedHeadFeed(category = 'All', courseId?: string): Promise<CachedFeedEnvelope | null> {
    try {
      const key = `${FEED_CACHE_PREFIX}${category}:${courseId || 'all'}`;
      const raw = await AsyncStorage.getItem(key);
      return raw ? (JSON.parse(raw) as CachedFeedEnvelope) : null;
    } catch {
      return null;
    }
  },

  async fetchFeed(params: {
    category?: string;
    courseId?: string;
    cursor?: string | null;
    limit?: number;
    etag?: string;
  }): Promise<{ notModified: boolean; etag?: string; data?: CursorFeedPayload }> {
    const category = params.category || 'All';
    const isHead = !params.cursor;
    const cacheKey = `${FEED_CACHE_PREFIX}${category}:${params.courseId || 'all'}`;

    const headers: Record<string, string> = {};
    if (isHead && params.etag) {
      headers['If-None-Match'] = params.etag;
    }

    const res = await apiClient.get('/announcements/feed', {
      params: {
        category: category !== 'All' ? category : undefined,
        courseId: params.courseId || undefined,
        cursor: params.cursor || undefined,
        limit: params.limit || 15,
      },
      headers,
      validateStatus: status => (status >= 200 && status < 300) || status === 304,
    });

    if (res.status === 304) {
      return { notModified: true, etag: params.etag };
    }

    const payload = res.data?.data as CursorFeedPayload;
    const responseEtag = (res.headers?.etag || res.headers?.ETag) as string | undefined;

    if (isHead && payload) {
      AsyncStorage.setItem(
        cacheKey,
        JSON.stringify({ etag: responseEtag, data: payload, cachedAt: Date.now() } satisfies CachedFeedEnvelope)
      ).catch(() => {});
    }

    return { notModified: false, etag: responseEtag, data: payload };
  },

  async getPostById(id: string): Promise<CampusPost> {
    const res = await apiClient.get(`/announcements/${id}`);
    return res.data?.data as CampusPost;
  },

  async getCachedBookmarkIds(): Promise<string[]> {
    try {
      const raw = await AsyncStorage.getItem(BOOKMARK_IDS_KEY);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed.ids) ? parsed.ids : [];
    } catch {
      return [];
    }
  },

  async fetchBookmarkIds(): Promise<string[]> {
    try {
      const cachedRaw = await AsyncStorage.getItem(BOOKMARK_IDS_KEY);
      const cached = cachedRaw ? (JSON.parse(cachedRaw) as { ids: string[]; etag?: string }) : null;

      const res = await apiClient.get('/announcements/bookmarks/ids', {
        headers: cached?.etag ? { 'If-None-Match': cached.etag } : undefined,
        validateStatus: s => (s >= 200 && s < 300) || s === 304,
      });

      if (res.status === 304 && cached) {
        return cached.ids;
      }

      const ids: string[] = Array.isArray(res.data?.data) ? res.data.data : [];
      const etag = (res.headers?.etag || res.headers?.ETag) as string | undefined;
      await AsyncStorage.setItem(BOOKMARK_IDS_KEY, JSON.stringify({ ids, etag }));
      return ids;
    } catch {
      return this.getCachedBookmarkIds();
    }
  },

  async saveBookmarkIdsLocal(ids: string[]) {
    try {
      await AsyncStorage.setItem(BOOKMARK_IDS_KEY, JSON.stringify({ ids }));
    } catch {}
  },

  async toggleBookmark(postId: string, currentlySaved: boolean): Promise<boolean> {
    const current = await this.getCachedBookmarkIds();
    const nextSaved = !currentlySaved;
    const nextIds = nextSaved
      ? Array.from(new Set([postId, ...current]))
      : current.filter(id => id !== postId);

    await this.saveBookmarkIdsLocal(nextIds);

    if (nextSaved) {
      await apiClient.post(`/announcements/${postId}/bookmark`);
    } else {
      await apiClient.delete(`/announcements/${postId}/bookmark`);
    }
    return nextSaved;
  },

  async getCachedSavedPosts(): Promise<CampusPost[]> {
    try {
      const raw = await AsyncStorage.getItem(SAVED_POSTS_CACHE_KEY);
      return raw ? (JSON.parse(raw) as CampusPost[]) : [];
    } catch {
      return [];
    }
  },

  async fetchSavedPosts(page = 1, limit = 30): Promise<CampusPost[]> {
    const res = await apiClient.get('/announcements/bookmarks', { params: { page, limit } });
    const items: CampusPost[] = res.data?.data?.items || [];
    if (page === 1) {
      AsyncStorage.setItem(SAVED_POSTS_CACHE_KEY, JSON.stringify(items)).catch(() => {});
    }
    return items;
  },
};
