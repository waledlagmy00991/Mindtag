import { useCallback, useEffect, useState } from 'react';
import axios from 'axios';
import { apiClient } from '../api/client';
import { usePreferencesStore } from '../store/preferencesStore';

interface CaseUser { id: string; email: string; fullName: string; role: string; isActive: boolean; securityReviewSuspended: boolean }
interface DeviceCase {
  id: string; state: string; createdAtUtc: string; reviewNote?: string;
  firstUser: CaseUser | null; secondUser: CaseUser | null;
  firstDeviceId: string; secondDeviceId: string; firstDeviceFingerprint: string; secondDeviceFingerprint: string;
  firstPlatform: string; secondPlatform: string;
}

export default function DeviceSecurityCases() {
  const { language } = usePreferencesStore(); const ar = language !== 'en';
  const [items, setItems] = useState<DeviceCase[]>([]); const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notes, setNotes] = useState<Record<string, string>>({}); const [busy, setBusy] = useState<string | null>(null);
  const load = useCallback(async () => { setLoading(true); try { const { data } = await apiClient.get('/admin/security/device-cases', { params: { state: 'Pending' } }); setItems(data.data.items); setError(''); } catch (err: unknown) { const status = axios.isAxiosError(err) ? err.response?.status : undefined; const detail = axios.isAxiosError(err) ? err.response?.data?.error?.message : undefined; setError(ar ? `تعذر تحميل القضايا.${detail || (status ? ` HTTP ${status}` : ' تحقق من اتصال الخادم وصلاحية Admin.')}` : `Could not load cases.${detail || (status ? ` HTTP ${status}` : ' Check API connection and Admin access.')}`); } finally { setLoading(false); } }, [ar]);
  useEffect(() => { void load(); }, [load]);
  const review = async (item: DeviceCase, decision: 'Clear' | 'KeepSuspended') => {
    const note = notes[item.id]?.trim(); if (!note) { setError(ar ? 'اكتب ملاحظة المراجعة أولًا.' : 'Enter a review note first.'); return; }
    setBusy(item.id); setError('');
    try { await apiClient.post(`/admin/security/device-cases/${item.id}/review`, { decision, note }); await load(); }
    catch (err: unknown) { const status = axios.isAxiosError(err) ? err.response?.status : undefined; const detail = axios.isAxiosError(err) ? err.response?.data?.error?.message : undefined; setError(ar ? `تعذر حفظ قرار المراجعة.${detail || (status ? ` HTTP ${status}` : '')}` : `Could not save the review decision.${detail || (status ? ` HTTP ${status}` : '')}`); }
    finally { setBusy(null); }
  };
  const renderFingerprint = (value: string) => { try { return JSON.stringify(JSON.parse(value), null, 2); } catch { return value; } };
  return <main className="mx-auto max-w-6xl p-6 md:p-8" dir={ar ? 'rtl' : 'ltr'}>
    <h1 className="mb-2 text-2xl font-bold">{ar ? 'مراجعة تعارضات أجهزة الطلاب' : 'Student Device Conflict Review'}</h1>
    <p className="mb-6 text-sm text-textLight">{ar ? 'تظهر هنا محاولات تسجيل دخول حساب طالب من معرّف جهاز مربوط بحساب طالب آخر. المعرّف والبصمة بيانات تطبيق قابلة للتغيير وليستا إثباتًا ماديًا أو MAC address.' : 'Cases appear when a student account attempts login from a device ID bound to another student. IDs and fingerprints are app-reported, changeable data, not physical proof or a MAC address.'}</p>
    {error && <p role="alert" className="mb-4 rounded-xl bg-danger/10 p-4 text-danger">{error}</p>}
    {loading ? <p role="status">{ar ? 'جارٍ التحميل...' : 'Loading...'}</p> : items.length === 0 ? <p>{ar ? 'لا توجد قضايا معلقة.' : 'No pending cases.'}</p> : <div className="space-y-4">{items.map(item => <article key={item.id} className="rounded-xl border border-borderSubtle bg-surface p-5">
        <header className="mb-4 flex flex-wrap justify-between gap-2"><h2 className="font-bold">{ar ? 'قضية معلقة' : 'Pending review'} · {item.id}</h2><time className="text-sm text-textLight">{new Date(item.createdAtUtc).toISOString()} UTC</time></header>
        <div className="grid gap-4 md:grid-cols-2">{[{ user: item.firstUser, device: item.firstDeviceId, fingerprint: item.firstDeviceFingerprint, platform: item.firstPlatform }, { user: item.secondUser, device: item.secondDeviceId, fingerprint: item.secondDeviceFingerprint, platform: item.secondPlatform }].map((entry, index) => <section key={index} className="rounded-lg bg-surfaceMuted p-4">
          <h3 className="font-semibold">{entry.user?.fullName ?? (ar ? 'مستخدم محذوف' : 'Unavailable user')}</h3><p>{entry.user?.email} · {entry.user?.role} · {entry.user?.id}</p><p className="mt-2 text-sm">{ar ? 'حالة الحساب' : 'Account state'}: {entry.user?.securityReviewSuspended ? (ar ? 'معلّق للمراجعة' : 'Suspended for review') : entry.user?.isActive ? (ar ? 'نشط' : 'Active') : (ar ? 'معطّل' : 'Inactive')}</p>
          <p className="mt-2 break-all text-xs">{ar ? 'معرّف الجهاز' : 'Device ID'}: {entry.device}</p><p className="text-xs">{ar ? 'المنصة المعلنة' : 'Reported platform'}: {entry.platform}</p><pre className="mt-2 overflow-auto whitespace-pre-wrap break-all text-xs">{renderFingerprint(entry.fingerprint)}</pre>
        </section>)}</div>
        <label className="mt-4 block text-sm font-semibold">{ar ? 'ملاحظة المراجعة (مطلوبة)' : 'Review note (required)'}</label><textarea maxLength={1000} value={notes[item.id] ?? ''} onChange={e => setNotes(current => ({ ...current, [item.id]: e.target.value }))} className="mt-1 w-full rounded-lg border border-borderSubtle bg-background p-3"/>
        <div className="mt-3 flex flex-wrap gap-2"><button disabled={busy === item.id} onClick={() => void review(item, 'Clear')} className="rounded-lg bg-emerald-700 px-4 py-2 text-white disabled:opacity-50">{ar ? 'إنهاء المراجعة ورفع التعليق' : 'Clear case and restore access'}</button><button disabled={busy === item.id} onClick={() => void review(item, 'KeepSuspended')} className="rounded-lg bg-danger px-4 py-2 text-white disabled:opacity-50">{ar ? 'تأكيد التعليق' : 'Keep both accounts suspended'}</button></div>
      </article>)}</div>}
  </main>;
}
