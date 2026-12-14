import React, { useEffect, useState } from 'react';
import {
  View, Text, StyleSheet, ScrollView, TouchableOpacity, TextInput,
  Image, Alert, ActivityIndicator, Linking, Modal, Platform, Keyboard,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useNavigation, useRoute, RouteProp } from '@react-navigation/native';
import * as ImagePicker from 'expo-image-picker';
import * as DocumentPicker from 'expo-document-picker';
import WebView from 'react-native-webview';
import {
  useAudioRecorder, useAudioRecorderState, RecordingPresets,
  requestRecordingPermissionsAsync, setAudioModeAsync,
  useAudioPlayer, useAudioPlayerStatus,
} from 'expo-audio';
import {
  ArrowLeft, Save, Camera, Image as ImageIcon,
  Mic, Square, Play, Pause, Trash2, Video, Plus, CheckCircle2, FolderUp, Volume2, Pencil, FileText,
} from 'lucide-react-native';
import { RootStackParamList } from '../../App';
import { workspaceApi, resolveMediaUrl } from '../api/workspaceApi';
import { usePreferences } from '../context/PreferencesContext';
import { isPdfMaterial } from '../reader/types';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';

type WorkspaceRouteProp = RouteProp<RootStackParamList, 'LectureWorkspace'>;

export default function LectureWorkspaceScreen() {
  const insets = useSafeAreaInsets();
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const route = useRoute<WorkspaceRouteProp>();
  const { courseId, courseName, folderItem } = route.params;
  const { folder } = folderItem;
  const { colors, fonts, t, isRtl } = usePreferences();

  const existingNote = folderItem.note;
  const [content, setContent] = useState<string>(existingNote?.content || '');
  const [videoLinks, setVideoLinks] = useState<Array<{ id: string; title: string; url: string }>>(
    existingNote?.videoLinks || []
  );
  const [attachments, setAttachments] = useState<any[]>(existingNote?.attachments || []);

  const [newVideoTitle, setNewVideoTitle] = useState('');
  const [newVideoUrl, setNewVideoUrl] = useState('');
  const [saving, setSaving] = useState(false);
  const [savedBanner, setSavedBanner] = useState(false);
  const [uploadingMedia, setUploadingMedia] = useState(false);
  const [previewImageUrl, setPreviewImageUrl] = useState<string | null>(null);
  const [renamingAttachment, setRenamingAttachment] = useState<any>(null);
  const [attachmentName, setAttachmentName] = useState('');
  const [pendingUpload, setPendingUpload] = useState<{ file: { uri: string; name: string; type: string }; kind: 'Image' | 'Audio'; durationSeconds?: number } | null>(null);
  const [uploadName, setUploadName] = useState('');
  const [photoPickerVisible, setPhotoPickerVisible] = useState(false);
  const [activeMaterial, setActiveMaterial] = useState<any>(null);

  // Audio Recorder & Player
  const recorder = useAudioRecorder(RecordingPresets.HIGH_QUALITY);
  const recorderState = useAudioRecorderState(recorder);
  const [activeAudioUrl, setActiveAudioUrl] = useState<string | null>(null);
  const [activeAudioId, setActiveAudioId] = useState<string | null>(null);
  const player = useAudioPlayer(activeAudioUrl ? { uri: activeAudioUrl } : null);
  const playerStatus = useAudioPlayerStatus(player);

  useEffect(() => {
    if (activeAudioUrl) {
      try {
        player.play();
      } catch {}
    }
  }, [activeAudioUrl]);

  useEffect(() => {
    const materialId = folderItem.openMaterialId;
    if (materialId) setActiveMaterial(folder.materials?.find((material: any) => material.id === materialId) || null);
  }, [folder.id]);

  const handleSaveWorkspace = async (overrideLinks?: Array<{ id: string; title: string; url: string }>) => {
    try {
      setSaving(true);
      const res = await workspaceApi.upsertFolderNote(folder.id, {
        title: folder.name,
        content,
        scheduledDay: null,
        startTime: null,
        endTime: null,
        room: null,
        sessionKind: folder.folderType,
        videoLinks: overrideLinks ?? videoLinks,
      });
      if (res.data?.attachments) setAttachments(res.data.attachments);
      setSavedBanner(true);
      setTimeout(() => setSavedBanner(false), 2200);
    } catch (err: any) {
      Alert.alert('Error', err.response?.data?.error?.message || 'Could not save notes');
    } finally {
      setSaving(false);
    }
  };

  const uploadMediaFile = async (
    file: { uri: string; name: string; type: string },
    kind: 'Image' | 'Audio',
    durationSeconds?: number,
    caption?: string
  ) => {
    try {
      setUploadingMedia(true);
      const res = await workspaceApi.uploadAttachment(folder.id, file, kind, durationSeconds, caption);
      if (res.data) {
        setAttachments(prev => [res.data, ...prev]);
      }
    } catch (err: any) {
      Alert.alert('Upload Failed', err.response?.data?.error?.message || 'Could not upload file');
    } finally {
      setUploadingMedia(false);
    }
  };

  const requestUploadName = (file: { uri: string; name: string; type: string }, kind: 'Image' | 'Audio', durationSeconds?: number) => {
    setPendingUpload({ file, kind, durationSeconds });
    setUploadName(file.name.replace(/\.[^.]+$/, ''));
  };

  const confirmUpload = async () => {
    if (!pendingUpload || !uploadName.trim()) return;
    const { file, kind, durationSeconds } = pendingUpload;
    setPendingUpload(null);
    await uploadMediaFile(file, kind, durationSeconds, uploadName.trim());
  };

  const handlePickImage = async (fromCamera: boolean) => {
    try {
      if (fromCamera) {
        const perm = await ImagePicker.requestCameraPermissionsAsync();
        if (!perm.granted) return Alert.alert('Permission needed', 'Camera permission is required.');
        const res = await ImagePicker.launchCameraAsync({ mediaTypes: ['images'], quality: 0.8 });
        if (!res.canceled && res.assets[0]) {
          const asset = res.assets[0];
          requestUploadName({
            uri: asset.uri,
            name: asset.fileName || `photo_${Date.now()}.jpg`,
            type: asset.mimeType || 'image/jpeg',
          }, 'Image');
        }
      } else {
        const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
        if (!perm.granted) return Alert.alert('Permission needed', 'Gallery permission is required.');
        const res = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.8 });
        if (!res.canceled && res.assets[0]) {
          const asset = res.assets[0];
          requestUploadName({
            uri: asset.uri,
            name: asset.fileName || `image_${Date.now()}.jpg`,
            type: asset.mimeType || 'image/jpeg',
          }, 'Image');
        }
      }
    } catch (e) {
      console.error('Image pick error', e);
    }
  };

  const handleToggleRecording = async () => {
    try {
      if (recorderState.isRecording) {
        const durationSec = Math.max(1, Math.round((recorderState.durationMillis || 0) / 1000));
        await recorder.stop();
        const uri = recorder.uri;
        if (uri) {
          requestUploadName({
            uri,
            name: `voice_note_${Date.now()}.m4a`,
            type: Platform.OS === 'web' ? 'audio/webm' : 'audio/m4a',
          }, 'Audio', durationSec);
        }
      } else {
        const { granted } = await requestRecordingPermissionsAsync();
        if (!granted) {
          return Alert.alert('Microphone Permission', 'Allow microphone access to record voice notes.');
        }
        await setAudioModeAsync({ allowsRecording: true, playsInSilentMode: true });
        await recorder.prepareToRecordAsync();
        recorder.record();
      }
    } catch (err) {
      console.error('Recording error:', err);
      Alert.alert('Recording Error', 'Could not record audio on this device.');
    }
  };

  const handlePickAudioFile = async () => {
    try {
      const res = await DocumentPicker.getDocumentAsync({ type: 'audio/*' });
      if (!res.canceled && res.assets[0]) {
        const asset = res.assets[0];
        requestUploadName({
          uri: asset.uri,
          name: asset.name || `audio_${Date.now()}.mp3`,
          type: asset.mimeType || 'audio/mpeg',
        }, 'Audio');
      }
    } catch (e) {
      console.error('Audio pick error:', e);
    }
  };

  const handleToggleAudioPlay = (att: any) => {
    const fullUrl = resolveMediaUrl(att.fileUrl);
    if (activeAudioId === att.id && playerStatus.playing) {
      player.pause();
    } else if (activeAudioId === att.id) {
      player.play();
    } else {
      setActiveAudioId(att.id);
      setActiveAudioUrl(fullUrl);
    }
  };

  const renameAttachment = async () => {
    if (!renamingAttachment || !attachmentName.trim()) return;
    try {
      const response = await workspaceApi.updateAttachmentCaption(renamingAttachment.id, attachmentName.trim());
      const updated = response.data?.data;
      setAttachments(prev => prev.map(item => item.id === renamingAttachment.id ? { ...item, caption: updated?.caption || attachmentName.trim() } : item));
      setRenamingAttachment(null);
      Keyboard.dismiss();
    } catch (err: any) {
      Alert.alert(isRtl ? 'تعذر تغيير الاسم' : 'Could not rename', err.response?.data?.error?.message || 'Please try again.');
    }
  };

  const handleDeleteAttachment = async (attId: string) => {
    try {
      await workspaceApi.deleteAttachment(attId);
      setAttachments(prev => prev.filter(a => a.id !== attId));
    } catch (err) {
      console.error(err);
    }
  };

  const confirmDeleteAttachment = (att: any) => {
    const isAudio = att?.type === 'Audio';
    const title = isRtl
      ? (isAudio ? 'حذف الريكورد' : 'حذف الصورة')
      : (isAudio ? 'Delete Recording' : 'Delete Photo');
    const message = isRtl
      ? (isAudio ? 'هل تريد حذف هذا الريكورد؟' : 'هل تريد حذف هذه الصورة؟')
      : (isAudio ? 'Are you sure you want to delete this recording?' : 'Are you sure you want to delete this photo?');

    Alert.alert(title, message, [
      { text: isRtl ? 'إلغاء' : 'Cancel', style: 'cancel' },
      { text: isRtl ? 'حذف' : 'Delete', style: 'destructive', onPress: () => void handleDeleteAttachment(att.id) },
    ]);
  };

  const handleAddVideoLink = async () => {
    if (!newVideoUrl.trim()) return;
    const item = {
      id: `${Date.now()}`,
      title: newVideoTitle.trim() || newVideoUrl.trim(),
      url: newVideoUrl.trim().startsWith('http') ? newVideoUrl.trim() : `https://${newVideoUrl.trim()}`,
    };
    const updated = [item, ...videoLinks];
    setVideoLinks(updated);
    setNewVideoTitle('');
    setNewVideoUrl('');
    await handleSaveWorkspace(updated);
  };

  const handleRemoveVideoLink = async (id: string) => {
    const updated = videoLinks.filter(v => v.id !== id);
    setVideoLinks(updated);
    await handleSaveWorkspace(updated);
  };

  const confirmRemoveVideoLink = (video: { id: string; title: string }) => {
    Alert.alert(
      isRtl ? 'حذف رابط الفيديو' : 'Delete Video Link',
      isRtl ? 'هل تريد حذف رابط الفيديو ده؟' : 'Are you sure you want to delete this video link?',
      [
        { text: isRtl ? 'إلغاء' : 'Cancel', style: 'cancel' },
        { text: isRtl ? 'حذف' : 'Delete', style: 'destructive', onPress: () => void handleRemoveVideoLink(video.id) },
      ]
    );
  };

  const images = attachments.filter(a => a.type === 'Image');
  const audios = attachments.filter(a => a.type === 'Audio');

  const formatTimer = (ms: number) => {
    const totalSec = Math.floor(ms / 1000);
    const m = Math.floor(totalSec / 60).toString().padStart(2, '0');
    const s = (totalSec % 60).toString().padStart(2, '0');
    return `${m}:${s}`;
  };

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      {/* Header */}
      <View style={[styles.header, { paddingTop: Math.max(insets.top, 14), backgroundColor: colors.surface, borderBottomColor: colors.border, flexDirection: isRtl ? 'row-reverse' : 'row' }]}>
        <TouchableOpacity onPress={() => navigation.goBack()} style={[styles.backBtn, { backgroundColor: colors.inputBg }]}>
          <ArrowLeft size={20} color={colors.textDefault} style={isRtl ? { transform: [{ rotate: '180deg' }] } : undefined} />
        </TouchableOpacity>
        <View style={{ flex: 1 }}>
          <Text numberOfLines={1} style={{ color: colors.primary, fontFamily: fonts.bold, fontSize: 11, textAlign: isRtl ? 'right' : 'left' }}>
            {courseName}
          </Text>
          <Text numberOfLines={1} style={{ color: colors.textDefault, fontFamily: fonts.extraBold, fontSize: 17, textAlign: isRtl ? 'right' : 'left' }}>
            {folder.name}
          </Text>
        </View>
        <TouchableOpacity
          onPress={() => handleSaveWorkspace()}
          disabled={saving}
          style={[styles.saveBtn, { backgroundColor: savedBanner ? colors.success : colors.primary }]}
        >
          {saving ? (
            <ActivityIndicator size="small" color={colors.buttonText} />
          ) : savedBanner ? (
            <CheckCircle2 size={16} color={colors.buttonText} />
          ) : (
            <Save size={16} color={colors.buttonText} />
          )}
          <Text style={{ color: colors.buttonText, fontFamily: fonts.bold, fontSize: 12 }}>
            {savedBanner ? t.workspace.savedSuccess : t.workspace.saveAll}
          </Text>
        </TouchableOpacity>
      </View>

      <ScrollView contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false}>
        <View style={[styles.sectionCard, { backgroundColor: colors.surface, borderColor: colors.border }]}>
          <Text style={[styles.sectionTitle, { color: colors.textDefault, fontFamily: fonts.bold, textAlign: isRtl ? 'right' : 'left' }]}>{t.workspace.notesTitle}</Text>
          <TextInput multiline value={content} onChangeText={setContent} placeholder={t.workspace.notesPlaceholder} placeholderTextColor={colors.textPlaceholder} textAlignVertical="top" style={[styles.notesArea, { backgroundColor: colors.inputBg, color: colors.textDefault, fontFamily: fonts.regular, textAlign: isRtl ? 'right' : 'left' }]} />
        </View>
        {/* 4. Photos & Whiteboard Shots */}
        <View style={[styles.sectionCard, { backgroundColor: colors.surface, borderColor: colors.border }]}>
          <View style={{ flexDirection: isRtl ? 'row-reverse' : 'row', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
            <Text style={[styles.sectionTitle, { color: colors.textDefault, fontFamily: fonts.bold }]}>
              {t.workspace.photosTitle} ({images.length})
            </Text>
            <TouchableOpacity
              onPress={() => setPhotoPickerVisible(true)}
              style={[styles.actionChip, { backgroundColor: colors.transparentCyan }]}
            >
              <ImageIcon size={14} color={colors.primary} />
              <Text style={{ color: colors.primary, fontFamily: fonts.bold, fontSize: 12 }}>
                {isRtl ? 'رفع صورة' : 'Upload Photo'}
              </Text>
            </TouchableOpacity>
          </View>

          {uploadingMedia && <ActivityIndicator color={colors.primary} />}

          {images.length === 0 ? (
            <Text style={{ color: colors.textMuted, fontFamily: fonts.regular, fontSize: 13 }}>{t.workspace.noPhotos}</Text>
          ) : (
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 10 }}>
              {images.map(img => {
                const url = resolveMediaUrl(img.fileUrl);
                return (
                  <View key={img.id} style={styles.thumbWrap}>
                    <TouchableOpacity onPress={() => setPreviewImageUrl(url)}>
                      <Image source={{ uri: url }} style={styles.thumbImg} />
                    </TouchableOpacity>
                    <View style={[styles.captionRow, { backgroundColor: colors.inputBg }]}><Text numberOfLines={1} style={{ flex: 1, color: colors.textDefault, fontFamily: fonts.medium, fontSize: 11 }}>{img.caption || img.fileName}</Text><TouchableOpacity onPress={() => { setRenamingAttachment(img); setAttachmentName(img.caption || img.fileName || ''); }}><Pencil size={13} color={colors.primary} /></TouchableOpacity></View>
                    <TouchableOpacity onPress={() => confirmDeleteAttachment(img)} style={styles.deleteBadge}>
                      <Trash2 size={12} color="#FFF" />
                    </TouchableOpacity>
                  </View>
                );
              })}
            </ScrollView>
          )}
        </View>

        {/* 5. Voice Recordings */}
        <View style={[styles.sectionCard, { backgroundColor: colors.surface, borderColor: colors.border }]}>
          <View style={{ flexDirection: isRtl ? 'row-reverse' : 'row', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
            <Text style={[styles.sectionTitle, { color: colors.textDefault, fontFamily: fonts.bold }]}>
              {t.workspace.recordingsTitle} ({audios.length})
            </Text>
            <View style={{ flexDirection: 'row', gap: 8 }}>
              <TouchableOpacity
                onPress={handleToggleRecording}
                style={[
                  styles.actionChip,
                  { backgroundColor: recorderState.isRecording ? colors.danger : colors.transparentCyan },
                ]}
              >
                {recorderState.isRecording ? <Square size={14} color="#FFF" /> : <Mic size={14} color={colors.primary} />}
                <Text style={{ color: recorderState.isRecording ? '#FFF' : colors.primary, fontFamily: fonts.bold, fontSize: 12 }}>
                  {recorderState.isRecording
                    ? `${t.workspace.stopRecord} (${formatTimer(recorderState.durationMillis || 0)})`
                    : t.workspace.startRecord}
                </Text>
              </TouchableOpacity>
              <TouchableOpacity onPress={handlePickAudioFile} style={[styles.actionChip, { backgroundColor: colors.inputBg }]}>
                <FolderUp size={14} color={colors.textMuted} />
                <Text style={{ color: colors.textDefault, fontFamily: fonts.bold, fontSize: 12 }}>{t.workspace.pickAudio}</Text>
              </TouchableOpacity>
            </View>
          </View>

          {audios.length === 0 ? (
            <Text style={{ color: colors.textMuted, fontFamily: fonts.regular, fontSize: 13 }}>{t.workspace.noRecordings}</Text>
          ) : (
            audios.map((aud, idx) => {
              const isPlayingThis = activeAudioId === aud.id && playerStatus.playing;
              return (
                <View key={aud.id} style={[styles.audioRow, { backgroundColor: colors.inputBg, flexDirection: isRtl ? 'row-reverse' : 'row' }]}>
                  <TouchableOpacity
                    onPress={() => handleToggleAudioPlay(aud)}
                    style={[styles.playBtn, { backgroundColor: colors.primary }]}
                  >
                    {isPlayingThis ? <Pause size={16} color={colors.buttonText} /> : <Play size={16} color={colors.buttonText} />}
                  </TouchableOpacity>
                  <View style={{ flex: 1 }}>
                    <Text numberOfLines={1} style={{ color: colors.textDefault, fontFamily: fonts.semiBold, fontSize: 13 }}>
                      {aud.caption || aud.fileName || `Voice Note #${idx + 1}`}
                    </Text>
                    <Text style={{ color: colors.textMuted, fontSize: 11, fontFamily: fonts.regular }}>
                      {aud.durationSeconds ? `${aud.durationSeconds}s` : 'Audio Clip'}
                    </Text>
                  </View>
                  <TouchableOpacity onPress={() => confirmDeleteAttachment(aud)} style={{ padding: 6 }}>
                    <Trash2 size={16} color={colors.danger} />
                  </TouchableOpacity>
                  <TouchableOpacity onPress={() => { setRenamingAttachment(aud); setAttachmentName(aud.caption || aud.fileName || ''); }} style={{ padding: 6 }}><Pencil size={15} color={colors.primary} /></TouchableOpacity>
                </View>
              );
            })
          )}
        </View>

        {/* 6. Video Links */}
        <View style={[styles.sectionCard, { backgroundColor: colors.surface, borderColor: colors.border }]}>
          <View style={{ flexDirection: isRtl ? 'row-reverse' : 'row', alignItems: 'center', gap: 8 }}>
            <Video size={18} color={colors.danger} />
            <Text style={[styles.sectionTitle, { color: colors.textDefault, fontFamily: fonts.bold }]}>
              {t.workspace.videosTitle} ({videoLinks.length})
            </Text>
          </View>

          <View style={{ gap: 8 }}>
            <TextInput
              value={newVideoTitle}
              onChangeText={setNewVideoTitle}
              placeholder={t.workspace.videoTitlePh}
              placeholderTextColor={colors.textPlaceholder}
              style={[styles.inputFull, { backgroundColor: colors.inputBg, color: colors.textDefault, fontFamily: fonts.regular, textAlign: isRtl ? 'right' : 'left' }]}
            />
            <View style={{ flexDirection: 'row', gap: 8 }}>
              <TextInput
                value={newVideoUrl}
                onChangeText={setNewVideoUrl}
                placeholder={t.workspace.videoUrlPh}
                placeholderTextColor={colors.textPlaceholder}
                autoCapitalize="none"
                style={[styles.inputFull, { flex: 1, backgroundColor: colors.inputBg, color: colors.textDefault, fontFamily: fonts.regular }]}
              />
              <TouchableOpacity onPress={handleAddVideoLink} style={[styles.addLinkBtn, { backgroundColor: colors.primary }]}>
                <Plus size={16} color={colors.buttonText} />
                <Text style={{ color: colors.buttonText, fontFamily: fonts.bold, fontSize: 12 }}>{t.workspace.addVideo}</Text>
              </TouchableOpacity>
            </View>
          </View>

          {videoLinks.length === 0 ? (
            <Text style={{ color: colors.textMuted, fontFamily: fonts.regular, fontSize: 13 }}>{t.workspace.noVideos}</Text>
          ) : (
            videoLinks.map(v => (
              <View key={v.id} style={[styles.audioRow, { backgroundColor: colors.inputBg, flexDirection: isRtl ? 'row-reverse' : 'row' }]}>
                <TouchableOpacity onPress={() => Linking.openURL(v.url)} style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                  <Video size={16} color={colors.danger} />
                  <View style={{ flex: 1 }}>
                    <Text numberOfLines={1} style={{ color: colors.textDefault, fontFamily: fonts.bold, fontSize: 13 }}>{v.title}</Text>
                    <Text numberOfLines={1} style={{ color: colors.primary, fontSize: 11, fontFamily: fonts.regular }}>{v.url}</Text>
                  </View>
                </TouchableOpacity>
                <TouchableOpacity onPress={() => confirmRemoveVideoLink(v)} style={{ padding: 6 }}>
                  <Trash2 size={16} color={colors.danger} />
                </TouchableOpacity>
              </View>
            ))
          )}
        </View>
      </ScrollView>

      {/* Fullscreen Image Preview Modal */}
      <Modal visible={Boolean(previewImageUrl)} transparent animationType="fade" onRequestClose={() => setPreviewImageUrl(null)}>
        <TouchableOpacity style={styles.modalBackdrop} activeOpacity={1} onPress={() => setPreviewImageUrl(null)}>
          {previewImageUrl && <Image source={{ uri: previewImageUrl }} style={styles.fullImage} resizeMode="contain" />}
        </TouchableOpacity>
      </Modal>
      <Modal visible={Boolean(activeMaterial)} animationType="slide" onRequestClose={() => setActiveMaterial(null)}>
        <View style={{ flex: 1, backgroundColor: colors.background, paddingTop: Math.max(insets.top, 16) }}>
          <View style={[styles.readerHeader, { backgroundColor: colors.surface, borderBottomColor: colors.border, flexDirection: isRtl ? 'row-reverse' : 'row' }]}>
            <TouchableOpacity onPress={() => setActiveMaterial(null)} style={[styles.readerBack, { backgroundColor: colors.inputBg }]}><ArrowLeft size={18} color={colors.textDefault} /></TouchableOpacity>
            <View style={{ flex: 1 }}><Text numberOfLines={1} style={{ color: colors.textDefault, fontFamily: fonts.bold }}>{activeMaterial?.title}</Text><Text style={{ color: colors.textMuted, fontFamily: fonts.regular, fontSize: 11 }}>{isRtl ? 'عارض ملفات المحاضرة' : 'Lecture resource viewer'}</Text></View>
            <TouchableOpacity onPress={() => { if (activeMaterial && isPdfMaterial(activeMaterial)) { const m = activeMaterial; setActiveMaterial(null); navigation.navigate('PdfReader', { material: m, courseId, courseName, folderId: folder.id, folderName: folder.name, autoPlay: true }); } else { Alert.alert(isRtl ? 'الاستماع' : 'Listen', isRtl ? 'الاستماع متاح لملفات PDF.' : 'Listening is available for PDF files.'); } }} style={[styles.readerListen, { backgroundColor: colors.transparentPurple }]}><Volume2 size={17} color={colors.secondary} /></TouchableOpacity>
          </View>
          {activeMaterial && <View style={{ flex: 1 }}>
            {(() => {
              const url = resolveMediaUrl(activeMaterial.fileUrl) || activeMaterial.externalUrl || '';
              const contentType = (activeMaterial.contentType || '').toLowerCase();
              const isPdf = contentType.includes('pdf') || activeMaterial.fileName?.toLowerCase().endsWith('.pdf') || url.toLowerCase().includes('.pdf');
              const viewerUrl = isPdf && Platform.OS === 'web' ? `https://docs.google.com/gview?embedded=1&url=${encodeURIComponent(url)}` : url;
              return Platform.OS === 'web'
                ? <iframe title={activeMaterial.title} src={viewerUrl} style={{ width: '100%', height: '100%', border: 0, backgroundColor: colors.surface } as any} />
                : <WebView source={{ uri: viewerUrl }} style={{ flex: 1, backgroundColor: colors.surface }} startInLoadingState renderLoading={() => <ActivityIndicator style={{ flex: 1 }} color={colors.primary} />} />;
            })()}
          </View>}
        </View>
      </Modal>
      <Modal visible={Boolean(renamingAttachment)} transparent animationType="fade" onRequestClose={() => setRenamingAttachment(null)}>
        <View style={styles.modalBackdrop}><View style={[styles.renameCard, { backgroundColor: colors.surface }]}><Text style={{ color: colors.textDefault, fontFamily: fonts.bold, fontSize: 16 }}>{isRtl ? 'تسمية الملف' : 'Name this file'}</Text><TextInput autoFocus value={attachmentName} onChangeText={setAttachmentName} placeholder={isRtl ? 'اكتب اسمًا واضحًا' : 'Enter a clear name'} placeholderTextColor={colors.textPlaceholder} style={[styles.inputFull, { width: '100%', backgroundColor: colors.inputBg, color: colors.textDefault, fontFamily: fonts.regular }]} /><View style={{ flexDirection: 'row', gap: 8 }}><TouchableOpacity onPress={() => setRenamingAttachment(null)} style={[styles.renameButton, { backgroundColor: colors.inputBg }]}><Text style={{ color: colors.textDefault, fontFamily: fonts.bold }}>{isRtl ? 'إلغاء' : 'Cancel'}</Text></TouchableOpacity><TouchableOpacity onPress={() => void renameAttachment()} style={[styles.renameButton, { backgroundColor: colors.primary }]}><Text style={{ color: colors.buttonText, fontFamily: fonts.bold }}>{isRtl ? 'حفظ الاسم' : 'Save name'}</Text></TouchableOpacity></View></View></View>
      </Modal>
      <Modal visible={Boolean(pendingUpload)} transparent animationType="fade" onRequestClose={() => setPendingUpload(null)}>
        <View style={styles.modalBackdrop}><View style={[styles.renameCard, { backgroundColor: colors.surface }]}><Text style={{ color: colors.textDefault, fontFamily: fonts.bold, fontSize: 16 }}>{isRtl ? 'سمّ الملف' : 'Name this file'}</Text><TextInput autoFocus value={uploadName} onChangeText={setUploadName} placeholder={isRtl ? 'اكتب اسمًا واضحًا' : 'Enter a clear name'} placeholderTextColor={colors.textPlaceholder} style={[styles.inputFull, { width: '100%', backgroundColor: colors.inputBg, color: colors.textDefault, fontFamily: fonts.regular }]} /><View style={{ flexDirection: 'row', gap: 8 }}><TouchableOpacity onPress={() => setPendingUpload(null)} style={[styles.renameButton, { backgroundColor: colors.inputBg }]}><Text style={{ color: colors.textDefault, fontFamily: fonts.bold }}>{isRtl ? 'إلغاء' : 'Cancel'}</Text></TouchableOpacity><TouchableOpacity onPress={() => void confirmUpload()} style={[styles.renameButton, { backgroundColor: colors.primary }]}><Text style={{ color: colors.buttonText, fontFamily: fonts.bold }}>{isRtl ? 'رفع الملف' : 'Upload'}</Text></TouchableOpacity></View></View></View>
      </Modal>
      <Modal visible={photoPickerVisible} transparent animationType="fade" onRequestClose={() => setPhotoPickerVisible(false)}>
        <TouchableOpacity style={styles.modalBackdrop} activeOpacity={1} onPress={() => setPhotoPickerVisible(false)}>
          <View style={[styles.renameCard, { backgroundColor: colors.surface, gap: 10 }]}>
            <Text style={{ color: colors.textDefault, fontFamily: fonts.bold, fontSize: 16, textAlign: isRtl ? 'right' : 'left' }}>
              {isRtl ? 'رفع صورة' : 'Upload Photo'}
            </Text>
            <Text style={{ color: colors.textMuted, fontFamily: fonts.regular, fontSize: 13, textAlign: isRtl ? 'right' : 'left' }}>
              {isRtl ? 'اختار عاوز تصور بالكاميرا ولا تختار صورة من المعرض' : 'Choose whether to take a new photo or pick one from your gallery'}
            </Text>
            <TouchableOpacity
              onPress={() => {
                setPhotoPickerVisible(false);
                void handlePickImage(true);
              }}
              style={[styles.photoOptionBtn, { backgroundColor: colors.transparentCyan, flexDirection: isRtl ? 'row-reverse' : 'row' }]}
            >
              <Camera size={18} color={colors.primary} />
              <Text style={{ color: colors.primary, fontFamily: fonts.bold, fontSize: 14 }}>{t.workspace.takePhoto}</Text>
            </TouchableOpacity>
            <TouchableOpacity
              onPress={() => {
                setPhotoPickerVisible(false);
                void handlePickImage(false);
              }}
              style={[styles.photoOptionBtn, { backgroundColor: colors.transparentPurple, flexDirection: isRtl ? 'row-reverse' : 'row' }]}
            >
              <ImageIcon size={18} color={colors.secondary} />
              <Text style={{ color: colors.secondary, fontFamily: fonts.bold, fontSize: 14 }}>{t.workspace.pickPhoto}</Text>
            </TouchableOpacity>
            <TouchableOpacity
              onPress={() => setPhotoPickerVisible(false)}
              style={[styles.photoOptionBtn, { backgroundColor: colors.inputBg, justifyContent: 'center' }]}
            >
              <Text style={{ color: colors.textDefault, fontFamily: fonts.bold, fontSize: 14 }}>{isRtl ? 'إلغاء' : 'Cancel'}</Text>
            </TouchableOpacity>
          </View>
        </TouchableOpacity>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  header: {
    paddingHorizontal: 16,
    paddingBottom: 14,
    borderBottomWidth: 1,
    alignItems: 'center',
    gap: 10,
  },
  backBtn: {
    width: 38,
    height: 38,
    borderRadius: 12,
    justifyContent: 'center',
    alignItems: 'center',
  },
  saveBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 12,
  },
  scroll: { padding: 16, paddingBottom: 80, gap: 14 },
  sectionCard: {
    borderRadius: 20,
    borderWidth: 1,
    padding: 16,
    gap: 12,
  },
  sectionTitle: { fontSize: 15 },
  materialRow: {
    padding: 12,
    borderRadius: 14,
    alignItems: 'center',
    gap: 10,
  },
  notesArea: {
    borderRadius: 14,
    padding: 14,
    minHeight: 160,
    fontSize: 14,
    lineHeight: 22,
  },
  actionChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 10,
  },
  photoOptionBtn: {
    width: '100%',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderRadius: 12,
  },
  thumbWrap: { position: 'relative' },
  thumbImg: { width: 110, height: 110, borderRadius: 14 },
  captionRow: { width: 110, flexDirection: 'row', alignItems: 'center', gap: 4, padding: 5, borderBottomLeftRadius: 12, borderBottomRightRadius: 12 },
  deleteBadge: {
    position: 'absolute',
    top: 6,
    right: 6,
    backgroundColor: 'rgba(0,0,0,0.65)',
    padding: 5,
    borderRadius: 10,
  },
  audioRow: {
    padding: 12,
    borderRadius: 14,
    alignItems: 'center',
    gap: 10,
  },
  playBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    justifyContent: 'center',
    alignItems: 'center',
  },
  inputFull: {
    borderRadius: 12,
    paddingHorizontal: 12,
    height: 42,
    fontSize: 13,
  },
  addLinkBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 14,
    borderRadius: 12,
    height: 42,
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.92)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 16,
  },
  fullImage: { width: '100%', height: '80%' },
  materialIcon: { width: 38, height: 38, borderRadius: 12, justifyContent: 'center', alignItems: 'center' },
  materialAction: { minHeight: 36, paddingHorizontal: 12, borderRadius: 10, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6 },
  readerHeader: { minHeight: 58, paddingHorizontal: 14, paddingVertical: 10, alignItems: 'center', gap: 10, borderBottomWidth: 1 },
  readerBack: { width: 36, height: 36, borderRadius: 11, alignItems: 'center', justifyContent: 'center' },
  readerListen: { width: 38, height: 38, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  renameCard: { width: '90%', borderRadius: 18, padding: 18, gap: 14 },
  renameButton: { flex: 1, minHeight: 40, borderRadius: 11, alignItems: 'center', justifyContent: 'center' },
});
