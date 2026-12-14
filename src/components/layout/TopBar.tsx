import { useEffect, useState } from 'react';
import type { User } from 'firebase/auth';
import { CalendarDays, Cloud, LogOut, Menu, Moon, RefreshCw, Sun } from 'lucide-react';
import type { ClassroomTimersController } from '../../hooks/useClassroomTimers';
import type { ThemeMode } from '../../hooks/useTheme';
import type {
  AcademicReminder,
  AppModuleId,
  ClassBundle,
} from '../../types/nilai';
import { GoogleSignInButton } from '../common/GoogleSignInButton';
import { CalendarClockPopup } from './CalendarClockPopup';
import { NAV_MODULES } from './Sidebar';

interface TopBarProps {
  activeModule: AppModuleId;
  activeClass: ClassBundle;
  user: User | null;
  isSyncing: boolean;
  isLoggingIn: boolean;
  sqlConfigured?: boolean;
  timers: ClassroomTimersController;
  theme: ThemeMode;
  onToggleTheme: () => void;
  onOpenMobileMenu: () => void;
  onNavigate: (module: AppModuleId) => void;
  onUpdateReminders: (reminders: AcademicReminder[]) => void;
  onNotify: (type: 'success' | 'error' | 'info', message: string) => void;
  onSignIn: () => void;
  onSignOut: () => void;
  onManualSync: () => void;
}

export function TopBar({
  activeModule,
  activeClass,
  user,
  isSyncing,
  isLoggingIn,
  sqlConfigured = false,
  timers,
  theme,
  onToggleTheme,
  onOpenMobileMenu,
  onNavigate,
  onUpdateReminders,
  onNotify,
  onSignIn,
  onSignOut,
  onManualSync,
}: TopBarProps) {
  const [now, setNow] = useState(() => new Date());
  const [calendarOpen, setCalendarOpen] = useState(false);

  useEffect(() => {
    const id = window.setInterval(() => {
      setNow(new Date());
    }, 1000);
    return () => window.clearInterval(id);
  }, []);

  const currentTitle =
    NAV_MODULES.find((m) => m.id === activeModule)?.label ?? 'Dashboard';

  const timeString = now.toLocaleTimeString('id-ID', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  });

  const shortDateString = new Intl.DateTimeFormat('id-ID', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  }).format(now);

  return (
    <>
      <header className="sticky top-0 z-30 pt-3 sm:pt-4 px-4 sm:px-5 lg:px-6 no-print">
        <div className="max-w-[1440px] mx-auto bg-white/95 dark:bg-[#111A2E]/95 backdrop-blur rounded-2xl border border-slate-200/85 dark:border-slate-800 shadow-xs px-3 sm:px-5 py-2.5 flex items-center justify-between md:grid md:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] gap-2 sm:gap-4">
          {/* Zone 1: Mobile Menu + Active Module & Class Breadcrumb */}
          <div className="flex items-center gap-2 sm:gap-3 min-w-0 flex-1 md:flex-initial md:justify-self-start">
            <button
              type="button"
              onClick={onOpenMobileMenu}
              className="lg:hidden p-2 rounded-xl border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 shrink-0"
              aria-label="Buka navigasi"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="min-w-0">
              <h1 className="text-sm sm:text-lg font-bold text-slate-900 dark:text-slate-100 truncate">
                {currentTitle}
              </h1>
              <div className="flex items-center gap-1.5 sm:gap-2 text-[11px] sm:text-xs text-slate-500 dark:text-slate-400 truncate">
                <span className="truncate font-medium text-slate-600 dark:text-slate-300">{activeClass.meta.name}</span>
                <span aria-hidden="true">·</span>
                <span className="whitespace-nowrap">{activeClass.meta.phase}</span>
                <span aria-hidden="true" className="hidden xl:inline">
                  ·
                </span>
                <span className="hidden xl:inline whitespace-nowrap">
                  Semester{' '}
                  {activeClass.meta.schoolIdentity.semester === '1'
                    ? '1 (Ganjil)'
                    : '2 (Genap)'}{' '}
                  {activeClass.meta.schoolIdentity.academicYear}
                </span>
              </div>
            </div>
          </div>

          {/* Zone 2 (Top Center): Digital Clock -> Interactive Monthly Calendar & Timer */}
          <div className="md:justify-self-center shrink-0">
            <button
              type="button"
              onClick={() => setCalendarOpen(true)}
              aria-label="Buka kalender bulanan dan timer"
              title="Klik untuk membuka kalender bulanan interaktif & timer"
              className="inline-flex items-center gap-1.5 sm:gap-2 px-3 py-1.5 rounded-xl border border-slate-200/90 dark:border-slate-700 bg-[#F8FAFC] dark:bg-[#17223B] hover:bg-blue-50 dark:hover:bg-slate-800 hover:border-blue-300 dark:hover:border-blue-700 text-slate-900 dark:text-slate-100 transition-colors whitespace-nowrap shrink-0"
            >
              <CalendarDays className="w-4 h-4 text-blue-700 dark:text-blue-400 shrink-0 hidden sm:inline" />
              <span className="font-mono text-xs sm:text-sm font-bold tracking-tight tabular-nums text-slate-900 dark:text-slate-100">
                {timeString}
              </span>
              <span aria-hidden="true" className="hidden lg:inline text-slate-300 dark:text-slate-600">
                ·
              </span>
              <span className="hidden lg:inline text-xs font-medium text-slate-600 dark:text-slate-300">
                {shortDateString}
              </span>
            </button>
          </div>

          {/* Zone 3: Theme Toggle + Google Auth & Cloud Sync Action */}
          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0 md:justify-self-end">
            <button
              type="button"
              onClick={onToggleTheme}
              aria-label={theme === 'dark' ? 'Ubah ke tema terang' : 'Ubah ke tema gelap'}
              title={theme === 'dark' ? 'Tema Terang' : 'Tema Gelap'}
              aria-pressed={theme === 'dark'}
              className="inline-flex items-center gap-1.5 px-2.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
            >
              {theme === 'dark' ? (
                <Sun className="w-4 h-4 text-amber-400 shrink-0" />
              ) : (
                <Moon className="w-4 h-4 text-slate-600 shrink-0" />
              )}
              <span className="hidden md:inline">
                {theme === 'dark' ? 'Terang' : 'Gelap'}
              </span>
            </button>

            {user ? (
              <div className="flex items-center gap-1.5 sm:gap-2">
                <button
                  type="button"
                  onClick={onManualSync}
                  disabled={isSyncing}
                  className="inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0 disabled:opacity-60"
                  title={
                    sqlConfigured
                      ? 'Sinkronkan data kelas ke Firestore & Cloud SQL'
                      : 'Sinkronkan data kelas ke Firestore Cloud'
                  }
                >
                  {isSyncing ? (
                    <RefreshCw className="w-3.5 h-3.5 animate-spin text-blue-700 dark:text-blue-400" />
                  ) : (
                    <Cloud className="w-3.5 h-3.5 text-blue-700 dark:text-blue-400" />
                  )}
                  <span className="hidden sm:inline">
                    {isSyncing ? 'Menyinkronkan...' : 'Sinkron Cloud'}
                  </span>
                </button>

                <div className="hidden xl:flex items-center gap-2 pl-2 border-l border-slate-200 dark:border-slate-700 text-xs text-slate-700 dark:text-slate-300">
                  <span
                    className="font-semibold max-w-[150px] truncate"
                    title={user.email || undefined}
                  >
                    {user.email || user.displayName}
                  </span>
                </div>

                <button
                  type="button"
                  onClick={onSignOut}
                  aria-label="Keluar dari akun Google"
                  className="inline-flex items-center gap-1.5 px-2.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:text-red-700 dark:hover:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/50 hover:border-red-200 dark:hover:border-red-800 transition-colors whitespace-nowrap shrink-0"
                  title="Keluar dari akun Google"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">Keluar</span>
                </button>
              </div>
            ) : (
              <GoogleSignInButton
                onClick={onSignIn}
                disabled={isLoggingIn}
                label={isLoggingIn ? 'Menghubungkan...' : 'Sign in with Google'}
              />
            )}
          </div>
        </div>
      </header>

      <CalendarClockPopup
        open={calendarOpen}
        onClose={() => setCalendarOpen(false)}
        activeClass={activeClass}
        timers={timers}
        onOpenTimerPage={() => onNavigate('timer')}
        onUpdateReminders={onUpdateReminders}
        onNotify={onNotify}
      />
    </>
  );
}
