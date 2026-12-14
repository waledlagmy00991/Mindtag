import { useCallback, useEffect, useState } from 'react';
import { apiClient } from '../api/client';
import { usePreferencesStore } from '../store/preferencesStore';
import { Link } from 'react-router-dom';

interface BackupStatus { enabled: boolean; provider: string; providerReady: boolean; history: Array<{ id: string; state: string; startedAtUtc: string; completedAtUtc?: string; sha256?: string; failureCode?: string }> }

export default function BackupCenter() {
  const { language } = usePreferencesStore();
  const ar = language !== 'en';
  const [status, setStatus] = useState<BackupStatus | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [code, setCode] = useState('');
  const load = useCallback(async () => { try { const { data } = await apiClient.get('/admin/backups'); setStatus(data.data); setError(''); } catch (error: unknown) { const response = typeof error === 'object' && error !== null && 'response' in error ? (error as { response?: { status?: number; data?: { error?: { message?: string } } } }).response : undefined; setError(response?.data?.error?.message || (response?.status ? `HTTP ${response.status}` : ar ? 'تعذر الاتصال بالخادم. ستظل جلستك محفوظة.' : 'Could not connect to the server. Your session remains saved.')); } }, [ar]);
  useEffect(() => { void load(); }, [load]);
  const run = async () => {
    if (!code.trim()) { setError(ar ? 'أدخل رمز التحقق بخطوتين أولًا.' : 'Enter a TOTP code first.'); return; }
    setBusy(true); setError('');
    try { await apiClient.post('/auth/totp/step-up', { code }); await apiClient.post('/admin/backups/run', {}, { headers: { 'Idempotency-Key': crypto.randomUUID() } }); await load(); }
    catch (error: unknown) {
      const responseError = typeof error === 'object' && error !== null && 'response' in error
        ? (error as { response?: { data?: { error?: unknown } } }).response?.data?.error
        : null;
      setError(typeof responseError === 'string' ? responseError : ar ? 'تعذر بدء النسخ؛ المتطلبات التشغيلية غير مكتملة.' : 'Backup could not start; required operational configuration is incomplete.');
    }
    finally { setBusy(false); setCode(''); }
  };
  return <main className="mx-auto max-w-5xl p-6 md:p-8" dir={ar ? 'rtl' : 'ltr'}>
    <header className="mb-6"><h1 className="text-2xl font-bold">{ar ? 'مركز النسخ الاحتياطي' : 'Backup Center'}</h1><p className="mt-1 text-sm text-textLight">{ar ? 'لا يتم تشغيل أي مهمة قبل توفير مزود ومفاتيح وسياسة استعادة معتمدة.' : 'Jobs remain disabled until a provider, keys, and approved recovery policy are configured.'}</p></header>
    {error && <p role="alert" className="mb-4 rounded-xl bg-danger/10 p-4 text-danger">{error} <Link className="font-semibold underline" to="/app/settings">{ar ? 'إعداد TOTP من الإعدادات' : 'Set up TOTP in Settings'}</Link></p>}
    {!status ? <p role="status">{ar ? 'جارٍ التحميل...' : 'Loading...'}</p> : <>
       <section className="mb-6 rounded-2xl border border-borderSubtle bg-surface p-5"><p><strong>{ar ? 'الحالة:' : 'Status:'}</strong> {status.providerReady ? (ar ? 'جاهز' : 'Ready') : (ar ? 'معطّل بأمان' : 'Safely disabled')}</p><p className="mt-2"><strong>{ar ? 'المزود:' : 'Provider:'}</strong> {status.provider}</p><p className="mt-2 text-sm text-textLight">{ar ? 'هذه الشاشة تعرض حالة وسجل مهام النظام فقط. لا يوجد حاليًا موصل نسخ SQL Server معتمد أو وجهة مشفرة؛ لذلك لا يتم إنشاء نسخة احتياطية أو استعادة بيانات.' : 'This page only shows system backup status and job history. No approved SQL Server backup adapter or encrypted destination is configured, so no backup or restore is currently performed.'}</p></section>
      <section className="mb-6 rounded-2xl border border-borderSubtle bg-surface p-5"><h2 className="mb-3 text-lg font-bold">{ar ? 'تشغيل يدوي' : 'Run manually'}</h2><label className="mb-2 block text-sm" htmlFor="step-up-code">{ar ? 'رمز TOTP للتأكيد الحديث' : 'TOTP step-up code'}</label><div className="flex flex-wrap gap-3"><input id="step-up-code" inputMode="numeric" maxLength={10} value={code} onChange={e => setCode(e.target.value)} className="rounded-lg border border-borderSubtle bg-background px-3 py-2"/><button disabled={busy || !status.providerReady} onClick={run} className="rounded-lg bg-primary px-4 py-2 font-semibold text-white disabled:opacity-50">{busy ? (ar ? 'جارٍ التنفيذ...' : 'Working...') : (ar ? 'تشغيل النسخ' : 'Run backup now')}</button></div></section>
      <section className="overflow-x-auto rounded-2xl border border-borderSubtle bg-surface p-5"><h2 className="mb-3 text-lg font-bold">{ar ? 'السجل' : 'History'}</h2>{status.history.length ? <table className="w-full min-w-[550px] text-sm"><thead><tr><th className="p-2 text-start">ID</th><th className="p-2 text-start">{ar ? 'الحالة' : 'State'}</th><th className="p-2 text-start">UTC</th><th className="p-2 text-start">SHA-256</th></tr></thead><tbody>{status.history.map(x => <tr key={x.id} className="border-t border-borderSubtle"><td className="p-2">{x.id}</td><td className="p-2">{x.state}</td><td className="p-2">{new Date(x.startedAtUtc).toLocaleString(undefined, { timeZone: 'UTC', timeZoneName: 'short' })}</td><td className="p-2">{x.sha256 ?? x.failureCode ?? '—'}</td></tr>)}</tbody></table> : <p className="text-textLight">{ar ? 'لا توجد مهام بعد.' : 'No backup jobs yet.'}</p>}</section>
    </>}
  </main>;
}
