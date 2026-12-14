import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  LogIn, AlertCircle, Moon, Sun, Globe, ArrowLeft, Mail, ShieldCheck, KeyRound,
  CheckCircle2, RefreshCw, Eye, EyeOff, Lock
} from 'lucide-react';
import { apiClient } from '../api/client';
import axios from 'axios';
import useAuthStore from '../store/authStore';
import { usePreferencesStore } from '../store/preferencesStore';
import { useTranslation } from '../i18n/translations';
import MindtagLogo from '../components/MindtagLogo';

type AuthView = 'login' | 'forgot-email' | 'forgot-code' | 'forgot-password' | 'forgot-success';

export default function Login() {
  const [view, setView] = useState<AuthView>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [resetCode, setResetCode] = useState('');
  const [resetToken, setResetToken] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showResetPassword, setShowResetPassword] = useState(false);
  const [cooldown, setCooldown] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [infoMessage, setInfoMessage] = useState('');
  const navigate = useNavigate();
  const setAuth = useAuthStore((state) => state.setAuth);
  const { theme, toggleTheme, language, toggleLanguage } = usePreferencesStore();
  const { t } = useTranslation();
  const isArabic = language === 'ar';

  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = window.setInterval(() => {
      setCooldown((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [cooldown]);

  const hasMinLen = newPassword.length >= 8;
  const hasUpper = /[A-Z]/.test(newPassword);
  const hasDigit = /\d/.test(newPassword);

  const getBrowserDeviceId = () => {
    const key = 'mindtag-browser-device-id';
    let id = localStorage.getItem(key);
    if (!id) { id = crypto.randomUUID(); localStorage.setItem(key, id); }
    return id;
  };

  const extractApiError = (err: unknown, fallback: string) => {
    if (axios.isAxiosError(err)) {
      const code = err.response?.data?.error?.code;
      if (code === 'RESET_RATE_LIMITED') {
        return isArabic
          ? 'تم إرسال عدة طلبات مؤخراً. يرجى الانتظار قليلاً.'
          : 'Too many requests. Please wait a moment and try again.';
      }
      if (code === 'RESET_CODE_INVALID') {
        return isArabic
          ? 'رمز التحقق غير صحيح أو انتهت صلاحيته.'
          : 'The verification code is invalid or expired.';
      }
      if (code === 'EMAIL_DELIVERY_UNAVAILABLE') {
        return isArabic
          ? 'خدمة البريد الإلكتروني غير مفعّلة حالياً.'
          : 'Email delivery service is currently unavailable.';
      }
      return err.response?.data?.error?.message || fallback;
    }
    return err instanceof Error ? err.message : fallback;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError('');

    try {
      const { data: responseBody } = await apiClient.post('/auth/login', {
        email,
        password,
        deviceId: getBrowserDeviceId(),
        deviceFingerprint: JSON.stringify({ userAgent: navigator.userAgent, platform: navigator.platform, language: navigator.language }),
        platform: 'Web'
      });

      const resultData = responseBody.data;

      if (resultData.user.role !== 'Doctor' && resultData.user.role !== 'TeachingAssistant' && resultData.user.role !== 'Admin') {
        useAuthStore.getState().logout();
        throw new Error(t.login.roleError);
      }

      setAuth(resultData.user, resultData.accessToken, resultData.refreshToken);
      navigate(resultData.user.mustChangePassword ? '/app/settings' : '/app/dashboard');
    } catch (err: unknown) {
      const message = axios.isAxiosError(err) ? err.response?.data?.error?.message : undefined;
      setError(message || (err instanceof Error ? err.message : t.login.failError));
    } finally {
      setLoading(false);
    }
  };

  const handleSendResetCode = async (e?: React.FormEvent) => {
    e?.preventDefault();
    setLoading(true);
    setError('');
    setInfoMessage('');
    try {
      await apiClient.post('/auth/forgot-password', { email: email.trim(), language });
      setView('forgot-code');
      setCooldown(60);
      setInfoMessage(
        isArabic
          ? 'إذا كان هذا البريد مسجلاً لدينا، فقد أرسلنا رمز تحقق مكوّن من 6 أرقام إلى بريدك الإلكتروني.'
          : 'If an account exists for this email, a 6-digit verification code has been sent.'
      );
    } catch (err: unknown) {
      setError(extractApiError(err, isArabic ? 'تعذر إرسال رمز التحقق.' : 'Could not send verification code.'));
    } finally {
      setLoading(false);
    }
  };

  const handleVerifyResetCode = async (e: React.FormEvent) => {
    e.preventDefault();
    const digits = resetCode.replace(/\D/g, '');
    if (digits.length !== 6) {
      setError(isArabic ? 'أدخل رمز التحقق المكوّن من 6 أرقام.' : 'Enter the 6-digit verification code.');
      return;
    }
    setLoading(true);
    setError('');
    try {
      const { data } = await apiClient.post('/auth/verify-reset-code', { email: email.trim(), code: digits });
      setResetToken(data.data.resetToken);
      setView('forgot-password');
    } catch (err: unknown) {
      setError(extractApiError(err, isArabic ? 'رمز التحقق غير صحيح أو منتهي الصلاحية.' : 'Invalid or expired verification code.'));
    } finally {
      setLoading(false);
    }
  };

  const handleCompleteReset = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!hasMinLen || !hasUpper || !hasDigit) {
      setError(
        isArabic
          ? 'كلمة المرور يجب أن تكون 8 أحرف على الأقل مع حرف كبير ورقم.'
          : 'Password must be at least 8 characters with 1 uppercase letter and 1 digit.'
      );
      return;
    }
    if (newPassword !== confirmPassword) {
      setError(isArabic ? 'كلمتا المرور غير متطابقتين.' : 'Passwords do not match.');
      return;
    }
    setLoading(true);
    setError('');
    try {
      await apiClient.post('/auth/reset-password', {
        email: email.trim(),
        newPassword,
        resetToken,
        language,
      });
      setNewPassword('');
      setConfirmPassword('');
      setResetCode('');
      setResetToken('');
      setView('forgot-success');
    } catch (err: unknown) {
      setError(extractApiError(err, isArabic ? 'تعذر تحديث كلمة المرور.' : 'Could not reset password.'));
    } finally {
      setLoading(false);
    }
  };

  const backToLogin = () => {
    setView('login');
    setError('');
    setInfoMessage('');
    setResetCode('');
    setResetToken('');
    setNewPassword('');
    setConfirmPassword('');
    setShowPassword(false);
    setShowResetPassword(false);
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-background text-textMain px-4 py-6 sm:py-12">
      <div className="w-full max-w-md space-y-6 bg-surface p-5 sm:p-8 rounded-2xl border border-borderSubtle">
        <div className="flex items-center justify-between gap-3">
          <MindtagLogo variant="login" />
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={toggleTheme}
              aria-label={theme === 'dark' ? t.common.lightMode : t.common.darkMode}
              title={theme === 'dark' ? t.common.lightMode : t.common.darkMode}
              className="p-2 rounded-xl border border-borderSubtle bg-surfaceElevated text-textLight hover:text-textMain hover:bg-tint transition"
            >
              {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>
            <button
              type="button"
              onClick={toggleLanguage}
              aria-label={isArabic ? 'Switch to English' : 'التبديل إلى العربية'}
              className="px-2.5 py-2 rounded-xl border border-borderSubtle bg-surfaceElevated text-xs font-bold text-textLight hover:text-textMain hover:bg-tint transition flex items-center gap-1"
            >
              <Globe className="w-3.5 h-3.5" />
              {language === 'en' ? 'مصري' : 'EN'}
            </button>
          </div>
        </div>

        {view === 'login' && (
          <div>
            <h1 className="text-2xl font-extrabold tracking-tight text-textMain">
              {isArabic ? 'تسجيل الدخول' : 'Sign in'}
            </h1>
            <p className="mt-1 text-sm text-textLight">{t.login.subtitle}</p>
          </div>
        )}

        {error && (
          <div className="flex items-center gap-2.5 p-3.5 text-sm text-danger bg-danger/15 border border-danger/35 rounded-xl">
            <AlertCircle className="w-5 h-5 shrink-0" />
            <span className="font-semibold">{error}</span>
          </div>
        )}

        {infoMessage && view === 'forgot-code' && (
          <div className="p-3.5 text-xs font-semibold text-success bg-success/15 border border-success/35 rounded-xl">
            {infoMessage}
          </div>
        )}

        {view === 'login' && (
          <form className="space-y-5" onSubmit={handleSubmit}>
            <div>
              <label className="block text-xs font-bold text-textLight uppercase mb-1.5">{t.login.email}</label>
              <div className="relative">
                <Mail className="w-4 h-4 text-textLight pointer-events-none absolute top-1/2 -translate-y-1/2 start-3" />
                <input
                  type="email"
                  autoComplete="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="block w-full rounded-xl border border-borderSubtle bg-inputBg ps-10 pe-3.5 py-2.5 text-sm text-textMain placeholder:text-placeholder focus:outline-none focus:ring-2 focus:ring-primary/25 focus:border-primary/50 transition"
                  placeholder="doctor@university.edu"
                />
              </div>
            </div>
            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label className="block text-xs font-bold text-textLight uppercase">{t.login.password}</label>
                <button
                  type="button"
                  onClick={() => {
                    setError('');
                    setInfoMessage('');
                    setView('forgot-email');
                  }}
                  className="text-xs font-semibold text-primary hover:underline"
                >
                  {isArabic ? 'نسيت كلمة المرور؟' : 'Forgot password?'}
                </button>
              </div>
              <div className="relative">
                <Lock className="w-4 h-4 text-textLight pointer-events-none absolute top-1/2 -translate-y-1/2 start-3" />
                <input
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="current-password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="block w-full rounded-xl border border-borderSubtle bg-inputBg ps-10 pe-10 py-2.5 text-sm text-textMain placeholder:text-placeholder focus:outline-none focus:ring-2 focus:ring-primary/25 focus:border-primary/50 transition"
                  placeholder="••••••••"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  aria-label={
                    showPassword
                      ? (isArabic ? 'إخفاء كلمة المرور' : 'Hide password')
                      : (isArabic ? 'إظهار كلمة المرور' : 'Show password')
                  }
                  className="absolute inset-y-0 end-3 flex items-center text-textLight hover:text-textMain transition"
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={loading}
              className="flex w-full justify-center items-center gap-2 rounded-xl bg-primary px-4 py-3 text-sm font-bold text-onPrimary hover:opacity-90 disabled:opacity-60 transition"
            >
              {loading ? (
                <>
                  <div className="h-4 w-4 rounded-full border-2 border-current border-t-transparent animate-spin" />
                  {t.login.signingIn}
                </>
              ) : (
                <>
                  <LogIn className="w-4 h-4" />
                  {t.login.signIn}
                </>
              )}
            </button>
          </form>
        )}

        {view === 'forgot-email' && (
          <form className="space-y-4" onSubmit={handleSendResetCode}>
            <div className="flex items-center gap-2 text-textMain font-bold text-base">
              <Mail className="w-5 h-5 text-primary shrink-0" />
              <span>{isArabic ? 'استعادة كلمة المرور' : 'Reset your password'}</span>
            </div>
            <p className="text-xs text-textLight leading-relaxed">
              {isArabic
                ? 'أدخل بريدك الجامعي وسنرسل لك رمز تحقق مكوّن من 6 أرقام.'
                : 'Enter your university email address and we will send you a 6-digit verification code.'}
            </p>
            <div>
              <label className="block text-xs font-bold text-textLight uppercase mb-1.5">{t.login.email}</label>
              <div className="relative">
                <Mail className="w-4 h-4 text-textLight pointer-events-none absolute top-1/2 -translate-y-1/2 start-3" />
                <input
                  type="email"
                  autoComplete="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="block w-full rounded-xl border border-borderSubtle bg-inputBg ps-10 pe-3.5 py-2.5 text-sm text-textMain placeholder:text-placeholder focus:outline-none focus:ring-2 focus:ring-primary/25 focus:border-primary/50 transition"
                  placeholder="doctor@university.edu"
                />
              </div>
            </div>
            <button
              type="submit"
              disabled={loading}
              className="flex w-full justify-center items-center gap-2 rounded-xl bg-primary px-4 py-3 text-sm font-bold text-onPrimary hover:opacity-90 disabled:opacity-60 transition"
            >
              {loading ? (
                <div className="h-4 w-4 rounded-full border-2 border-current border-t-transparent animate-spin" />
              ) : (
                isArabic ? 'إرسال رمز التحقق' : 'Send verification code'
              )}
            </button>
            <button
              type="button"
              onClick={backToLogin}
              className="flex w-full justify-center items-center gap-1.5 text-xs font-semibold text-textLight hover:text-textMain py-1 transition"
            >
              <ArrowLeft className={`w-3.5 h-3.5 ${isArabic ? 'rotate-180' : ''}`} />
              {isArabic ? 'العودة لتسجيل الدخول' : 'Back to sign in'}
            </button>
          </form>
        )}

        {view === 'forgot-code' && (
          <form className="space-y-4" onSubmit={handleVerifyResetCode}>
            <div className="flex items-center gap-2 text-textMain font-bold text-base">
              <ShieldCheck className="w-5 h-5 text-primary shrink-0" />
              <span>{isArabic ? 'أدخل رمز التحقق' : 'Enter verification code'}</span>
            </div>
            <p className="text-xs text-textLight leading-relaxed">
              {isArabic
                ? `أدخل الرمز المكوّن من 6 أرقام المرسل إلى ${email.trim()}.`
                : `Enter the 6-digit code sent to ${email.trim()}.`}
            </p>
            <div>
              <input
                type="text"
                inputMode="numeric"
                autoComplete="one-time-code"
                maxLength={6}
                required
                dir="ltr"
                value={resetCode}
                onChange={(e) => setResetCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                className="block w-full rounded-xl border border-borderSubtle bg-inputBg px-4 py-3 text-center font-mono text-2xl font-extrabold tracking-[0.35em] sm:tracking-[0.45em] text-textMain placeholder:text-placeholder focus:outline-none focus:ring-2 focus:ring-primary/25 focus:border-primary/50 transition"
                placeholder="000000"
              />
            </div>
            <button
              type="submit"
              disabled={loading || resetCode.length < 6}
              className="flex w-full justify-center items-center gap-2 rounded-xl bg-primary px-4 py-3 text-sm font-bold text-onPrimary hover:opacity-90 disabled:opacity-60 transition"
            >
              {loading ? (
                <div className="h-4 w-4 rounded-full border-2 border-current border-t-transparent animate-spin" />
              ) : (
                isArabic ? 'تأكيد الرمز' : 'Verify code'
              )}
            </button>
            <div className="flex items-center justify-between pt-1">
              <button
                type="button"
                disabled={cooldown > 0 || loading}
                onClick={() => handleSendResetCode()}
                className="flex items-center gap-1 text-xs font-semibold text-primary disabled:opacity-50"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                {cooldown > 0
                  ? (isArabic ? `إعادة الإرسال (${cooldown}ث)` : `Resend (${cooldown}s)`)
                  : (isArabic ? 'إعادة إرسال الرمز' : 'Resend code')}
              </button>
              <button
                type="button"
                onClick={backToLogin}
                className="text-xs font-semibold text-textLight hover:text-textMain transition"
              >
                {isArabic ? 'إلغاء' : 'Cancel'}
              </button>
            </div>
          </form>
        )}

        {view === 'forgot-password' && (
          <form className="space-y-4" onSubmit={handleCompleteReset}>
            <div className="flex items-center gap-2 text-textMain font-bold text-base">
              <KeyRound className="w-5 h-5 text-primary shrink-0" />
              <span>{isArabic ? 'كلمة مرور جديدة' : 'Create new password'}</span>
            </div>
            <div>
              <label className="block text-xs font-bold text-textLight uppercase mb-1.5">
                {isArabic ? 'كلمة المرور الجديدة' : 'New Password'}
              </label>
              <div className="relative">
                <Lock className="w-4 h-4 text-textLight pointer-events-none absolute top-1/2 -translate-y-1/2 start-3" />
                <input
                  type={showResetPassword ? 'text' : 'password'}
                  autoComplete="new-password"
                  required
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  className="block w-full rounded-xl border border-borderSubtle bg-inputBg ps-10 pe-10 py-2.5 text-sm text-textMain placeholder:text-placeholder focus:outline-none focus:ring-2 focus:ring-primary/25 focus:border-primary/50 transition"
                  placeholder="••••••••"
                />
                <button
                  type="button"
                  onClick={() => setShowResetPassword((v) => !v)}
                  aria-label={
                    showResetPassword
                      ? (isArabic ? 'إخفاء كلمة المرور' : 'Hide password')
                      : (isArabic ? 'إظهار كلمة المرور' : 'Show password')
                  }
                  className="absolute inset-y-0 end-3 flex items-center text-textLight hover:text-textMain transition"
                >
                  {showResetPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
              <div className="flex flex-wrap gap-3 mt-2 text-[11px] font-bold">
                <span className={hasMinLen ? 'text-success' : 'text-textLight'}>
                  {isArabic ? '• 8+ أحرف' : '• 8+ chars'}
                </span>
                <span className={hasUpper ? 'text-success' : 'text-textLight'}>
                  {isArabic ? '• حرف كبير' : '• Uppercase'}
                </span>
                <span className={hasDigit ? 'text-success' : 'text-textLight'}>
                  {isArabic ? '• رقم' : '• Number'}
                </span>
              </div>
            </div>
            <div>
              <label className="block text-xs font-bold text-textLight uppercase mb-1.5">
                {isArabic ? 'تأكيد كلمة المرور' : 'Confirm Password'}
              </label>
              <div className="relative">
                <Lock className="w-4 h-4 text-textLight pointer-events-none absolute top-1/2 -translate-y-1/2 start-3" />
                <input
                  type={showResetPassword ? 'text' : 'password'}
                  autoComplete="new-password"
                  required
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  className="block w-full rounded-xl border border-borderSubtle bg-inputBg ps-10 pe-10 py-2.5 text-sm text-textMain placeholder:text-placeholder focus:outline-none focus:ring-2 focus:ring-primary/25 focus:border-primary/50 transition"
                  placeholder="••••••••"
                />
                <button
                  type="button"
                  onClick={() => setShowResetPassword((v) => !v)}
                  aria-label={
                    showResetPassword
                      ? (isArabic ? 'إخفاء كلمة المرور' : 'Hide password')
                      : (isArabic ? 'إظهار كلمة المرور' : 'Show password')
                  }
                  className="absolute inset-y-0 end-3 flex items-center text-textLight hover:text-textMain transition"
                >
                  {showResetPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>
            <button
              type="submit"
              disabled={loading || !hasMinLen || !hasUpper || !hasDigit || newPassword !== confirmPassword}
              className="flex w-full justify-center items-center gap-2 rounded-xl bg-primary px-4 py-3 text-sm font-bold text-onPrimary hover:opacity-90 disabled:opacity-60 transition"
            >
              {loading ? (
                <div className="h-4 w-4 rounded-full border-2 border-current border-t-transparent animate-spin" />
              ) : (
                isArabic ? 'حفظ كلمة المرور الجديدة' : 'Update password'
              )}
            </button>
          </form>
        )}

        {view === 'forgot-success' && (
          <div className="space-y-4 text-center py-3">
            <div className="mx-auto w-14 h-14 rounded-2xl bg-success/15 border border-success/35 text-success flex items-center justify-center">
              <CheckCircle2 className="w-6 h-6" />
            </div>
            <h3 className="text-lg font-extrabold text-textMain">
              {isArabic ? 'تم تحديث كلمة المرور بنجاح!' : 'Password updated!'}
            </h3>
            <p className="text-xs text-textLight leading-relaxed">
              {isArabic
                ? 'يمكنك الآن تسجيل الدخول باستخدام كلمة المرور الجديدة.'
                : 'You can now sign in with your new password.'}
            </p>
            <button
              type="button"
              onClick={backToLogin}
              className="flex w-full justify-center items-center gap-2 rounded-xl bg-primary px-4 py-3 text-sm font-bold text-onPrimary hover:opacity-90 transition"
            >
              {isArabic ? 'تسجيل الدخول' : 'Back to sign in'}
            </button>
          </div>
        )}

      </div>
    </div>
  );
}
