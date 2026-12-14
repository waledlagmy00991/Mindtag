import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  View, Text, StyleSheet, TouchableOpacity, ActivityIndicator, Modal,
  ScrollView, Animated, Alert, Platform,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useNavigation, useRoute, RouteProp } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import WebView from 'react-native-webview';
import {
  ArrowLeft, Play, Pause, Square, SkipBack, SkipForward, Volume2,
  NotebookPen, X, Trash2, BookmarkPlus, Gauge, User, UserRound,
} from 'lucide-react-native';
import { useSelector } from 'react-redux';
import { RootStackParamList } from '../../App';
import { RootState } from '../store';
import { usePreferences } from '../context/PreferencesContext';
import { workspaceApi } from '../api/workspaceApi';
import type { ReaderRouteParams, SavedTextNote, SentenceChunk, TtsVoice } from '../reader/types';
import { ensureDownloaded } from '../reader/materialDownload';
import { cleanExtractedText, pagesToChunks } from '../reader/textChunking';
import { isGarbledArabicExtraction, repairArabicExtraction } from '../reader/arabicRepair';
import { addReaderNote, deleteReaderNote, loadReaderNotes, notesForMaterial } from '../reader/readerNotes';
import { getTtsEngine } from '../reader/tts';
import type { TtsEngine } from '../reader/tts/engine';

type ReaderRouteProp = RouteProp<RootStackParamList, 'PdfReader'>;
const RATES = [0.85, 1, 1.15, 1.3];

export default function PdfReaderScreen() {
  const insets = useSafeAreaInsets();
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const route = useRoute<ReaderRouteProp>();
  const { material, courseId, folderId, autoPlay } = route.params as ReaderRouteParams;
  const { colors, fonts, isRtl } = usePreferences();
  const user = useSelector((state: RootState) => state.auth.user);
  const ownerId = String(user?.id || user?.email || 'anon');

  const [localUri, setLocalUri] = useState<string | null>(null);
  const [downloadPct, setDownloadPct] = useState<number | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [numPages, setNumPages] = useState(0);
  const [currentPage, setCurrentPage] = useState(1);
  const [pagesText, setPagesText] = useState<Record<number, string>>({});
  const [extractedUpTo, setExtractedUpTo] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [paused, setPaused] = useState(false);
  const [chunkIndex, setChunkIndex] = useState(0);
  const [voice, setVoice] = useState<TtsVoice>('male');
  const [rateIdx, setRateIdx] = useState(1);
  const [engineName, setEngineName] = useState<string>('');
  const [selection, setSelection] = useState<{ text: string; page: number } | null>(null);
  const [notes, setNotes] = useState<SavedTextNote[]>([]);
  const [showNotes, setShowNotes] = useState(false);

  const webRef = useRef<WebView>(null);
  const engineRef = useRef<TtsEngine | null>(null);
  const generationRef = useRef(0);
  const playingRef = useRef(false);
  const pausedRef = useRef(false);
  const indexRef = useRef(0);
  const chunksRef = useRef<SentenceChunk[]>([]);
  const extractedUpToRef = useRef(0);
  const numPagesRef = useRef(0);
  const voiceRef = useRef(voice);
  const rateRef = useRef(RATES[rateIdx]);
  // Set once any extracted page shows reversed-ligature Arabic damage,
  // so short selections from the same file get repaired too.
  const garbledArabicRef = useRef(false);
  const sheetAnim = useRef(new Animated.Value(0)).current;
  const autoPlayedRef = useRef(false);

  voiceRef.current = voice;
  rateRef.current = RATES[rateIdx];

  const chunks = useMemo(() => {
    const pages = Object.entries(pagesText)
      .map(([page, text]) => ({ page: Number(page), text }))
      .sort((a, b) => a.page - b.page);
    return pagesToChunks(pages);
  }, [pagesText]);
  chunksRef.current = chunks;

  const noTextLayer =
    numPages > 0 && extractedUpTo >= Math.min(3, numPages) && chunks.length === 0;

  // ---- download (once, then offline) ----
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const uri = await ensureDownloaded(material, {
          onProgress: ({ written, total }) => {
            if (!cancelled && total > 0) setDownloadPct(Math.round((written / total) * 100));
          },
          refreshUrl: async () => {
            if (!courseId) return null;
            const res = await workspaceApi.getCourseWorkspace(courseId);
            for (const item of res.data?.folders || []) {
              const found = (item.folder?.materials || []).find((m: any) => m.id === material.id);
              if (found?.fileUrl) return found.fileUrl;
            }
            return null;
          },
        });
        if (!cancelled) {
          setLocalUri(uri);
          setDownloadPct(null);
        }
      } catch {
        if (!cancelled) {
          setLoadError(
            isRtl
              ? 'تعذر تحميل الملف. تأكد من الاتصال بالسيرفر وحاول تاني.'
              : 'Could not download the file. Check the server connection and retry.'
          );
        }
      }
    })();
    loadReaderNotes(ownerId).then((all) => {
      if (!cancelled) setNotes(notesForMaterial(all, material.id));
    });
    return () => {
      cancelled = true;
      generationRef.current += 1;
      engineRef.current?.stop().catch(() => undefined);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [material.id]);

  // ---- viewer bridge ----
  const inject = useCallback((js: string) => {
    webRef.current?.injectJavaScript(`${js}; true;`);
  }, []);

  const requestExtract = useCallback(
    (from: number, to: number) => {
      inject(`window.MindtagReader && window.MindtagReader.extractPages(${from}, ${to})`);
    },
    [inject]
  );

  const onViewerMessage = useCallback((event: any) => {
    try {
      const msg = JSON.parse(event.nativeEvent.data);
      if (msg.type === 'ready') {
        setNumPages(msg.numPages);
        numPagesRef.current = msg.numPages;
      } else if (msg.type === 'pageVisible') {
        setCurrentPage(msg.page);
        if (msg.page + 2 > extractedUpToRef.current && msg.page <= numPagesRef.current) {
          requestExtract(extractedUpToRef.current + 1, Math.min(numPagesRef.current, msg.page + 4));
        }
      } else if (msg.type === 'extracted') {
        if (!garbledArabicRef.current && isGarbledArabicExtraction(String(msg.text))) {
          garbledArabicRef.current = true;
        }
        setPagesText((prev) => (prev[msg.page] === msg.text ? prev : { ...prev, [msg.page]: msg.text }));
        if (msg.page > extractedUpToRef.current) {
          extractedUpToRef.current = msg.page;
          setExtractedUpTo(msg.page);
        }
      } else if (msg.type === 'selection') {
        const selected = cleanExtractedText(String(msg.text));
        setSelection({
          text: garbledArabicRef.current ? repairArabicExtraction(selected, true) : selected,
          page: msg.page,
        });
      } else if (msg.type === 'error') {
        setLoadError(isRtl ? 'تعذر فتح ملف الـ PDF ده.' : 'Could not open this PDF.');
      }
    } catch {
      // ignore non-JSON bridge noise
    }
  }, [isRtl, requestExtract]);

  // ---- playback queue: sentence by sentence, prefetch next ----
  const speakFrom = useCallback(
    async (startIndex: number) => {
      const engine = engineRef.current || (await getTtsEngine());
      engineRef.current = engine;
      setEngineName(engine.name);
      const generation = ++generationRef.current;
      playingRef.current = true;
      pausedRef.current = false;
      setPlaying(true);
      setPaused(false);
      let i = startIndex;

      while (generation === generationRef.current) {
        const list = chunksRef.current;
        if (i >= list.length) {
          // Wait for more extracted pages, or finish.
          if (extractedUpToRef.current < numPagesRef.current) {
            requestExtract(extractedUpToRef.current + 1, Math.min(numPagesRef.current, extractedUpToRef.current + 5));
            await new Promise((r) => setTimeout(r, 900));
            if (chunksRef.current.length > i) continue;
            if (extractedUpToRef.current >= numPagesRef.current) break;
            continue;
          }
          break;
        }
        indexRef.current = i;
        setChunkIndex(i);
        const chunk = list[i];
        if (chunk.page !== currentPage) {
          inject(`window.MindtagReader && window.MindtagReader.gotoPage(${chunk.page})`);
        }
        const next = list[i + 1];
        if (next && engine.prefetch) {
          engine.prefetch(next.text, { voice: voiceRef.current, rate: rateRef.current }).catch(() => undefined);
        }
        if (i + 6 >= list.length && extractedUpToRef.current < numPagesRef.current) {
          requestExtract(extractedUpToRef.current + 1, Math.min(numPagesRef.current, extractedUpToRef.current + 5));
        }
        await engine.speak(chunk.text, { voice: voiceRef.current, rate: rateRef.current });
        while (pausedRef.current && generation === generationRef.current) {
          await new Promise((r) => setTimeout(r, 250));
        }
        i += 1;
      }
      if (generation === generationRef.current) {
        playingRef.current = false;
        setPlaying(false);
        setPaused(false);
      }
    },
    [currentPage, inject, requestExtract]
  );

  const onPlayPause = useCallback(async () => {
    if (!playingRef.current) {
      if (chunksRef.current.length === 0) {
        requestExtract(1, Math.min(numPagesRef.current || 5, 5));
        Alert.alert(
          isRtl ? 'استنى ثانية' : 'One moment',
          isRtl ? 'بنجهز نص الملف للقراءة…' : 'Preparing the file text for reading…'
        );
        return;
      }
      speakFrom(indexRef.current >= chunksRef.current.length ? 0 : indexRef.current);
      return;
    }
    if (pausedRef.current) {
      pausedRef.current = false;
      setPaused(false);
      await engineRef.current?.resume().catch(() => undefined);
    } else {
      pausedRef.current = true;
      setPaused(true);
      await engineRef.current?.pause().catch(() => undefined);
    }
  }, [isRtl, requestExtract, speakFrom]);

  const onStop = useCallback(async () => {
    generationRef.current += 1;
    playingRef.current = false;
    pausedRef.current = false;
    setPlaying(false);
    setPaused(false);
    await engineRef.current?.stop().catch(() => undefined);
  }, []);

  const jumpSentence = useCallback(
    (delta: number) => {
      const next = Math.max(0, Math.min(chunksRef.current.length - 1, indexRef.current + delta));
      indexRef.current = next;
      setChunkIndex(next);
      if (playingRef.current) {
        generationRef.current += 1;
        engineRef.current?.stop().catch(() => undefined);
        setTimeout(() => speakFrom(next), 150);
      }
    },
    [speakFrom]
  );

  useEffect(() => {
    if (autoPlay && !autoPlayedRef.current && chunks.length > 0) {
      autoPlayedRef.current = true;
      speakFrom(0);
    }
  }, [autoPlay, chunks.length, speakFrom]);

  // ---- selection bottom sheet ----
  useEffect(() => {
    Animated.spring(sheetAnim, {
      toValue: selection ? 1 : 0,
      useNativeDriver: true,
      friction: 9,
    }).start();
  }, [selection, sheetAnim]);

  const closeSelection = () => {
    setSelection(null);
    inject('window.MindtagReader && window.MindtagReader.clearSelection()');
  };

  const saveSelection = async () => {
    if (!selection) return;
    const all = await addReaderNote(ownerId, {
      materialId: material.id,
      materialTitle: material.title,
      courseId,
      folderId,
      page: selection.page,
      selectedText: selection.text,
    });
    setNotes(notesForMaterial(all, material.id));
    // Best-effort sync into the existing per-folder note on the backend.
    if (folderId && courseId) {
      try {
        const res = await workspaceApi.getCourseWorkspace(courseId);
        const item = (res.data?.folders || []).find((f: any) => f.folder?.id === folderId);
        const existing = item?.note?.content || '';
        const appended = `${existing}${existing ? '\n\n' : ''}📌 ${material.title} — ص${selection.page}: ${selection.text}`;
        await workspaceApi.upsertFolderNote(folderId, {
          title: item?.note?.title,
          content: appended.slice(0, 100000),
          videoLinks: item?.note?.videoLinks || [],
        });
      } catch {
        // local note is already saved; sync can retry later
      }
    }
    closeSelection();
    Alert.alert(isRtl ? 'اتحفظت ✅' : 'Saved', isRtl ? 'الجزء ده اتحفظ في نوتسك.' : 'Saved to your notes.');
  };

  const listenSelection = async () => {
    if (!selection) return;
    const engine = engineRef.current || (await getTtsEngine());
    engineRef.current = engine;
    setEngineName(engine.name);
    closeSelection();
    await onStop();
    engine.speak(selection.text, { voice: voiceRef.current, rate: rateRef.current }).catch(() => undefined);
  };

  const currentChunk = chunks[chunkIndex];
  const viewerUri = localUri
    ? `file:///android_asset/mindtag-reader/viewer.html?file=${encodeURIComponent(localUri)}`
    : null;

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      <View style={[styles.header, { paddingTop: Math.max(insets.top, 14), backgroundColor: colors.surface, borderBottomColor: colors.border, flexDirection: isRtl ? 'row-reverse' : 'row' }]}>
        <TouchableOpacity onPress={() => navigation.goBack()} style={[styles.iconBtn, { backgroundColor: colors.inputBg }]}>
          <ArrowLeft size={20} color={colors.textDefault} style={isRtl ? { transform: [{ rotate: '180deg' }] } : undefined} />
        </TouchableOpacity>
        <View style={{ flex: 1 }}>
          <Text numberOfLines={1} style={{ color: colors.textDefault, fontFamily: fonts.bold, fontSize: 16, textAlign: isRtl ? 'right' : 'left' }}>
            {material.title}
          </Text>
          <Text style={{ color: colors.textMuted, fontFamily: fonts.regular, fontSize: 11, textAlign: isRtl ? 'right' : 'left' }}>
            {numPages ? `${isRtl ? 'صفحة' : 'Page'} ${currentPage}/${numPages}` : material.fileName || ''}
            {engineName ? ` • ${engineName === 'tiny-voca' ? (isRtl ? 'صوت ذكي على الجهاز' : 'On-device voice') : isRtl ? 'صوت الجهاز' : 'Device voice'}` : ''}
          </Text>
        </View>
        <TouchableOpacity onPress={() => setShowNotes(true)} style={[styles.iconBtn, { backgroundColor: colors.inputBg }]}>
          <NotebookPen size={19} color={colors.textDefault} />
          {notes.length > 0 && (
            <View style={[styles.badge, { backgroundColor: colors.success }]}>
              <Text style={{ color: '#fff', fontSize: 9, fontFamily: fonts.bold }}>{notes.length}</Text>
            </View>
          )}
        </TouchableOpacity>
      </View>

      {loadError ? (
        <View style={styles.center}>
          <Text style={{ color: colors.danger, fontFamily: fonts.bold, textAlign: 'center', paddingHorizontal: 30 }}>{loadError}</Text>
        </View>
      ) : !viewerUri ? (
        <View style={styles.center}>
          <ActivityIndicator size="large" color={colors.primary} />
          <Text style={{ color: colors.textMuted, fontFamily: fonts.medium, marginTop: 12 }}>
            {downloadPct !== null
              ? `${isRtl ? 'بننزل الملف عشان يشتغل أوفلاين…' : 'Downloading for offline use…'} ${downloadPct}%`
              : isRtl ? 'بنفتح الملف…' : 'Opening file…'}
          </Text>
        </View>
      ) : (
        <WebView
          ref={webRef}
          source={{ uri: viewerUri }}
          style={{ flex: 1, backgroundColor: colors.background }}
          originWhitelist={['*']}
          javaScriptEnabled
          domStorageEnabled
          allowFileAccess
          allowFileAccessFromFileURLs
          allowUniversalAccessFromFileURLs
          onMessage={onViewerMessage}
          startInLoadingState
          renderLoading={() => <ActivityIndicator style={{ flex: 1 }} color={colors.primary} />}
        />
      )}

      {noTextLayer && (
        <View style={[styles.banner, { backgroundColor: colors.surface, borderColor: colors.warning }]}>
          <Text style={{ color: colors.warning, fontFamily: fonts.semiBold, fontSize: 12, textAlign: 'center' }}>
            {isRtl
              ? 'الملف ده صورة مصورة من غير نص قابل للقراءة، فالصوت وتحديد النص مش هيشتغلوا عليه.'
              : 'This PDF is scanned images with no readable text layer, so voice and text selection will not work on it.'}
          </Text>
        </View>
      )}

      {/* Player bar */}
      <View style={[styles.player, { backgroundColor: colors.surface, borderTopColor: colors.border, paddingBottom: Math.max(insets.bottom, 12) }]}>
        {currentChunk && (playing || chunkIndex > 0) ? (
          <Text numberOfLines={2} style={{ color: colors.textMuted, fontFamily: fonts.regular, fontSize: 12, textAlign: isRtl ? 'right' : 'left' }}>
            {currentChunk.text}
          </Text>
        ) : null}
        <View style={[styles.playerRow, { flexDirection: isRtl ? 'row-reverse' : 'row' }]}>
          <TouchableOpacity onPress={() => jumpSentence(-1)} style={[styles.smallBtn, { backgroundColor: colors.inputBg }]}>
            <SkipBack size={18} color={colors.textDefault} />
          </TouchableOpacity>
          <TouchableOpacity
            onPress={onPlayPause}
            style={[styles.playBtn, { backgroundColor: colors.success }]}
            accessibilityLabel={isRtl ? 'اسمع الملف' : 'Listen to file'}
          >
            {playing && !paused ? <Pause size={24} color="#fff" /> : <Play size={24} color="#fff" />}
          </TouchableOpacity>
          <TouchableOpacity onPress={() => jumpSentence(1)} style={[styles.smallBtn, { backgroundColor: colors.inputBg }]}>
            <SkipForward size={18} color={colors.textDefault} />
          </TouchableOpacity>
          <TouchableOpacity onPress={onStop} style={[styles.smallBtn, { backgroundColor: colors.inputBg }]}>
            <Square size={16} color={colors.textDefault} />
          </TouchableOpacity>
          <View style={{ flex: 1 }} />
          <TouchableOpacity
            onPress={() => setVoice(voice === 'male' ? 'female' : 'male')}
            style={[styles.pillBtn, { backgroundColor: colors.inputBg }]}
          >
            {voice === 'male' ? <User size={15} color={colors.textDefault} /> : <UserRound size={15} color={colors.textDefault} />}
            <Text style={{ color: colors.textDefault, fontFamily: fonts.semiBold, fontSize: 11 }}>
              {voice === 'male' ? (isRtl ? 'رجل' : 'Male') : isRtl ? 'ست' : 'Female'}
            </Text>
          </TouchableOpacity>
          <TouchableOpacity onPress={() => setRateIdx((rateIdx + 1) % RATES.length)} style={[styles.pillBtn, { backgroundColor: colors.inputBg }]}>
            <Gauge size={15} color={colors.textDefault} />
            <Text style={{ color: colors.textDefault, fontFamily: fonts.semiBold, fontSize: 11 }}>{RATES[rateIdx]}x</Text>
          </TouchableOpacity>
        </View>
        <Text style={{ color: colors.textMuted, fontFamily: fonts.regular, fontSize: 10, textAlign: 'center' }}>
          {chunks.length
            ? `${isRtl ? 'جملة' : 'Sentence'} ${Math.min(chunkIndex + 1, chunks.length)}/${chunks.length}`
            : isRtl ? 'دوس ▶ عشان تسمع الملف كله بصوت عربي وإنجليزي' : 'Tap play to hear the whole file'}
        </Text>
      </View>

      {/* Selection bottom sheet */}
      {selection && (
        <Animated.View
          style={[
            styles.sheet,
            {
              backgroundColor: colors.surfaceElevated,
              borderColor: colors.border,
              paddingBottom: Math.max(insets.bottom, 16),
              transform: [{ translateY: sheetAnim.interpolate({ inputRange: [0, 1], outputRange: [260, 0] }) }],
            },
          ]}
        >
          <View style={[styles.sheetHandle, { backgroundColor: colors.border }]} />
          <Text style={{ color: colors.textMuted, fontFamily: fonts.bold, fontSize: 11 }}>
            {isRtl ? `الجزء المحدد — صفحة ${selection.page}` : `Selected — page ${selection.page}`}
          </Text>
          <Text numberOfLines={4} style={{ color: colors.textDefault, fontFamily: fonts.medium, fontSize: 14, lineHeight: 22 }}>
            {selection.text}
          </Text>
          <View style={[styles.sheetRow, { flexDirection: isRtl ? 'row-reverse' : 'row' }]}>
            <TouchableOpacity onPress={saveSelection} style={[styles.sheetBtn, { backgroundColor: colors.success }]}>
              <BookmarkPlus size={17} color="#fff" />
              <Text style={{ color: '#fff', fontFamily: fonts.bold, fontSize: 13 }}>{isRtl ? 'حفظ في نوتسي' : 'Save to notes'}</Text>
            </TouchableOpacity>
            <TouchableOpacity onPress={listenSelection} style={[styles.sheetBtn, { backgroundColor: colors.inputBg }]}>
              <Volume2 size={17} color={colors.textDefault} />
              <Text style={{ color: colors.textDefault, fontFamily: fonts.bold, fontSize: 13 }}>{isRtl ? 'اسمع الجزء ده' : 'Listen'}</Text>
            </TouchableOpacity>
            <TouchableOpacity onPress={closeSelection} style={[styles.smallBtn, { backgroundColor: colors.inputBg }]}>
              <X size={17} color={colors.textDefault} />
            </TouchableOpacity>
          </View>
        </Animated.View>
      )}

      {/* Saved notes */}
      <Modal visible={showNotes} animationType="slide" onRequestClose={() => setShowNotes(false)}>
        <View style={[styles.container, { backgroundColor: colors.background, paddingTop: Math.max(insets.top, 14) }]}>
          <View style={[styles.header, { borderBottomColor: colors.border, flexDirection: isRtl ? 'row-reverse' : 'row' }]}>
            <Text style={{ flex: 1, color: colors.textDefault, fontFamily: fonts.extraBold, fontSize: 17 }}>
              {isRtl ? 'نوتسي من الملف ده' : 'My notes from this file'}
            </Text>
            <TouchableOpacity onPress={() => setShowNotes(false)} style={[styles.iconBtn, { backgroundColor: colors.inputBg }]}>
              <X size={19} color={colors.textDefault} />
            </TouchableOpacity>
          </View>
          <ScrollView contentContainerStyle={{ padding: 16, gap: 10 }}>
            {notes.length === 0 ? (
              <Text style={{ color: colors.textMuted, fontFamily: fonts.medium, textAlign: 'center', marginTop: 40 }}>
                {isRtl ? 'لسة محفظتش حاجة. حدد أي جزء مهم من النص ودوس حفظ.' : 'Nothing saved yet. Select important text and tap save.'}
              </Text>
            ) : (
              notes.map((note) => (
                <TouchableOpacity
                  key={note.id}
                  onPress={() => {
                    setShowNotes(false);
                    inject(`window.MindtagReader && window.MindtagReader.gotoPage(${note.page})`);
                  }}
                  style={[styles.noteCard, { backgroundColor: colors.surface, borderColor: colors.border }]}
                >
                  <Text style={{ color: colors.success, fontFamily: fonts.bold, fontSize: 11 }}>
                    {isRtl ? `صفحة ${note.page}` : `Page ${note.page}`}
                  </Text>
                  <Text style={{ color: colors.textDefault, fontFamily: fonts.medium, fontSize: 13, lineHeight: 20 }}>
                    {note.selectedText}
                  </Text>
                  <TouchableOpacity
                    onPress={async () => {
                      const all = await deleteReaderNote(ownerId, note.id);
                      setNotes(notesForMaterial(all, material.id));
                    }}
                    style={{ alignSelf: isRtl ? 'flex-start' : 'flex-end', padding: 6 }}
                  >
                    <Trash2 size={16} color={colors.danger} />
                  </TouchableOpacity>
                </TouchableOpacity>
              ))
            )}
          </ScrollView>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  center: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: 24 },
  header: { paddingHorizontal: 16, paddingBottom: 12, borderBottomWidth: 1, alignItems: 'center', gap: 12 },
  iconBtn: { width: 40, height: 40, borderRadius: 14, justifyContent: 'center', alignItems: 'center' },
  badge: {
    position: 'absolute', top: -4, insetInlineEnd: -4, minWidth: 16, height: 16,
    borderRadius: 8, justifyContent: 'center', alignItems: 'center', paddingHorizontal: 4,
  },
  banner: { marginHorizontal: 14, marginVertical: 8, borderWidth: 1, borderRadius: 14, padding: 10 },
  player: { borderTopWidth: 1, paddingHorizontal: 16, paddingTop: 10, gap: 8 },
  playerRow: { alignItems: 'center', gap: 10 },
  playBtn: { width: 54, height: 54, borderRadius: 27, justifyContent: 'center', alignItems: 'center' },
  smallBtn: { width: 40, height: 40, borderRadius: 14, justifyContent: 'center', alignItems: 'center' },
  pillBtn: {
    flexDirection: 'row', alignItems: 'center', gap: 5,
    paddingHorizontal: 10, paddingVertical: 9, borderRadius: 14,
  },
  sheet: {
    position: 'absolute', left: 0, right: 0, bottom: 0,
    borderTopWidth: 1, borderTopLeftRadius: 24, borderTopRightRadius: 24,
    paddingHorizontal: 18, paddingTop: 10, gap: 10,
    shadowColor: '#000', shadowOpacity: 0.35, shadowRadius: 18, elevation: 12,
  },
  sheetHandle: { alignSelf: 'center', width: 44, height: 5, borderRadius: 3 },
  sheetRow: { alignItems: 'center', gap: 10 },
  sheetBtn: {
    flexDirection: 'row', alignItems: 'center', gap: 7,
    paddingHorizontal: 14, paddingVertical: 12, borderRadius: 16,
  },
  noteCard: { borderWidth: 1, borderRadius: 16, padding: 14, gap: 6 },
});
