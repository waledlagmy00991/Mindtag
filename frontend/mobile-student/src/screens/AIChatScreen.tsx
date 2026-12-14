import React, { useEffect, useRef, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  FlatList,
  TextInput,
  KeyboardAvoidingView,
  Platform,
  ActivityIndicator,
  Image,
  Alert,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import * as ImagePicker from 'expo-image-picker';
import {
  ArrowUp,
  Bot,
  ChevronDown,
  RotateCcw,
  ImagePlus,
  X,
  Clock,
  MapPin,
  Pin,
  Check,
  ScanLine,
  FolderOpen,
  Calendar,
  ShieldCheck,
} from 'lucide-react-native';
import { useSelector } from 'react-redux';
import { RootStackParamList } from '../../App';
import { RootState } from '../store';
import { usePreferences } from '../context/PreferencesContext';
import {
  mobileAssistantApi,
  resolveMobileAssetUrl,
  type MobileAssistantAttachment,
  type MobileAssistantContext,
  type MobileAssistantMessage,
  type MobileAssistantRichBlock,
  type MobilePendingAction,
} from '../api/assistantApi';

type AIChatScreenNavigationProp = NativeStackNavigationProp<RootStackParamList, 'AIChat'>;

interface Props {
  navigation: AIChatScreenNavigationProp;
}

const FormattedText = ({
  content,
  color,
  boldFont,
  regularFont,
  isRtl,
}: {
  content: string;
  color: string;
  boldFont: string;
  regularFont: string;
  isRtl: boolean;
}) => {
  const tokens = content.split(/(\*\*[^*]+\*\*|`[^`]+`)/g);
  return (
    <Text style={{ color, fontFamily: regularFont, fontSize: 13.5, lineHeight: 20.5, textAlign: isRtl ? 'right' : 'left' }}>
      {tokens.map((tok, i) => {
        if ((tok.startsWith('**') && tok.endsWith('**') && tok.length > 4) ||
            (tok.startsWith('`') && tok.endsWith('`') && tok.length > 2)) {
          return (
            <Text key={i} style={{ fontFamily: boldFont }}>
              {tok.startsWith('**') ? tok.slice(2, -2) : tok.slice(1, -1)}
            </Text>
          );
        }
        return tok;
      })}
    </Text>
  );
};

export default function AIChatScreen({ navigation }: Props) {
  const insets = useSafeAreaInsets();
  const user = useSelector((state: RootState) => state.auth.user);
  const { colors, fonts, isRtl } = usePreferences();

  const [ctx, setCtx] = useState<MobileAssistantContext | null>(null);
  const [conversationId, setConversationId] = useState<string | null>(null);
  const [messages, setMessages] = useState<MobileAssistantMessage[]>([]);
  const [input, setInput] = useState('');
  const [attachments, setAttachments] = useState<MobileAssistantAttachment[]>([]);
  const [uploading, setUploading] = useState(false);
  const [sending, setSending] = useState(false);
  const [actionBusyId, setActionBusyId] = useState<string | null>(null);

  const listRef = useRef<FlatList<MobileAssistantMessage>>(null);

  const loadContext = async () => {
    try {
      const data = await mobileAssistantApi.getContext(isRtl ? 'ar' : 'en');
      setCtx(data);
    } catch {
      // Fallback to store user info cleanly if offline
    }
  };

  useEffect(() => {
    loadContext();
  }, [isRtl]);

  const displayName = ctx?.preferredName || user?.fullName?.split(' ')[0] || (isRtl ? 'يا بطل' : 'Student');
  const suggestions = ctx?.suggestedPrompts?.length
    ? ctx.suggestedPrompts
    : isRtl
      ? [
          'المحاضرة الجاية امتى وفي قاعة ايه؟',
          'حضرت كام مرة وغبت كام مرة في موادي؟',
          'ايه آخر منشور وأهم منشور مثبت؟',
          'اعرض تفاصيلي ومجلدات موادي',
        ]
      : [
          'When and where is my next lecture?',
          'How many times did I attend or miss?',
          'Show the latest & important pinned posts',
          'Show my profile & course materials',
        ];

  const handlePickImage = async () => {
    try {
      const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!perm.granted) {
        Alert.alert(
          isRtl ? 'الصلاحية مطلوبة' : 'Permission Needed',
          isRtl ? 'اسمح بالوصول للصور لإرفاق صورة في الشات.' : 'Allow photo library access to attach an image.'
        );
        return;
      }
      const picked = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        quality: 0.75,
      });
      if (picked.canceled || !picked.assets?.[0]) return;
      const asset = picked.assets[0];
      setUploading(true);
      const uploaded = await mobileAssistantApi.uploadImage(
        asset.uri,
        asset.fileName || `photo_${Date.now()}.jpg`,
        asset.mimeType || 'image/jpeg'
      );
      setAttachments(prev => [...prev, uploaded]);
    } catch {
      Alert.alert(isRtl ? 'تعذر الرفع' : 'Upload Failed', isRtl ? 'حدث خطأ أثناء رفع الصورة.' : 'Could not upload image.');
    } finally {
      setUploading(false);
    }
  };

  const handleSend = async (overrideText?: string) => {
    const trimmed = (overrideText ?? input).trim();
    const attsToSend = overrideText ? [] : attachments;
    if ((!trimmed && attsToSend.length === 0) || sending) return;

    if (!overrideText) {
      setInput('');
      setAttachments([]);
    }

    const tempId = `temp-${Date.now()}`;
    const optimistic: MobileAssistantMessage = {
      id: tempId,
      role: 'user',
      content: trimmed,
      attachments: attsToSend,
      createdAt: new Date().toISOString(),
    };
    setMessages(prev => [...prev, optimistic]);
    setSending(true);
    setTimeout(() => listRef.current?.scrollToEnd({ animated: true }), 80);

    try {
      const res = await mobileAssistantApi.chat({
        message: trimmed,
        conversationId,
        preferredLanguage: isRtl ? 'ar' : 'en',
        attachments: attsToSend,
      });
      setConversationId(res.conversationId);
      setMessages(prev => [...prev.filter(m => m.id !== tempId), res.userMessage, res.assistantMessage]);
      if (res.updatedPreferredName && ctx) {
        setCtx({ ...ctx, preferredName: res.updatedPreferredName });
      }
      setTimeout(() => listRef.current?.scrollToEnd({ animated: true }), 100);
    } catch (err: any) {
      const errTxt = err?.response?.data?.error?.message || (isRtl ? 'تعذر الاتصال بالسيرفر الآن.' : 'Could not reach assistant right now.');
      setMessages(prev => [
        ...prev,
        {
          id: `err-${Date.now()}`,
          role: 'assistant',
          content: errTxt,
          createdAt: new Date().toISOString(),
        },
      ]);
    } finally {
      setSending(false);
    }
  };

  const handleActionDecision = async (actionId: string, decision: 'confirm' | 'cancel') => {
    setActionBusyId(actionId);
    try {
      if (decision === 'confirm') {
        const res = await mobileAssistantApi.confirmAction(actionId);
        setMessages(prev => {
          const updated = prev.map(m =>
            m.pendingAction?.id === actionId
              ? { ...m, pendingAction: { ...m.pendingAction, status: res.status, resultMessage: res.message } }
              : m
          );
          return res.followUpMessage ? [...updated, res.followUpMessage] : updated;
        });
      } else {
        const res = await mobileAssistantApi.cancelAction(actionId);
        setMessages(prev =>
          prev.map(m =>
            m.pendingAction?.id === actionId
              ? { ...m, pendingAction: { ...m.pendingAction, status: res.status, resultMessage: res.message } }
              : m
          )
        );
      }
    } catch {
      Alert.alert(isRtl ? 'خطأ' : 'Error', isRtl ? 'تعذر تنفيذ الإجراء.' : 'Action failed.');
    } finally {
      setActionBusyId(null);
    }
  };

  const handleReset = () => {
    setConversationId(null);
    setMessages([]);
    setAttachments([]);
    setInput('');
  };

  const renderRichBlock = (block: MobileAssistantRichBlock, idx: number) => {
    if (block.type === 'student_schedule' && block.data) {
      const next = block.data.nextLecture;
      const activeLive: any[] = block.data.activeLiveSessions || [];
      const docSlots: any[] = block.data.availableDoctorSchedules || [];
      return (
        <View key={idx} style={[styles.richCard, { backgroundColor: colors.background, borderColor: colors.border }]}>
          {activeLive.length > 0 && (
            <TouchableOpacity
              onPress={() => navigation.navigate('ScanQR')}
              style={[styles.liveAlert, { backgroundColor: `${colors.success}18`, borderColor: colors.success }]}
            >
              <ScanLine size={16} color={colors.success} />
              <Text style={{ color: colors.success, fontFamily: fonts.bold, fontSize: 12, flex: 1 }}>
                {isRtl ? `جلسة QR مفتوحة الآن: ${activeLive[0].courseCode} — اضغط للمسح` : `Live QR Open: ${activeLive[0].courseCode} — Tap to Scan`}
              </Text>
            </TouchableOpacity>
          )}

          {next ? (
            <View style={{ gap: 6 }}>
              <Text style={{ color: colors.textMuted, fontFamily: fonts.bold, fontSize: 10.5 }}>
                {isRtl ? 'المحاضرة القادمة' : 'NEXT CLASS'}
              </Text>
              <Text style={{ color: colors.textDefault, fontFamily: fonts.extraBold, fontSize: 15 }}>
                {next.subjectName}
              </Text>
              <View style={[styles.metaRow, { flexDirection: isRtl ? 'row-reverse' : 'row' }]}>
                <Clock size={12.5} color={colors.textMuted} />
                <Text style={{ color: colors.textDefault, fontFamily: fonts.semiBold, fontSize: 12 }}>
                  {next.startTime} - {next.endTime}
                </Text>
                <MapPin size={12.5} color={colors.textMuted} />
                <Text style={{ color: colors.textMuted, fontFamily: fonts.medium, fontSize: 12 }}>
                  {next.room || (isRtl ? 'قاعة غير محددة' : 'Room TBA')}
                </Text>
              </View>
            </View>
          ) : docSlots.length > 0 ? (
            <View style={{ gap: 8 }}>
              <Text style={{ color: colors.textMuted, fontFamily: fonts.bold, fontSize: 11 }}>
                {isRtl ? 'المواعيد المتاحة من الدكاترة' : 'DOCTOR-PROVIDED SLOTS'}
              </Text>
              {docSlots.slice(0, 3).map((s: any, i: number) => (
                <View key={i} style={[styles.miniItem, { backgroundColor: colors.surface, borderColor: colors.border }]}>
                  <Text style={{ color: colors.textDefault, fontFamily: fonts.bold, fontSize: 12.5 }}>
                    {s.courseCode} · {s.day}
                  </Text>
                  <Text style={{ color: colors.textMuted, fontFamily: fonts.medium, fontSize: 11.5 }}>
                    {s.startTime} - {s.endTime} · {s.room}
                  </Text>
                </View>
              ))}
              <TouchableOpacity
                onPress={() => navigation.navigate('ScheduleLecture')}
                style={[styles.cardCtaBtn, { backgroundColor: colors.primary }]}
              >
                <Calendar size={14} color={colors.buttonText} />
                <Text style={{ color: colors.buttonText, fontFamily: fonts.bold, fontSize: 12 }}>
                  {isRtl ? 'اختيار موعد وإضافته لجدولي' : 'Pick a Class Time'}
                </Text>
              </TouchableOpacity>
            </View>
          ) : null}
        </View>
      );
    }

    if (block.type === 'student_attendance_self' && block.data) {
      const courses: any[] = block.data.courses || [];
      return (
        <View key={idx} style={[styles.richCard, { backgroundColor: colors.background, borderColor: colors.border }]}>
          <Text style={{ color: colors.textMuted, fontFamily: fonts.bold, fontSize: 11 }}>
            {block.title}
          </Text>
          {courses.map((c: any) => {
            const riskColor = c.riskStatus === 'Danger' ? colors.danger : c.riskStatus === 'Warning' ? colors.warning : colors.success;
            return (
              <View key={c.courseId} style={[styles.miniItem, { backgroundColor: colors.surface, borderColor: colors.border, gap: 6 }]}>
                <View style={{ flexDirection: isRtl ? 'row-reverse' : 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                  <Text style={{ color: colors.textDefault, fontFamily: fonts.bold, fontSize: 13 }}>
                    {c.courseCode} — {c.courseName}
                  </Text>
                  <Text style={{ color: riskColor, fontFamily: fonts.extraBold, fontSize: 12 }}>
                    {c.attendanceRate}%
                  </Text>
                </View>
                <Text style={{ color: colors.textMuted, fontFamily: fonts.regular, fontSize: 11.5, textAlign: isRtl ? 'right' : 'left' }}>
                  {isRtl
                    ? `حضر: ${c.attendedCount}/${c.totalSessions} · تأخير: ${c.lateCount} · غياب: ${c.missedCount}/${c.absenceLimit}`
                    : `Attended: ${c.attendedCount}/${c.totalSessions} · Late: ${c.lateCount} · Missed: ${c.missedCount}/${c.absenceLimit}`}
                </Text>
              </View>
            );
          })}
        </View>
      );
    }

    if (block.type === 'student_posts' && Array.isArray(block.data)) {
      return (
        <View key={idx} style={[styles.richCard, { backgroundColor: colors.background, borderColor: colors.border }]}>
          <Text style={{ color: colors.textMuted, fontFamily: fonts.bold, fontSize: 11 }}>{block.title}</Text>
          {block.data.slice(0, 4).map((p: any) => (
            <TouchableOpacity
              key={p.id}
              activeOpacity={0.85}
              onPress={() => navigation.navigate('Announcement', { announcementId: p.id })}
              style={[styles.miniItem, { backgroundColor: colors.surface, borderColor: colors.border, gap: 4 }]}
            >
              <View style={{ flexDirection: isRtl ? 'row-reverse' : 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                <Text style={{ color: colors.textMuted, fontFamily: fonts.bold, fontSize: 10.5 }}>{p.category}</Text>
                {p.isPinned && <Pin size={12} color={colors.warning} />}
              </View>
              <Text style={{ color: colors.textDefault, fontFamily: fonts.bold, fontSize: 13, textAlign: isRtl ? 'right' : 'left' }}>
                {p.title}
              </Text>
              <Text numberOfLines={2} style={{ color: colors.textMuted, fontFamily: fonts.regular, fontSize: 11.5, textAlign: isRtl ? 'right' : 'left' }}>
                {p.body}
              </Text>
            </TouchableOpacity>
          ))}
        </View>
      );
    }

    if (block.type === 'student_materials' && Array.isArray(block.data)) {
      return (
        <View key={idx} style={[styles.richCard, { backgroundColor: colors.background, borderColor: colors.border }]}>
          <Text style={{ color: colors.textMuted, fontFamily: fonts.bold, fontSize: 11 }}>{block.title}</Text>
          {block.data.slice(0, 5).map((f: any) => (
            <View key={f.folderId} style={[styles.miniItem, { backgroundColor: colors.surface, borderColor: colors.border, flexDirection: isRtl ? 'row-reverse' : 'row', alignItems: 'center', gap: 10 }]}>
              <FolderOpen size={16} color={colors.textDefault} />
              <View style={{ flex: 1 }}>
                <Text style={{ color: colors.textDefault, fontFamily: fonts.bold, fontSize: 12.5, textAlign: isRtl ? 'right' : 'left' }}>
                  {f.courseCode} · {f.folderName}
                </Text>
                <Text style={{ color: colors.textMuted, fontFamily: fonts.regular, fontSize: 11, textAlign: isRtl ? 'right' : 'left' }}>
                  {f.materialsCount} {isRtl ? 'ملف متاح' : 'files'}
                </Text>
              </View>
            </View>
          ))}
        </View>
      );
    }

    if (block.type === 'student_profile' && block.data) {
      const p = block.data;
      return (
        <View key={idx} style={[styles.richCard, { backgroundColor: colors.background, borderColor: colors.border }]}>
          <Text style={{ color: colors.textDefault, fontFamily: fonts.extraBold, fontSize: 14, textAlign: isRtl ? 'right' : 'left' }}>
            {p.fullName} ({p.studentId})
          </Text>
          <Text style={{ color: colors.textMuted, fontFamily: fonts.medium, fontSize: 12, textAlign: isRtl ? 'right' : 'left' }}>
            {p.department} · {isRtl ? `الفرقة ${p.year}` : `Year ${p.year}`} · {p.sectionGroup}
          </Text>
        </View>
      );
    }

    return null;
  };

  const renderPendingAction = (action: MobilePendingAction) => {
    const isPending = action.status === 'Pending';
    const busy = actionBusyId === action.id;
    return (
      <View style={[styles.richCard, { backgroundColor: colors.background, borderColor: colors.primary }]}>
        <View style={{ flexDirection: isRtl ? 'row-reverse' : 'row', alignItems: 'center', gap: 6 }}>
          <ShieldCheck size={15} color={colors.textDefault} />
          <Text style={{ color: colors.textDefault, fontFamily: fonts.bold, fontSize: 13 }}>{action.summaryTitle}</Text>
        </View>
        {Object.entries(action.details || {}).map(([k, v]) => (
          <Text key={k} style={{ color: colors.textMuted, fontFamily: fonts.medium, fontSize: 12, textAlign: isRtl ? 'right' : 'left' }}>
            {k}: <Text style={{ color: colors.textDefault, fontFamily: fonts.bold }}>{v}</Text>
          </Text>
        ))}
        {isPending ? (
          <View style={{ flexDirection: isRtl ? 'row-reverse' : 'row', gap: 8, marginTop: 4 }}>
            <TouchableOpacity
              disabled={busy}
              onPress={() => handleActionDecision(action.id, 'confirm')}
              style={[styles.cardCtaBtn, { flex: 1, backgroundColor: colors.primary }]}
            >
              {busy ? <ActivityIndicator size="small" color={colors.buttonText} /> : <Check size={14} color={colors.buttonText} />}
              <Text style={{ color: colors.buttonText, fontFamily: fonts.bold, fontSize: 12.5 }}>
                {isRtl ? 'تأكيد وإضافة' : 'Confirm'}
              </Text>
            </TouchableOpacity>
            <TouchableOpacity
              disabled={busy}
              onPress={() => handleActionDecision(action.id, 'cancel')}
              style={[styles.cardCtaBtn, { backgroundColor: colors.surface, borderColor: colors.border, borderWidth: 1, paddingHorizontal: 14 }]}
            >
              <Text style={{ color: colors.textMuted, fontFamily: fonts.semiBold, fontSize: 12.5 }}>
                {isRtl ? 'إلغاء' : 'Cancel'}
              </Text>
            </TouchableOpacity>
          </View>
        ) : action.resultMessage ? (
          <Text style={{ color: colors.success, fontFamily: fonts.semiBold, fontSize: 12 }}>{action.resultMessage}</Text>
        ) : null}
      </View>
    );
  };

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      <View
        style={[
          styles.header,
          {
            paddingTop: Math.max(insets.top, 14),
            borderBottomColor: colors.border,
            backgroundColor: colors.background,
            flexDirection: isRtl ? 'row-reverse' : 'row',
          },
        ]}
      >
        <TouchableOpacity
          onPress={() => navigation.goBack()}
          style={[styles.iconBtn, { backgroundColor: colors.surface, borderColor: colors.border }]}
        >
          <ChevronDown size={20} color={colors.textDefault} />
        </TouchableOpacity>

        <View style={[styles.headerCenter, { flexDirection: isRtl ? 'row-reverse' : 'row' }]}>
          <View style={[styles.botBadge, { backgroundColor: colors.primary }]}>
            <Bot size={17} color={colors.buttonText} strokeWidth={2.1} />
          </View>
          <View style={{ alignItems: isRtl ? 'flex-end' : 'flex-start' }}>
            <Text style={{ color: colors.textDefault, fontFamily: fonts.extraBold, fontSize: 15.5 }}>
              {isRtl ? 'مساعد الطالب الذكي' : 'Student Copilot'}
            </Text>
            <View style={{ flexDirection: isRtl ? 'row-reverse' : 'row', alignItems: 'center', gap: 5 }}>
              <View style={[styles.onlineDot, { backgroundColor: colors.success }]} />
              <Text style={{ color: colors.textMuted, fontFamily: fonts.medium, fontSize: 11.5 }}>
                {isRtl ? `متصل · ${displayName}` : `Online · ${displayName}`}
              </Text>
            </View>
          </View>
        </View>

        <TouchableOpacity
          onPress={handleReset}
          style={[styles.iconBtn, { backgroundColor: colors.surface, borderColor: colors.border }]}
        >
          <RotateCcw size={16} color={colors.textDefault} />
        </TouchableOpacity>
      </View>

      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      >
        <FlatList
          ref={listRef}
          data={messages}
          keyExtractor={item => item.id}
          contentContainerStyle={styles.messagesList}
          showsVerticalScrollIndicator={false}
          onContentSizeChange={() => listRef.current?.scrollToEnd({ animated: true })}
          ListHeaderComponent={
            messages.length === 0 ? (
              <View style={[styles.welcomeBox, { backgroundColor: colors.surface, borderColor: colors.border }]}>
                <Text style={{ color: colors.textDefault, fontFamily: fonts.extraBold, fontSize: 16, textAlign: isRtl ? 'right' : 'left' }}>
                  {isRtl ? `أهلاً ${displayName}!` : `Hi ${displayName}!`}
                </Text>
                <Text style={{ color: colors.textMuted, fontFamily: fonts.regular, fontSize: 13.5, lineHeight: 20, textAlign: isRtl ? 'right' : 'left' }}>
                  {isRtl
                    ? 'أنا مساعدك الشخصي في Mindtag. اسألني عن محاضرتك الجاية والقاعة، عدد مرات حضورك وغيابك، آخر وأهم المنشورات، أو ملفات موادك.'
                    : 'I know your schedule, next lecture hall, attendance margin, course materials, and campus announcements. Ask anything below.'}
                </Text>
              </View>
            ) : null
          }
          renderItem={({ item }) => {
            const isUser = item.role === 'user';
            return (
              <View
                style={[
                  styles.msgRow,
                  {
                    justifyContent: isUser
                      ? isRtl ? 'flex-start' : 'flex-end'
                      : isRtl ? 'flex-end' : 'flex-start',
                  },
                ]}
              >
                <View
                  style={[
                    styles.bubble,
                    isUser
                      ? { backgroundColor: colors.primary, borderColor: colors.primary }
                      : { backgroundColor: colors.surface, borderColor: colors.border },
                  ]}
                >
                  {Array.isArray(item.attachments) && item.attachments.length > 0 && (
                    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: 6 }}>
                      {item.attachments.map((att, i) => (
                        <Image
                          key={i}
                          source={{ uri: resolveMobileAssetUrl(att.url) }}
                          style={{ width: 120, height: 90, borderRadius: 10 }}
                          resizeMode="cover"
                        />
                      ))}
                    </View>
                  )}

                  {item.content ? (
                    <FormattedText
                      content={item.content}
                      color={isUser ? colors.buttonText : colors.textDefault}
                      boldFont={fonts.bold}
                      regularFont={fonts.regular}
                      isRtl={isRtl}
                    />
                  ) : null}

                  {Array.isArray(item.richBlocks) && item.richBlocks.map((b, i) => renderRichBlock(b, i))}
                  {item.pendingAction && renderPendingAction(item.pendingAction)}
                </View>
              </View>
            );
          }}
          ListFooterComponent={
            <>
              {sending && (
                <View style={[styles.msgRow, { justifyContent: isRtl ? 'flex-end' : 'flex-start', marginTop: 8 }]}>
                  <View style={[styles.bubble, { backgroundColor: colors.surface, borderColor: colors.border, flexDirection: 'row', alignItems: 'center', gap: 8 }]}>
                    <ActivityIndicator size="small" color={colors.primary} />
                    <Text style={{ color: colors.textMuted, fontFamily: fonts.medium, fontSize: 12 }}>
                      {isRtl ? 'جاري التحقق من بياناتك...' : 'Checking your records...'}
                    </Text>
                  </View>
                </View>
              )}

              <View style={styles.suggestionsWrap}>
                <Text style={{ color: colors.textMuted, fontFamily: fonts.bold, fontSize: 11, textAlign: isRtl ? 'right' : 'left' }}>
                  {isRtl ? 'أسئلة سريعة' : 'QUICK PROMPTS'}
                </Text>
                <View style={[styles.suggestionsGrid, { flexDirection: isRtl ? 'row-reverse' : 'row' }]}>
                  {suggestions.map(prompt => (
                    <TouchableOpacity
                      key={prompt}
                      activeOpacity={0.82}
                      onPress={() => handleSend(prompt)}
                      style={[styles.suggestionChip, { backgroundColor: colors.surface, borderColor: colors.border }]}
                    >
                      <Text style={{ color: colors.textDefault, fontFamily: fonts.semiBold, fontSize: 12.5 }}>
                        {prompt}
                      </Text>
                    </TouchableOpacity>
                  ))}
                </View>
              </View>
            </>
          }
        />

        <View
          style={[
            styles.composerWrap,
            {
              backgroundColor: colors.background,
              borderTopColor: colors.border,
              paddingBottom: Math.max(insets.bottom, 12),
            },
          ]}
        >
          {attachments.length > 0 && (
            <View style={{ flexDirection: isRtl ? 'row-reverse' : 'row', gap: 8, marginBottom: 8 }}>
              {attachments.map((att, idx) => (
                <View key={idx} style={{ position: 'relative' }}>
                  <Image
                    source={{ uri: resolveMobileAssetUrl(att.url) }}
                    style={{ width: 56, height: 56, borderRadius: 10, borderWidth: 1, borderColor: colors.border }}
                  />
                  <TouchableOpacity
                    onPress={() => setAttachments(prev => prev.filter((_, i) => i !== idx))}
                    style={[styles.removeAttBtn, { backgroundColor: colors.danger }]}
                  >
                    <X size={11} color="#FFF" />
                  </TouchableOpacity>
                </View>
              ))}
            </View>
          )}

          <View
            style={[
              styles.inputContainer,
              {
                backgroundColor: colors.surface,
                borderColor: colors.border,
                flexDirection: isRtl ? 'row-reverse' : 'row',
              },
            ]}
          >
            <TouchableOpacity
              disabled={uploading}
              onPress={handlePickImage}
              style={{ padding: 6 }}
            >
              {uploading ? <ActivityIndicator size="small" color={colors.primary} /> : <ImagePlus size={19} color={colors.textMuted} />}
            </TouchableOpacity>

            <TextInput
              style={[
                styles.textInput,
                {
                  color: colors.textDefault,
                  fontFamily: fonts.regular,
                  textAlign: isRtl ? 'right' : 'left',
                },
              ]}
              placeholder={isRtl ? 'اسأل عن محاضرتك، حضورك، أو المنشورات...' : 'Ask about classes, attendance, or posts...'}
              placeholderTextColor={colors.textPlaceholder}
              value={input}
              onChangeText={setInput}
              multiline
              maxLength={500}
            />

            <TouchableOpacity
              activeOpacity={0.85}
              disabled={(!input.trim() && attachments.length === 0) || sending}
              onPress={() => handleSend()}
              style={[
                styles.sendBtn,
                {
                  backgroundColor: (input.trim() || attachments.length > 0) && !sending ? colors.primary : colors.surfaceElevated,
                },
              ]}
            >
              <ArrowUp
                size={18}
                color={(input.trim() || attachments.length > 0) && !sending ? colors.buttonText : colors.textPlaceholder}
                strokeWidth={2.3}
              />
            </TouchableOpacity>
          </View>
        </View>
      </KeyboardAvoidingView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  header: {
    paddingHorizontal: 16,
    paddingBottom: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  iconBtn: {
    width: 38,
    height: 38,
    borderRadius: 11,
    borderWidth: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  headerCenter: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
  },
  botBadge: {
    width: 34,
    height: 34,
    borderRadius: 10,
    justifyContent: 'center',
    alignItems: 'center',
  },
  onlineDot: { width: 7, height: 7, borderRadius: 3.5 },
  messagesList: { paddingHorizontal: 16, paddingTop: 16, paddingBottom: 16, gap: 10 },
  welcomeBox: {
    borderRadius: 16,
    borderWidth: 1,
    padding: 16,
    gap: 6,
    marginBottom: 8,
  },
  msgRow: { flexDirection: 'row', width: '100%' },
  bubble: {
    maxWidth: '90%',
    borderRadius: 16,
    borderWidth: 1,
    paddingHorizontal: 14,
    paddingVertical: 11,
    gap: 8,
  },
  richCard: {
    borderRadius: 12,
    borderWidth: 1,
    padding: 12,
    gap: 8,
    marginTop: 4,
  },
  miniItem: {
    borderRadius: 10,
    borderWidth: 1,
    padding: 10,
  },
  metaRow: { alignItems: 'center', gap: 6, flexWrap: 'wrap' },
  liveAlert: {
    borderRadius: 10,
    borderWidth: 1,
    padding: 10,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  cardCtaBtn: {
    height: 38,
    borderRadius: 10,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  suggestionsWrap: { marginTop: 16, gap: 8 },
  suggestionsGrid: { flexWrap: 'wrap', gap: 8 },
  suggestionChip: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 10,
    borderWidth: 1,
  },
  composerWrap: {
    paddingHorizontal: 16,
    paddingTop: 10,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  inputContainer: {
    minHeight: 48,
    maxHeight: 110,
    borderRadius: 14,
    borderWidth: 1,
    paddingHorizontal: 10,
    paddingVertical: 6,
    alignItems: 'flex-end',
    gap: 6,
  },
  textInput: { flex: 1, fontSize: 14, paddingVertical: 6 },
  sendBtn: {
    width: 34,
    height: 34,
    borderRadius: 10,
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 1,
  },
  removeAttBtn: {
    position: 'absolute',
    top: -4,
    right: -4,
    width: 18,
    height: 18,
    borderRadius: 9,
    justifyContent: 'center',
    alignItems: 'center',
  },
});
