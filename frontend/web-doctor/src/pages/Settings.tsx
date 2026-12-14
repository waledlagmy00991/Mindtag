import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Moon, Sun, Globe, User, Shield, Server, CheckCircle2 } from 'lucide-react';
import { usePreferencesStore } from '../store/preferencesStore';
import { useTranslation } from '../i18n/translations';
import useAuthStore from '../store/authStore';
import { apiClient } from '../api/client';
import axios from 'axios';
import { QRCodeSVG } from 'qrcode.react';

export default function Settings() {
  const { theme, setTheme, language, setLanguage } = usePreferencesStore();
  const { t } = useTranslation();
  const { user, setAuth, accessToken, refreshToken, logout } = useAuthStore();
  const isAdmin = user?.role === 'Admin';
  const navigate = useNavigate();

  const [fullName, setFullName] = useState(user?.fullName || '');
  const [department, setDepartment] = useState('');
  const [title, setTitle] = useState('');
  const [savingProfile, setSavingProfile] = useState(false);
  const [profileMsg, setProfileMsg] = useState('');

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [savingPass, setSavingPass] = useState(false);
  const [passMsg, setPassMsg] = useState('');
  const [passErr, setPassErr] = useState('');
  const [totpSecret, setTotpSecret] = useState('');
  const [totpCode, setTotpCode] = useState('');
  const [totpEnabled, setTotpEnabled] = useState<boolean | null>(null);
  const [totpStatusError, setTotpStatusError] = useState(false);
  const [totpBusy, setTotpBusy] = useState(false);
  const [totpMessage, setTotpMessage] = useState('');
  const [totpError, setTotpError] = useState('');
  const [recoveryCodes, setRecoveryCodes] = useState<string[]>([]);

  useEffect(() => {
    apiClient.get('/users/me')
      .then(({ data }) => {
        const me = data.data;
        if (me) {
          setFullName(me.fullName || '');
          setDepartment(me.department || '');
          setTitle(me.title || '');
        }
      })
      .catch(() => {});
    if (isAdmin) {
      apiClient.get('/auth/totp/status')
        .then(({ data }) => { setTotpEnabled(Boolean(data.data?.enabled)); setTotpStatusError(false); })
        .catch(() => { setTotpEnabled(false); setTotpStatusError(true); });
    }
  }, [isAdmin]);

  const beginTotp = async () => {
    setTotpBusy(true); setTotpError(''); setTotpMessage('');
    try {
      const { data } = await apiClient.post('/auth/totp/enroll');
      const secret = data.data?.secret;
      if (typeof secret !== 'string' || !/^[A-Z2-7]{32}$/.test(secret)) {
        setTotpSecret('');
        setTotpError(language === 'en'
          ? 'The local API returned an invalid authenticator key. Restart the backend from the updated source, then begin setup again.'
          : 'الخادم المحلي رجّع مفتاح مصادقة بصيغة غير صحيحة. أعد تشغيل الـBackend من الكود المحدّث ثم ابدأ الإعداد من جديد.');
        return;
      }
      setTotpSecret(secret);
    } catch (err: unknown) {
      setTotpError((axios.isAxiosError(err) ? err.response?.data?.error?.message : undefined) || (language === 'en' ? 'Could not start authenticator setup.' : 'ماقدرناش نبدأ إعداد تطبيق المصادقة.'));
    } finally { setTotpBusy(false); }
  };

  const confirmTotp = async (event: React.FormEvent) => {
    event.preventDefault(); setTotpBusy(true); setTotpError('');
    try {
      const { data } = await apiClient.post('/auth/totp/confirm', { code: totpCode });
      setRecoveryCodes(data.data.recoveryCodes); setTotpSecret(''); setTotpEnabled(true); setTotpCode('');
      setTotpMessage(language === 'en' ? 'Authenticator enabled. Save your recovery codes now; they will not be shown again.' : 'اتفعّل تطبيق المصادقة. احفظ أكواد الاسترداد دلوقتي؛ مش هتظهر تاني.');
    } catch (err: unknown) {
      setTotpError((axios.isAxiosError(err) ? err.response?.data?.error?.message : undefined) || (language === 'en' ? 'Code was not accepted.' : 'رمز التحقق غير صحيح.'));
    } finally { setTotpBusy(false); }
  };

  const disableTotp = async () => {
    setTotpBusy(true); setTotpError('');
    try { await apiClient.post('/auth/totp/disable', { code: totpCode }); setTotpEnabled(false); setTotpCode(''); setTotpMessage(language === 'en' ? 'Authenticator disabled.' : 'تم إيقاف تطبيق المصادقة.'); }
    catch (err: unknown) { setTotpError((axios.isAxiosError(err) ? err.response?.data?.error?.message : undefined) || (language === 'en' ? 'Could not disable authenticator.' : 'ماقدرناش نوقف تطبيق المصادقة.')); }
    finally { setTotpBusy(false); }
  };

  const english = language === 'en';
  const otpUri = totpSecret ? `otpauth://totp/Mindtag:${encodeURIComponent(user?.email || 'account')}?secret=${totpSecret}&issuer=Mindtag&algorithm=SHA1&digits=6&period=30` : '';

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setProfileMsg('');
    try {
      setSavingProfile(true);
      const { data } = await apiClient.patch('/users/me', {
        fullName,
        department: department || undefined,
        title: title || undefined,
      });
      if (user && accessToken && refreshToken) {
        setAuth({ ...user, fullName: data.data.fullName }, accessToken, refreshToken);
      }
      setProfileMsg(t.settings.profileSaved);
    } catch (err: unknown) {
      alert((axios.isAxiosError(err) ? err.response?.data?.error?.message : undefined) || 'Failed to update profile');
    } finally {
      setSavingProfile(false);
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setPassMsg('');
    setPassErr('');
    try {
      setSavingPass(true);
      await apiClient.patch('/users/me/password', { currentPassword, newPassword });
      setCurrentPassword('');
      setNewPassword('');
      setPassMsg(t.settings.passSaved);
      logout();
      navigate('/login', { replace: true });
    } catch (err: unknown) {
      setPassErr((axios.isAxiosError(err) ? err.response?.data?.error?.message : undefined) || 'Password update failed');
    } finally {
      setSavingPass(false);
    }
  };

  return (
    <div className="p-6 lg:p-8 max-w-5xl mx-auto space-y-6">
      <div>
        <h1 className="text-2xl font-extrabold text-textMain">{t.settings.title}</h1>
        <p className="text-textLight mt-1 text-sm">{t.settings.subtitle}</p>
      </div>

      {/* Appearance & Language Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        {/* Theme */}
        <div className="bg-surface rounded-2xl border border-borderSubtle p-6 shadow-sm space-y-4">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-primary/15 text-primary flex items-center justify-center">
              {theme === 'dark' ? <Moon className="w-5 h-5" /> : <Sun className="w-5 h-5" />}
            </div>
            <div>
              <h2 className="font-bold text-textMain">{t.settings.appearanceTitle}</h2>
              <p className="text-xs text-textLight">{t.settings.appearanceSub}</p>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3 pt-2">
            <button
              onClick={() => setTheme('dark')}
              className={`p-4 rounded-xl border-2 flex flex-col items-center gap-2 transition ${
                theme === 'dark'
                  ? 'border-primary bg-primary/10 text-primary'
                  : 'border-borderSubtle bg-surfaceMuted text-textLight hover:text-textMain'
              }`}
            >
              <Moon className="w-6 h-6" />
              <span className="text-sm font-bold">{t.common.darkMode}</span>
            </button>
            <button
              onClick={() => setTheme('light')}
              className={`p-4 rounded-xl border-2 flex flex-col items-center gap-2 transition ${
                theme === 'light'
                  ? 'border-primary bg-primary/10 text-primary'
                  : 'border-borderSubtle bg-surfaceMuted text-textLight hover:text-textMain'
              }`}
            >
              <Sun className="w-6 h-6" />
              <span className="text-sm font-bold">{t.common.lightMode}</span>
            </button>
          </div>
        </div>

        {/* Language */}
        <div className="bg-surface rounded-2xl border border-borderSubtle p-6 shadow-sm space-y-4">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-indigo-500/15 text-indigo-400 flex items-center justify-center">
              <Globe className="w-5 h-5" />
            </div>
            <div>
              <h2 className="font-bold text-textMain">{t.settings.languageTitle}</h2>
              <p className="text-xs text-textLight">{t.settings.languageSub}</p>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3 pt-2">
            <button
              onClick={() => setLanguage('en')}
              className={`p-4 rounded-xl border-2 flex flex-col items-center gap-1.5 transition ${
                language === 'en'
                  ? 'border-primary bg-primary/10 text-primary'
                  : 'border-borderSubtle bg-surfaceMuted text-textLight hover:text-textMain'
              }`}
            >
              <span className="text-xl">🇺🇸</span>
              <span className="text-sm font-bold">{t.common.english}</span>
            </button>
            <button
              onClick={() => setLanguage('ar')}
              className={`p-4 rounded-xl border-2 flex flex-col items-center gap-1.5 transition ${
                language === 'ar'
                  ? 'border-primary bg-primary/10 text-primary'
                  : 'border-borderSubtle bg-surfaceMuted text-textLight hover:text-textMain'
              }`}
            >
              <span className="text-xl">🇪🇬</span>
              <span className="text-sm font-bold">{t.common.egyptianArabic}</span>
            </button>
          </div>
        </div>
      </div>

      {/* Profile & Security Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <form onSubmit={handleSaveProfile} className="bg-surface rounded-2xl border border-borderSubtle p-6 shadow-sm space-y-4">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-emerald-500/15 text-emerald-500 flex items-center justify-center">
              <User className="w-5 h-5" />
            </div>
            <h2 className="font-bold text-textMain">{t.settings.profileTitle}</h2>
          </div>

          <div>
            <label className="block text-xs font-bold text-textLight uppercase mb-1">{t.settings.fullName}</label>
            <input
              required
              value={fullName}
              onChange={e => setFullName(e.target.value)}
              className="w-full px-3 py-2.5 rounded-xl border border-borderSubtle text-sm outline-none focus:ring-2 focus:ring-primary"
            />
          </div>
          {(user?.role === 'Doctor' || user?.role === 'TeachingAssistant') && (
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-bold text-textLight uppercase mb-1">{t.settings.academicTitle}</label>
                <input
                  value={title}
                  onChange={e => setTitle(e.target.value)}
                  placeholder="Prof. / Dr."
                  className="w-full px-3 py-2.5 rounded-xl border border-borderSubtle text-sm outline-none focus:ring-2 focus:ring-primary"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-textLight uppercase mb-1">{t.settings.department}</label>
                <input
                  value={department}
                  onChange={e => setDepartment(e.target.value)}
                  className="w-full px-3 py-2.5 rounded-xl border border-borderSubtle text-sm outline-none focus:ring-2 focus:ring-primary"
                />
              </div>
            </div>
          )}

          {profileMsg && (
            <div className="text-xs text-emerald-500 font-semibold flex items-center gap-1.5">
              <CheckCircle2 className="w-4 h-4" /> {profileMsg}
            </div>
          )}

          <button
            type="submit"
            disabled={savingProfile}
            className="w-full py-2.5 rounded-xl bg-primary text-white text-sm font-bold hover:opacity-90 transition disabled:opacity-60"
          >
            {savingProfile ? t.common.saving : t.settings.saveProfile}
          </button>
        </form>

        <form onSubmit={handleChangePassword} className="bg-surface rounded-2xl border border-borderSubtle p-6 shadow-sm space-y-4">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-rose-500/15 text-rose-500 flex items-center justify-center">
              <Shield className="w-5 h-5" />
            </div>
            <h2 className="font-bold text-textMain">{t.settings.securityTitle}</h2>
          </div>

          <div>
            <label className="block text-xs font-bold text-textLight uppercase mb-1">{t.settings.currentPass}</label>
            <input
              type="password"
              required
              value={currentPassword}
              onChange={e => setCurrentPassword(e.target.value)}
              className="w-full px-3 py-2.5 rounded-xl border border-borderSubtle text-sm outline-none focus:ring-2 focus:ring-primary"
            />
          </div>
          <div>
            <label className="block text-xs font-bold text-textLight uppercase mb-1">{t.settings.newPass}</label>
            <input
              type="password"
              required
              minLength={8}
              value={newPassword}
              onChange={e => setNewPassword(e.target.value)}
              className="w-full px-3 py-2.5 rounded-xl border border-borderSubtle text-sm outline-none focus:ring-2 focus:ring-primary"
            />
          </div>

          {passMsg && <div className="text-xs text-emerald-500 font-semibold">{passMsg}</div>}
          {passErr && <div className="text-xs text-danger font-semibold">{passErr}</div>}

          <button
            type="submit"
            disabled={savingPass}
            className="w-full py-2.5 rounded-xl bg-primary text-white text-sm font-bold hover:opacity-90 transition disabled:opacity-60"
          >
            {savingPass ? t.common.saving : t.settings.changePassBtn}
          </button>
        </form>
      </div>

      {isAdmin && (
        <section className="rounded-2xl border border-borderSubtle bg-surface p-6 shadow-sm space-y-4">
          <div><h2 className="font-bold text-textMain">{english ? 'Authenticator app (TOTP)' : 'تطبيق المصادقة بخطوتين (TOTP)'}</h2><p className="mt-1 text-sm text-textLight">{english ? 'Use an authenticator app to protect security records and sensitive admin actions.' : 'استخدم تطبيق مصادقة لحماية سجل الأمان وإجراءات الإدارة الحساسة.'}</p></div>
          {totpEnabled === null ? <p role="status" className="text-sm text-textLight">{english ? 'Checking authenticator status...' : 'بنتحقق من حالة تطبيق المصادقة...'}</p> : totpEnabled ? <>
            <p className="rounded-lg bg-emerald-500/10 p-3 text-sm text-emerald-700">{english ? 'Authenticator is enabled.' : 'تطبيق المصادقة مفعّل.'}</p>
            <label className="block text-sm" htmlFor="totp-manage-code">{english ? 'Current app code or unused recovery code' : 'الرمز الحالي من التطبيق أو كود استرداد غير مستخدم'}</label>
            <div className="flex flex-wrap gap-3"><input id="totp-manage-code" inputMode="numeric" autoComplete="one-time-code" value={totpCode} onChange={e => setTotpCode(e.target.value)} className="rounded-lg border border-borderSubtle bg-background px-3 py-2"/><button type="button" disabled={totpBusy || !totpCode} onClick={() => void disableTotp()} className="rounded-lg border border-danger px-4 py-2 text-danger disabled:opacity-50">{english ? 'Disable TOTP' : 'إيقاف TOTP'}</button></div>
          </> : totpSecret ? <>
            <p className="text-sm">{english ? 'Scan this QR code in Google Authenticator, Microsoft Authenticator, or another TOTP app. This QR is generated locally in your browser.' : 'امسح الكود بتطبيق Google Authenticator أو Microsoft Authenticator أو أي تطبيق TOTP. الكود بيتولد محليًا في المتصفح.'}</p>
            <div className="inline-block rounded-xl bg-white p-4"><QRCodeSVG value={otpUri} size={240} level="M" marginSize={4} /></div>
            <p className="text-sm text-textLight">{english ? 'In Google Authenticator, tap +, then “Enter a setup key”. Use this account name and key. The key is Base32; type it without spaces.' : 'في Google Authenticator اضغط + ثم «إدخال مفتاح إعداد». اكتب اسم الحساب والمفتاح التالي. المفتاح Base32 واكتبه من غير مسافات.'}</p>
            <p className="text-xs text-textLight">{english ? 'Account name:' : 'اسم الحساب:'} <bdi dir="ltr">{user?.email || 'account'}</bdi></p>
            <p className="text-xs text-textLight">{english ? 'Manual setup key (32 characters):' : 'مفتاح الإعداد اليدوي (٣٢ حرف):'}</p>
            <code dir="ltr" className="block select-all break-all rounded-lg bg-background p-3 text-center font-mono text-base tracking-widest">{totpSecret.match(/.{1,4}/g)?.join(' ')}</code>
            <form onSubmit={confirmTotp} className="flex flex-wrap gap-3"><input aria-label={english ? 'Authenticator code' : 'رمز تطبيق المصادقة'} inputMode="numeric" autoComplete="one-time-code" maxLength={10} value={totpCode} onChange={e => setTotpCode(e.target.value)} className="rounded-lg border border-borderSubtle bg-background px-3 py-2"/><button disabled={totpBusy || !totpCode} className="rounded-lg bg-primary px-4 py-2 text-white disabled:opacity-50">{english ? 'Verify and enable' : 'تحقق وفعّل'}</button><button type="button" onClick={() => { setTotpSecret(''); setTotpCode(''); }} className="rounded-lg border px-4 py-2">{english ? 'Cancel' : 'إلغاء'}</button></form>
          </> : <>{totpStatusError && <p className="text-sm text-amber-700">{english ? 'Could not confirm current status. You can try setting up; the server will reject duplicate enrollment if already enabled.' : 'ماقدرناش نتحقق من الحالة الحالية. تقدر تجرب الإعداد؛ السيرفر هيرفض التسجيل المكرر لو هو مفعّل.'}</p>}<button type="button" disabled={totpBusy} onClick={() => void beginTotp()} className="rounded-lg bg-primary px-4 py-2 text-white disabled:opacity-50">{english ? 'Set up authenticator' : 'إعداد تطبيق المصادقة'}</button></>}
          {totpMessage && <p role="status" className="text-sm text-emerald-700">{totpMessage}</p>}{totpError && <p role="alert" className="text-sm text-danger">{totpError}</p>}
          {recoveryCodes.length > 0 && <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 p-4"><h3 className="font-bold">{english ? 'Save these recovery codes now' : 'احفظ أكواد الاسترداد دي دلوقتي'}</h3><p className="my-2 text-sm">{english ? 'Each code works once. Store them somewhere private.' : 'كل كود يُستخدم مرة واحدة. احتفظ بيهم في مكان آمن.'}</p><ul className="grid grid-cols-2 gap-2 font-mono">{recoveryCodes.map(code => <li key={code}>{code}</li>)}</ul><button type="button" onClick={() => setRecoveryCodes([])} className="mt-3 text-sm underline">{english ? 'I saved them' : 'حفظتهم'}</button></div>}
        </section>
      )}

      {/* System Rules */}
      <div className="bg-surface rounded-2xl border border-borderSubtle p-6 shadow-sm space-y-3">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-sky-500/15 text-sky-400 flex items-center justify-center">
            <Server className="w-5 h-5" />
          </div>
          <h2 className="font-bold text-textMain">{t.settings.systemTitle}</h2>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3 pt-2 text-xs text-textLight">
          <div className="p-3.5 rounded-xl bg-surfaceMuted border border-borderSubtle">{t.settings.qrRotation}</div>
          <div className="p-3.5 rounded-xl bg-surfaceMuted border border-borderSubtle">{t.settings.networkPolicy}</div>
          <div className="p-3.5 rounded-xl bg-surfaceMuted border border-borderSubtle">{t.settings.geoPolicy}</div>
        </div>
      </div>
    </div>
  );
}
