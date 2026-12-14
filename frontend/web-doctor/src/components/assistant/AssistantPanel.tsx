import { useCallback, useEffect, useRef, useState, type ChangeEvent, type ClipboardEvent, type KeyboardEvent, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import {
  Bot,
  Send,
  ShieldCheck,
  Plus,
  CheckCircle2,
  XCircle,
  Maximize2,
  X,
  History,
  Trash2,
  AlertTriangle,
  ExternalLink,
  Loader2,
  Copy,
  Check,
  SlidersHorizontal,
  Building2,
  Megaphone,
  Users,
  BookOpen,
  UserCheck,
  Mic,
  Square,
  ImagePlus,
  Brain,
} from 'lucide-react';
import {
  assistantApi,
  resolveAssistantAssetUrl,
  type AssistantAttachment,
  type AssistantContextInfo,
  type AssistantConversationSummary,
  type AssistantMemoryInfo,
  type AssistantMessage,
  type AssistantRichBlock,
  type PendingActionCard,
} from '../../api/assistantApi';
import { usePreferencesStore } from '../../store/preferencesStore';
import { getApiErrorMessage } from '../../api/errors';

type SpeechRecognitionResultEvent = { results: ArrayLike<ArrayLike<{ transcript: string }>> };
type SpeechRecognitionErrorEvent = { error?: string };
type SpeechRecognitionLike = {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((event: SpeechRecognitionResultEvent) => void) | null;
  onerror: ((event: SpeechRecognitionErrorEvent) => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
};

type RecordValue = Record<string, unknown>;
function isRecord(value: unknown): value is RecordValue {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
function records(value: unknown): RecordValue[] {
  return Array.isArray(value) ? value.filter(isRecord) : [];
}
function stringValue(value: unknown, fallback = ''): string {
  return typeof value === 'string' || typeof value === 'number' ? String(value) : fallback;
}
function numberValue(value: unknown): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : 0;
}
function displayValue(value: unknown): string | number {
  return typeof value === 'string' || typeof value === 'number' ? value : '';
}

interface AssistantPanelProps {
  mode: 'drawer' | 'full';
  onClose?: () => void;
  onExpandFullPage?: () => void;
}

function FormattedMessageText({ content }: { content: string }) {
  const lines = content.split(/\r?\n/);

  const renderInline = (line: string): ReactNode[] => {
    const tokens = line.split(/(\*\*[^*]+\*\*|`[^`]+`)/g);
    return tokens.map((tok, i) => {
      if (tok.startsWith('**') && tok.endsWith('**') && tok.length > 4) {
        return (
          <strong key={i} className="font-bold text-textMain">
            {tok.slice(2, -2)}
          </strong>
        );
      }
      if (tok.startsWith('`') && tok.endsWith('`') && tok.length > 2) {
        return (
          <code key={i} className="px-1.5 py-0.5 rounded bg-surfaceMuted text-xs font-mono text-primary">
            {tok.slice(1, -1)}
          </code>
        );
      }
      return tok;
    });
  };

  return (
    <div className="space-y-1.5 text-[13.5px] leading-relaxed">
      {lines.map((line, idx) => {
        const trimmed = line.trim();
        if (!trimmed) return <div key={idx} className="h-1" />;

        const headingMatch = trimmed.match(/^#{1,3}\s+(.*)$/);
        if (headingMatch) {
          return (
            <h4 key={idx} className="text-sm font-extrabold text-textMain pt-1">
              {renderInline(headingMatch[1])}
            </h4>
          );
        }

        const bulletMatch = trimmed.match(/^(?:•|-|\*)\s+(.*)$/);
        if (bulletMatch) {
          return (
            <div key={idx} className="flex items-start gap-2 ps-1">
              <span className="mt-2 w-1.5 h-1.5 rounded-full bg-primary shrink-0" />
              <span className="flex-1">{renderInline(bulletMatch[1])}</span>
            </div>
          );
        }

        const numMatch = trimmed.match(/^(\d+)[.)]\s+(.*)$/);
        if (numMatch) {
          return (
            <div key={idx} className="flex items-start gap-2 ps-1">
              <span className="text-xs font-bold text-primary mt-0.5 shrink-0">{numMatch[1]}.</span>
              <span className="flex-1">{renderInline(numMatch[2])}</span>
            </div>
          );
        }

        return <p key={idx}>{renderInline(line)}</p>;
      })}
    </div>
  );
}

const fileToCompressedBase64 = (file: File): Promise<string> =>
  new Promise(resolve => {
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const maxSide = 1024;
        const scale = Math.min(1, maxSide / Math.max(img.width, img.height));
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.round(img.width * scale));
        canvas.height = Math.max(1, Math.round(img.height * scale));
        const ctx2d = canvas.getContext('2d');
        if (!ctx2d) {
          resolve(typeof reader.result === 'string' ? reader.result : '');
          return;
        }
        ctx2d.drawImage(img, 0, 0, canvas.width, canvas.height);
        resolve(canvas.toDataURL('image/jpeg', 0.82));
      };
      img.onerror = () => resolve(typeof reader.result === 'string' ? reader.result : '');
      img.src = typeof reader.result === 'string' ? reader.result : '';
    };
    reader.onerror = () => resolve('');
    reader.readAsDataURL(file);
  });

export default function AssistantPanel({ mode, onClose, onExpandFullPage }: AssistantPanelProps) {
  const { language } = usePreferencesStore();
  const isAr = language === 'ar';

  const [ctx, setCtx] = useState<AssistantContextInfo | null>(null);
  const [conversations, setConversations] = useState<AssistantConversationSummary[]>([]);
  const [activeConvId, setActiveConvId] = useState<string | null>(null);
  const [messages, setMessages] = useState<AssistantMessage[]>([]);
  const [showHistory, setShowHistory] = useState(false);
  const [showMemoryModal, setShowMemoryModal] = useState(false);
  const [memoryInfo, setMemoryInfo] = useState<AssistantMemoryInfo | null>(null);
  const [showProviderModal, setShowProviderModal] = useState(false);

  const [providerPreset, setProviderPreset] = useState<'Groq' | 'Gemini' | 'Local'>('Groq');
  const [providerKey, setProviderKey] = useState('');
  const [providerModel, setProviderModel] = useState('llama-3.3-70b-versatile');
  const [savingProvider, setSavingProvider] = useState(false);

  const [pendingAttachments, setPendingAttachments] = useState<AssistantAttachment[]>([]);
  const [uploadingImage, setUploadingImage] = useState(false);
  const [previewImageUrl, setPreviewImageUrl] = useState<string | null>(null);

  const [isRecording, setIsRecording] = useState(false);
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const baseInputBeforeDictationRef = useRef<string>('');

  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [actionBusyId, setActionBusyId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const endRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const loadContextAndConversations = useCallback(async () => {
    try {
      const [contextData, convList] = await Promise.all([
        assistantApi.getContext(isAr ? 'ar' : 'en'),
        assistantApi.listConversations(),
      ]);
      setCtx(contextData);
      setConversations(convList);
    } catch (err: unknown) {
      setErrorMsg(getApiErrorMessage(err, 'Failed to load assistant.'));
    }
  }, [isAr]);

  useEffect(() => {
    loadContextAndConversations();
  }, [language, loadContextAndConversations]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, sending]);

  useEffect(() => {
    return () => {
      try {
        recognitionRef.current?.stop();
      } catch {
        // ignore
      }
    };
  }, []);

  const openMemoryViewer = async () => {
    try {
      const data = await assistantApi.getMemory();
      setMemoryInfo(data);
      setShowMemoryModal(true);
    } catch {
      setErrorMsg(isAr ? 'تعذر تحميل الذاكرة.' : 'Could not load memory.');
    }
  };

  const handleClearMemory = async () => {
    try {
      await assistantApi.clearMemory();
      await loadContextAndConversations();
      setShowMemoryModal(false);
    } catch {
      // ignore
    }
  };

  const toggleVoiceDictation = () => {
    if (isRecording) {
      try {
        recognitionRef.current?.stop();
      } catch {
        // ignore
      }
      setIsRecording(false);
      return;
    }

    const browserWindow = window as Window & {
      SpeechRecognition?: new () => SpeechRecognitionLike;
      webkitSpeechRecognition?: new () => SpeechRecognitionLike;
    };
    const SpeechRecognition = browserWindow.SpeechRecognition || browserWindow.webkitSpeechRecognition;
    if (!SpeechRecognition) {
      setErrorMsg(
        isAr
          ? 'متصفحك الحالي لا يدعم تحويل الصوت لكتابة مباشرة (استخدم Chrome أو Edge).'
          : 'Your browser does not support Web Speech dictation (use Chrome or Edge).'
      );
      return;
    }

    setErrorMsg(null);
    baseInputBeforeDictationRef.current = input.trim();
    const recognition = new SpeechRecognition();
    recognition.lang = isAr ? 'ar-EG' : 'en-US';
    recognition.continuous = true;
    recognition.interimResults = true;

    recognition.onresult = (event: SpeechRecognitionResultEvent) => {
      let transcript = '';
      for (let i = 0; i < event.results.length; i++) {
        transcript += event.results[i][0].transcript + ' ';
      }
      const prefix = baseInputBeforeDictationRef.current;
      setInput(prefix ? `${prefix} ${transcript.trim()}` : transcript.trim());
    };

    recognition.onerror = (ev: SpeechRecognitionErrorEvent) => {
      setIsRecording(false);
      if (ev?.error === 'not-allowed') {
        setErrorMsg(isAr ? 'يرجى السماح بالوصول للميكروفون في المتصفح.' : 'Microphone permission denied.');
      }
    };

    recognition.onend = () => {
      setIsRecording(false);
    };

    recognitionRef.current = recognition;
    recognition.start();
    setIsRecording(true);
  };

  const attachFiles = async (files: FileList | File[]) => {
    const arr = Array.from(files).filter(f => f.type.startsWith('image/'));
    if (arr.length === 0) return;

    setUploadingImage(true);
    setErrorMsg(null);
    try {
      for (const file of arr.slice(0, Math.max(0, 4 - pendingAttachments.length))) {
        if (file.size > 10 * 1024 * 1024) throw new Error('Each image must be 10 MB or smaller.');
        const base64Data = await fileToCompressedBase64(file);
        if (base64Data.length > 14 * 1024 * 1024) throw new Error('Compressed image exceeds the 10 MB limit.');
        setPendingAttachments(prev => [...prev, {
          url: '',
          fileName: file.name,
          contentType: file.type,
          base64Data,
        }]);
      }
    } catch (err: unknown) {
      setErrorMsg(getApiErrorMessage(err, isAr ? 'تعذر تجهيز الصورة.' : 'Image preparation failed.'));
    } finally {
      setUploadingImage(false);
    }
  };

  const handleFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    if (e.target.files) {
      attachFiles(e.target.files);
      e.target.value = '';
    }
  };

  const handlePaste = (e: ClipboardEvent<HTMLTextAreaElement>) => {
    const items = e.clipboardData?.files;
    if (items && items.length > 0) {
      const hasImage = Array.from(items).some(f => f.type.startsWith('image/'));
      if (hasImage) {
        e.preventDefault();
        attachFiles(items);
      }
    }
  };

  const handleCopy = (id: string, text: string) => {
    navigator.clipboard?.writeText(text).catch(() => {});
    setCopiedId(id);
    setTimeout(() => setCopiedId(curr => (curr === id ? null : curr)), 1600);
  };

  const handleSelectConversation = async (id: string) => {
    try {
      const detail = await assistantApi.getConversation(id);
      setActiveConvId(detail.id);
      setMessages(detail.messages || []);
      setShowHistory(false);
    } catch (err: unknown) {
      setErrorMsg(getApiErrorMessage(err, 'Could not load conversation.'));
    }
  };

  const handleNewChat = () => {
    setActiveConvId(null);
    setMessages([]);
    setPendingAttachments([]);
    setErrorMsg(null);
    setShowHistory(false);
  };

  const handleDeleteConversation = async (id: string) => {
    try {
      await assistantApi.deleteConversation(id);
      setConversations(prev => prev.filter(c => c.id !== id));
      if (activeConvId === id) {
        handleNewChat();
      }
    } catch {
      // ignore
    }
  };

  const handleSaveProvider = async () => {
    setSavingProvider(true);
    setErrorMsg(null);
    try {
      const payload =
        providerPreset === 'Local'
          ? { provider: 'Local', apiKey: '' }
          : providerPreset === 'Gemini'
            ? {
                provider: 'Gemini',
                baseUrl: 'https://generativelanguage.googleapis.com',
                apiKey: providerKey.trim(),
                model: providerModel.trim() || 'gemini-2.5-flash',
              }
            : {
                provider: 'OpenAiCompatible',
                baseUrl: 'https://api.groq.com/openai/v1',
                apiKey: providerKey.trim(),
                model: providerModel.trim() || 'llama-3.3-70b-versatile',
              };

      await assistantApi.configureProvider(payload);
      await loadContextAndConversations();
      setShowProviderModal(false);
    } catch (err: unknown) {
      setErrorMsg(getApiErrorMessage(err, 'Failed to update AI provider.'));
    } finally {
      setSavingProvider(false);
    }
  };

  const handleSend = async (overrideText?: string) => {
    const trimmed = (overrideText ?? input).trim();
    const attachmentsToSend = overrideText ? [] : pendingAttachments;
    if ((!trimmed && attachmentsToSend.length === 0) || sending) return;
    if (attachmentsToSend.length > 4 || attachmentsToSend.some(item => (item.base64Data?.length ?? 0) > 14 * 1024 * 1024)) {
      setErrorMsg('Attach no more than four images, each up to 10 MB.');
      return;
    }

    if (isRecording) {
      try {
        recognitionRef.current?.stop();
      } catch {
        // ignore
      }
      setIsRecording(false);
    }

    setErrorMsg(null);
    if (!overrideText) {
      setInput('');
      setPendingAttachments([]);
    }

    const optimisticUser: AssistantMessage = {
      id: `temp-u-${Date.now()}`,
      role: 'user',
      content: trimmed,
      attachments: attachmentsToSend,
      createdAt: new Date().toISOString(),
    };
    setMessages(prev => [...prev, optimisticUser]);
    setSending(true);

    try {
      const res = await assistantApi.chat({
        message: trimmed,
        conversationId: activeConvId,
        preferredLanguage: isAr ? 'ar' : 'en',
        attachments: attachmentsToSend,
      });
      setActiveConvId(res.conversationId);
      setMessages(prev => [
        ...prev.filter(m => m.id !== optimisticUser.id),
        res.userMessage,
        res.assistantMessage,
      ]);
      if (res.updatedPreferredName && ctx) {
        setCtx({ ...ctx, preferredName: res.updatedPreferredName });
      }
      assistantApi.listConversations().then(setConversations).catch(() => {});
    } catch (err: unknown) {
      setErrorMsg(getApiErrorMessage(err, 'Assistant request failed.'));
    } finally {
      setSending(false);
    }
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSend();
    }
  };

  const handleActionDecision = async (actionId: string, decision: 'confirm' | 'cancel') => {
    setActionBusyId(actionId);
    setErrorMsg(null);
    try {
      if (decision === 'confirm') {
        const res = await assistantApi.confirmAction(actionId);
        setMessages(prev => {
          const updated = prev.map(m =>
            m.pendingAction?.id === actionId
              ? { ...m, pendingAction: { ...m.pendingAction, status: res.status, resultMessage: res.message } }
              : m
          );
          return res.followUpMessage ? [...updated, res.followUpMessage] : updated;
        });
      } else {
        const res = await assistantApi.cancelAction(actionId);
        setMessages(prev =>
          prev.map(m =>
            m.pendingAction?.id === actionId
              ? { ...m, pendingAction: { ...m.pendingAction, status: res.status, resultMessage: res.message } }
              : m
          )
        );
      }
    } catch (err: unknown) {
      setErrorMsg(getApiErrorMessage(err, 'Could not process action.'));
    } finally {
      setActionBusyId(null);
    }
  };

  const renderRichBlock = (block: AssistantRichBlock, idx: number) => {
    if (block.type === 'student_attendance' && isRecord(block.data)) {
      const student = isRecord(block.data.student) ? block.data.student : {};
      const courses = records(block.data.courses);
      return (
        <div key={idx} className="mt-3 rounded-xl border border-borderSubtle bg-background p-4 space-y-3">
          <div className="flex items-center justify-between gap-3 border-b border-borderSubtle pb-2.5">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-9 h-9 rounded-lg bg-primary/10 text-primary flex items-center justify-center font-extrabold text-sm shrink-0">
                {stringValue(student.fullName, 'S').charAt(0)}
              </div>
              <div className="min-w-0">
                <p className="text-sm font-bold text-textMain truncate">{stringValue(student.fullName)}</p>
                <p className="text-[11.5px] text-textLight truncate">
                  ID: {stringValue(student.studentId, '—')} · {stringValue(student.department, '—')} {student.year ? `· ${isAr ? 'الفرقة' : 'Y'}${stringValue(student.year)}` : ''}
                </p>
              </div>
            </div>
            <span className="text-[11px] font-bold px-2.5 py-1 rounded-lg bg-surfaceMuted text-textMain shrink-0">
              {courses.length} {isAr ? 'مادة' : 'courses'}
            </span>
          </div>
          {courses.length === 0 ? (
            <p className="text-xs text-textLight py-1">
              {isAr ? 'الطالب غير مسجل في مواد ضمن نطاقك.' : 'No enrollments in your courses.'}
            </p>
          ) : (
            <div className="space-y-2.5">
              {courses.map((c, index) => (
                <div key={stringValue(c.courseId, String(index))} className="rounded-xl border border-borderSubtle bg-surface p-3 text-xs space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold text-textMain text-[13px]">
                      {stringValue(c.courseCode)} — {stringValue(c.courseName)}
                    </span>
                    <span
                      className={`px-2 py-0.5 rounded-md font-bold text-[11px] ${
                        c.riskStatus === 'Danger'
                          ? 'bg-danger/15 text-danger'
                          : c.riskStatus === 'Warning'
                            ? 'bg-amber-500/15 text-amber-500'
                            : 'bg-emerald-500/15 text-emerald-500'
                      }`}
                    >
                      {numberValue(c.attendanceRate)}% · {stringValue(c.riskStatus)}
                    </span>
                  </div>
                  <div className="w-full h-1.5 rounded-full bg-surfaceMuted overflow-hidden">
                    <div
                      className={`h-full rounded-full ${
                        c.riskStatus === 'Danger'
                          ? 'bg-danger'
                          : c.riskStatus === 'Warning'
                            ? 'bg-amber-500'
                            : 'bg-emerald-500'
                      }`}
                      style={{ width: `${Math.min(100, Math.max(4, numberValue(c.attendanceRate)))}%` }}
                    />
                  </div>
                  <div className="grid grid-cols-4 gap-2 pt-0.5 text-[11px] text-textLight">
                    <div className="rounded-lg bg-surfaceMuted/60 px-2 py-1.5 text-center">
                      <div className="font-extrabold text-textMain">{numberValue(c.attendedCount)}/{numberValue(c.totalSessions)}</div>
                      <div className="text-[10px]">{isAr ? 'حضر' : 'Attended'}</div>
                    </div>
                    <div className="rounded-lg bg-surfaceMuted/60 px-2 py-1.5 text-center">
                      <div className="font-extrabold text-textMain">{numberValue(c.presentCount)}</div>
                      <div className="text-[10px]">{isAr ? 'في الموعد' : 'On Time'}</div>
                    </div>
                    <div className="rounded-lg bg-surfaceMuted/60 px-2 py-1.5 text-center">
                      <div className="font-extrabold text-textMain">{numberValue(c.lateCount)}</div>
                      <div className="text-[10px]">{isAr ? 'تأخير' : 'Late'}</div>
                    </div>
                    <div className="rounded-lg bg-surfaceMuted/60 px-2 py-1.5 text-center">
                      <div className="font-extrabold text-danger">{numberValue(c.missedCount)}/{numberValue(c.absenceLimit)}</div>
                      <div className="text-[10px]">{isAr ? 'الغياب' : 'Missed'}</div>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      );
    }

    if (block.type === 'course_overview' && isRecord(block.data)) {
      const c = block.data;
      return (
        <div key={idx} className="mt-3 rounded-xl border border-borderSubtle bg-background p-4 space-y-3">
          <div className="flex items-center justify-between gap-2 border-b border-borderSubtle pb-2.5">
            <div>
              <p className="text-sm font-extrabold text-textMain">{stringValue(c.code)} — {stringValue(c.name)}</p>
              <p className="text-[11.5px] text-textLight">{stringValue(c.doctor)}</p>
            </div>
            <Link
              to={`/app/courses/${c.courseId}/manage`}
              onClick={onClose}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-primary/10 text-primary text-xs font-bold hover:bg-primary/20 transition"
            >
              {isAr ? 'فتح المادة' : 'Open Course'}
              <ExternalLink className="w-3.5 h-3.5" />
            </Link>
          </div>
          <div className="grid grid-cols-4 gap-2 text-center text-xs">
            <div className="rounded-lg bg-surface border border-borderSubtle p-2">
              <p className="text-base font-extrabold text-textMain">{displayValue(c.enrolledStudents)}</p>
              <p className="text-[10.5px] text-textLight">{isAr ? 'طالب مسجل' : 'Enrolled'}</p>
            </div>
            <div className="rounded-lg bg-surface border border-borderSubtle p-2">
              <p className="text-base font-extrabold text-textMain">{displayValue(c.totalSessions)}</p>
              <p className="text-[10.5px] text-textLight">{isAr ? 'إجمالي الجلسات' : 'Sessions'}</p>
            </div>
            <div className="rounded-lg bg-surface border border-borderSubtle p-2">
              <p className="text-base font-extrabold text-emerald-500">{displayValue(c.averageAttendanceRate)}%</p>
              <p className="text-[10.5px] text-textLight">{isAr ? 'متوسط الحضور' : 'Avg Rate'}</p>
            </div>
            <div className="rounded-lg bg-surface border border-borderSubtle p-2">
              <p className="text-base font-extrabold text-amber-500">{displayValue(c.atRiskStudents)}</p>
              <p className="text-[10.5px] text-textLight">{isAr ? 'قرب الغياب' : 'At Risk'}</p>
            </div>
          </div>
          {Array.isArray(c.schedules) && c.schedules.length > 0 && (
            <div className="flex flex-wrap gap-1.5 pt-1">
              {records(c.schedules).map((s, i) => (
                <span key={i} className="px-2.5 py-1 rounded-lg bg-surfaceMuted text-[11px] font-medium text-textMain">
                  {stringValue(s.day)} · {stringValue(s.startTime)}-{stringValue(s.endTime)} · {stringValue(s.room)}
                </span>
              ))}
            </div>
          )}
        </div>
      );
    }

    if (block.type === 'staff_list' && Array.isArray(block.data)) {
      const data = records(block.data);
      return (
        <div key={idx} className="mt-3 rounded-xl border border-borderSubtle bg-background p-3.5 space-y-2.5">
          <p className="text-xs font-bold text-textLight flex items-center gap-1.5">
            <UserCheck className="w-3.5 h-3.5 text-primary" />
            {block.title}
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {data.map((u, i) => (
              <div key={stringValue(u.id, String(i))} className="rounded-lg border border-borderSubtle bg-surface p-2.5 text-xs">
                <p className="font-bold text-textMain truncate">{stringValue(u.fullName)}</p>
                <p className="text-[11px] text-textLight truncate">{stringValue(u.department)} · {stringValue(u.email)}</p>
              </div>
            ))}
          </div>
        </div>
      );
    }

    if (block.type === 'academic_structure' && Array.isArray(block.data)) {
      const data = records(block.data);
      return (
        <div key={idx} className="mt-3 rounded-xl border border-borderSubtle bg-background p-3.5 space-y-2.5">
          <p className="text-xs font-bold text-textLight flex items-center gap-1.5">
            <Building2 className="w-3.5 h-3.5 text-primary" />
            {block.title}
          </p>
          <div className="space-y-2 max-h-64 overflow-y-auto">
            {data.map((f, i) => (
              <div key={stringValue(f.id, String(i))} className="rounded-lg border border-borderSubtle bg-surface p-3 text-xs space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-bold text-textMain">{stringValue(f.name)}</span>
                  <span className="px-2 py-0.5 rounded bg-surfaceMuted font-mono text-[10.5px]">{stringValue(f.code)}</span>
                </div>
                <p className="text-[11px] text-textLight">
                  {numberValue(f.yearsCount)} {isAr ? 'فرق' : 'years'} · {numberValue(f.departmentsCount)} {isAr ? 'أقسام' : 'depts'} · {numberValue(f.groupsCount)} {isAr ? 'مجموعات' : 'groups'}
                </p>
              </div>
            ))}
          </div>
        </div>
      );
    }

    if (block.type === 'announcements_list' && Array.isArray(block.data)) {
      const data = records(block.data);
      return (
        <div key={idx} className="mt-3 rounded-xl border border-borderSubtle bg-background p-3.5 space-y-2.5">
          <p className="text-xs font-bold text-textLight flex items-center gap-1.5">
            <Megaphone className="w-3.5 h-3.5 text-primary" />
            {block.title}
          </p>
          <div className="space-y-2 max-h-60 overflow-y-auto">
            {data.map((a, i) => (
              <div key={stringValue(a.id, String(i))} className="rounded-lg border border-borderSubtle bg-surface p-2.5 text-xs flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <p className="font-bold text-textMain truncate">{stringValue(a.title)}</p>
                  <p className="text-[11px] text-textLight">{stringValue(a.category)} · {stringValue(a.courseCode, 'GLOBAL')}</p>
                </div>
                {a.isPinned === true && (
                  <span className="px-2 py-0.5 rounded-md bg-amber-500/15 text-amber-500 text-[10px] font-bold shrink-0">
                    {isAr ? 'مثبت' : 'Pinned'}
                  </span>
                )}
              </div>
            ))}
          </div>
        </div>
      );
    }

    if (block.type === 'student_list' && Array.isArray(block.data)) {
      const data = records(block.data);
      return (
        <div key={idx} className="mt-3 rounded-xl border border-borderSubtle bg-background p-3.5 space-y-2">
          <p className="text-xs font-bold text-textLight flex items-center gap-1.5">
            <Users className="w-3.5 h-3.5 text-primary" />
            {block.title}
          </p>
          <div className="space-y-1.5 max-h-56 overflow-y-auto">
            {data.map((s, i) => (
              <div key={stringValue(s.userId, String(i))} className="flex items-center justify-between gap-2 rounded-lg border border-borderSubtle bg-surface px-3 py-2 text-xs">
                <div className="min-w-0">
                  <p className="font-bold text-textMain truncate">{stringValue(s.fullName)}</p>
                  <p className="text-[11px] text-textLight truncate">
                    {stringValue(s.studentId)} · {stringValue(s.department, '—')} {s.sectionGroup ? `· ${stringValue(s.sectionGroup)}` : ''}
                  </p>
                </div>
                <button
                  onClick={() => handleSend(isAr ? `هات تقرير حضور الطالب ${stringValue(s.fullName)}` : `Check attendance for student ${stringValue(s.fullName)}`)}
                  className="shrink-0 px-2.5 py-1 rounded-lg bg-primary/10 text-primary hover:bg-primary/20 font-bold text-[11px] transition"
                >
                  {isAr ? 'سجل الحضور' : 'Attendance'}
                </button>
              </div>
            ))}
          </div>
        </div>
      );
    }

    if (block.type === 'at_risk_list' && Array.isArray(block.data)) {
      const data = records(block.data);
      return (
        <div key={idx} className="mt-3 rounded-xl border border-borderSubtle bg-background p-3.5 space-y-2">
          <p className="text-xs font-bold text-textLight flex items-center gap-1.5">
            <AlertTriangle className="w-3.5 h-3.5 text-amber-500" />
            {block.title}
          </p>
          <div className="space-y-1.5">
            {data.map((item, i) => (
              <div key={i} className="flex items-center justify-between gap-2 rounded-lg border border-borderSubtle bg-surface px-3 py-2 text-xs">
                <div>
                  <p className="font-bold text-textMain">{stringValue(item.studentName)}</p>
                  <p className="text-[11px] text-textLight">{stringValue(item.courseCode)} · ID: {stringValue(item.studentId)}</p>
                </div>
                <span className={`px-2 py-0.5 rounded-md text-[11px] font-bold ${item.status === 'Danger' ? 'bg-danger/15 text-danger' : 'bg-amber-500/15 text-amber-500'}`}>
                  {numberValue(item.missedCount)}/{numberValue(item.absenceLimit)} {isAr ? 'غياب' : 'missed'}
                </span>
              </div>
            ))}
          </div>
        </div>
      );
    }

    if (block.type === 'course_list' && Array.isArray(block.data)) {
      const data = records(block.data);
      return (
        <div key={idx} className="mt-3 rounded-xl border border-borderSubtle bg-background p-3.5 space-y-2.5">
          <p className="text-xs font-bold text-textLight flex items-center gap-1.5">
            <BookOpen className="w-3.5 h-3.5 text-primary" />
            {block.title}
          </p>
          <div className="space-y-2">
            {data.map((c, i) => (
              <div key={stringValue(c.id, String(i))} className="rounded-lg border border-borderSubtle bg-surface p-3 text-xs space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-bold text-textMain">{stringValue(c.code)} — {stringValue(c.name)}</span>
                  <div className="flex items-center gap-2">
                    <button
                      onClick={() => handleSend(isAr ? `تقرير مادة ${stringValue(c.code)}` : `Analytics for ${stringValue(c.code)}`)}
                      className="text-[11px] font-semibold text-textLight hover:text-textMain transition"
                    >
                      {isAr ? 'تحليل' : 'Report'}
                    </button>
                    <Link
                      to={`/app/courses/${stringValue(c.id)}/manage`}
                      onClick={onClose}
                      className="inline-flex items-center gap-1 text-[11px] font-bold text-primary hover:underline"
                    >
                      {isAr ? 'إدارة' : 'Manage'}
                      <ExternalLink className="w-3 h-3" />
                    </Link>
                  </div>
                </div>
                <p className="text-[11px] text-textLight">
                  {numberValue(c.enrolledStudents)} {isAr ? 'طالب' : 'students'} · {numberValue(c.totalSessions)} {isAr ? 'جلسة' : 'sessions'}
                </p>
                {Array.isArray(c.schedules) && c.schedules.length > 0 && (
                  <div className="flex flex-wrap gap-1.5 pt-0.5">
                    {records(c.schedules).map((s, i) => (
                      <span key={stringValue(s.id, String(i))} className="px-2 py-0.5 rounded bg-surfaceMuted text-[10.5px] text-textMain">
                        {stringValue(s.day)} {stringValue(s.startTime)}-{stringValue(s.endTime)} ({stringValue(s.room)})
                      </span>
                    ))}
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      );
    }

    if (block.type === 'stats_grid' && isRecord(block.data)) {
      const s = block.data;
      const items = [
        { label: isAr ? 'المستخدمين' : 'Users', value: s.totalUsers },
        { label: isAr ? 'الطلاب' : 'Students', value: s.totalStudents },
        { label: isAr ? 'الدكاترة' : 'Doctors', value: s.totalDoctors },
        { label: isAr ? 'المواد' : 'Courses', value: s.totalCourses },
        { label: isAr ? 'جلسات نشطة' : 'Live Sessions', value: s.activeSessions },
        { label: isAr ? 'حضور اليوم' : 'Today Scans', value: s.attendanceToday },
      ];
      return (
        <div key={idx} className="mt-3 rounded-xl border border-borderSubtle bg-background p-3.5 space-y-2.5">
          <p className="text-xs font-bold text-textLight">{block.title}</p>
          <div className="grid grid-cols-3 gap-2">
            {items.map(it => (
              <div key={it.label} className="rounded-lg border border-borderSubtle bg-surface p-2.5 text-center">
                <p className="text-lg font-extrabold text-textMain">{displayValue(it.value)}</p>
                <p className="text-[10.5px] text-textLight">{it.label}</p>
              </div>
            ))}
          </div>
        </div>
      );
    }

    return null;
  };

  const renderPendingActionCard = (action: PendingActionCard) => {
    const isPending = action.status === 'Pending';
    const busy = actionBusyId === action.id;

    return (
      <div className="mt-3 rounded-xl border border-primary/40 bg-background p-4 space-y-3 shadow-sm">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-primary" />
            <span className="text-xs font-extrabold text-textMain">{action.summaryTitle}</span>
          </div>
          <span
            className={`px-2 py-0.5 rounded-md text-[10px] font-bold ${
              action.status === 'Confirmed'
                ? 'bg-emerald-500/15 text-emerald-500'
                : action.status === 'Cancelled' || action.status === 'Expired'
                  ? 'bg-surfaceMuted text-textLight'
                  : 'bg-primary/15 text-primary'
            }`}
          >
            {action.status}
          </span>
        </div>

        <div className="space-y-1.5 rounded-lg bg-surface border border-borderSubtle p-3 text-xs">
          {Object.entries(action.details || {}).map(([k, v]) => (
            <div key={k} className="flex items-start justify-between gap-3">
              <span className="text-textLight shrink-0">{k}:</span>
              <span className="font-semibold text-textMain text-end break-words">{v}</span>
            </div>
          ))}
        </div>

        {isPending ? (
          <div className="flex items-center gap-2">
            <button
              disabled={busy}
              onClick={() => handleActionDecision(action.id, 'confirm')}
              className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg bg-primary text-white text-xs font-bold hover:opacity-90 disabled:opacity-60 transition"
            >
              {busy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <CheckCircle2 className="w-3.5 h-3.5" />}
              {isAr ? 'تأكيد وتنفيذ' : 'Confirm & Execute'}
            </button>
            <button
              disabled={busy}
              onClick={() => handleActionDecision(action.id, 'cancel')}
              className="inline-flex items-center justify-center gap-1 px-3 py-2 rounded-lg border border-borderSubtle text-textLight hover:text-textMain hover:bg-surfaceMuted text-xs font-semibold transition"
            >
              <XCircle className="w-3.5 h-3.5" />
              {isAr ? 'إلغاء' : 'Cancel'}
            </button>
          </div>
        ) : action.resultMessage ? (
          <p className="text-[11.5px] font-medium text-textLight">{action.resultMessage}</p>
        ) : null}
      </div>
    );
  };

  const contentContainerClass = mode === 'full' ? 'max-w-4xl mx-auto w-full' : 'w-full';
  const displayName = ctx?.preferredName || ctx?.fullName || '';

  return (
    <div className="flex flex-col h-full bg-background text-textMain relative">
      {/* Header */}
      <div className="px-4 py-3 border-b border-borderSubtle bg-surface shrink-0">
        <div className={`${contentContainerClass} flex items-center justify-between gap-2`}>
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-primary text-white flex items-center justify-center shrink-0">
              <Bot className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h2 className="text-sm font-extrabold text-textMain truncate">
                {isAr ? 'مساعد Mindtag الذكي' : 'Mindtag AI Copilot'}
              </h2>
              {ctx && (
                <p className="text-[11px] text-textLight truncate flex items-center gap-1.5">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 shrink-0" />
                  <span>{displayName} · {ctx.role}</span>
                  <span>·</span>
                  <span>
                    {ctx.role === 'Admin'
                      ? isAr ? 'وصول شامل' : 'Full Access'
                      : isAr ? `${ctx.authorizedCourseCount} مواد` : `${ctx.authorizedCourseCount} courses`}
                  </span>
                </p>
              )}
            </div>
          </div>

          <div className="flex items-center gap-1 shrink-0">
            <button
              onClick={openMemoryViewer}
              title={isAr ? 'الذاكرة الشخصية الدائمة' : 'Persistent Memory'}
              className="p-2 rounded-lg text-textLight hover:text-textMain hover:bg-surfaceMuted transition relative"
            >
              <Brain className="w-4 h-4" />
              {ctx && ctx.memoryCount > 0 && (
                <span className="absolute top-1.5 end-1.5 w-1.5 h-1.5 rounded-full bg-emerald-500" />
              )}
            </button>
            {ctx?.role === 'Admin' && (
              <button
                onClick={() => setShowProviderModal(true)}
                title={isAr ? 'ربط موديل سحابي مجاني (Groq / Gemini)' : 'Configure Free Cloud LLM'}
                className="p-2 rounded-lg text-textLight hover:text-textMain hover:bg-surfaceMuted transition"
              >
                <SlidersHorizontal className="w-4 h-4" />
              </button>
            )}
            <button
              onClick={() => setShowHistory(v => !v)}
              title={isAr ? 'المحادثات السابقة' : 'Conversations'}
              className="p-2 rounded-lg text-textLight hover:text-textMain hover:bg-surfaceMuted transition"
            >
              <History className="w-4 h-4" />
            </button>
            <button
              onClick={handleNewChat}
              title={isAr ? 'محادثة جديدة' : 'New Chat'}
              className="p-2 rounded-lg text-textLight hover:text-textMain hover:bg-surfaceMuted transition"
            >
              <Plus className="w-4 h-4" />
            </button>
            {mode === 'drawer' && onExpandFullPage && (
              <button
                onClick={onExpandFullPage}
                title={isAr ? 'فتح في صفحة كاملة' : 'Full Page'}
                className="p-2 rounded-lg text-textLight hover:text-textMain hover:bg-surfaceMuted transition"
              >
                <Maximize2 className="w-4 h-4" />
              </button>
            )}
            {mode === 'drawer' && onClose && (
              <button
                onClick={onClose}
                title={isAr ? 'إغلاق' : 'Close'}
                className="p-2 rounded-lg text-textLight hover:text-textMain hover:bg-surfaceMuted transition"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Security Scope Strip */}
      {ctx && (
        <div className="px-4 py-1.5 bg-surfaceMuted/40 border-b border-borderSubtle text-[11px] text-textLight shrink-0">
          <div className={`${contentContainerClass} flex items-center justify-between gap-2`}>
            <span className="truncate flex items-center gap-1.5">
              <ShieldCheck className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
              {isAr ? 'النطاق المحمي:' : 'Verified Scope:'}{' '}
              <strong className="text-textMain">
                {ctx.role === 'Admin'
                  ? isAr ? 'جميع الكليات والمستخدمين' : 'Platform-Wide'
                  : ctx.authorizedCourseCodes.join(', ') || (isAr ? 'لا توجد مواد' : 'No courses')}
              </strong>
            </span>
            <span className="shrink-0 text-[10.5px] font-medium px-2 py-0.5 rounded bg-surface border border-borderSubtle">
              {ctx.activeProviderMode}
            </span>
          </div>
        </div>
      )}

      {/* Optional History Drawer */}
      {showHistory && (
        <div className="border-b border-borderSubtle bg-surface max-h-56 overflow-y-auto p-3 shrink-0">
          <div className={`${contentContainerClass} space-y-1.5`}>
            <p className="text-[11px] font-bold text-textLight px-1">
              {isAr ? 'سجل محادثاتك الخاصة' : 'Your Private Conversations'}
            </p>
            {conversations.length === 0 ? (
              <p className="text-xs text-textLight px-1 py-2">
                {isAr ? 'لا توجد محادثات محفوظة بعد.' : 'No saved conversations yet.'}
              </p>
            ) : (
              conversations.map(c => (
                <div
                  key={c.id}
                  className={`flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg text-xs cursor-pointer transition ${
                    activeConvId === c.id ? 'bg-primary/10 text-primary font-bold' : 'hover:bg-surfaceMuted text-textMain'
                  }`}
                >
                  <div className="flex-1 truncate" onClick={() => handleSelectConversation(c.id)}>
                    {c.title}
                  </div>
                  <button
                    onClick={() => handleDeleteConversation(c.id)}
                    className="p-1 text-textLight hover:text-danger transition"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* Messages */}
      <div className="flex-1 overflow-y-auto px-4 py-5">
        <div className={`${contentContainerClass} space-y-4`}>
          {messages.length === 0 && (
            <div className="rounded-2xl border border-borderSubtle bg-surface p-6 space-y-4 shadow-sm">
              <div className="space-y-1.5">
                <p className="text-base font-extrabold text-textMain">
                  {isAr
                    ? `أهلاً ${displayName}! كيف أقدر أساعدك النهارده؟`
                    : `Welcome ${displayName}! How can I help today?`}
                </p>
                <p className="text-xs text-textLight leading-relaxed">
                  {isAr
                    ? 'أقدر أتابع لك الطلاب، تقارير المواد، الإحصائيات، وتجهيز الإعلانات. تقدر تتكلم بالمايك ليكتب مباشرة، ترفع صور، أو تقولي اسمك المفضل («سميني كذا») لأتذكره دائماً.'
                    : 'Ask about student attendance, course analytics, or announcements. Dictate by voice, upload images, or tell me your preferred name to remember across sessions.'}
                </p>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {(ctx?.suggestedPrompts || []).map(p => (
                  <button
                    key={p}
                    onClick={() => handleSend(p)}
                    className="text-start px-3.5 py-2.5 rounded-xl border border-borderSubtle bg-background hover:bg-surfaceMuted text-xs font-semibold text-textMain transition"
                  >
                    {p}
                  </button>
                ))}
              </div>
            </div>
          )}

          {messages.map(m => {
            const isUser = m.role === 'user';
            if (isUser) {
              return (
                <div key={m.id} className="flex justify-end">
                  <div className="max-w-[82%] rounded-2xl rounded-ee-sm px-4 py-2.5 bg-primary text-white text-[13.5px] leading-relaxed shadow-sm space-y-2">
                    {Array.isArray(m.attachments) && m.attachments.length > 0 && (
                      <div className="flex flex-wrap gap-2">
                        {m.attachments.map((att, idx) => {
                          const src = att.base64Data || resolveAssistantAssetUrl(att.url);
                          return (
                            <img
                              key={idx}
                              src={src}
                              alt={att.fileName || 'attachment'}
                              onClick={() => setPreviewImageUrl(src)}
                              className="w-28 h-20 object-cover rounded-lg border border-white/25 cursor-pointer hover:opacity-90"
                            />
                          );
                        })}
                      </div>
                    )}
                    {m.content ? <p className="whitespace-pre-wrap">{m.content}</p> : null}
                  </div>
                </div>
              );
            }

            return (
              <div key={m.id} className="flex items-start gap-2.5">
                <div className="w-8 h-8 rounded-xl bg-surface border border-borderSubtle flex items-center justify-center shrink-0 mt-0.5 shadow-sm">
                  <Bot className="w-4 h-4 text-primary" />
                </div>
                <div className="flex-1 min-w-0 max-w-[92%] rounded-2xl rounded-es-sm border border-borderSubtle bg-surface px-4 py-3 text-textMain shadow-sm">
                  {/* Professional Response Card Header */}
                  <div className="flex items-center justify-between gap-2 pb-2 mb-2 border-b border-borderSubtle/60">
                    <div className="flex items-center gap-2">
                      <span className="text-[11.5px] font-extrabold text-textMain">Mindtag Copilot</span>
                      {m.badgeLabel && (
                        <span className="px-2 py-0.5 rounded-md bg-primary/10 text-primary text-[10px] font-bold">
                          {m.badgeLabel}
                        </span>
                      )}
                    </div>
                    <span className="text-[10.5px] text-textLight">
                      {new Date(m.createdAt).toLocaleTimeString(isAr ? 'ar-EG' : 'en-US', {
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </span>
                  </div>

                  <FormattedMessageText content={m.content} />
                  {Array.isArray(m.richBlocks) && m.richBlocks.map((b, i) => renderRichBlock(b, i))}
                  {m.pendingAction && renderPendingActionCard(m.pendingAction)}

                  <div className="mt-2.5 pt-2 border-t border-borderSubtle/50 flex items-center justify-end text-[11px] text-textLight">
                    <button
                      onClick={() => handleCopy(m.id, m.content)}
                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded hover:bg-surfaceMuted hover:text-textMain transition"
                    >
                      {copiedId === m.id ? <Check className="w-3 h-3 text-emerald-500" /> : <Copy className="w-3 h-3" />}
                      {copiedId === m.id ? (isAr ? 'تم النسخ' : 'Copied') : isAr ? 'نسخ الرد' : 'Copy'}
                    </button>
                  </div>
                </div>
              </div>
            );
          })}

          {sending && (
            <div className="flex items-start gap-2.5">
              <div className="w-8 h-8 rounded-xl bg-surface border border-borderSubtle flex items-center justify-center shrink-0 mt-0.5">
                <Bot className="w-4 h-4 text-primary" />
              </div>
              <div className="rounded-2xl border border-borderSubtle bg-surface px-4 py-3 text-xs text-textLight flex items-center gap-2">
                <Loader2 className="w-3.5 h-3.5 animate-spin text-primary" />
                {isAr ? 'جاري التحليل ومراجعة الذاكرة والصلاحيات...' : 'Thinking & verifying permissions...'}
              </div>
            </div>
          )}

          {errorMsg && (
            <div className="rounded-xl border border-danger/30 bg-danger/10 px-3.5 py-2.5 text-xs text-danger font-medium">
              {errorMsg}
            </div>
          )}

          <div ref={endRef} />
        </div>
      </div>

      {/* Composer with Image Attachments + Live Voice-to-Text Microphone */}
      <form
        onSubmit={e => {
          e.preventDefault();
          handleSend();
        }}
        className="p-3 border-t border-borderSubtle bg-surface shrink-0"
      >
        <div className={`${contentContainerClass} space-y-2`}>
          {pendingAttachments.length > 0 && (
            <div className="flex flex-wrap gap-2">
              {pendingAttachments.map((att, idx) => (
                <div key={idx} className="relative group">
                  <img
                    src={att.base64Data || resolveAssistantAssetUrl(att.url)}
                    alt={att.fileName || 'preview'}
                    className="w-16 h-16 object-cover rounded-xl border border-borderSubtle"
                  />
                  <button
                    type="button"
                    onClick={() => setPendingAttachments(prev => prev.filter((_, i) => i !== idx))}
                    className="absolute -top-1.5 -end-1.5 w-5 h-5 rounded-full bg-danger text-white flex items-center justify-center shadow"
                  >
                    <X className="w-3 h-3" />
                  </button>
                </div>
              ))}
            </div>
          )}

          {isRecording && (
            <div className="flex items-center gap-2 text-xs text-danger font-semibold px-1">
              <span className="w-2 h-2 rounded-full bg-danger animate-ping" />
              {isAr ? 'جاري الاستماع... تكلّم وسيُكتب كلامك مباشرة في الصندوق' : 'Listening... speak and text will appear live'}
            </div>
          )}

          <div className="flex items-end gap-2 rounded-xl border border-borderSubtle bg-background px-2.5 py-2 focus-within:border-primary transition">
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              multiple
              onChange={handleFileChange}
              className="hidden"
            />
            <button
              type="button"
              disabled={uploadingImage}
              onClick={() => fileInputRef.current?.click()}
              title={isAr ? 'إرفاق صورة' : 'Attach Image'}
              className="p-2 rounded-lg text-textLight hover:text-textMain hover:bg-surfaceMuted transition shrink-0"
            >
              {uploadingImage ? <Loader2 className="w-4 h-4 animate-spin" /> : <ImagePlus className="w-4 h-4" />}
            </button>

            <button
              type="button"
              onClick={toggleVoiceDictation}
              title={isRecording ? (isAr ? 'إيقاف التسجيل' : 'Stop Dictation') : (isAr ? 'تحدث بالمايك ليكتب مباشرة' : 'Voice-to-Text')}
              className={`p-2 rounded-lg transition shrink-0 ${
                isRecording
                  ? 'bg-danger/15 text-danger animate-pulse'
                  : 'text-textLight hover:text-textMain hover:bg-surfaceMuted'
              }`}
            >
              {isRecording ? <Square className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
            </button>

            <textarea
              rows={1}
              value={input}
              onChange={e => setInput(e.target.value)}
              onKeyDown={handleKeyDown}
              onPaste={handlePaste}
              placeholder={
                isAr
                  ? 'اسأل أي حاجة، ارفع صورة، أو اضغط المايك واتكلم مباشرة...'
                  : 'Ask anything, paste/attach an image, or use the mic to dictate...'
              }
              className="flex-1 bg-transparent text-sm text-textMain outline-none placeholder:text-textLight resize-none max-h-28 py-1.5"
            />

            <button
              type="submit"
              disabled={(!input.trim() && pendingAttachments.length === 0) || sending}
              className="p-2 rounded-lg bg-primary text-white disabled:opacity-40 hover:opacity-90 transition shrink-0"
            >
              <Send className="w-4 h-4" />
            </button>
          </div>
        </div>
      </form>

      {/* Lightbox Preview */}
      {previewImageUrl && (
        <div
          onClick={() => setPreviewImageUrl(null)}
          className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-4 cursor-pointer"
        >
          <img src={previewImageUrl} alt="preview" className="max-w-full max-h-[88vh] rounded-xl shadow-2xl" />
        </div>
      )}

      {/* Persistent Memory Modal */}
      {showMemoryModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-md rounded-2xl bg-surface border border-borderSubtle p-5 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-extrabold text-textMain flex items-center gap-2">
                <Brain className="w-4 h-4 text-primary" />
                {isAr ? 'الذاكرة الدائمة الخاصة بك' : 'Your Persistent Memory'}
              </h3>
              <button onClick={() => setShowMemoryModal(false)} className="p-1 text-textLight hover:text-textMain">
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-3 text-xs">
              <div className="rounded-xl bg-background border border-borderSubtle p-3">
                <span className="text-textLight">{isAr ? 'الاسم المفضل:' : 'Preferred Name:'} </span>
                <strong className="text-textMain">
                  {memoryInfo?.preferredName || (isAr ? 'لم يُحدد بعد (اكتب: سميني كذا)' : 'Not set yet')}
                </strong>
              </div>

              <div className="rounded-xl bg-background border border-borderSubtle p-3 space-y-1.5">
                <p className="font-bold text-textLight">{isAr ? 'الملاحظات المحفوظة:' : 'Saved Notes:'}</p>
                {memoryInfo?.notes && memoryInfo.notes.length > 0 ? (
                  memoryInfo.notes.map((n, i) => <p key={i} className="text-textMain">• {n}</p>)
                ) : (
                  <p className="text-textLight">{isAr ? 'لا توجد ملاحظات محفوظة بعد.' : 'No saved notes yet.'}</p>
                )}
              </div>

              <div className="rounded-xl bg-background border border-borderSubtle p-3 space-y-1.5">
                <p className="font-bold text-textLight">{isAr ? 'آخر المواضيع عبر المحادثات:' : 'Recent Cross-Session Topics:'}</p>
                {memoryInfo?.recentTopics && memoryInfo.recentTopics.length > 0 ? (
                  memoryInfo.recentTopics.map((t, i) => <p key={i} className="text-textMain truncate">• {t}</p>)
                ) : (
                  <p className="text-textLight">{isAr ? 'لا توجد محادثات سابقة.' : 'No recent topics.'}</p>
                )}
              </div>
            </div>

            <div className="flex justify-between gap-2 pt-1">
              <button
                onClick={handleClearMemory}
                className="px-3 py-2 rounded-lg border border-danger/30 text-danger text-xs font-bold hover:bg-danger/10"
              >
                {isAr ? 'مسح الذاكرة' : 'Clear Memory'}
              </button>
              <button
                onClick={() => setShowMemoryModal(false)}
                className="px-4 py-2 rounded-lg bg-primary text-white text-xs font-bold"
              >
                {isAr ? 'إغلاق' : 'Close'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Admin Free Cloud LLM Configuration Modal */}
      {showProviderModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-md rounded-2xl bg-surface border border-borderSubtle p-5 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-extrabold text-textMain">
                {isAr ? 'إعداد محرك الذكاء الاصطناعي (مجاني للنشر)' : 'Configure Free Cloud LLM'}
              </h3>
              <button onClick={() => setShowProviderModal(false)} className="p-1 text-textLight hover:text-textMain">
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-3 gap-2 text-xs">
              {(['Groq', 'Gemini', 'Local'] as const).map(opt => (
                <button
                  key={opt}
                  type="button"
                  onClick={() => {
                    setProviderPreset(opt);
                    if (opt === 'Groq') setProviderModel('llama-3.3-70b-versatile');
                    if (opt === 'Gemini') setProviderModel('gemini-2.5-flash');
                  }}
                  className={`py-2 px-2.5 rounded-lg border font-bold transition ${
                    providerPreset === opt
                      ? 'bg-primary text-white border-primary'
                      : 'bg-background text-textMain border-borderSubtle'
                  }`}
                >
                  {opt === 'Local' ? (isAr ? 'محلي مدمج' : 'Built-in') : opt}
                </button>
              ))}
            </div>

            {providerPreset !== 'Local' && (
              <div className="space-y-3 text-xs">
                <div>
                  <label className="block font-bold text-textLight mb-1">
                    {isAr ? 'اسم الموديل (Model)' : 'Model'}
                  </label>
                  <input
                    value={providerModel}
                    onChange={e => setProviderModel(e.target.value)}
                    className="w-full rounded-lg border border-borderSubtle bg-background px-3 py-2 text-textMain outline-none focus:border-primary"
                  />
                </div>
                <div>
                  <label className="block font-bold text-textLight mb-1">
                    {isAr ? `مفتاح ${providerPreset} المجاني (API Key)` : `${providerPreset} Free API Key`}
                  </label>
                  <input
                    type="password"
                    value={providerKey}
                    onChange={e => setProviderKey(e.target.value)}
                    placeholder={providerPreset === 'Groq' ? 'gsk_...' : 'AIza...'}
                    className="w-full rounded-lg border border-borderSubtle bg-background px-3 py-2 text-textMain outline-none focus:border-primary"
                  />
                </div>
              </div>
            )}

            <div className="flex justify-end gap-2 pt-1">
              <button
                onClick={() => setShowProviderModal(false)}
                className="px-3.5 py-2 rounded-lg border border-borderSubtle text-xs font-semibold text-textLight"
              >
                {isAr ? 'إلغاء' : 'Cancel'}
              </button>
              <button
                disabled={savingProvider}
                onClick={handleSaveProvider}
                className="px-4 py-2 rounded-lg bg-primary text-white text-xs font-bold hover:opacity-90 disabled:opacity-50"
              >
                {savingProvider ? (isAr ? 'جاري الحفظ...' : 'Saving...') : isAr ? 'حفظ وتفعيل' : 'Save & Activate'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
