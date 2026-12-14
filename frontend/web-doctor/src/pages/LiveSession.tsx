import { useEffect, useState } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { QRCodeSVG } from 'qrcode.react';
import { HubConnectionBuilder, LogLevel } from '@microsoft/signalr';
import { Users, XCircle, CheckCircle2, Wifi } from 'lucide-react';
import { apiClient } from '../api/client';
import useAuthStore from '../store/authStore';
import { useTranslation } from '../i18n/translations';

interface AttendanceEntry {
  id: string;
  studentName?: string;
  studentAcademicId?: string;
  distance?: number | null;
  status?: string;
}

export default function LiveSession() {
  const { sessionId } = useParams<{ sessionId: string }>();
  const navigate = useNavigate();
  const hasToken = useAuthStore(s => Boolean(s.accessToken));
  const user = useAuthStore(s => s.user);
  const { t, isRtl } = useTranslation();
  const isTA = user?.role === 'TeachingAssistant';

  const [qrToken, setQrToken] = useState<string | null>(null);
  const [attendance, setAttendance] = useState<AttendanceEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [ending, setEnding] = useState(false);

  useEffect(() => {
    let connection: ReturnType<HubConnectionBuilder['build']> | null = null;
    let disposed = false;

    const refreshSessionState = async () => {
      const [qrRes, attRes] = await Promise.allSettled([
        apiClient.get(`/sessions/${sessionId}/qr`),
        apiClient.get(`/sessions/${sessionId}/attendance`)
      ]);
      if (disposed) return;

      if (qrRes.status === 'fulfilled') {
        const data = qrRes.value.data;
        setQrToken(typeof data === 'string' ? data : JSON.stringify(data));
      }

      if (attRes.status === 'fulfilled' && Array.isArray(attRes.value.data?.data)) {
        setAttendance(attRes.value.data.data);
      }
    };

    const init = async () => {
      try {
        setLoading(true);
        setError(null);

        // 1. Fetch initial QR and existing attendance records
        await refreshSessionState();
        if (disposed) return;

        setLoading(false);

        // 2. Connect to SignalR using dynamic accessTokenFactory (always uses latest refreshed JWT)
        connection = new HubConnectionBuilder()
          .withUrl('/hubs/session', {
            accessTokenFactory: () => useAuthStore.getState().accessToken ?? ''
          })
          .configureLogging(LogLevel.Warning)
          .withAutomaticReconnect()
          .build();

        connection.on('QrRotated', (payload: unknown) => {
          const tokenStr = typeof payload === 'string' ? payload : JSON.stringify(payload);
          setQrToken(tokenStr);
        });

        connection.on('AttendanceUpdate', (data: AttendanceEntry) => {
          if (!data || !data.id) return;
          setAttendance(prev => {
            if (prev.some(a => a.id === data.id)) return prev;
            return [data, ...prev];
          });
        });

        connection.on('SessionEnded', () => {
          navigate('/app/dashboard');
        });

        // Re-join session group and resync state after any network blip or token refresh
        connection.onreconnected(async () => {
          if (disposed || !connection || !sessionId) return;
          try {
            await connection.invoke('JoinSession', sessionId);
            await refreshSessionState();
          } catch (rejoinErr) {
            console.error('Failed to rejoin session after reconnect:', rejoinErr);
          }
        });

        await connection.start();
        if (disposed) {
          await connection.stop();
          return;
        }
        await connection.invoke('JoinSession', sessionId);
      } catch (err: unknown) {
        if (disposed) return;
        console.error('Initialization error:', err);
        setError('Session is invalid or has expired.');
        setLoading(false);
      }
    };

    if (sessionId && hasToken) init();

    return () => {
      disposed = true;
      if (connection) connection.stop();
    };
  }, [sessionId, hasToken, navigate]);

  const handleEndSession = async () => {
    setEnding(true);
    try {
      await apiClient.patch(`/sessions/${sessionId}/end`);
      navigate('/app/dashboard');
    } catch (e: unknown) {
      alert('Failed to end: ' + (e instanceof Error ? e.message : 'Unknown error'));
      setEnding(false);
    }
  };

  if (loading) {
    return (
      <div className="flex flex-col items-center justify-center h-full bg-background">
        <div className="w-12 h-12 border-4 border-primary border-t-transparent rounded-full animate-spin mb-4" />
        <p className="text-textLight font-medium">{t.liveSession.connecting}</p>
      </div>
    );
  }

  if (error) {
    return (
      <div className="flex flex-col items-center justify-center h-full bg-background p-8 text-center">
        <div className="w-16 h-16 bg-danger/15 text-danger rounded-full flex items-center justify-center mb-4">
          <XCircle className="w-8 h-8" />
        </div>
        <h2 className="text-2xl font-bold text-textMain mb-2">{t.liveSession.sessionError}</h2>
        <p className="text-textLight max-w-md mb-8">{error}</p>
        <button
          onClick={() => navigate('/app/dashboard')}
          className="px-6 py-2.5 bg-primary text-white rounded-xl font-bold hover:opacity-90 transition"
        >
          {t.liveSession.backDash}
        </button>
      </div>
    );
  }

  return (
    <div className="flex flex-col lg:flex-row h-full">
      {/* Left side: Projector QR View */}
      <div className="flex-[2] bg-surface flex flex-col items-center justify-center p-8 border-b lg:border-b-0 lg:border-e border-borderSubtle">
        <span
          className={`mb-3 px-3.5 py-1 rounded-full text-xs font-bold ${
            isTA
              ? 'bg-emerald-500/15 text-emerald-500 border border-emerald-500/30'
              : 'bg-primary/15 text-primary border border-primary/30'
          }`}
        >
          {isTA
            ? (isRtl ? 'سيشن سكشن / لاب — معيد' : 'Section / Lab Session — TA')
            : (isRtl ? 'سيشن محاضرة — دكتور' : 'Lecture Session — Doctor')}
        </span>
        <h1 className="text-3xl font-extrabold text-textMain mb-2 text-center">{t.liveSession.title}</h1>
        <p className="text-textLight mb-8 text-sm text-center flex items-center gap-2">
          <Wifi className="w-4 h-4 text-emerald-500" />
          {t.liveSession.subtitle}
        </p>

        {/* Keep QR container bright white so dark mode projectors still scan accurately */}
        <div className="p-6 rounded-3xl bg-white border border-gray-200 shadow-xl">
          {qrToken ? (
            <QRCodeSVG value={qrToken} size={360} level="H" includeMargin={true} />
          ) : (
            <div className="flex items-center justify-center w-[360px] h-[360px]">
              <div className="w-12 h-12 border-4 border-primary border-t-transparent rounded-full animate-spin" />
            </div>
          )}
        </div>

        <div className="mt-8 px-6 py-3 bg-primary/15 text-primary rounded-full font-semibold text-sm inline-flex items-center gap-2">
          <div className="w-2.5 h-2.5 bg-primary rounded-full animate-pulse" />
          {t.liveSession.rotatesNotice}
        </div>
      </div>

      {/* Right side: Live Roster */}
      <div className="flex-1 bg-background flex flex-col min-w-[320px]">
        <div className="p-6 bg-surface border-b border-borderSubtle flex justify-between items-center gap-3">
          <div>
            <h2 className="text-lg font-bold text-textMain flex items-center gap-2">
              <Users className="w-5 h-5 text-primary" />
              {t.liveSession.liveAttendance}
            </h2>
            <p className="text-xs text-textLight">
              {attendance.length} {t.liveSession.checkedInCount}
            </p>
          </div>
          <button
            onClick={handleEndSession}
            disabled={ending}
            className="flex items-center gap-2 px-4 py-2 bg-danger text-white rounded-xl hover:opacity-90 transition font-bold text-xs disabled:opacity-50"
          >
            <XCircle className="w-4 h-4" />
            {t.liveSession.endSession}
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-6 space-y-3">
          {attendance.length === 0 ? (
            <div className="text-center text-textLight py-12 text-sm">{t.liveSession.waiting}</div>
          ) : (
            attendance.map((record, i) => (
              <div
                key={record.id || i}
                className="bg-surface p-4 rounded-xl border border-borderSubtle shadow-sm flex items-center justify-between"
              >
                <div>
                  <h4 className="font-bold text-textMain">{record.studentName || 'Student'}</h4>
                  <div className="flex items-center gap-2 text-xs text-textLight mt-0.5">
                    {record.studentAcademicId && (
                      <span className="px-2 py-0.5 rounded bg-primary/15 text-primary font-mono font-bold">
                        ID: {record.studentAcademicId}
                      </span>
                    )}
                    <span>
                      {t.liveSession.distance}: {record.distance != null ? `${Math.round(record.distance)}m` : '--'}
                    </span>
                  </div>
                </div>
                <div className="flex items-center gap-1.5 px-2.5 py-1 bg-emerald-500/15 text-emerald-500 rounded-full text-xs font-bold">
                  <CheckCircle2 className="w-4 h-4" />
                  {record.status || 'Present'}
                </div>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
