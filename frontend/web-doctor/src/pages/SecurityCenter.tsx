import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { apiClient } from '../api/client';
import { useTranslation } from '../i18n/translations';

interface AuditEvent {
  id: string;
  createdAt: string;
  action: string;
  userId: string | null;
  targetId: string | null;
  ipAddress: string | null;
  userAgentReported: string | null;
  isSuccess: boolean;
  correlationId: string | null;
  route: string | null;
  httpMethod: string | null;
  statusCode: number | null;
  actorRole: string | null;
  ipProvenance: string | null;
  metadata: string | null;
  actor: { id: string; email: string; fullName: string; role: string; isActive: boolean; createdAt: string } | null;
}

export default function SecurityCenter() {
  const { isRtl } = useTranslation();
  const [items, setItems] = useState<AuditEvent[]>([]);
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [action, setAction] = useState('');
  const [stepUp, setStepUp] = useState('');
  const [verified, setVerified] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [expanded, setExpanded] = useState<string | null>(null);

  useEffect(() => {
    if (!verified) { setLoading(false); return; }
    let cancelled = false;
    setLoading(true);
    setError(false);
    apiClient.get('/admin/security/audit', { params: { page, limit: 50, action: action || undefined } })
      .then(({ data }) => {
        if (!cancelled) {
          setItems(data.data.items);
          setTotal(data.data.total);
        }
      })
      .catch(() => { if (!cancelled) setError(true); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [page, action, verified]);

  const text = isRtl
    ? { title: 'مركز الأمان', subtitle: 'سجل الأحداث الأمنية وطلبات API. التوقيت UTC، وعنوان IP هو ما رآه الخادم ولا يحدد موقعًا جغرافيًا.', action: 'نوع الحدث', all: 'كل الأحداث', time: 'الوقت (UTC)', result: 'النتيجة', route: 'المسار', actor: 'المنفذ', target: 'الهدف', source: 'عنوان المصدر', previous: 'السابق', next: 'التالي', empty: 'لا توجد أحداث ضمن هذه الصفحة.', error: 'تعذر تحميل السجل. قد تتطلب الجلسة تسجيل دخول حديثًا.', details: 'عرض التفاصيل', hide: 'إخفاء التفاصيل', device: 'User-Agent المرسل (ليس إثباتًا لنوع الجهاز)', provenance: 'مصدر IP', user: 'بيانات المستخدم', unknown: 'غير متوفر', request: 'بيانات الطلب', metadata: 'بيانات الحدث' }
    : { title: 'Security Center', subtitle: 'Security events and API requests. UTC times; IP is what the server observed and does not identify a precise location.', action: 'Event type', all: 'All events', time: 'Time (UTC)', result: 'Outcome', route: 'Route', actor: 'Actor', target: 'Target', source: 'Source address', previous: 'Previous', next: 'Next', empty: 'No events on this page.', error: 'Could not load the audit log. Recent authentication may be required.', details: 'View details', hide: 'Hide details', device: 'Reported User-Agent (not verified device identity)', provenance: 'IP provenance', user: 'User details', unknown: 'Unavailable', request: 'Request details', metadata: 'Event metadata' };

  return <section className="mx-auto max-w-7xl p-5 md:p-8" dir={isRtl ? 'rtl' : 'ltr'}>
    <header className="mb-6">
      <h1 className="text-2xl font-bold text-textMain">{text.title}</h1>
      <p className="mt-1 text-sm text-textLight">{text.subtitle}</p>
    </header>
    {!verified && <form className="mb-5 flex flex-wrap items-end gap-3 rounded-xl border border-borderSubtle bg-surface p-4" onSubmit={async e => { e.preventDefault(); try { await apiClient.post('/auth/totp/step-up', { code: stepUp }); setVerified(true); setError(false); } catch { setError(true); } }}>
      <p className="basis-full text-sm text-textLight">{isRtl ? 'لو دي أول مرة، فعّل تطبيق المصادقة من الإعدادات أولًا.' : 'First time here? Set up an authenticator app in Settings first.'} <Link className="font-semibold text-primary underline" to="/app/settings">{isRtl ? 'فتح الإعدادات' : 'Open Settings'}</Link></p>
      <label className="text-sm font-semibold" htmlFor="security-step-up">{isRtl ? 'رمز TOTP للوصول إلى سجل الأمان' : 'TOTP step-up to access security records'}</label>
      <input id="security-step-up" inputMode="numeric" maxLength={10} value={stepUp} onChange={e => setStepUp(e.target.value)} className="rounded-lg border border-borderSubtle bg-background px-3 py-2" />
      <button className="rounded-lg bg-primary px-4 py-2 font-semibold text-white">{isRtl ? 'تحقق' : 'Verify'}</button>
    </form>}
    <div className="mb-4 flex flex-wrap items-center gap-3">
      <label className="text-sm font-semibold" htmlFor="audit-action">{text.action}</label>
      <select id="audit-action" className="rounded-lg border border-borderSubtle bg-surface px-3 py-2" value={action} onChange={event => { setAction(event.target.value); setPage(1); }}>
        <option value="">{text.all}</option>
        {['LoginFailure', 'AccountLocked', 'RateLimitHit', 'SuspiciousActivity', 'AdminActionOnUser', 'PasswordChanged', 'DeviceReset'].map(value => <option key={value} value={value}>{value}</option>)}
      </select>
      <button disabled={!verified || exporting} onClick={async () => { const to = new Date(); const from = new Date(to.getTime() - 24 * 60 * 60 * 1000); setExporting(true); try { const response = await apiClient.get('/admin/security/audit/export', { params: { fromUtc: from.toISOString(), toUtc: to.toISOString() }, responseType: 'blob' }); const href = URL.createObjectURL(response.data); const anchor = document.createElement('a'); anchor.href = href; anchor.download = 'audit-export.csv'; anchor.click(); URL.revokeObjectURL(href); } finally { setExporting(false); } }} className="rounded-lg border border-borderSubtle px-3 py-2 disabled:opacity-40">{isRtl ? 'تصدير آخر 24 ساعة' : 'Export last 24 hours'}</button>
    </div>
    {!verified ? <p className="rounded-xl bg-amber-500/10 p-4 text-amber-800">{isRtl ? 'يلزم تفعيل TOTP والتحقق منه لإتاحة السجل.' : 'Enroll TOTP and verify a step-up code to access audit data.'}</p>
      : loading ? <p role="status" className="p-8 text-center text-textLight">{isRtl ? 'جارٍ التحميل...' : 'Loading...'}</p>
      : error ? <p role="alert" className="rounded-xl bg-danger/10 p-5 text-danger">{text.error}</p>
        : <>
          <div className="overflow-x-auto rounded-xl border border-borderSubtle bg-surface">
            <table className="w-full min-w-[850px] text-left text-sm">
              <thead className="bg-surfaceMuted text-textLight"><tr>{[text.time, text.action, text.result, text.actor, text.target, text.route, text.source].map(label => <th key={label} className="px-4 py-3">{label}</th>)}</tr></thead>
              <tbody>{items.map(item => <>
                <tr key={item.id} className="border-t border-borderSubtle align-top">
                <td className="whitespace-nowrap px-4 py-3">{new Date(item.createdAt).toLocaleString(undefined, { timeZone: 'UTC', timeZoneName: 'short' })}</td>
                <td className="px-4 py-3 font-medium">{item.action}</td>
                <td className={`px-4 py-3 font-semibold ${item.isSuccess ? 'text-emerald-700' : 'text-danger'}`}>{item.isSuccess ? (isRtl ? 'ناجح' : 'Success') : (isRtl ? 'مرفوض' : 'Denied')}</td>
                <td className="px-4 py-3">{item.userId ?? '—'}</td><td className="px-4 py-3">{item.targetId ?? '—'}</td>
                <td className="px-4 py-3">{item.httpMethod} {item.route}</td><td className="px-4 py-3">{item.ipAddress ?? '—'}<button className="ms-2 text-primary underline" onClick={() => setExpanded(expanded === item.id ? null : item.id)}>{expanded === item.id ? text.hide : text.details}</button></td>
                </tr>
                {expanded === item.id && <tr key={`${item.id}-details`}><td colSpan={7} className="border-t border-borderSubtle bg-surfaceMuted p-5"><dl className="grid gap-3 text-sm md:grid-cols-2">
                  <div><dt className="font-bold">{text.time}</dt><dd>{new Date(item.createdAt).toISOString()} ({Date.parse(item.createdAt)} ms)</dd></div>
                  <div><dt className="font-bold">{text.result}</dt><dd>{item.statusCode ?? '—'} · {item.isSuccess ? (isRtl ? 'ناجح' : 'Success') : (isRtl ? 'مرفوض' : 'Denied')}</dd></div>
                  <div><dt className="font-bold">{text.user}</dt><dd>{item.actor ? `${item.actor.fullName} · ${item.actor.email} · ${item.actor.role} · ${item.actor.id}` : `${item.userId ?? text.unknown} · ${item.actorRole ?? text.unknown}`}</dd></div>
                  <div><dt className="font-bold">{text.source}</dt><dd dir="ltr">{item.ipAddress ?? text.unknown} · {text.provenance}: {item.ipProvenance ?? text.unknown}</dd></div>
                  <div><dt className="font-bold">{text.device}</dt><dd className="break-all">{item.userAgentReported ?? text.unknown}</dd></div>
                  <div><dt className="font-bold">{text.request}</dt><dd>{item.httpMethod} {item.route} · HTTP {item.statusCode ?? '—'} · {item.correlationId ?? '—'}</dd></div>
                  {item.metadata && <div className="md:col-span-2"><dt className="font-bold">{text.metadata}</dt><dd><pre className="mt-1 overflow-auto whitespace-pre-wrap break-all">{(() => { try { return JSON.stringify(JSON.parse(item.metadata), null, 2); } catch { return item.metadata; } })()}</pre></dd></div>}
                </dl></td></tr>}
              </>)}</tbody>
            </table>
            {!items.length && <p className="p-8 text-center text-textLight">{text.empty}</p>}
          </div>
          <div className="mt-4 flex items-center justify-between text-sm">
            <span>{total.toLocaleString()} {isRtl ? 'حدث' : 'events'}</span>
            <div className="flex gap-2"><button className="rounded-lg border border-borderSubtle px-3 py-2 disabled:opacity-40" disabled={page <= 1} onClick={() => setPage(value => value - 1)}>{text.previous}</button><button className="rounded-lg border border-borderSubtle px-3 py-2 disabled:opacity-40" disabled={page * 50 >= total} onClick={() => setPage(value => value + 1)}>{text.next}</button></div>
          </div>
        </>}
  </section>;
}
