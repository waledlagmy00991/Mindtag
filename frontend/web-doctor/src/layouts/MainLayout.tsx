import { useEffect, useState } from 'react';
import { Outlet, Navigate, Link, useLocation, useNavigate } from 'react-router-dom';
import useAuthStore from '../store/authStore';
import { usePreferencesStore } from '../store/preferencesStore';
import { useTranslation } from '../i18n/translations';
import AssistantPanel from '../components/assistant/AssistantPanel';
import MindtagLogo from '../components/MindtagLogo';
import {
  LayoutDashboard, LogOut, Bell, Users, Activity, ShieldCheck, HardDrive,
  BookOpen, FileText, Settings as SettingsIcon, Moon, Sun, Globe, Building2, Bot,
  Menu, X
} from 'lucide-react';

export default function MainLayout() {
  const { user, isAuthenticated, logout } = useAuthStore();
  const { theme, toggleTheme, language, toggleLanguage } = usePreferencesStore();
  const { t, isRtl } = useTranslation();
  const location = useLocation();
  const navigate = useNavigate();
  const [copilotOpen, setCopilotOpen] = useState(false);
  const [mobileNavOpenPath, setMobileNavOpenPath] = useState<string | null>(null);
  const mobileNavOpen = mobileNavOpenPath === location.pathname;

  useEffect(() => {
    if (!mobileNavOpen && !copilotOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (mobileNavOpen) setMobileNavOpenPath(null);
        if (copilotOpen) setCopilotOpen(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [mobileNavOpen, copilotOpen]);

  if (!isAuthenticated || !user) {
    return <Navigate to="/login" replace />;
  }
  if (user.mustChangePassword && location.pathname !== '/app/settings') {
    return <Navigate to="/app/settings" replace />;
  }

  const navItemClass = (active: boolean) =>
    `flex items-center gap-3 px-3.5 py-2.5 rounded-xl font-semibold text-sm transition ${
      active
        ? 'bg-primary text-onPrimary'
        : 'text-textLight hover:bg-tint hover:text-textMain'
    }`;

  return (
    <div className="flex flex-col lg:flex-row h-dvh lg:h-screen w-full overflow-hidden bg-background text-textMain">
      {/* Mobile / Tablet Sticky Topbar (<1024px) */}
      <header className="lg:hidden sticky top-0 z-30 shrink-0 h-14 px-3 sm:px-4 bg-surface border-b border-borderSubtle flex items-center justify-between gap-2">
        <div className="flex items-center gap-2.5 min-w-0">
          <button
            type="button"
            onClick={() =>
              setMobileNavOpenPath((prev) => (prev === location.pathname ? null : location.pathname))
            }
            aria-label={
              isRtl
                ? mobileNavOpen ? 'إغلاق قائمة التنقل' : 'فتح قائمة التنقل'
                : mobileNavOpen ? 'Close navigation menu' : 'Open navigation menu'
            }
            aria-expanded={mobileNavOpen}
            aria-controls="main-sidebar-drawer"
            className="p-2 rounded-lg border border-borderSubtle bg-surfaceElevated text-textMain hover:bg-tint transition shrink-0"
          >
            <Menu className="w-5 h-5" />
          </button>
          <Link to="/app/dashboard" className="flex items-center gap-2 min-w-0">
            <MindtagLogo variant="topbar" />
          </Link>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={toggleTheme}
            aria-label={theme === 'dark' ? t.common.lightMode : t.common.darkMode}
            title={theme === 'dark' ? t.common.lightMode : t.common.darkMode}
            className="p-2 rounded-lg border border-borderSubtle bg-surfaceElevated text-textLight hover:text-textMain hover:bg-tint transition"
          >
            {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
          </button>
          <button
            type="button"
            onClick={toggleLanguage}
            aria-label={isRtl ? 'Switch to English' : 'التبديل إلى العربية'}
            title="EN / مصري"
            className="px-2.5 py-1.5 rounded-lg border border-borderSubtle bg-surfaceElevated text-xs font-bold text-textLight hover:text-textMain hover:bg-tint transition flex items-center gap-1"
          >
            <Globe className="w-3.5 h-3.5" />
            {language === 'en' ? 'AR' : 'EN'}
          </button>
        </div>
      </header>

      {/* Mobile Drawer Backdrop */}
      {mobileNavOpen && (
        <div
          className="fixed inset-0 z-40 bg-black/55 backdrop-blur-[1px] lg:hidden"
          onClick={() => setMobileNavOpenPath(null)}
          aria-hidden="true"
        />
      )}

      {/* Sidebar (Slide-over drawer <1024px, persistent >=1024px) */}
      <aside
        id="main-sidebar-drawer"
        className={`fixed inset-y-0 start-0 z-50 w-68 max-w-[85vw] bg-surface border-e border-borderSubtle flex flex-col shrink-0 transition-[transform,visibility] duration-200 ease-out lg:static lg:z-auto lg:w-68 lg:max-w-none ${
          mobileNavOpen
            ? 'translate-x-0 visible'
            : 'max-lg:-translate-x-full max-lg:rtl:translate-x-full max-lg:invisible max-lg:pointer-events-none'
        }`}
      >
        <div className="min-h-16 py-2.5 flex items-center justify-between gap-2 px-4 border-b border-borderSubtle">
          <Link
            to="/app/dashboard"
            onClick={() => setMobileNavOpenPath(null)}
            className="flex items-center gap-2.5 min-w-0"
          >
            <MindtagLogo variant="sidebar" />
            <span className="text-[11px] font-medium text-textLight truncate">{t.brandSub}</span>
          </Link>
          <div className="hidden lg:flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={toggleTheme}
              aria-label={theme === 'dark' ? t.common.lightMode : t.common.darkMode}
              title={theme === 'dark' ? t.common.lightMode : t.common.darkMode}
              className="p-2 rounded-lg border border-borderSubtle bg-surfaceElevated text-textLight hover:text-textMain hover:bg-tint transition"
            >
              {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>
            <button
              type="button"
              onClick={toggleLanguage}
              aria-label={isRtl ? 'Switch to English' : 'التبديل إلى العربية'}
              title="EN / مصري"
              className="px-2 py-1.5 rounded-lg border border-borderSubtle bg-surfaceElevated text-xs font-bold text-textLight hover:text-textMain hover:bg-tint transition flex items-center gap-1"
            >
              <Globe className="w-3.5 h-3.5" />
              {language === 'en' ? 'AR' : 'EN'}
            </button>
          </div>
          <button
            type="button"
            onClick={() => setMobileNavOpenPath(null)}
            aria-label={t.common.close}
            className="lg:hidden p-2 rounded-lg border border-borderSubtle bg-surfaceElevated text-textLight hover:text-textMain hover:bg-tint transition shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto py-4">
          <nav className="space-y-1 px-3" onClick={() => setMobileNavOpenPath(null)}>
            {(user.role === 'Doctor' || user.role === 'TeachingAssistant' || user.role === 'Admin') && (
              <>
                <Link to="/app/dashboard" className={navItemClass(location.pathname.includes('dashboard') || location.pathname.includes('/manage'))}>
                  <LayoutDashboard className="w-5 h-5 shrink-0" />
                  <span className="truncate">{t.nav.myCourses}</span>
                </Link>
                <Link to="/app/announcements" className={navItemClass(location.pathname.includes('announcements'))}>
                  <Bell className="w-5 h-5 shrink-0" />
                  <span className="truncate">{t.nav.announcements}</span>
                </Link>
                <Link to="/app/archive" className={navItemClass(location.pathname.includes('archive'))}>
                  <FileText className="w-5 h-5 shrink-0" />
                  <span className="truncate">{t.nav.archive}</span>
                </Link>
                <Link to="/app/assistant" className={navItemClass(location.pathname.includes('assistant'))}>
                  <Bot className="w-5 h-5 shrink-0" />
                  <span className="truncate">{t.nav.assistant}</span>
                </Link>
              </>
            )}

            {user.role === 'Admin' && (
              <>
                <div className="pt-4 pb-2 px-3">
                  <p className="text-[11px] font-bold text-textLight uppercase tracking-wider">
                    {t.nav.adminSection}
                  </p>
                </div>
                <Link to="/app/stats" className={navItemClass(location.pathname.includes('stats'))}>
                  <Activity className="w-5 h-5 shrink-0" />
                  <span className="truncate">{t.nav.platformStats}</span>
                </Link>
                <Link to="/app/users" className={navItemClass(location.pathname.includes('users'))}>
                  <Users className="w-5 h-5 shrink-0" />
                  <span className="truncate">{t.nav.manageUsers}</span>
                </Link>
                <Link to="/app/academic" className={navItemClass(location.pathname.includes('/academic'))}>
                  <Building2 className="w-5 h-5 shrink-0" />
                  <span className="truncate">{t.nav.academicStructure}</span>
                </Link>
                <Link to="/app/courses" className={navItemClass(location.pathname === '/app/courses')}>
                  <BookOpen className="w-5 h-5 shrink-0" />
                  <span className="truncate">{t.nav.manageCourses}</span>
                </Link>
                <Link to="/app/security" className={navItemClass(location.pathname.startsWith('/app/security'))}>
                  <ShieldCheck className="w-5 h-5 shrink-0" />
                  <span className="truncate">{language === 'en' ? 'Security Center' : 'مركز الأمان'}</span>
                </Link>
                <Link to="/app/security/alerts" className={navItemClass(location.pathname === '/app/security/alerts')}>
                  <Bell className="w-5 h-5 shrink-0" />
                  <span className="truncate">{language === 'en' ? 'Security Alerts' : 'التنبيهات الأمنية'}</span>
                </Link>
                <Link to="/app/security/devices" className={navItemClass(location.pathname === '/app/security/devices')}>
                  <ShieldCheck className="w-5 h-5 shrink-0" />
                  <span className="truncate">{language === 'en' ? 'Device Reviews' : 'مراجعة أجهزة الطلاب'}</span>
                </Link>
                <Link to="/app/security/device-changes" className={navItemClass(location.pathname === '/app/security/device-changes')}>
                  <ShieldCheck className="w-5 h-5 shrink-0" />
                  <span className="truncate">{language === 'en' ? 'Device Change Requests' : 'طلبات تغيير الأجهزة'}</span>
                </Link>
                <Link to="/app/backups" className={navItemClass(location.pathname.startsWith('/app/backups'))}>
                  <HardDrive className="w-5 h-5 shrink-0" />
                  <span className="truncate">{language === 'en' ? 'Backups' : 'النسخ الاحتياطية'}</span>
                </Link>
              </>
            )}

            <div className="pt-4 pb-2 px-3">
              <p className="text-[11px] font-bold text-textLight uppercase tracking-wider">
                {t.nav.settings}
              </p>
            </div>
            <Link to="/app/settings" className={navItemClass(location.pathname.includes('settings'))}>
              <SettingsIcon className="w-5 h-5 shrink-0" />
              <span className="truncate">{t.nav.settings}</span>
            </Link>
          </nav>
        </div>

        <div className="p-4 border-t border-borderSubtle">
          <div className="flex items-center gap-3 mb-3">
            <div className="w-10 h-10 rounded-full bg-tintStrong border border-borderSubtle text-textMain flex items-center justify-center font-extrabold shrink-0">
              {user.fullName.charAt(0)}
            </div>
            <div className="flex-1 min-w-0">
              <div className="flex items-center gap-1.5">
                <p className="text-sm font-bold text-textMain truncate">{user.fullName}</p>
                <span
                  className={`shrink-0 px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                    user.role === 'Admin'
                      ? 'bg-danger/15 text-danger border-danger/35'
                      : user.role === 'TeachingAssistant'
                      ? 'bg-success/15 text-success border-success/35'
                      : 'bg-tint text-textMain border-borderSubtle'
                  }`}
                >
                  {user.role === 'Admin'
                    ? (language === 'en' ? 'Admin' : 'أدمن')
                    : user.role === 'TeachingAssistant'
                    ? (language === 'en' ? 'TA' : 'معيد')
                    : (language === 'en' ? 'Doctor' : 'دكتور')}
                </span>
              </div>
              <p className="text-xs text-textLight truncate">{user.email}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              setMobileNavOpenPath(null);
              logout();
            }}
            className="w-full flex items-center justify-center gap-2 text-sm border border-danger/25 text-danger bg-danger/10 hover:bg-danger/15 px-3 py-2 rounded-xl transition-colors font-semibold"
          >
            <LogOut className="w-4 h-4 shrink-0" />
            {t.nav.signOut}
          </button>
        </div>
      </aside>

      {/* Main Content */}
      <main className="flex-1 min-w-0 min-h-0 overflow-y-auto w-full bg-background relative">
        <Outlet />
      </main>

      {/* Floating Copilot Trigger + Slide-Over Drawer */}
      {!location.pathname.includes('/app/assistant') && (
        <>
          <button
            type="button"
            onClick={() => setCopilotOpen(true)}
            aria-label={t.nav.assistant}
            className="fixed bottom-4 end-4 sm:bottom-6 sm:end-6 z-40 inline-flex items-center justify-center gap-2 w-12 h-12 sm:w-auto sm:h-auto sm:px-4 sm:py-3 rounded-full bg-primary text-onPrimary shadow-lg hover:opacity-95 transition font-bold text-sm"
          >
            <Bot className="w-5 h-5 shrink-0" />
            <span className="hidden sm:inline">{t.nav.assistant}</span>
            <span className="hidden sm:inline-block w-2 h-2 rounded-full bg-success shrink-0" />
          </button>

          {copilotOpen && (
            <div className="fixed inset-0 z-50 flex justify-end bg-black/55 backdrop-blur-[1px]">
              <div className="flex-1" onClick={() => setCopilotOpen(false)} />
              <div className="w-full max-w-lg h-full bg-background border-s border-borderSubtle shadow-2xl">
                <AssistantPanel
                  mode="drawer"
                  onClose={() => setCopilotOpen(false)}
                  onExpandFullPage={() => {
                    setCopilotOpen(false);
                    navigate('/app/assistant');
                  }}
                />
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}
