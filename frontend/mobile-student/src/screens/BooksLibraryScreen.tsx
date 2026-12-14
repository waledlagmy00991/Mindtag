import React, { useCallback, useMemo, useState } from 'react';
import {
  View, Text, StyleSheet, ScrollView, TouchableOpacity, TextInput,
  ActivityIndicator, RefreshControl, Alert,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import {
  ArrowLeft, BookMarked, Search, Download, CheckCircle2, Volume2, Trash2,
} from 'lucide-react-native';
import { RootStackParamList } from '../../App';
import { workspaceApi } from '../api/workspaceApi';
import { usePreferences } from '../context/PreferencesContext';
import { isPdfMaterial, ReaderMaterial } from '../reader/types';
import { deleteDownload, downloadedIds, ensureDownloaded } from '../reader/materialDownload';

interface BookEntry {
  material: ReaderMaterial;
  courseId: string;
  courseName: string;
  folderId: string;
  category: string;
}

/**
 * Self-study books library.
 * Books are doctor/admin-uploaded PDFs inside course folders of type
 * "Book" (existing backend materials system — no fake course needed,
 * folder name acts as the category/shelf). This screen aggregates them
 * across all the student's courses with search + category filters.
 * A book must be downloaded once, then it reads/listens fully offline.
 */
export default function BooksLibraryScreen() {
  const insets = useSafeAreaInsets();
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const { colors, fonts, isRtl } = usePreferences();
  const [books, setBooks] = useState<BookEntry[]>([]);
  const [downloaded, setDownloaded] = useState<Set<string>>(new Set());
  const [downloadingId, setDownloadingId] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState<string>('ALL');
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    try {
      const coursesRes = await workspaceApi.getMyCourses().catch(() => ({ data: [] }));
      const courses = coursesRes.data || [];
      const entries: BookEntry[] = [];
      await Promise.all(
        courses.map(async (course: any) => {
          const res = await workspaceApi.getCourseWorkspace(course.id).catch(() => null);
          for (const item of res?.data?.folders || []) {
            if (item.folder?.folderType !== 'Book') continue;
            for (const material of item.folder.materials || []) {
              if (!isPdfMaterial(material)) continue;
              entries.push({
                material,
                courseId: course.id,
                courseName: res.data.courseName || course.name,
                folderId: item.folder.id,
                category: item.folder.name,
              });
            }
          }
        })
      );
      entries.sort((a, b) => a.material.title.localeCompare(b.material.title));
      setBooks(entries);
      setDownloaded(await downloadedIds());
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load])
  );

  const categories = useMemo(
    () => ['ALL', ...Array.from(new Set(books.map((b) => b.category)))],
    [books]
  );

  const visible = books.filter((b) => {
    if (category !== 'ALL' && b.category !== category) return false;
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return (
      b.material.title.toLowerCase().includes(q) ||
      b.category.toLowerCase().includes(q) ||
      b.courseName.toLowerCase().includes(q)
    );
  });

  const openBook = (entry: BookEntry, autoPlay = false) => {
    navigation.navigate('PdfReader', {
      material: entry.material,
      courseId: entry.courseId,
      courseName: entry.courseName,
      folderId: entry.folderId,
      folderName: entry.category,
      autoPlay,
    });
  };

  const download = async (entry: BookEntry) => {
    setDownloadingId(entry.material.id);
    try {
      await ensureDownloaded(entry.material, {
        refreshUrl: async () => {
          const res = await workspaceApi.getCourseWorkspace(entry.courseId);
          for (const item of res.data?.folders || []) {
            const found = (item.folder?.materials || []).find((m: any) => m.id === entry.material.id);
            if (found?.fileUrl) return found.fileUrl;
          }
          return null;
        },
      });
      setDownloaded(await downloadedIds());
    } catch {
      Alert.alert(
        isRtl ? 'التحميل فشل' : 'Download failed',
        isRtl ? 'تأكد من الاتصال وحاول تاني.' : 'Check connection and retry.'
      );
    } finally {
      setDownloadingId(null);
    }
  };

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      <View style={[styles.header, { paddingTop: Math.max(insets.top, 14), backgroundColor: colors.surface, borderBottomColor: colors.border, flexDirection: isRtl ? 'row-reverse' : 'row' }]}>
        <TouchableOpacity onPress={() => navigation.goBack()} style={[styles.iconBtn, { backgroundColor: colors.inputBg }]}>
          <ArrowLeft size={20} color={colors.textDefault} style={isRtl ? { transform: [{ rotate: '180deg' }] } : undefined} />
        </TouchableOpacity>
        <View style={{ flex: 1 }}>
          <Text style={{ color: colors.textDefault, fontFamily: fonts.extraBold, fontSize: 18, textAlign: isRtl ? 'right' : 'left' }}>
            {isRtl ? 'مكتبة الكتب' : 'Books Library'}
          </Text>
          <Text style={{ color: colors.textMuted, fontFamily: fonts.regular, fontSize: 11, textAlign: isRtl ? 'right' : 'left' }}>
            {isRtl ? 'نزّل الكتاب مرة، واقرأه واسمعه أوفلاين' : 'Download once, read & listen offline'}
          </Text>
        </View>
        <BookMarked size={24} color={colors.success} />
      </View>

      <View style={{ paddingHorizontal: 16, paddingTop: 14, gap: 10 }}>
        <View style={[styles.searchBox, { backgroundColor: colors.surface, borderColor: colors.border, flexDirection: isRtl ? 'row-reverse' : 'row' }]}>
          <Search size={17} color={colors.textMuted} />
          <TextInput
            value={search}
            onChangeText={setSearch}
            placeholder={isRtl ? 'دوّر على كتاب…' : 'Search books…'}
            placeholderTextColor={colors.textPlaceholder}
            style={{ flex: 1, color: colors.textDefault, fontFamily: fonts.medium, fontSize: 14, textAlign: isRtl ? 'right' : 'left' }}
          />
        </View>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
          {categories.map((cat) => {
            const active = category === cat;
            return (
              <TouchableOpacity
                key={cat}
                onPress={() => setCategory(cat)}
                style={[styles.chip, { backgroundColor: active ? colors.success : colors.surface, borderColor: active ? colors.success : colors.border }]}
              >
                <Text style={{ color: active ? '#fff' : colors.textMuted, fontFamily: fonts.bold, fontSize: 12 }}>
                  {cat === 'ALL' ? (isRtl ? 'كل الكتب' : 'All books') : cat}
                </Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>
      </View>

      {loading && !refreshing ? (
        <View style={styles.center}>
          <ActivityIndicator size="large" color={colors.success} />
        </View>
      ) : (
        <ScrollView
          contentContainerStyle={styles.scroll}
          showsVerticalScrollIndicator={false}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => { setRefreshing(true); load(); }} tintColor={colors.success} />}
        >
          {visible.length === 0 ? (
            <View style={[styles.emptyCard, { backgroundColor: colors.surface, borderColor: colors.border }]}>
              <BookMarked size={40} color={colors.textMuted} />
              <Text style={{ color: colors.textMuted, fontFamily: fonts.medium, textAlign: 'center', fontSize: 14, lineHeight: 21 }}>
                {isRtl
                  ? 'لسة مفيش كتب هنا. الكتب بتظهر لما الدكتور يرفعها في قسم الكتب في المادة.'
                  : 'No books yet. Books appear when your doctor uploads them to the Books section of a course.'}
              </Text>
            </View>
          ) : (
            visible.map((entry) => {
              const isDown = downloaded.has(entry.material.id);
              const sizeMb = entry.material.fileSizeBytes
                ? `${(entry.material.fileSizeBytes / (1024 * 1024)).toFixed(1)} MB`
                : '';
              return (
                <View key={entry.material.id} style={[styles.bookCard, { backgroundColor: colors.surface, borderColor: colors.border }]}>
                  <TouchableOpacity
                    activeOpacity={0.85}
                    onPress={() => (isDown ? openBook(entry) : download(entry))}
                    style={[styles.bookRow, { flexDirection: isRtl ? 'row-reverse' : 'row' }]}
                  >
                    <View style={[styles.cover, { backgroundColor: colors.transparentCyan }]}>
                      <BookMarked size={26} color={colors.success} />
                    </View>
                    <View style={{ flex: 1, gap: 2 }}>
                      <Text numberOfLines={2} style={{ color: colors.textDefault, fontFamily: fonts.bold, fontSize: 15, textAlign: isRtl ? 'right' : 'left' }}>
                        {entry.material.title}
                      </Text>
                      <Text numberOfLines={1} style={{ color: colors.textMuted, fontFamily: fonts.regular, fontSize: 11, textAlign: isRtl ? 'right' : 'left' }}>
                        {entry.category} • {entry.courseName}{sizeMb ? ` • ${sizeMb}` : ''}
                      </Text>
                      <Text style={{ color: isDown ? colors.success : colors.warning, fontFamily: fonts.semiBold, fontSize: 11, textAlign: isRtl ? 'right' : 'left' }}>
                        {isDown
                          ? isRtl ? 'متحمّل — جاهز أوفلاين' : 'Downloaded — offline ready'
                          : isRtl ? 'لسة ما اتحمّلش' : 'Not downloaded'}
                      </Text>
                    </View>
                  </TouchableOpacity>
                  <View style={[styles.actionsRow, { borderTopColor: colors.border, flexDirection: isRtl ? 'row-reverse' : 'row' }]}>
                    {isDown ? (
                      <>
                        <TouchableOpacity onPress={() => openBook(entry)} style={[styles.actionBtn, { backgroundColor: colors.inputBg }]}>
                          <BookMarked size={15} color={colors.textDefault} />
                          <Text style={{ color: colors.textDefault, fontFamily: fonts.bold, fontSize: 12 }}>{isRtl ? 'اقرأ' : 'Read'}</Text>
                        </TouchableOpacity>
                        <TouchableOpacity onPress={() => openBook(entry, true)} style={[styles.actionBtn, { backgroundColor: colors.success }]}>
                          <Volume2 size={15} color="#fff" />
                          <Text style={{ color: '#fff', fontFamily: fonts.bold, fontSize: 12 }}>{isRtl ? 'اسمع' : 'Listen'}</Text>
                        </TouchableOpacity>
                        <TouchableOpacity
                          onPress={async () => {
                            await deleteDownload(entry.material.id);
                            setDownloaded(await downloadedIds());
                          }}
                          style={[styles.actionBtn, { backgroundColor: colors.inputBg }]}
                        >
                          <Trash2 size={15} color={colors.danger} />
                        </TouchableOpacity>
                      </>
                    ) : (
                      <TouchableOpacity
                        onPress={() => download(entry)}
                        disabled={downloadingId === entry.material.id}
                        style={[styles.actionBtn, { backgroundColor: colors.success, flex: 1, justifyContent: 'center' }]}
                      >
                        {downloadingId === entry.material.id ? (
                          <ActivityIndicator size="small" color="#fff" />
                        ) : (
                          <Download size={15} color="#fff" />
                        )}
                        <Text style={{ color: '#fff', fontFamily: fonts.bold, fontSize: 12 }}>
                          {isRtl ? 'نزّل الكتاب' : 'Download book'}
                        </Text>
                      </TouchableOpacity>
                    )}
                    {isDown && <CheckCircle2 size={16} color={colors.success} />}
                  </View>
                </View>
              );
            })
          )}
        </ScrollView>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  center: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  header: { paddingHorizontal: 16, paddingBottom: 12, borderBottomWidth: 1, alignItems: 'center', gap: 12 },
  iconBtn: { width: 40, height: 40, borderRadius: 14, justifyContent: 'center', alignItems: 'center' },
  searchBox: {
    borderWidth: 1, borderRadius: 16, paddingHorizontal: 14, paddingVertical: 11,
    alignItems: 'center', gap: 9,
  },
  chip: { paddingHorizontal: 14, paddingVertical: 8, borderRadius: 14, borderWidth: 1 },
  scroll: { padding: 16, paddingBottom: 80, gap: 12 },
  emptyCard: {
    borderRadius: 20, borderWidth: 1, padding: 34, alignItems: 'center', gap: 12,
  },
  bookCard: { borderRadius: 20, borderWidth: 1, padding: 14, gap: 12 },
  bookRow: { alignItems: 'center', gap: 12 },
  cover: { width: 54, height: 68, borderRadius: 12, justifyContent: 'center', alignItems: 'center' },
  actionsRow: { borderTopWidth: 1, paddingTop: 10, alignItems: 'center', gap: 8 },
  actionBtn: {
    flexDirection: 'row', alignItems: 'center', gap: 6,
    paddingHorizontal: 13, paddingVertical: 9, borderRadius: 13,
  },
});
