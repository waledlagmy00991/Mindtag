import { useState, useEffect, useRef, useCallback } from 'react';
import { apiClient } from '../api/client';
import useAuthStore from '../store/authStore';
import { useTranslation } from '../i18n/translations';
import { compressPostImage } from '../utils/imageCompress';
import BrandedLinkButton from '../components/BrandedLinkButton';
import {
  Send, Bell, ImagePlus, Link as LinkIcon, Pin, PinOff, Eye, EyeOff,
  Trash2, Edit2, ArrowUp, ArrowDown, Globe, BookOpen, Shield, UserCheck,
  UserX, Plus, X, ChevronLeft, ChevronRight, Layers, CheckCircle2, Zap, Megaphone, AlertTriangle
} from 'lucide-react';

interface StaffCourse {
  id: string;
  code: string;
  name: string;
}

interface MediaDraft {
  url: string;
  fileName: string;
  contentType: string;
  fileSizeBytes: number;
}

interface LinkDraft {
  label: string;
  url: string;
}

interface AnnouncementItem {
  id: string;
  isGlobal: boolean;
  category: string;
  showAuthorInfo: boolean;
  authorId?: string | null;
  authorName?: string | null;
  authorRoleLabel?: string | null;
  targetFaculty?: string | null;
  targetDepartment?: string | null;
  targetYear?: number | null;
  targetGroupLabel?: string | null;
  isPinned: boolean;
  sortOrder: number;
  isPublished: boolean;
  title: string;
  body: string;
  createdAt: string;
  targetCourses: { courseId: string; code: string; name: string }[];
  mediaItems: { id: string; orderIndex: number; url: string; fileName: string; contentType: string; fileSizeBytes: number }[];
  links: { id: string; orderIndex: number; label: string; url: string }[];
}

const CATEGORIES = ['General', 'Exams', 'Schedules', 'Academic', 'Activities', 'Urgent'] as const;

export default function Announcements() {
  const { isRtl } = useTranslation();
  const user = useAuthStore(s => s.user);
  const isAdmin = user?.role === 'Admin';

  const [courses, setCourses] = useState<StaffCourse[]>([]);
  const [posts, setPosts] = useState<AnnouncementItem[]>([]);
  const [loadingPosts, setLoadingPosts] = useState(true);
  const [filterCat, setFilterCat] = useState<string>('All');
  const [mode, setMode] = useState<'post' | 'alert'>('post');

  // Quick Alert state (separate from Feed Posts!)
  const [alertTitle, setAlertTitle] = useState('');
  const [alertBody, setAlertBody] = useState('');
  const [alertUrgent, setAlertUrgent] = useState(false);
  const [alertUrl, setAlertUrl] = useState('');
  const [alertUrlLabel, setAlertUrlLabel] = useState('');
  const [sendingAlert, setSendingAlert] = useState(false);

  // Composer state
  const [editingId, setEditingId] = useState<string | null>(null);
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [category, setCategory] = useState<string>('General');
  const [isGlobal, setIsGlobal] = useState<boolean>(false);
  const [selectedCourseIds, setSelectedCourseIds] = useState<string[]>([]);
  const [targetFaculty, setTargetFaculty] = useState('');
  const [targetDepartment, setTargetDepartment] = useState('');
  const [targetYear, setTargetYear] = useState('');
  const [targetGroupLabel, setTargetGroupLabel] = useState('');
  const [showAuthorInfo, setShowAuthorInfo] = useState<boolean>(true);
  const [isPinned, setIsPinned] = useState<boolean>(false);
  const [sortOrder, setSortOrder] = useState<number>(10);
  const [isPublished, setIsPublished] = useState<boolean>(true);
  const [sendPush, setSendPush] = useState<boolean>(false);

  const [mediaDrafts, setMediaDrafts] = useState<MediaDraft[]>([]);
  const [uploadingMedia, setUploadingMedia] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [linksDraft, setLinksDraft] = useState<LinkDraft[]>([]);
  const [newLinkLabel, setNewLinkLabel] = useState('');
  const [newLinkUrl, setNewLinkUrl] = useState('');

  const [audienceOpts, setAudienceOpts] = useState<{
    faculties: string[];
    departments: string[];
    years: number[];
    groups: string[];
    matchingStudentCount: number;
  }>({ faculties: [], departments: [], years: [], groups: [], matchingStudentCount: 0 });
  const [loadingAudience, setLoadingAudience] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [statusBanner, setStatusBanner] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const categoryLabels: Record<string, { en: string; ar: string }> = {
    All: { en: 'All Posts', ar: 'الكل' },
    General: { en: 'General', ar: 'أخبار عامة' },
    Exams: { en: 'Exams', ar: 'الامتحانات' },
    Schedules: { en: 'Schedules', ar: 'الجداول' },
    Academic: { en: 'Academic', ar: 'المواد' },
    Activities: { en: 'Activities', ar: 'الأنشطة' },
    Urgent: { en: 'Urgent', ar: 'عاجل' },
  };

  useEffect(() => {
    const fetchAudiencePreview = async () => {
      try {
        setLoadingAudience(true);
        const { data } = await apiClient.post('/announcements/audience-preview', {
          isGlobal: isAdmin ? isGlobal : false,
          courseIds: isGlobal ? [] : selectedCourseIds,
          targetFaculty: targetFaculty || null,
          targetDepartment: targetDepartment || null,
          targetYear: targetYear ? parseInt(targetYear, 10) : null,
          targetGroupLabel: targetGroupLabel || null,
        });
        if (data?.data) {
          setAudienceOpts({
            faculties: data.data.faculties || [],
            departments: data.data.departments || [],
            years: data.data.years || [],
            groups: data.data.groups || [],
            matchingStudentCount: data.data.matchingStudentCount || 0,
          });
        }
      } catch {
        // Audience preview is optional; keep the last available options on failure.
      } finally {
        setLoadingAudience(false);
      }
    };
    fetchAudiencePreview();
  }, [isGlobal, selectedCourseIds, targetFaculty, targetDepartment, targetYear, targetGroupLabel, isAdmin]);

  const loadInitialData = useCallback(async () => {
    try {
      const { data } = await apiClient.get('/courses/my-staff-courses');
      const list: StaffCourse[] = data.data?.items || [];
      setCourses(list);
      if (!isAdmin && list.length > 0) {
        setSelectedCourseIds([list[0].id]);
      } else if (isAdmin) {
        setIsGlobal(true);
      }
    } catch (err) {
      console.error('Failed to load staff courses', err);
    }
  }, [isAdmin]);

  const loadPosts = useCallback(async () => {
    try {
      setLoadingPosts(true);
      const params = new URLSearchParams();
      if (filterCat !== 'All') params.append('category', filterCat);
      params.append('limit', '50');
      const { data } = await apiClient.get(`/announcements/manage?${params.toString()}`);
      setPosts(data.data?.items || []);
    } catch (err) {
      console.error('Failed to load posts', err);
    } finally {
      setLoadingPosts(false);
    }
  }, [filterCat]);

  useEffect(() => {
    loadInitialData();
  }, [loadInitialData]);

  useEffect(() => {
    loadPosts();
  }, [loadPosts]);

  const resetForm = () => {
    setEditingId(null);
    setTitle('');
    setBody('');
    setCategory('General');
    setIsGlobal(isAdmin);
    setSelectedCourseIds(!isAdmin && courses.length > 0 ? [courses[0].id] : []);
    setTargetFaculty('');
    setTargetDepartment('');
    setTargetYear('');
    setTargetGroupLabel('');
    setShowAuthorInfo(true);
    setIsPinned(false);
    setSortOrder(10);
    setIsPublished(true);
    setSendPush(false);
    setMediaDrafts([]);
    setLinksDraft([]);
  };

  const handleSendQuickAlert = async (e: React.FormEvent) => {
    e.preventDefault();
    setStatusBanner(null);

    if (!isGlobal && selectedCourseIds.length === 0) {
      setStatusBanner({
        type: 'err',
        text: isRtl ? 'لازم تختار مادة واحدة على الأقل.' : 'Please select at least one target course.',
      });
      return;
    }

    setSendingAlert(true);
    try {
      const { data } = await apiClient.post('/notifications/send', {
        title: alertTitle.trim(),
        body: alertBody.trim(),
        isGlobal: isAdmin ? isGlobal : false,
        courseIds: isGlobal ? [] : selectedCourseIds,
        targetFaculty: targetFaculty || null,
        targetDepartment: targetDepartment || null,
        targetYear: targetYear ? parseInt(targetYear, 10) : null,
        targetGroupLabel: targetGroupLabel || null,
        actionUrl: alertUrl.trim() || null,
        actionLabel: alertUrlLabel.trim() || null,
        urgent: alertUrgent,
      });

      const count = data?.data?.recipientCount ?? 0;
      setStatusBanner({
        type: 'ok',
        text: isRtl
          ? `تم إرسال الإشعار الفوري لـ ${count} طالب (من غير ما يتنشر كبوست في الفيد)!`
          : `Quick alert delivered directly to ${count} student(s) (Alerts drawer only)!`,
      });
      setAlertTitle('');
      setAlertBody('');
      setAlertUrl('');
      setAlertUrlLabel('');
      setAlertUrgent(false);
    } catch (err: unknown) {
      setStatusBanner({
        type: 'err',
        text: err instanceof Error ? err.message : 'Failed to send notification',
      });
    } finally {
      setSendingAlert(false);
    }
  };

  const toggleCourseSelection = (cid: string) => {
    setSelectedCourseIds(prev =>
      prev.includes(cid) ? prev.filter(x => x !== cid) : [...prev, cid]
    );
  };

  const handleImagePick = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    if (files.length === 0) return;

    if (mediaDrafts.length + files.length > 10) {
      alert(isRtl ? 'الحد الأقصى 10 صور في البوست الواحد.' : 'Maximum 10 images allowed per post.');
      return;
    }

    try {
      setUploadingMedia(true);
      const compressed = await Promise.all(files.map(f => compressPostImage(f, 1280, 0.82)));
      const formData = new FormData();
      compressed.forEach(f => formData.append('files', f));

      const { data } = await apiClient.post('/announcements/media', formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });

      const uploaded: MediaDraft[] = data.data || [];
      setMediaDrafts(prev => [...prev, ...uploaded]);
    } catch (err: unknown) {
      alert(err instanceof Error ? err.message : (isRtl ? 'فشل رفع الصور' : 'Image upload failed'));
    } finally {
      setUploadingMedia(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const moveMedia = (idx: number, dir: -1 | 1) => {
    const nextIdx = idx + dir;
    if (nextIdx < 0 || nextIdx >= mediaDrafts.length) return;
    setMediaDrafts(prev => {
      const copy = [...prev];
      const temp = copy[idx];
      copy[idx] = copy[nextIdx];
      copy[nextIdx] = temp;
      return copy;
    });
  };

  const addLink = () => {
    const url = newLinkUrl.trim();
    if (!url) return;
    if (!/^https?:\/\//i.test(url)) {
      alert(isRtl ? 'اللينك لازم يبدأ بـ http:// أو https://' : 'URL must start with http:// or https://');
      return;
    }
    setLinksDraft(prev => [...prev, { label: newLinkLabel.trim() || url, url }]);
    setNewLinkLabel('');
    setNewLinkUrl('');
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setStatusBanner(null);

    if (!isGlobal && selectedCourseIds.length === 0) {
      setStatusBanner({
        type: 'err',
        text: isRtl ? 'لازم تختار مادة واحدة على الأقل.' : 'Please select at least one target course.',
      });
      return;
    }

    setSubmitting(true);
    try {
      const payload = {
        courseId: !isGlobal && selectedCourseIds.length === 1 ? selectedCourseIds[0] : null,
        isGlobal: isAdmin ? isGlobal : false,
        targetCourseIds: isGlobal ? [] : selectedCourseIds,
        title: title.trim(),
        body: body.trim(),
        category,
        showAuthorInfo,
        targetFaculty: targetFaculty.trim() || null,
        targetDepartment: targetDepartment.trim() || null,
        targetYear: targetYear ? parseInt(targetYear, 10) : null,
        targetGroupLabel: targetGroupLabel.trim() || null,
        isPinned,
        sortOrder: Number.isFinite(sortOrder) ? sortOrder : 10,
        isPublished,
        sendPushNotification: sendPush,
        mediaItems: mediaDrafts.map(m => ({
          url: m.url,
          fileName: m.fileName,
          contentType: m.contentType,
          fileSizeBytes: m.fileSizeBytes,
        })),
        links: linksDraft.map(l => ({ label: l.label, url: l.url })),
      };

      if (editingId) {
        await apiClient.patch(`/announcements/${editingId}`, payload);
        setStatusBanner({ type: 'ok', text: isRtl ? 'تم تعديل البوست وتحديث الكاش بنجاح!' : 'Post updated & cache refreshed!' });
      } else {
        await apiClient.post('/announcements', payload);
        setStatusBanner({ type: 'ok', text: isRtl ? 'تم نشر البوست للطلبة بنجاح!' : 'Post published to target audience!' });
      }
      resetForm();
      await loadPosts();
    } catch (err: unknown) {
      setStatusBanner({
        type: 'err',
        text: err instanceof Error ? err.message : 'Action failed',
      });
    } finally {
      setSubmitting(false);
    }
  };

  const startEdit = (item: AnnouncementItem) => {
    setEditingId(item.id);
    setTitle(item.title);
    setBody(item.body);
    setCategory(item.category || 'General');
    setIsGlobal(item.isGlobal && isAdmin);
    setSelectedCourseIds(item.targetCourses.map(tc => tc.courseId));
    setTargetFaculty(item.targetFaculty || '');
    setTargetDepartment(item.targetDepartment || '');
    setTargetYear(item.targetYear ? String(item.targetYear) : '');
    setTargetGroupLabel(item.targetGroupLabel || '');
    setShowAuthorInfo(item.showAuthorInfo);
    setIsPinned(item.isPinned);
    setSortOrder(item.sortOrder);
    setIsPublished(item.isPublished);
    setMediaDrafts(
      item.mediaItems.map(m => ({
        url: m.url,
        fileName: m.fileName,
        contentType: m.contentType,
        fileSizeBytes: m.fileSizeBytes,
      }))
    );
    setLinksDraft(item.links.map(l => ({ label: l.label, url: l.url })));
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const togglePin = async (item: AnnouncementItem) => {
    try {
      await apiClient.patch(`/announcements/${item.id}/pin`, { isPinned: !item.isPinned });
      await loadPosts();
    } catch (err: unknown) {
      alert(err instanceof Error ? err.message : 'Failed to update pin');
    }
  };

  const togglePublished = async (item: AnnouncementItem) => {
    try {
      await apiClient.patch(`/announcements/${item.id}`, { isPublished: !item.isPublished });
      await loadPosts();
    } catch (err: unknown) {
      alert(err instanceof Error ? err.message : 'Failed to update visibility');
    }
  };

  const moveOrder = async (idx: number, dir: -1 | 1) => {
    const targetIdx = idx + dir;
    if (targetIdx < 0 || targetIdx >= posts.length) return;
    const reordered = [...posts];
    const [moved] = reordered.splice(idx, 1);
    reordered.splice(targetIdx, 0, moved);

    const updates = reordered.map((p, index) => ({
      id: p.id,
      sortOrder: (index + 1) * 10,
      isPinned: p.isPinned,
    }));

    setPosts(reordered.map((p, i) => ({ ...p, sortOrder: (i + 1) * 10 })));
    try {
      await apiClient.patch('/announcements/reorder', { items: updates });
    } catch {
      await loadPosts();
    }
  };

  const deletePost = async (id: string) => {
    if (!confirm(isRtl ? 'مسح البوست ده نهائياً؟' : 'Delete this post permanently?')) return;
    try {
      await apiClient.delete(`/announcements/${id}`);
      await loadPosts();
    } catch (err: unknown) {
      alert(err instanceof Error ? err.message : 'Delete failed');
    }
  };

  const inputClass =
    'w-full rounded-xl border border-borderSubtle bg-surfaceMuted px-3.5 py-2.5 text-sm text-textMain focus:border-primary focus:ring-2 focus:ring-primary/25 outline-none transition';

  const renderTargetAudienceBox = (heading: string) => (
    <div className="p-4 rounded-xl bg-surfaceMuted/50 border border-borderSubtle space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <label className="text-xs font-bold text-textMain uppercase flex items-center gap-1.5">
          <Layers className="w-4 h-4 text-primary" />
          {heading}
        </label>
        <div className="flex items-center gap-3">
          <span
            className={`px-2.5 py-1 rounded-lg text-[11px] font-extrabold ${
              audienceOpts.matchingStudentCount > 0
                ? 'bg-emerald-500/15 text-emerald-500'
                : 'bg-danger/15 text-danger'
            }`}
          >
            {loadingAudience
              ? (isRtl ? 'بنحسب العدد...' : 'Counting...')
              : isRtl
              ? `هيوصل لـ ${audienceOpts.matchingStudentCount} طالب`
              : `Matches ${audienceOpts.matchingStudentCount} student(s)`}
          </span>
          {isAdmin && (
            <label className="inline-flex items-center gap-2 text-xs font-bold text-primary cursor-pointer">
              <input
                type="checkbox"
                checked={isGlobal}
                onChange={e => setIsGlobal(e.target.checked)}
                className="rounded"
              />
              <Globe className="w-3.5 h-3.5" />
              {isRtl ? 'لكل طلبة الجامعة' : 'University-Wide'}
            </label>
          )}
        </div>
      </div>

      {!isGlobal && (
        <div>
          <p className="text-xs text-textLight mb-2">
            {isRtl
              ? 'اختار المواد المسجل فيها فقط — محدش من مادة تانية يقدر يشوف المحتوى:'
              : 'Select one or more of your assigned courses (strict isolation):'}
          </p>
          {courses.length === 0 ? (
            <p className="text-xs text-danger font-semibold">
              {isRtl ? 'مفيش مواد مربوطة بحسابك حاليًا.' : 'No courses assigned to your account.'}
            </p>
          ) : (
            <div className="flex flex-wrap gap-2 max-h-36 overflow-y-auto p-1">
              {courses.map(c => {
                const active = selectedCourseIds.includes(c.id);
                return (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => toggleCourseSelection(c.id)}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold border transition ${
                      active
                        ? 'bg-emerald-600 text-white border-emerald-600'
                        : 'bg-surface text-textMain border-borderSubtle hover:border-primary/50'
                    }`}
                  >
                    <BookOpen className="w-3.5 h-3.5" />
                    <span>{c.code}</span>
                    <span className="opacity-80 font-medium truncate max-w-[140px]">{c.name}</span>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5 pt-2">
        <div>
          <label className="block text-[11px] font-bold text-textLight mb-1">
            {isRtl ? 'الكلية' : 'Faculty'}
          </label>
          <select
            value={targetFaculty}
            onChange={e => setTargetFaculty(e.target.value)}
            className={inputClass}
          >
            <option value="">{isRtl ? 'كل الكليات' : 'All Faculties'}</option>
            {audienceOpts.faculties.map(fac => (
              <option key={fac} value={fac}>
                {fac}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="block text-[11px] font-bold text-textLight mb-1">
            {isRtl ? 'القسم / التخصص' : 'Department'}
          </label>
          <select
            value={targetDepartment}
            onChange={e => setTargetDepartment(e.target.value)}
            className={inputClass}
          >
            <option value="">{isRtl ? 'كل الأقسام' : 'All Departments'}</option>
            {audienceOpts.departments.map(dept => (
              <option key={dept} value={dept}>
                {dept}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="block text-[11px] font-bold text-textLight mb-1">
            {isRtl ? 'الفرقة الدراسية' : 'Academic Year'}
          </label>
          <select
            value={targetYear}
            onChange={e => setTargetYear(e.target.value)}
            className={inputClass}
          >
            <option value="">{isRtl ? 'كل الفرق' : 'All Years'}</option>
            {(audienceOpts.years.length > 0 ? audienceOpts.years : [1, 2, 3, 4]).map(yr => (
              <option key={yr} value={String(yr)}>
                {isRtl ? `الفرقة ${yr}` : `Year ${yr}`}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="block text-[11px] font-bold text-textLight mb-1">
            {isRtl ? 'المجموعة / السكشن' : 'Group / Section'}
          </label>
          <select
            value={targetGroupLabel}
            onChange={e => setTargetGroupLabel(e.target.value)}
            className={inputClass}
          >
            <option value="">{isRtl ? 'كل المجموعات' : 'All Groups / Sections'}</option>
            {audienceOpts.groups.map(grp => (
              <option key={grp} value={grp}>
                {grp}
              </option>
            ))}
          </select>
        </div>
      </div>
    </div>
  );

  return (
    <div className="p-6 lg:p-8 max-w-7xl mx-auto space-y-8">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-extrabold text-textMain flex items-center gap-2.5">
            <Bell className="w-6 h-6 text-primary" />
            {isRtl ? 'إدارة المنشورات والإعلانات الرسمية' : 'University Posts & Announcements Hub'}
          </h1>
          <p className="text-sm text-textLight mt-1">
            {isRtl
              ? 'انشر بوستات بنص وصور كاروسيل وروابط للطلبة (قراءة وحفظ فقط — بدون تعليقات أو لايكات وبعزل تام لكل مادة).'
              : 'Publish text, swipeable image carousels & links to targeted courses or university-wide (strictly read-only feed).'}
          </p>
        </div>

        <div className="flex items-center gap-2 px-3 py-1.5 rounded-xl bg-emerald-500/10 border border-emerald-500/20 text-xs font-bold text-emerald-500">
          <Shield className="w-4 h-4" />
          {isAdmin
            ? isRtl ? 'صلاحية الإدارة: نشر عام ومواد' : 'Admin Scope: Global + All Courses'
            : isRtl ? `صلاحية ${user?.role === 'TeachingAssistant' ? 'المعيد' : 'الدكتور'}: موادك المسجلة فقط` : 'Staff Scope: Assigned Courses Only'}
        </div>
      </div>

      {statusBanner && (
        <div
          className={`p-4 rounded-xl border text-sm font-semibold flex items-center justify-between ${
            statusBanner.type === 'ok'
              ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-500'
              : 'bg-danger/10 border-danger/30 text-danger'
          }`}
        >
          <span className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4" />
            {statusBanner.text}
          </span>
          <button onClick={() => setStatusBanner(null)}><X className="w-4 h-4" /></button>
        </div>
      )}

      {/* Mode Switcher: Separate Feed Post vs Quick Student Alert */}
      <div className="bg-surface p-2 rounded-2xl border border-borderSubtle grid grid-cols-1 sm:grid-cols-2 gap-2 shadow-sm">
        <button
          type="button"
          onClick={() => setMode('post')}
          className={`flex items-center justify-center gap-2.5 py-3 px-4 rounded-xl font-bold text-sm transition ${
            mode === 'post'
              ? 'bg-primary text-white shadow-sm'
              : 'text-textLight hover:text-textMain hover:bg-surfaceMuted'
          }`}
        >
          <Megaphone className="w-4 h-4" />
          <div className="text-start">
            <div>{isRtl ? 'نشر إعلان / منشور رسمي (في الفيد)' : 'Official Feed Post / Announcement'}</div>
            <div className={`text-[11px] font-medium ${mode === 'post' ? 'text-white/80' : 'text-textLight'}`}>
              {isRtl ? 'كاروسيل صور، روابط، تثبيت وترتيب في الصفحة الرئيسية' : 'Image carousel, links, pinned ordering in Campus Feed'}
            </div>
          </div>
        </button>

        <button
          type="button"
          onClick={() => setMode('alert')}
          className={`flex items-center justify-center gap-2.5 py-3 px-4 rounded-xl font-bold text-sm transition ${
            mode === 'alert'
              ? 'bg-amber-500 text-slate-950 shadow-sm'
              : 'text-textLight hover:text-textMain hover:bg-surfaceMuted'
          }`}
        >
          <Zap className="w-4 h-4" />
          <div className="text-start">
            <div>{isRtl ? 'إرسال إشعار سريع للطلبة (تنبيه فوري)' : 'Send Quick Student Alert (Push + Bell)'}</div>
            <div className={`text-[11px] font-medium ${mode === 'alert' ? 'text-slate-900/80' : 'text-textLight'}`}>
              {isRtl ? 'بيوصل لقائمة التنبيهات والإشعارات فقط بدون ما يزحم المنشورات' : 'Direct alert in Alerts modal — does NOT clutter posts feed'}
            </div>
          </div>
        </button>
      </div>

      {mode === 'alert' ? (
        <form onSubmit={handleSendQuickAlert} className="max-w-3xl mx-auto bg-surface p-6 rounded-2xl border border-borderSubtle shadow-sm space-y-5">
          <div className="flex items-center justify-between border-b border-borderSubtle pb-4">
            <div>
              <h2 className="text-lg font-bold text-textMain flex items-center gap-2">
                <Zap className="w-5 h-5 text-amber-500" />
                {isRtl ? 'إرسال إشعار سريع للطلبة' : 'Send Direct Quick Notification'}
              </h2>
              <p className="text-xs text-textLight mt-0.5">
                {isRtl
                  ? 'مثالي للتنبيهات العاجلة أو تذكير بميعاد أو لينك سريع — بيظهر عند الطالب في علامة الجرس فقط.'
                  : 'Ideal for urgent notices, reminders, or quick links — lands in student Alerts modal only.'}
              </p>
            </div>
            <label className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl bg-danger/10 border border-danger/25 text-danger text-xs font-bold cursor-pointer">
              <input type="checkbox" checked={alertUrgent} onChange={e => setAlertUrgent(e.target.checked)} />
              <AlertTriangle className="w-3.5 h-3.5" />
              {isRtl ? 'تنبيه عاجل' : 'Mark Urgent'}
            </label>
          </div>

          {/* Target Audience */}
          {renderTargetAudienceBox(isRtl ? 'الطلبة المستهدفين بالإشعار' : 'Target Notification Recipients')}

          <div>
            <label className="block text-xs font-bold text-textLight uppercase mb-1.5">
              {isRtl ? 'عنوان الإشعار' : 'Alert Title'}
            </label>
            <input
              required
              value={alertTitle}
              onChange={e => setAlertTitle(e.target.value)}
              placeholder={isRtl ? 'مثال: تأجيل سكشن النهاردة أو لينك ميتنج عاجل' : 'e.g. Today’s Section Moved to Room C3'}
              className={inputClass}
            />
          </div>

          <div>
            <label className="block text-xs font-bold text-textLight uppercase mb-1.5">
              {isRtl ? 'نص الإشعار' : 'Alert Message'}
            </label>
            <textarea
              required
              rows={3}
              value={alertBody}
              onChange={e => setAlertBody(e.target.value)}
              placeholder={isRtl ? 'اكتب التنبيه باختصار...' : 'Write short clear alert text...'}
              className={`${inputClass} resize-none`}
            />
          </div>

          {/* Optional Branded Link in Alert */}
          <div className="p-4 rounded-xl bg-surfaceMuted/40 border border-borderSubtle space-y-3">
            <label className="text-xs font-bold text-textMain uppercase flex items-center gap-1.5">
              <LinkIcon className="w-4 h-4 text-primary" />
              {isRtl ? 'رابط سريع جوا الإشعار (اختياري — واتس / يوتيوب / درايف / زووم...)' : 'Optional Action Link (WhatsApp, YouTube, Drive, Zoom...)'}
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <input
                type="text"
                value={alertUrlLabel}
                onChange={e => setAlertUrlLabel(e.target.value)}
                placeholder={isRtl ? 'نص الزرار (مثلاً: ادخل جروب الواتس)' : 'Button Label (e.g. Join WhatsApp Group)'}
                className={inputClass}
              />
              <input
                type="url"
                value={alertUrl}
                onChange={e => setAlertUrl(e.target.value)}
                placeholder="https://chat.whatsapp.com/..."
                className={inputClass}
              />
            </div>
            {alertUrl.trim() && /^https?:\/\//i.test(alertUrl.trim()) && (
              <div className="pt-1">
                <div className="text-[11px] font-bold text-textLight mb-1.5">
                  {isRtl ? 'شكل الزرار اللي هيظهر للطالب:' : 'Student Button Preview:'}
                </div>
                <BrandedLinkButton url={alertUrl.trim()} label={alertUrlLabel.trim() || alertUrl.trim()} />
              </div>
            )}
          </div>

          <div className="flex justify-end pt-2">
            <button
              type="submit"
              disabled={sendingAlert || audienceOpts.matchingStudentCount === 0}
              className="inline-flex items-center gap-2 px-6 py-3 bg-amber-500 text-slate-950 rounded-xl hover:bg-amber-400 disabled:opacity-50 transition font-extrabold text-sm shadow-sm"
            >
              <Zap className="w-4 h-4" />
              {sendingAlert ? (isRtl ? 'جاري الإرسال...' : 'Sending...') : (isRtl ? 'إرسال الإشعار الفوري الآن' : 'Send Quick Alert Now')}
            </button>
          </div>
        </form>
      ) : (
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        {/* Composer Column */}
        <form onSubmit={handleSubmit} className="lg:col-span-6 bg-surface p-6 rounded-2xl border border-borderSubtle shadow-sm space-y-5">
          <div className="flex items-center justify-between border-b border-borderSubtle pb-4">
            <h2 className="text-lg font-bold text-textMain">
              {editingId ? (isRtl ? 'تعديل المنشور' : 'Edit Post') : (isRtl ? 'نشر منشور جديد' : 'Compose New Post')}
            </h2>
            {editingId && (
              <button type="button" onClick={resetForm} className="text-xs font-bold text-danger hover:underline">
                {isRtl ? 'إلغاء التعديل' : 'Cancel Edit'}
              </button>
            )}
          </div>

          {/* Author Identity Toggle */}
          <div className="p-3.5 rounded-xl bg-surfaceMuted/70 border border-borderSubtle space-y-2">
            <label className="block text-xs font-bold text-textLight uppercase">
              {isRtl ? 'ظهور بيانات الناشر' : 'Author Attribution'}
            </label>
            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => setShowAuthorInfo(true)}
                className={`flex items-center justify-center gap-2 py-2.5 px-3 rounded-xl border text-xs font-bold transition ${
                  showAuthorInfo
                    ? 'bg-primary text-white border-primary shadow-sm'
                    : 'bg-surface text-textMain border-borderSubtle hover:border-primary/40'
                }`}
              >
                <UserCheck className="w-4 h-4" />
                {isRtl ? `باسمي (${user?.fullName})` : 'Show Author Name'}
              </button>
              <button
                type="button"
                onClick={() => setShowAuthorInfo(false)}
                className={`flex items-center justify-center gap-2 py-2.5 px-3 rounded-xl border text-xs font-bold transition ${
                  !showAuthorInfo
                    ? 'bg-primary text-white border-primary shadow-sm'
                    : 'bg-surface text-textMain border-borderSubtle hover:border-primary/40'
                }`}
              >
                <UserX className="w-4 h-4" />
                {isRtl ? 'بوست سادة (بدون اسم)' : 'Plain Official (Anonymous)'}
              </button>
            </div>
          </div>

          {/* Category */}
          <div>
            <label className="block text-xs font-bold text-textLight uppercase mb-2">
              {isRtl ? 'التصنيف / القسم' : 'Category'}
            </label>
            <div className="flex flex-wrap gap-2">
              {CATEGORIES.map(cat => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setCategory(cat)}
                  className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition ${
                    category === cat
                      ? 'bg-primary text-white border-primary'
                      : 'bg-surfaceMuted text-textLight border-borderSubtle hover:text-textMain'
                  }`}
                >
                  {isRtl ? categoryLabels[cat].ar : categoryLabels[cat].en}
                </button>
              ))}
            </div>
          </div>

          {/* Target Scope & Multi-Course Selection */}
          {renderTargetAudienceBox(isRtl ? 'الجمهور والمواد المستهدفة' : 'Target Audience & Courses')}

          {/* Title & Body */}
          <div>
            <label className="block text-xs font-bold text-textLight uppercase mb-1.5">
              {isRtl ? 'عنوان المنشور' : 'Post Title'}
            </label>
            <input
              required
              value={title}
              onChange={e => setTitle(e.target.value)}
              placeholder={isRtl ? 'مثال: جدول امتحانات الميدترم النهائي' : 'e.g. Midterm Exam Schedule Posted'}
              className={inputClass}
            />
          </div>

          <div>
            <label className="block text-xs font-bold text-textLight uppercase mb-1.5">
              {isRtl ? 'تفاصيل المنشور' : 'Post Content'}
            </label>
            <textarea
              required
              rows={4}
              value={body}
              onChange={e => setBody(e.target.value)}
              placeholder={isRtl ? 'اكتب كل التفاصيل هنا بوضوح للطلبة...' : 'Write clear details for students...'}
              className={`${inputClass} resize-y`}
            />
          </div>

          {/* Multi-Image Carousel Builder */}
          <div className="p-4 rounded-xl bg-surfaceMuted/40 border border-borderSubtle space-y-3">
            <div className="flex items-center justify-between">
              <label className="text-xs font-bold text-textMain uppercase flex items-center gap-1.5">
                <ImagePlus className="w-4 h-4 text-primary" />
                {isRtl ? 'صور البوست (كاروسيل)' : 'Carousel Images'} ({mediaDrafts.length}/10)
              </label>
              <button
                type="button"
                disabled={uploadingMedia}
                onClick={() => fileInputRef.current?.click()}
                className="px-3 py-1.5 rounded-lg bg-primary/15 text-primary text-xs font-bold hover:bg-primary/25 transition"
              >
                {uploadingMedia ? (isRtl ? 'جاري الضغط والرفع...' : 'Compressing...') : (isRtl ? '+ رفع صور' : '+ Upload Images')}
              </button>
              <input
                ref={fileInputRef}
                type="file"
                multiple
                accept="image/jpeg,image/png,image/webp"
                onChange={handleImagePick}
                className="hidden"
              />
            </div>

            {mediaDrafts.length > 0 && (
              <div className="flex gap-3 overflow-x-auto pb-2">
                {mediaDrafts.map((m, idx) => (
                  <div key={idx} className="relative shrink-0 w-28 rounded-xl overflow-hidden border border-borderSubtle bg-surface">
                    <img src={m.url} alt={m.fileName} className="w-28 h-24 object-cover" />
                    <div className="flex items-center justify-between px-1.5 py-1 bg-surfaceMuted text-[10px] font-bold">
                      <button type="button" onClick={() => moveMedia(idx, -1)} className="hover:text-primary"><ChevronLeft className="w-3.5 h-3.5" /></button>
                      <span>#{idx + 1}</span>
                      <button type="button" onClick={() => moveMedia(idx, 1)} className="hover:text-primary"><ChevronRight className="w-3.5 h-3.5" /></button>
                    </div>
                    <button
                      type="button"
                      onClick={() => setMediaDrafts(prev => prev.filter((_, i) => i !== idx))}
                      className="absolute top-1 end-1 w-5 h-5 rounded-full bg-black/70 text-white flex items-center justify-center"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Links Builder */}
          <div className="p-4 rounded-xl bg-surfaceMuted/40 border border-borderSubtle space-y-3">
            <label className="text-xs font-bold text-textMain uppercase flex items-center gap-1.5">
              <LinkIcon className="w-4 h-4 text-primary" />
              {isRtl ? 'روابط مرفقة (http/https)' : 'Attached Links (http/https)'}
            </label>
            <div className="flex flex-col sm:flex-row gap-2">
              <input
                type="text"
                value={newLinkLabel}
                onChange={e => setNewLinkLabel(e.target.value)}
                placeholder={isRtl ? 'اسم الرابط' : 'Link label'}
                className={inputClass}
              />
              <input
                type="url"
                value={newLinkUrl}
                onChange={e => setNewLinkUrl(e.target.value)}
                placeholder="https://..."
                className={inputClass}
              />
              <button
                type="button"
                onClick={addLink}
                className="px-3.5 py-2 rounded-xl bg-primary/15 text-primary hover:bg-primary/25 text-xs font-bold shrink-0 flex items-center justify-center gap-1"
              >
                <Plus className="w-4 h-4" />
                {isRtl ? 'إضافة' : 'Add'}
              </button>
            </div>
            {linksDraft.map((l, idx) => (
              <div key={idx} className="flex items-center justify-between gap-2">
                <div className="flex-1 min-w-0">
                  <BrandedLinkButton url={l.url} label={l.label} compact />
                </div>
                <button
                  type="button"
                  onClick={() => setLinksDraft(prev => prev.filter((_, i) => i !== idx))}
                  className="text-danger hover:bg-danger/10 p-2 rounded-lg"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            ))}
          </div>

          {/* Ordering & Options */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-center pt-1">
            <label className="flex items-center gap-2 text-xs font-bold text-textMain cursor-pointer">
              <input type="checkbox" checked={isPinned} onChange={e => setIsPinned(e.target.checked)} />
              <Pin className="w-3.5 h-3.5 text-amber-500" />
              {isRtl ? 'تثبيت أعلى الصفحة' : 'Pin to Top'}
            </label>

            <label className="flex items-center gap-2 text-xs font-bold text-textMain cursor-pointer">
              <input type="checkbox" checked={sendPush} onChange={e => setSendPush(e.target.checked)} />
              <Bell className="w-3.5 h-3.5 text-primary" />
              {isRtl ? 'إرسال إشعار للطلبة' : 'Send Push Alert'}
            </label>

            <div className="flex items-center gap-2">
              <span className="text-xs font-bold text-textLight shrink-0">{isRtl ? 'الأولوية:' : 'Order:'}</span>
              <input
                type="number"
                value={sortOrder}
                onChange={e => setSortOrder(parseInt(e.target.value || '10', 10))}
                className="w-full px-2.5 py-1.5 rounded-lg border border-borderSubtle bg-surfaceMuted text-textMain text-xs font-bold"
              />
            </div>
          </div>

          <div className="flex justify-end pt-3 border-t border-borderSubtle">
            <button
              type="submit"
              disabled={submitting || uploadingMedia}
              className="inline-flex items-center gap-2 px-6 py-3 bg-primary text-white rounded-xl hover:bg-primary/90 disabled:opacity-50 transition font-bold text-sm shadow-sm"
            >
              <Send className="w-4 h-4" />
              {submitting
                ? (isRtl ? 'جاري النشر...' : 'Publishing...')
                : editingId
                ? (isRtl ? 'حفظ التعديلات' : 'Update Post')
                : (isRtl ? 'نشر المنشور الآن' : 'Publish Post')}
            </button>
          </div>
        </form>

        {/* Manage / Reorder Column */}
        <div className="lg:col-span-6 space-y-4">
          <div className="bg-surface p-4 rounded-2xl border border-borderSubtle shadow-sm flex flex-wrap items-center justify-between gap-3">
            <h3 className="font-bold text-textMain">
              {isRtl ? 'ترتيب وإدارة المنشورات' : 'Published Feed Control'} ({posts.length})
            </h3>
            <div className="flex flex-wrap gap-1.5">
              {['All', ...CATEGORIES].map(cat => (
                <button
                  key={cat}
                  onClick={() => setFilterCat(cat)}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition ${
                    filterCat === cat
                      ? 'bg-primary text-white'
                      : 'bg-surfaceMuted text-textLight hover:text-textMain'
                  }`}
                >
                  {isRtl ? categoryLabels[cat].ar : categoryLabels[cat].en}
                </button>
              ))}
            </div>
          </div>

          {loadingPosts ? (
            <div className="p-8 text-center text-textLight text-sm">{isRtl ? 'جاري تحميل المنشورات...' : 'Loading posts...'}</div>
          ) : posts.length === 0 ? (
            <div className="p-10 text-center bg-surface rounded-2xl border border-dashed border-borderSubtle text-textLight text-sm">
              {isRtl ? 'مفيش منشورات في التصنيف ده لسة.' : 'No posts in this category yet.'}
            </div>
          ) : (
            <div className="space-y-3">
              {posts.map((post, idx) => (
                <div
                  key={post.id}
                  className={`bg-surface p-4 rounded-2xl border shadow-sm space-y-3 transition ${
                    post.isPinned ? 'border-amber-500/40 ring-1 ring-amber-500/15' : 'border-borderSubtle'
                  } ${!post.isPublished ? 'opacity-65' : ''}`}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="space-y-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        {post.isPinned && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-500 text-[10px] font-extrabold">
                            <Pin className="w-3 h-3" /> {isRtl ? 'مثبت' : 'Pinned'}
                          </span>
                        )}
                        <span className="px-2 py-0.5 rounded-full bg-primary/15 text-primary text-[10px] font-extrabold">
                          {isRtl ? (categoryLabels[post.category]?.ar || post.category) : post.category}
                        </span>
                        {post.isGlobal ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-indigo-500/15 text-indigo-400 text-[10px] font-bold">
                            <Globe className="w-3 h-3" /> {isRtl ? 'عام للجامعة' : 'Global'}
                          </span>
                        ) : (
                          post.targetCourses.map(tc => (
                            <span key={tc.courseId} className="px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-500 text-[10px] font-bold">
                              {tc.code}
                            </span>
                          ))
                        )}
                        {post.targetFaculty && (
                          <span className="px-2 py-0.5 rounded-full bg-surfaceMuted text-textMain text-[10px] font-bold">
                            {post.targetFaculty}
                          </span>
                        )}
                        {!post.showAuthorInfo && (
                          <span className="px-2 py-0.5 rounded-full bg-surfaceMuted text-textLight text-[10px] font-bold">
                            {isRtl ? 'سادة بدون اسم' : 'Plain / Anonymous'}
                          </span>
                        )}
                      </div>

                      <h4 className="font-bold text-textMain text-sm leading-snug">{post.title}</h4>
                      <p className="text-xs text-textLight line-clamp-2">{post.body}</p>
                    </div>

                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        onClick={() => moveOrder(idx, -1)}
                        disabled={idx === 0}
                        title={isRtl ? 'رفع لفوق' : 'Move Up'}
                        className="p-1.5 rounded-lg text-textLight hover:bg-surfaceMuted hover:text-primary disabled:opacity-30"
                      >
                        <ArrowUp className="w-4 h-4" />
                      </button>
                      <button
                        onClick={() => moveOrder(idx, 1)}
                        disabled={idx === posts.length - 1}
                        title={isRtl ? 'نزول لتحت' : 'Move Down'}
                        className="p-1.5 rounded-lg text-textLight hover:bg-surfaceMuted hover:text-primary disabled:opacity-30"
                      >
                        <ArrowDown className="w-4 h-4" />
                      </button>
                    </div>
                  </div>

                  {post.mediaItems.length > 0 && (
                    <div className="flex gap-2 overflow-x-auto pb-1">
                      {post.mediaItems.map(m => (
                        <img key={m.id} src={m.url} alt={m.fileName} className="w-16 h-12 rounded-lg object-cover border border-borderSubtle" />
                      ))}
                    </div>
                  )}

                  {post.links.length > 0 && (
                    <div className="flex flex-wrap gap-2">
                      {post.links.map(l => (
                        <BrandedLinkButton key={l.id} url={l.url} label={l.label} compact />
                      ))}
                    </div>
                  )}

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-borderSubtle text-xs text-textLight">
                    <div>
                      <span>{post.showAuthorInfo ? `${post.authorName} (${post.authorRoleLabel || ''})` : (isRtl ? 'منشور سادة' : 'Anonymous Post')}</span>
                      <span className="mx-1.5">•</span>
                      <span>#{post.sortOrder}</span>
                      {post.links.length > 0 && <span className="ms-2 text-primary font-semibold">🔗 {post.links.length}</span>}
                    </div>

                    <div className="flex items-center gap-1">
                      <button onClick={() => togglePin(post)} title={isRtl ? 'تثبيت / إلغاء' : 'Pin / Unpin'} className="p-1.5 rounded-lg hover:bg-surfaceMuted text-amber-500">
                        {post.isPinned ? <PinOff className="w-4 h-4" /> : <Pin className="w-4 h-4" />}
                      </button>
                      <button onClick={() => togglePublished(post)} title={isRtl ? 'إظهار / إخفاء' : 'Publish / Hide'} className="p-1.5 rounded-lg hover:bg-surfaceMuted text-textMain">
                        {post.isPublished ? <Eye className="w-4 h-4" /> : <EyeOff className="w-4 h-4 text-danger" />}
                      </button>
                      <button onClick={() => startEdit(post)} title={isRtl ? 'تعديل' : 'Edit'} className="p-1.5 rounded-lg hover:bg-surfaceMuted text-primary">
                        <Edit2 className="w-4 h-4" />
                      </button>
                      <button onClick={() => deletePost(post.id)} title={isRtl ? 'حذف' : 'Delete'} className="p-1.5 rounded-lg hover:bg-danger/10 text-danger">
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
      )}
    </div>
  );
}
