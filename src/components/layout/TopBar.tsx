import React, { useEffect, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  AlertCircle,
  CalendarDays,
  CloudUpload,
  Eye,
  EyeOff,
  KeyRound,
  LogOut,
  Menu,
  Moon,
  RefreshCw,
  ShieldCheck,
  Sun,
  X,
} from 'lucide-react';
import type { AutoDriveBackupController } from '../../hooks/useAutoDriveBackup';
import type { ClassroomTimersController } from '../../hooks/useClassroomTimers';
import type { ThemeMode } from '../../hooks/useTheme';
import type {
  AcademicReminder,
  AppModuleId,
  ClassBundle,
  TeacherAccount,
  UserRole,
} from '../../types/nilai';
import { CalendarClockPopup } from './CalendarClockPopup';
import { NAV_MODULES } from './Sidebar';

interface TopBarProps {
  activeModule: AppModuleId;
  activeClass: ClassBundle | null;
  totalClassCount?: number;
  user: User | null;
  userRole: UserRole;
  username?: string;
  workspaceEmail?: string | null;
  teacherAccount?: TeacherAccount | null;
  syncStatus?: 'idle' | 'local' | 'syncing' | 'synced' | 'error';
  isPasswordlessMode?: boolean;
  hasWorkspaceToken?: boolean;
  autoBackup?: AutoDriveBackupController;
  timers: ClassroomTimersController;
  theme: ThemeMode;
  onToggleTheme: () => void;
  onOpenMobileMenu: () => void;
  onNavigate: (module: AppModuleId) => void;
  onUpdateReminders: (reminders: AcademicReminder[]) => void;
  onChangePassword?: (currentPassword: string, newPassword: string) => Promise<void>;
  onNotify: (type: 'success' | 'error' | 'info', message: string) => void;
  onSignOut: () => void;
}

export function TopBar({
  activeModule,
  activeClass,
  totalClassCount = 0,
  user,
  userRole,
  username,
  workspaceEmail,
  teacherAccount,
  syncStatus = 'idle',
  isPasswordlessMode = false,
  hasWorkspaceToken = false,
  autoBackup,
  timers,
  theme,
  onToggleTheme,
  onOpenMobileMenu,
  onNavigate,
  onUpdateReminders,
  onChangePassword,
  onNotify,
  onSignOut,
}: TopBarProps) {
  const [now, setNow] = useState(() => new Date());
  const [calendarOpen, setCalendarOpen] = useState(false);

  // Change password modal state (available to both Teacher & Admin)
  const [passwordModalOpen, setPasswordModalOpen] = useState(false);
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPasswords, setShowPasswords] = useState(false);
  const [isSavingPassword, setIsSavingPassword] = useState(false);

  useEffect(() => {
    const id = window.setInterval(() => {
      setNow(new Date());
    }, 1000);
    return () => window.clearInterval(id);
  }, []);

  const currentTitle =
    activeModule === 'admin'
      ? 'Portal Admin Sekolah'
      : NAV_MODULES.find((m) => m.id === activeModule)?.label ?? 'Dashboard';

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

  const isAdmin = userRole === 'admin';
  const resolvedUsername = username || teacherAccount?.username || '';
  const accountLabel = isPasswordlessMode
    ? isAdmin
      ? workspaceEmail || 'Admin Sekolah'
      : activeClass?.meta.classIdentity.teacherName?.trim() ||
        activeClass?.meta.name ||
        'Guru Kelas'
    : isAdmin
    ? workspaceEmail || (resolvedUsername ? `@${resolvedUsername}` : 'Admin')
    : teacherAccount?.name || (resolvedUsername ? `@${resolvedUsername}` : user?.displayName || 'Guru');

  const handleSubmitPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!onChangePassword) return;
    if (newPassword.length < 6) {
      onNotify('error', 'Kata sandi baru minimal 6 karakter.');
      return;
    }
    if (newPassword !== confirmPassword) {
      onNotify('error', 'Konfirmasi kata sandi baru tidak cocok.');
      return;
    }
    setIsSavingPassword(true);
    try {
      await onChangePassword(currentPassword, newPassword);
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setPasswordModalOpen(false);
    } catch {
      // Error toast handled by parent handler
    } finally {
      setIsSavingPassword(false);
    }
  };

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
                {activeModule === 'admin'
                  ? 'Portal Admin Sekolah'
                  : activeClass
                  ? currentTitle
                  : isAdmin
                  ? 'Mulai Ruang Kerja'
                  : 'Ruang Kerja Guru'}
              </h1>
              {activeModule === 'admin' ? (
                <div className="text-[11px] sm:text-xs text-slate-500 dark:text-slate-400 truncate">
                  Seluruh Rombel · {totalClassCount} Kelas Terdaftar
                </div>
              ) : activeClass ? (
                <div className="flex items-center gap-1.5 sm:gap-2 text-[11px] sm:text-xs text-slate-500 dark:text-slate-400 truncate">
                  <span className="truncate font-medium text-slate-600 dark:text-slate-300">
                    {activeClass.meta.name}
                  </span>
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
              ) : (
                <div className="text-[11px] sm:text-xs text-slate-500 dark:text-slate-400 truncate">
                  {isAdmin
                    ? 'Belum ada rombel · Buat kelas pertama atau buka Portal Admin'
                    : 'Belum ada kelas ditugaskan · Hubungi Admin sekolah'}
                </div>
              )}
            </div>
          </div>

          {/* Zone 2 (Top Center): Digital Clock -> Interactive Monthly Calendar & Timer */}
          <div className="md:justify-self-center shrink-0">
            <button
              type="button"
              onClick={() => {
                if (!activeClass) {
                  onNavigate('timer');
                  return;
                }
                setCalendarOpen(true);
              }}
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

          {/* Zone 3: Theme Toggle + Authenticated Role Identity & Logout */}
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

            {autoBackup && (autoBackup.enabled || hasWorkspaceToken) && (
              <button
                type="button"
                onClick={() => onNavigate(isAdmin ? 'admin' : 'settings')}
                className={`hidden lg:inline-flex items-center gap-1.5 px-2.5 py-2 rounded-xl border text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                  autoBackup.enabled &&
                  (autoBackup.status === 'needs_reauth' || !hasWorkspaceToken)
                    ? 'border-amber-300 dark:border-amber-800/80 bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300 hover:bg-amber-100 dark:hover:bg-amber-900/50'
                    : autoBackup.enabled
                    ? 'border-emerald-200 dark:border-emerald-800/70 bg-emerald-50/80 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-300 hover:bg-emerald-100 dark:hover:bg-emerald-900/50'
                    : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800'
                }`}
                title="Buka pengaturan Backup Google Drive & Sheets"
              >
                {autoBackup.status === 'backing_up' ? (
                  <>
                    <RefreshCw className="w-3.5 h-3.5 animate-spin shrink-0" />
                    <span className="hidden xl:inline">Menyimpan Drive...</span>
                  </>
                ) : autoBackup.enabled &&
                  (autoBackup.status === 'needs_reauth' || !hasWorkspaceToken) ? (
                  <>
                    <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                    <span className="hidden xl:inline">Drive Perlu Hubung</span>
                  </>
                ) : autoBackup.enabled ? (
                  <>
                    <CloudUpload className="w-3.5 h-3.5 shrink-0" />
                    <span className="hidden xl:inline">Drive · 5m</span>
                  </>
                ) : (
                  <>
                    <CloudUpload className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                    <span className="hidden xl:inline">Drive Siap</span>
                  </>
                )}
              </button>
            )}

            {isAdmin && activeModule !== 'admin' && (
              <button
                type="button"
                onClick={() => onNavigate('admin')}
                className="hidden sm:inline-flex items-center gap-1.5 px-2.5 py-2 rounded-xl border border-emerald-200 dark:border-emerald-800/70 bg-emerald-50/80 dark:bg-emerald-950/40 text-xs font-semibold text-emerald-800 dark:text-emerald-300 hover:bg-emerald-100 dark:hover:bg-emerald-900/50 transition-colors whitespace-nowrap shrink-0"
                title="Kembali ke Portal Admin Sekolah"
              >
                <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
                <span className="hidden xl:inline">Portal Admin</span>
              </button>
            )}

            <div className="flex items-center gap-1.5 sm:gap-2">
              <div className="hidden xl:flex items-center gap-1.5 pl-2 border-l border-slate-200 dark:border-slate-700 text-xs text-slate-700 dark:text-slate-300">
                <span
                  className={`text-[11px] font-bold uppercase tracking-wide ${
                    isAdmin
                      ? 'text-emerald-700 dark:text-emerald-400'
                      : 'text-blue-700 dark:text-blue-400'
                  }`}
                >
                  {isAdmin ? 'Admin' : 'Guru'}
                </span>
                <span className="text-slate-300 dark:text-slate-600">·</span>
                <span
                  className="font-semibold max-w-[165px] truncate"
                  title={`${accountLabel}${resolvedUsername ? ` (@${resolvedUsername})` : ''} (${
                    syncStatus === 'local'
                      ? 'Tersimpan Lokal di Perangkat'
                      : syncStatus === 'syncing'
                      ? 'Menyinkronkan...'
                      : syncStatus === 'error'
                      ? 'Sinkronisasi tertunda'
                      : 'Tersinkron ke Cloud'
                  })`}
                >
                  {accountLabel}
                </span>
              </div>

              {onChangePassword && (
                <button
                  type="button"
                  onClick={() => setPasswordModalOpen(true)}
                  aria-label="Ubah kata sandi"
                  title="Ubah Kata Sandi Akun"
                  className="inline-flex items-center gap-1.5 px-2.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
                >
                  <KeyRound className="w-3.5 h-3.5 shrink-0" />
                  <span className="hidden 2xl:inline">Sandimu</span>
                </button>
              )}

              <button
                type="button"
                onClick={onSignOut}
                aria-label={isPasswordlessMode ? 'Ganti peran atau kelas' : 'Keluar dari akun'}
                className="inline-flex items-center gap-1.5 px-2.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:text-blue-700 dark:hover:text-blue-300 hover:bg-blue-50 dark:hover:bg-blue-950/50 hover:border-blue-200 dark:hover:border-blue-800 transition-colors whitespace-nowrap shrink-0"
                title={
                  isPasswordlessMode
                    ? 'Kembali ke halaman pilih peran & kelas'
                    : 'Keluar dan kembali ke halaman login'
                }
              >
                <LogOut className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">
                  {isPasswordlessMode ? 'Ganti Peran' : 'Keluar'}
                </span>
              </button>
            </div>
          </div>
        </div>
      </header>

      {activeClass && (
        <CalendarClockPopup
          open={calendarOpen}
          onClose={() => setCalendarOpen(false)}
          activeClass={activeClass}
          timers={timers}
          onOpenTimerPage={() => onNavigate('timer')}
          onUpdateReminders={onUpdateReminders}
          onNotify={onNotify}
        />
      )}

      {passwordModalOpen && onChangePassword && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-[2px] no-print"
          role="dialog"
          aria-modal="true"
          aria-labelledby="topbar-password-modal-title"
          onClick={(e) => {
            if (e.target === e.currentTarget && !isSavingPassword) {
              setPasswordModalOpen(false);
            }
          }}
        >
          <div className="w-full max-w-md bg-white dark:bg-[#111A2E] text-slate-900 dark:text-slate-100 rounded-2xl border border-slate-200/90 dark:border-slate-800 shadow-2xl overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <KeyRound className="w-4 h-4 text-blue-700 dark:text-blue-400" />
                <h2
                  id="topbar-password-modal-title"
                  className="text-base font-bold text-slate-900 dark:text-slate-100"
                >
                  Ubah Kata Sandi Akun
                </h2>
              </div>
              <button
                type="button"
                disabled={isSavingPassword}
                onClick={() => setPasswordModalOpen(false)}
                aria-label="Tutup dialog"
                className="p-2 rounded-xl text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSubmitPassword} className="p-6 space-y-4">
              <div className="rounded-xl bg-[#F8FAFC] dark:bg-[#17223B] border border-slate-200/80 dark:border-slate-800 px-3.5 py-2.5 text-xs">
                <span className="text-slate-500 dark:text-slate-400">Akun aktif: </span>
                <strong className="font-mono text-slate-900 dark:text-slate-100">
                  @{resolvedUsername || (isAdmin ? 'admin' : 'guru')}
                </strong>
              </div>

              <div>
                <label
                  htmlFor="topbar-current-pw"
                  className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1"
                >
                  Kata Sandi Saat Ini
                </label>
                <input
                  id="topbar-current-pw"
                  type={showPasswords ? 'text' : 'password'}
                  required
                  autoComplete="current-password"
                  value={currentPassword}
                  onChange={(e) => setCurrentPassword(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>

              <div>
                <label
                  htmlFor="topbar-new-pw"
                  className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1"
                >
                  Kata Sandi Baru (Minimal 6 karakter)
                </label>
                <input
                  id="topbar-new-pw"
                  type={showPasswords ? 'text' : 'password'}
                  required
                  minLength={6}
                  autoComplete="new-password"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>

              <div>
                <label
                  htmlFor="topbar-confirm-pw"
                  className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1"
                >
                  Konfirmasi Kata Sandi Baru
                </label>
                <input
                  id="topbar-confirm-pw"
                  type={showPasswords ? 'text' : 'password'}
                  required
                  minLength={6}
                  autoComplete="new-password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>

              <button
                type="button"
                onClick={() => setShowPasswords((v) => !v)}
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white"
              >
                {showPasswords ? (
                  <>
                    <EyeOff className="w-3.5 h-3.5" />
                    Sembunyikan kata sandi
                  </>
                ) : (
                  <>
                    <Eye className="w-3.5 h-3.5" />
                    Tampilkan kata sandi
                  </>
                )}
              </button>

              <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100 dark:border-slate-800">
                <button
                  type="button"
                  disabled={isSavingPassword}
                  onClick={() => setPasswordModalOpen(false)}
                  className="px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs sm:text-sm font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={isSavingPassword}
                  className="px-4 py-2 rounded-xl bg-blue-700 dark:bg-blue-600 text-white text-xs sm:text-sm font-semibold hover:bg-blue-800 dark:hover:bg-blue-500 disabled:opacity-50 whitespace-nowrap"
                >
                  {isSavingPassword ? 'Menyimpan...' : 'Simpan Kata Sandi'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </>
  );
}
