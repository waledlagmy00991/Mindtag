import React, { useEffect, useRef, useState } from 'react';
import {
  View, Text, StyleSheet, TouchableOpacity, Image, FlatList, Dimensions,
  Modal, Animated, StatusBar
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Bookmark, Pin, Globe, X, ChevronRight, Clock, Maximize2 } from 'lucide-react-native';
import { CampusPost, resolvePostAssetUrl } from '../api/announcementsApi';
import { usePreferences } from '../context/PreferencesContext';
import { BrandedLinkButton } from './BrandedLinkButton';

const { width: SCREEN_WIDTH } = Dimensions.get('window');

interface PostCardProps {
  post: CampusPost;
  isBookmarked: boolean;
  onToggleBookmark: (post: CampusPost) => void;
  onOpenDetail?: (post: CampusPost) => void;
  index?: number;
}

export const PostCard: React.FC<PostCardProps> = ({
  post,
  isBookmarked,
  onToggleBookmark,
  onOpenDetail,
  index = 0,
}) => {
  const { colors, fonts, isRtl, t, language } = usePreferences();
  const [activeSlide, setActiveSlide] = useState(0);
  const [viewerIndex, setViewerIndex] = useState<number | null>(null);
  const [expanded, setExpanded] = useState(false);

  const fadeAnim = useRef(new Animated.Value(0)).current;
  const slideAnim = useRef(new Animated.Value(8)).current;
  const bookmarkScale = useRef(new Animated.Value(1)).current;

  useEffect(() => {
    Animated.parallel([
      Animated.timing(fadeAnim, {
        toValue: 1,
        duration: 240,
        delay: Math.min(index * 40, 180),
        useNativeDriver: true,
      }),
      Animated.spring(slideAnim, {
        toValue: 0,
        friction: 9,
        tension: 80,
        delay: Math.min(index * 40, 180),
        useNativeDriver: true,
      }),
    ]).start();
  }, []);

  const handleBookmarkPress = () => {
    Animated.sequence([
      Animated.spring(bookmarkScale, { toValue: 1.2, friction: 5, useNativeDriver: true }),
      Animated.spring(bookmarkScale, { toValue: 1, friction: 6, useNativeDriver: true }),
    ]).start();
    onToggleBookmark(post);
  };

  const categoryDot: Record<string, string> = {
    General: colors.textMuted,
    Exams: colors.danger,
    Schedules: '#0EA5E9',
    Academic: colors.success,
    Activities: '#8B5CF6',
    Urgent: colors.warning,
  };

  const dotColor = categoryDot[post.category] || colors.textMuted;
  const catLabel = (t.posts.categories as any)[post.category] || post.category;
  // 18px outer padding * 2 + 2px border + 14px inner media margin * 2 = 66px
  const cardMediaWidth = SCREEN_WIDTH - 66;

  const formattedTime = new Date(post.createdAt).toLocaleDateString(
    language === 'ar' ? 'ar-EG' : 'en-US',
    { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }
  );

  const showAuthorBlock = post.showAuthorInfo && !!post.authorName;

  return (
    <>
      <Animated.View
        style={[
          styles.card,
          {
            backgroundColor: colors.surface,
            borderColor: post.isPinned ? colors.textMuted : colors.border,
            opacity: fadeAnim,
            transform: [{ translateY: slideAnim }],
          },
        ]}
      >
        {/* Top Meta Row: Category + Audience Scope | Pin + Bookmark */}
        <View style={[styles.topMetaRow, { flexDirection: isRtl ? 'row-reverse' : 'row' }]}>
          <View style={[styles.metaLeftWrap, { flexDirection: isRtl ? 'row-reverse' : 'row' }]}>
            <View style={[styles.catBadge, { backgroundColor: colors.surfaceElevated, borderColor: colors.border }]}>
              <View style={[styles.catDot, { backgroundColor: dotColor }]} />
              <Text style={{ color: colors.textDefault, fontFamily: fonts.semiBold, fontSize: 11 }}>
                {catLabel}
              </Text>
            </View>

            {post.isGlobal ? (
              <View style={[styles.scopeTag, { backgroundColor: colors.surfaceElevated }]}>
                <Globe size={11} color={colors.textMuted} />
                <Text style={{ color: colors.textMuted, fontFamily: fonts.medium, fontSize: 11 }}>
                  {t.posts.universityWide}
                </Text>
              </View>
            ) : (
              post.targetCourses.slice(0, 2).map(tc => (
                <View key={tc.courseId} style={[styles.scopeTag, { backgroundColor: colors.surfaceElevated }]}>
                  <Text style={{ color: colors.textDefault, fontFamily: fonts.bold, fontSize: 11 }}>
                    {tc.code}
                  </Text>
                </View>
              ))
            )}

            {post.targetGroupLabel && (
              <Text style={{ color: colors.textMuted, fontFamily: fonts.medium, fontSize: 11 }}>
                · {post.targetGroupLabel}
              </Text>
            )}
          </View>

          <View style={[styles.metaRightActions, { flexDirection: isRtl ? 'row-reverse' : 'row' }]}>
            {post.isPinned && (
              <View style={[styles.pinBadge, { backgroundColor: `${colors.warning}16` }]}>
                <Pin size={11} color={colors.warning} />
                <Text style={{ color: colors.warning, fontFamily: fonts.bold, fontSize: 10.5 }}>
                  {isRtl ? 'مثبت' : 'Pinned'}
                </Text>
              </View>
            )}
            <Animated.View style={{ transform: [{ scale: bookmarkScale }] }}>
              <TouchableOpacity
                onPress={handleBookmarkPress}
                hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
                style={[
                  styles.bookmarkBtn,
                  {
                    backgroundColor: isBookmarked ? colors.primary : colors.surfaceElevated,
                    borderColor: isBookmarked ? colors.primary : colors.border,
                  },
                ]}
              >
                <Bookmark
                  size={15}
                  color={isBookmarked ? colors.buttonText : colors.textMuted}
                  fill={isBookmarked ? colors.buttonText : 'transparent'}
                />
              </TouchableOpacity>
            </Animated.View>
          </View>
        </View>

        {/* Author & Timestamp Row */}
        {showAuthorBlock ? (
          <View style={[styles.authorRow, { flexDirection: isRtl ? 'row-reverse' : 'row' }]}>
            <View style={[styles.authorAvatar, { backgroundColor: colors.surfaceElevated, borderColor: colors.border }]}>
              <Text style={{ color: colors.textDefault, fontFamily: fonts.bold, fontSize: 13 }}>
                {post.authorName?.charAt(0).toUpperCase()}
              </Text>
            </View>
            <View style={{ flex: 1 }}>
              <View style={{ flexDirection: isRtl ? 'row-reverse' : 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                <Text style={{ color: colors.textDefault, fontFamily: fonts.bold, fontSize: 13 }}>
                  {post.authorName}
                </Text>
                {post.authorRoleLabel && (
                  <Text style={{ color: colors.textMuted, fontFamily: fonts.medium, fontSize: 11 }}>
                    · {post.authorRoleLabel}
                  </Text>
                )}
              </View>
              <Text style={{ color: colors.textPlaceholder, fontFamily: fonts.regular, fontSize: 11, textAlign: isRtl ? 'right' : 'left' }}>
                {formattedTime}
              </Text>
            </View>
          </View>
        ) : (
          <View style={[styles.inlineTimeRow, { flexDirection: isRtl ? 'row-reverse' : 'row' }]}>
            <Clock size={11.5} color={colors.textPlaceholder} />
            <Text style={{ color: colors.textPlaceholder, fontFamily: fonts.regular, fontSize: 11 }}>
              {formattedTime}
            </Text>
          </View>
        )}

        {/* Title & Body */}
        <TouchableOpacity
          activeOpacity={onOpenDetail ? 0.85 : 1}
          onPress={() => onOpenDetail?.(post)}
          style={styles.textSection}
        >
          <Text style={[styles.title, { color: colors.textDefault, fontFamily: fonts.extraBold, textAlign: isRtl ? 'right' : 'left' }]}>
            {post.title}
          </Text>
          <Text
            numberOfLines={expanded ? undefined : 3}
            style={[styles.body, { color: colors.textMuted, fontFamily: fonts.regular, textAlign: isRtl ? 'right' : 'left' }]}
          >
            {post.body}
          </Text>
          {post.body.length > 130 && (
            <TouchableOpacity onPress={() => setExpanded(prev => !prev)} style={{ marginTop: 2 }}>
              <Text style={{ color: colors.textDefault, fontFamily: fonts.semiBold, fontSize: 12, textAlign: isRtl ? 'right' : 'left' }}>
                {expanded ? t.posts.showLess : t.posts.readMore}
              </Text>
            </TouchableOpacity>
          )}
        </TouchableOpacity>

        {/* Inset Framed Media Carousel */}
        {post.mediaItems && post.mediaItems.length > 0 && (
          <View style={[styles.carouselOuter, { borderColor: colors.border, backgroundColor: colors.surfaceElevated }]}>
            <FlatList
              data={post.mediaItems}
              keyExtractor={item => item.id}
              horizontal
              pagingEnabled
              showsHorizontalScrollIndicator={false}
              onMomentumScrollEnd={ev => {
                const idx = Math.round(ev.nativeEvent.contentOffset.x / cardMediaWidth);
                setActiveSlide(idx);
              }}
              renderItem={({ item, index: slideIdx }) => (
                <TouchableOpacity
                  activeOpacity={0.92}
                  onPress={() => setViewerIndex(slideIdx)}
                  style={{ width: cardMediaWidth }}
                >
                  <Image
                    source={{ uri: resolvePostAssetUrl(item.url) }}
                    style={[styles.carouselImage, { width: cardMediaWidth, backgroundColor: colors.surfaceElevated }]}
                    resizeMode="cover"
                  />
                </TouchableOpacity>
              )}
            />

            <TouchableOpacity
              onPress={() => setViewerIndex(activeSlide)}
              style={styles.zoomBadge}
            >
              <Maximize2 size={12} color="#FFFFFF" />
            </TouchableOpacity>

            {post.mediaItems.length > 1 && (
              <>
                <View style={styles.slideCounter}>
                  <Text style={styles.slideCounterText}>
                    {activeSlide + 1} / {post.mediaItems.length}
                  </Text>
                </View>
                <View style={styles.dotsBar}>
                  {post.mediaItems.map((m, i) => (
                    <View
                      key={m.id}
                      style={[
                        styles.dotIndicator,
                        {
                          width: i === activeSlide ? 14 : 6,
                          backgroundColor: i === activeSlide ? '#FFFFFF' : 'rgba(255,255,255,0.45)',
                        },
                      ]}
                    />
                  ))}
                </View>
              </>
            )}
          </View>
        )}

        {/* Actionable Links */}
        {post.links && post.links.length > 0 && (
          <View style={styles.linksSection}>
            {post.links.map(lnk => (
              <BrandedLinkButton key={lnk.id} url={lnk.url} label={lnk.label} />
            ))}
          </View>
        )}

        {/* Editorial Footer Row */}
        {onOpenDetail && (
          <TouchableOpacity
            activeOpacity={0.75}
            onPress={() => onOpenDetail(post)}
            style={[
              styles.cardFooter,
              {
                borderTopColor: colors.border,
                flexDirection: isRtl ? 'row-reverse' : 'row',
              },
            ]}
          >
            <Text style={{ color: colors.textMuted, fontFamily: fonts.semiBold, fontSize: 12 }}>
              {isRtl ? 'عرض التفاصيل الكاملة' : 'Read full announcement'}
            </Text>
            <ChevronRight
              size={15}
              color={colors.textMuted}
              style={isRtl ? { transform: [{ rotate: '180deg' }] } : undefined}
            />
          </TouchableOpacity>
        )}
      </Animated.View>

      {/* Fullscreen Image Lightbox */}
      {viewerIndex !== null && (
        <Modal visible transparent animationType="fade" onRequestClose={() => setViewerIndex(null)}>
          <SafeAreaView style={styles.lightboxBackdrop}>
            <StatusBar barStyle="light-content" />
            <TouchableOpacity style={styles.lightboxClose} onPress={() => setViewerIndex(null)}>
              <X color="#FFF" size={22} />
            </TouchableOpacity>
            <FlatList
              data={post.mediaItems}
              horizontal
              pagingEnabled
              initialScrollIndex={viewerIndex}
              getItemLayout={(_, i) => ({ length: SCREEN_WIDTH, offset: SCREEN_WIDTH * i, index: i })}
              keyExtractor={item => item.id}
              renderItem={({ item }) => (
                <View style={{ width: SCREEN_WIDTH, flex: 1, justifyContent: 'center', alignItems: 'center' }}>
                  <Image
                    source={{ uri: resolvePostAssetUrl(item.url) }}
                    style={{ width: SCREEN_WIDTH, height: '82%' }}
                    resizeMode="contain"
                  />
                </View>
              )}
            />
          </SafeAreaView>
        </Modal>
      )}
    </>
  );
};

const styles = StyleSheet.create({
  card: {
    borderRadius: 16,
    borderWidth: 1,
    paddingTop: 14,
    overflow: 'hidden',
    gap: 10,
  },
  topMetaRow: {
    paddingHorizontal: 15,
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 8,
  },
  metaLeftWrap: {
    flex: 1,
    flexWrap: 'wrap',
    gap: 6,
    alignItems: 'center',
  },
  catBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 7,
    borderWidth: StyleSheet.hairlineWidth,
  },
  catDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  scopeTag: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 7,
  },
  metaRightActions: {
    alignItems: 'center',
    gap: 6,
  },
  pinBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 7,
  },
  bookmarkBtn: {
    width: 32,
    height: 32,
    borderRadius: 9,
    borderWidth: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  authorRow: {
    paddingHorizontal: 15,
    alignItems: 'center',
    gap: 10,
  },
  authorAvatar: {
    width: 34,
    height: 34,
    borderRadius: 9,
    borderWidth: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  inlineTimeRow: {
    paddingHorizontal: 15,
    alignItems: 'center',
    gap: 5,
  },
  textSection: {
    paddingHorizontal: 15,
    gap: 5,
  },
  title: {
    fontSize: 16,
    lineHeight: 22.5,
    letterSpacing: -0.2,
  },
  body: {
    fontSize: 13.5,
    lineHeight: 20,
  },
  carouselOuter: {
    marginHorizontal: 14,
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
    overflow: 'hidden',
    position: 'relative',
  },
  carouselImage: {
    height: 196,
  },
  zoomBadge: {
    position: 'absolute',
    bottom: 10,
    right: 10,
    width: 28,
    height: 28,
    borderRadius: 8,
    backgroundColor: 'rgba(9, 9, 11, 0.65)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  slideCounter: {
    position: 'absolute',
    top: 10,
    right: 10,
    backgroundColor: 'rgba(9, 9, 11, 0.72)',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 7,
  },
  slideCounterText: {
    color: '#FFFFFF',
    fontSize: 11,
    fontWeight: '700',
  },
  dotsBar: {
    position: 'absolute',
    bottom: 12,
    left: 0,
    right: 0,
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    gap: 5,
  },
  dotIndicator: {
    height: 5,
    borderRadius: 3,
  },
  linksSection: {
    paddingHorizontal: 15,
    gap: 6,
  },
  cardFooter: {
    marginTop: 2,
    paddingHorizontal: 15,
    paddingVertical: 10,
    borderTopWidth: StyleSheet.hairlineWidth,
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  lightboxBackdrop: {
    flex: 1,
    backgroundColor: '#09090B',
    justifyContent: 'center',
  },
  lightboxClose: {
    position: 'absolute',
    top: 48,
    right: 20,
    zIndex: 20,
    width: 40,
    height: 40,
    borderRadius: 12,
    backgroundColor: 'rgba(255,255,255,0.14)',
    justifyContent: 'center',
    alignItems: 'center',
  },
});
