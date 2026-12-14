import React, { useCallback, useState } from 'react';
import {
  View, Text, StyleSheet, ScrollView, TouchableOpacity, ActivityIndicator, RefreshControl,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useFocusEffect, useNavigation, useRoute, RouteProp } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import {
  ArrowLeft, FolderOpen, FlaskConical, BookOpen,
  NotebookPen, Mic, Image as ImageIcon, Video, ChevronRight, FileText, Volume2, BookMarked, LibraryBig,
} from 'lucide-react-native';
import { RootStackParamList } from '../../App';
import { workspaceApi } from '../api/workspaceApi';
import { usePreferences } from '../context/PreferencesContext';
import { isPdfMaterial } from '../reader/types';

type CourseFolderRouteProp = RouteProp<RootStackParamList, 'CourseFolder'>;

export default function CourseFolderScreen() {
  const insets = useSafeAreaInsets();
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const route = useRoute<CourseFolderRouteProp>();
  const { courseId, courseCode, courseName } = route.params;
  const { colors, fonts, t, isRtl } = usePreferences();

  const [workspace, setWorkspace] = useState<any>(null);
  const [activeType, setActiveType] = useState<string>('ALL');
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const loadWorkspace = async () => {
    try {
      const res = await workspaceApi.getCourseWorkspace(courseId);
      setWorkspace(res.data);
    } catch (err) {
      console.error('Workspace load error:', err);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useFocusEffect(
    useCallback(() => {
      loadWorkspace();
    }, [courseId])
  );

  const filterTypes = [
    { key: 'ALL', label: t.courseFolder.all },
    { key: 'Lecture', label: t.courseFolder.lecture },
    { key: 'Lab', label: t.courseFolder.lab },
    { key: 'Resource', label: t.courseFolder.resource },
    { key: 'Book', label: t.courseFolder.books },
  ];

  const folders = (workspace?.folders || []).filter((item: any) =>
    activeType === 'ALL' ? true : activeType === 'Resource'
      ? item.folder.folderType === 'Resource' || item.folder.folderType === 'Custom'
      : item.folder.folderType === activeType
  );

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      <View style={[styles.header, { paddingTop: Math.max(insets.top, 14), backgroundColor: colors.surface, borderBottomColor: colors.border, flexDirection: isRtl ? 'row-reverse' : 'row' }]}>
        <TouchableOpacity onPress={() => navigation.goBack()} style={[styles.backBtn, { backgroundColor: colors.inputBg }]}>
          <ArrowLeft size={20} color={colors.textDefault} style={isRtl ? { transform: [{ rotate: '180deg' }] } : undefined} />
        </TouchableOpacity>
        <View style={{ flex: 1 }}>
          <Text style={{ color: colors.primary, fontFamily: fonts.bold, fontSize: 12, textAlign: isRtl ? 'right' : 'left' }}>
            {workspace?.courseCode || courseCode}
          </Text>
          <Text numberOfLines={1} style={{ color: colors.textDefault, fontFamily: fonts.extraBold, fontSize: 18, textAlign: isRtl ? 'right' : 'left' }}>
            {workspace?.courseName || courseName}
          </Text>
        </View>
      </View>

      {loading && !refreshing ? (
        <View style={styles.center}>
          <ActivityIndicator size="large" color={colors.primary} />
        </View>
      ) : (
        <ScrollView
          contentContainerStyle={styles.scroll}
          showsVerticalScrollIndicator={false}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => { setRefreshing(true); loadWorkspace(); }} tintColor={colors.primary} />}
        >
          {/* Filter Chips */}
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingVertical: 4 }}>
            {filterTypes.map(ft => {
              const active = activeType === ft.key;
              return (
                <TouchableOpacity
                  key={ft.key}
                  onPress={() => setActiveType(ft.key)}
                  style={[
                    styles.chip,
                    {
                      backgroundColor: active ? colors.primary : colors.surface,
                      borderColor: active ? colors.primary : colors.border,
                    },
                  ]}
                >
                  <Text style={{ color: active ? colors.buttonText : colors.textMuted, fontFamily: fonts.bold, fontSize: 12 }}>
                    {ft.label}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </ScrollView>

          <TouchableOpacity
            activeOpacity={0.85}
            onPress={() => navigation.navigate('BooksLibrary')}
            style={[styles.libraryBanner, { backgroundColor: colors.surface, borderColor: colors.border, flexDirection: isRtl ? 'row-reverse' : 'row' }]}
          >
            <View style={[styles.folderIcon, { backgroundColor: colors.transparentCyan }]}>
              <LibraryBig size={22} color={colors.success} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={{ color: colors.textDefault, fontFamily: fonts.bold, fontSize: 15, textAlign: isRtl ? 'right' : 'left' }}>
                {isRtl ? 'مكتبة الكتب' : 'Books Library'}
              </Text>
              <Text style={{ color: colors.textMuted, fontFamily: fonts.regular, fontSize: 11, textAlign: isRtl ? 'right' : 'left' }}>
                {isRtl ? 'كل كتب موادك في مكان واحد — بحث وتصنيفات وقراءة واستماع أوفلاين' : 'All your course books in one place — search, categories, offline reading & listening'}
              </Text>
            </View>
            <ChevronRight size={20} color={colors.textMuted} style={isRtl ? { transform: [{ rotate: '180deg' }] } : undefined} />
          </TouchableOpacity>

          {/* Folders List */}
          {folders.length === 0 ? (
            <View style={[styles.emptyCard, { backgroundColor: colors.surface, borderColor: colors.border }]}>
              <FolderOpen size={40} color={colors.textMuted} />
              <Text style={{ color: colors.textMuted, fontFamily: fonts.medium, textAlign: 'center', fontSize: 14 }}>
                {t.courseFolder.empty}
              </Text>
            </View>
          ) : (
            folders.map((item: any) => {
              const { folder } = item;
              const note = item.note;
              const isLab = folder.folderType === 'Lab' || folder.folderType === 'Section';
              const isBook = folder.folderType === 'Book';
              const imagesCount = note?.attachments?.filter((a: any) => a.type === 'Image').length || 0;
              const audioCount = note?.attachments?.filter((a: any) => a.type === 'Audio').length || 0;
              const videosCount = note?.videoLinks?.length || 0;
              const hasText = Boolean(note?.content?.trim());

              return (
                <View
                  key={folder.id}
                  style={[styles.folderCard, { backgroundColor: colors.surface, borderColor: colors.border }]}
                >
                  <TouchableOpacity activeOpacity={0.85} onPress={() => navigation.navigate('LectureWorkspace', { courseId, courseName: workspace?.courseName || courseName, folderItem: item })}>
                  <View style={[styles.folderRow, { flexDirection: isRtl ? 'row-reverse' : 'row' }]}>
                    <View style={[styles.folderIcon, { backgroundColor: isLab ? colors.transparentPurple : colors.transparentCyan }]}>
                      {isBook ? <BookMarked size={22} color={colors.success} /> : isLab ? <FlaskConical size={22} color={colors.secondary} /> : <BookOpen size={22} color={colors.primary} />}
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={{ color: isBook ? colors.success : isLab ? colors.secondary : colors.primary, fontFamily: fonts.bold, fontSize: 11 }}>{isBook ? (isRtl ? 'كتب' : 'BOOKS') : folder.folderType === 'Resource' || folder.folderType === 'Custom' ? (isRtl ? 'ملفات تانية' : 'OTHER FILES') : folder.folderType.toUpperCase()}</Text>
                      <Text style={{ color: colors.textDefault, fontFamily: fonts.bold, fontSize: 16, marginTop: 2, textAlign: isRtl ? 'right' : 'left' }}>{folder.name}</Text>
                      {folder.description ? <Text numberOfLines={2} style={{ color: colors.textMuted, fontFamily: fonts.regular, fontSize: 12, marginTop: 2, textAlign: isRtl ? 'right' : 'left' }}>{folder.description}</Text> : null}
                    </View>
                    <ChevronRight size={20} color={colors.textMuted} style={isRtl ? { transform: [{ rotate: '180deg' }] } : undefined} />
                  </View>
                  </TouchableOpacity>
                  {folder.materials?.length > 0 && <View style={[styles.resourceList, { borderTopColor: colors.border }]}>
                    <Text style={{ color: colors.textMuted, fontFamily: fonts.bold, fontSize: 11, textAlign: isRtl ? 'right' : 'left' }}>{isRtl ? 'ملفات الدكتور' : 'INSTRUCTOR FILES'}</Text>
                    {folder.materials.map((material: any) => <TouchableOpacity key={material.id} onPress={() => isPdfMaterial(material) ? navigation.navigate('PdfReader', { material, courseId, courseName: workspace?.courseName || courseName, folderId: folder.id, folderName: folder.name }) : navigation.navigate('LectureWorkspace', { courseId, courseName: workspace?.courseName || courseName, folderItem: { ...item, openMaterialId: material.id } })} style={[styles.resourceRow, { backgroundColor: colors.inputBg, flexDirection: isRtl ? 'row-reverse' : 'row' }]}>
                      <FileText size={17} color={colors.primary} />
                      <View style={{ flex: 1 }}><Text numberOfLines={1} style={{ color: colors.textDefault, fontFamily: fonts.semiBold }}>{material.title}</Text><Text numberOfLines={1} style={{ color: colors.textMuted, fontFamily: fonts.regular, fontSize: 10 }}>{material.fileName || material.contentType || (isRtl ? 'ملف مادة' : 'Course file')}</Text></View>
                      <Volume2 size={15} color={colors.secondary} />
                    </TouchableOpacity>)}
                  </View>}
                  {/* Student's personal workspace badges */}
                  <View style={[styles.metaRow, { borderTopColor: colors.border, flexDirection: isRtl ? 'row-reverse' : 'row' }]}>
                    {hasText && (
                      <View style={[styles.miniBadge, { backgroundColor: colors.inputBg }]}>
                        <NotebookPen size={12} color={colors.success} />
                        <Text style={{ color: colors.textDefault, fontSize: 11, fontFamily: fonts.semiBold }}>{t.courseFolder.hasNotes}</Text>
                      </View>
                    )}
                    {imagesCount > 0 && (
                      <View style={[styles.miniBadge, { backgroundColor: colors.inputBg }]}>
                        <ImageIcon size={12} color={colors.secondary} />
                        <Text style={{ color: colors.textDefault, fontSize: 11, fontFamily: fonts.semiBold }}>{imagesCount}</Text>
                      </View>
                    )}
                    {audioCount > 0 && (
                      <View style={[styles.miniBadge, { backgroundColor: colors.inputBg }]}>
                        <Mic size={12} color={colors.warning} />
                        <Text style={{ color: colors.textDefault, fontSize: 11, fontFamily: fonts.semiBold }}>{audioCount}</Text>
                      </View>
                    )}
                    {videosCount > 0 && (
                      <View style={[styles.miniBadge, { backgroundColor: colors.inputBg }]}>
                        <Video size={12} color={colors.danger} />
                        <Text style={{ color: colors.textDefault, fontSize: 11, fontFamily: fonts.semiBold }}>{videosCount}</Text>
                      </View>
                    )}
                    {!note && (
                      <Text style={{ color: colors.textMuted, fontSize: 11, fontFamily: fonts.regular }}>
                        {t.courseFolder.noScheduleSet}
                      </Text>
                    )}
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
  header: {
    paddingHorizontal: 18,
    paddingBottom: 14,
    borderBottomWidth: 1,
    alignItems: 'center',
    gap: 12,
  },
  backBtn: {
    width: 40,
    height: 40,
    borderRadius: 14,
    justifyContent: 'center',
    alignItems: 'center',
  },
  center: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  scroll: { padding: 18, paddingBottom: 80, gap: 14 },
  scheduleCard: {
    borderRadius: 18,
    borderWidth: 1,
    padding: 14,
  },
  schedPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 10,
  },
  chip: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 14,
    borderWidth: 1,
  },
  folderCard: {
    borderRadius: 20,
    borderWidth: 1,
    padding: 16,
    gap: 12,
  },
  resourceList: { borderTopWidth: 1, paddingTop: 10, gap: 8 },
  libraryBanner: {
    borderRadius: 20, borderWidth: 1, padding: 14, alignItems: 'center', gap: 12,
  },
  resourceRow: { padding: 10, borderRadius: 12, alignItems: 'center', gap: 9 },
  folderRow: { alignItems: 'center', gap: 12 },
  folderIcon: {
    width: 46,
    height: 46,
    borderRadius: 14,
    justifyContent: 'center',
    alignItems: 'center',
  },
  metaRow: {
    borderTopWidth: 1,
    paddingTop: 10,
    flexWrap: 'wrap',
    gap: 6,
    alignItems: 'center',
  },
  miniBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 8,
  },
  emptyCard: {
    borderRadius: 20,
    borderWidth: 1,
    padding: 36,
    alignItems: 'center',
    gap: 10,
  },
});
