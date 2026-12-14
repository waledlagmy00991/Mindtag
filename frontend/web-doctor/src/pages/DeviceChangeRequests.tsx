import { useCallback, useEffect, useState } from 'react';
import axios from 'axios';
import { apiClient } from '../api/client';
import { usePreferencesStore } from '../store/preferencesStore';

interface ChangeRequest {
  id: string; state: string; createdAtUtc: string; currentDeviceId: string; newDeviceId: string;
  deviceFingerprint: string; platform: string; reviewNote?: string;
  user: { id: string; fullName: string; email: string; role: string; isActive: boolean; securityReviewSuspended: boolean } | null;
}

export default function DeviceChangeRequests() {
  const { language } = usePreferencesStore(); const ar = language !== 'en';
  const [items, setItems] = useState<ChangeRequest[]>([]); const [loading, setLoading] = useState(true);
  const [notes, setNotes] = useState<Record<string, string>>({}); const [error, setError] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const load = useCallback(async () => {
    setLoading(true);
    try { const { data } = await apiClient.get('/admin/security/device-reset-requests', { params: { state: 'Pending' } }); setItems(data.data.items); setError(''); }
    catch (err: unknown) {
      const status = axios.isAxiosError(err) ? err.response?.status : undefined;
      const apiMessage = axios.isAxiosError(err) ? err.response?.data?.error?.message : undefined;
      const detail = apiMessage || (status ? `HTTP ${status}` : undefined);
      setError(ar ? `تعذر تحميل الطلبات.${detail ? ` ${detail}` : ' تحقق من اتصال الخادم وصلاحية Admin.'}` : `Could not load requests.${detail ? ` ${detail}` : ' Check the API connection and Admin access.'}`);
    }
    finally { setLoading(false); }
  }, [ar]);
  useEffect(() => { void load(); }, [load]);
  const review = async (item: ChangeRequest, decision: 'Approve' | 'Reject') => {
    const note = notes[item.id]?.trim();
    if (!note) { setError(ar ? 'ملاحظة المراجعة مطلوبة.' : 'A review note is required.'); return; }
    setBusy(item.id); setError('');
    try { await apiClient.post(`/admin/security/device-reset-requests/${item.id}/review`, { decision, note }); await load(); }
    catch { setError(ar ? 'تعذر حفظ قرار المراجعة. قد يكون الربط قد تغيّر بالفعل.' : 'Could not save the decision. The binding may have changed already.'); }
    finally { setBusy(null); }
  };
  const fingerprint = (value: string) => { try { return JSON.stringify(JSON.parse(value), null, 2); } catch { return value; } };
  return <main className="mx-auto max-w-5xl p-6 md:p-8" dir={ar ? 'rtl' : 'ltr'}>
    <h1 className="mb-2 text-2xl font-bold">{ar ? 'طلبات تغيير جهاز الطالب' : 'Student Device Change Requests'}</h1>
    <p className="mb-6 text-sm text-textLight">{ar ? 'الموافقة تنقل الربط للجهاز الجديد وتبطل جلسات الطالب؛ سيحتاج إلى تسجيل الدخول مجددًا. الرفض لا يغير الربط الحالي.' : 'Approval moves the binding to the new device and revokes the student sessions; they must sign in again. Rejection leaves the current binding unchanged.'}</p>
    {error && <p role="alert" className="mb-4 rounded-xl bg-danger/10 p-4 text-danger">{error}</p>}
    {loading ? <p role="status">{ar ? 'جارٍ التحميل...' : 'Loading...'}</p> : items.length === 0 ? <p>{ar ? 'لا توجد طلبات معلقة.' : 'No pending requests.'}</p> : <div className="space-y-4">{items.map(item => <article key={item.id} className="rounded-xl border border-borderSubtle bg-surface p-5">
        <header className="mb-4 flex flex-wrap justify-between gap-2"><h2 className="font-bold">{item.user?.fullName} · {item.user?.email}</h2><time className="text-sm text-textLight">{new Date(item.createdAtUtc).toISOString()} UTC</time></header>
        <p className="mb-3 text-sm">{ar ? 'الحساب' : 'Account'}: {item.user?.id} · {item.user?.role} · {item.user?.isActive ? (ar ? 'نشط' : 'Active') : (ar ? 'معطّل' : 'Inactive')}</p>
        <div className="grid gap-3 md:grid-cols-2"><div className="rounded-lg bg-surfaceMuted p-4"><h3 className="font-semibold">{ar ? 'الجهاز الحالي' : 'Current device'}</h3><p className="break-all text-xs">{item.currentDeviceId}</p></div><div className="rounded-lg bg-surfaceMuted p-4"><h3 className="font-semibold">{ar ? 'الجهاز المطلوب' : 'Requested device'}</h3><p className="break-all text-xs">{item.newDeviceId} · {item.platform}</p><pre className="mt-2 overflow-auto whitespace-pre-wrap break-all text-xs">{fingerprint(item.deviceFingerprint)}</pre></div></div>
        <label className="mt-4 block text-sm font-semibold">{ar ? 'ملاحظة المراجعة (مطلوبة)' : 'Review note (required)'}</label><textarea maxLength={1000} value={notes[item.id] ?? ''} onChange={e => setNotes(current => ({ ...current, [item.id]: e.target.value }))} className="mt-1 w-full rounded-lg border border-borderSubtle bg-background p-3"/>
        <div className="mt-3 flex flex-wrap gap-2"><button disabled={busy === item.id} onClick={() => void review(item, 'Approve')} className="rounded-lg bg-emerald-700 px-4 py-2 text-white disabled:opacity-50">{ar ? 'الموافقة ونقل الربط' : 'Approve and move binding'}</button><button disabled={busy === item.id} onClick={() => void review(item, 'Reject')} className="rounded-lg bg-danger px-4 py-2 text-white disabled:opacity-50">{ar ? 'رفض الطلب' : 'Reject request'}</button></div>
      </article>)}</div>}
  </main>;
}
