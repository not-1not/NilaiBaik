import React, { useState } from 'react';
import {
  AlertCircle,
  BookOpenCheck,
  CheckCircle2,
  Eye,
  EyeOff,
  GraduationCap,
  KeyRound,
  MailCheck,
  Moon,
  ShieldCheck,
  Sun,
} from 'lucide-react';
import type { ThemeMode } from '../../hooks/useTheme';
import { ADMIN_EMAIL, DEFAULT_ADMIN_USERNAME } from '../../utils/workspaceMerge';

interface LoginViewProps {
  theme: ThemeMode;
  isBusy: boolean;
  busyRole: 'admin' | 'teacher' | null;
  errorMessage: string | null;
  bootstrapCodeRequired: boolean;
  onToggleTheme: () => void;
  onSignInTeacher: (username: string, password: string) => Promise<void>;
  onSignInAdmin: (identifier: string, password: string) => Promise<void>;
  onActivateAdmin: (params: {
    username: string;
    email: string;
    password: string;
    bootstrapCode?: string;
  }) => Promise<void>;
  onResetAdminPassword: () => Promise<boolean>;
}

export function LoginView({
  theme,
  isBusy,
  busyRole,
  errorMessage,
  bootstrapCodeRequired,
  onToggleTheme,
  onSignInTeacher,
  onSignInAdmin,
  onActivateAdmin,
  onResetAdminPassword,
}: LoginViewProps) {
  // Teacher form state
  const [teacherUsername, setTeacherUsername] = useState('');
  const [teacherPassword, setTeacherPassword] = useState('');
  const [showTeacherPassword, setShowTeacherPassword] = useState(false);

  // Admin form state
  const [adminMode, setAdminMode] = useState<'login' | 'activate'>('login');
  const [adminIdentifier, setAdminIdentifier] = useState('');
  const [adminPassword, setAdminPassword] = useState('');
  const [showAdminPassword, setShowAdminPassword] = useState(false);
  const [resetEmailSent, setResetEmailSent] = useState(false);

  // Admin First-Time Activation state
  const [activateUsername, setActivateUsername] = useState(DEFAULT_ADMIN_USERNAME);
  const [activateEmail, setActivateEmail] = useState(ADMIN_EMAIL);
  const [activatePassword, setActivatePassword] = useState('');
  const [showActivatePassword, setShowActivatePassword] = useState(false);
  const [bootstrapCode, setBootstrapCode] = useState('');

  const handleTeacherSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    void onSignInTeacher(teacherUsername, teacherPassword);
  };

  const handleAdminSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setResetEmailSent(false);
    if (adminMode === 'activate') {
      void onActivateAdmin({
        username: activateUsername,
        email: activateEmail,
        password: activatePassword,
        bootstrapCode: bootstrapCodeRequired ? bootstrapCode : undefined,
      });
    } else {
      void onSignInAdmin(adminIdentifier, adminPassword);
    }
  };

  const handleResetPasswordClick = async () => {
    setResetEmailSent(false);
    const ok = await onResetAdminPassword();
    if (ok) {
      setResetEmailSent(true);
    }
  };

  return (
    <div className="min-h-screen bg-[#F8FAFC] dark:bg-[#0B1120] text-slate-900 dark:text-slate-100 flex flex-col">
      {/* Minimal Header */}
      <header className="w-full border-b border-slate-200/85 dark:border-slate-800 bg-white dark:bg-[#0F172A]">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 flex items-center justify-center overflow-hidden shrink-0">
              <img
                src="/nilaibaik-logo.png"
                alt="Logo NILAIBAIK"
                className="w-7 h-7 object-contain"
              />
            </div>
            <div className="min-w-0">
              <div className="text-sm font-extrabold tracking-tight text-slate-900 dark:text-white leading-none">
                NILAIBAIK
              </div>
              <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400 mt-1 truncate">
                Sistem Pengolahan Nilai Kurikulum Merdeka SD
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={onToggleTheme}
            aria-label={theme === 'dark' ? 'Aktifkan Tema Terang' : 'Aktifkan Tema Gelap'}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 text-xs font-semibold hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
          >
            {theme === 'dark' ? (
              <>
                <Sun className="w-3.5 h-3.5 text-amber-400" />
                Tema Terang
              </>
            ) : (
              <>
                <Moon className="w-3.5 h-3.5 text-slate-600" />
                Tema Gelap
              </>
            )}
          </button>
        </div>
      </header>

      {/* Main Centered Login Frame */}
      <main className="flex-1 flex items-center justify-center px-4 sm:px-6 py-8 sm:py-10">
        <div className="w-full max-w-4xl space-y-6">
          <div className="text-center max-w-2xl mx-auto space-y-2">
            <p className="text-xs font-bold uppercase tracking-wider text-blue-700 dark:text-blue-400">
              Portal Autentikasi Terpadu
            </p>
            <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-slate-900 dark:text-white">
              Masuk ke Ruang Kerja Penilaian Sekolah
            </h1>
            <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
              Masuk menggunakan username dan kata sandi resmi sekolah. Bebas kendala domain di semua tautan aplikasi, sementara koneksi Google Drive &amp; Sheets tersedia terpisah di dalam Portal Admin.
            </p>
          </div>

          {errorMessage && (
            <div
              role="alert"
              className="rounded-2xl border border-red-200 dark:border-red-800/80 bg-red-50 dark:bg-red-950/50 px-4 py-3.5 flex items-start gap-3 text-sm text-red-800 dark:text-red-200"
            >
              <AlertCircle className="w-5 h-5 text-red-600 dark:text-red-400 shrink-0 mt-0.5" />
              <div className="leading-relaxed">{errorMessage}</div>
            </div>
          )}

          {resetEmailSent && (
            <div
              role="status"
              className="rounded-2xl border border-emerald-200 dark:border-emerald-800/80 bg-emerald-50 dark:bg-emerald-950/40 px-4 py-3.5 flex items-start gap-3 text-sm text-emerald-900 dark:text-emerald-200"
            >
              <MailCheck className="w-5 h-5 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
              <div className="leading-relaxed">
                Tautan pengaturan ulang kata sandi Admin telah dikirim ke{' '}
                <strong className="font-mono">{ADMIN_EMAIL}</strong>. Periksa kotak masuk atau folder spam email sekolah.
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 md:grid-cols-2 gap-5 items-stretch">
            {/* Teacher Login Card */}
            <section className="bg-white dark:bg-[#111A2E] rounded-2xl border border-slate-200/90 dark:border-slate-800 p-6 shadow-xs flex flex-col justify-between gap-5">
              <div className="space-y-4">
                <div className="flex items-start gap-3.5">
                  <div className="w-11 h-11 rounded-xl bg-blue-50 dark:bg-blue-950/60 border border-blue-200/70 dark:border-blue-800/60 text-blue-700 dark:text-blue-400 flex items-center justify-center shrink-0">
                    <GraduationCap className="w-5 h-5" />
                  </div>
                  <div>
                    <span className="text-[11px] font-bold uppercase tracking-wider text-blue-700 dark:text-blue-400">
                      Akses Wali Kelas &amp; Mapel
                    </span>
                    <h2 className="text-lg font-bold text-slate-900 dark:text-white mt-0.5">
                      Masuk sebagai Guru
                    </h2>
                  </div>
                </div>

                <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
                  Gunakan username dan kata sandi yang dibuat oleh Admin sekolah untuk mengelola data siswa, nilai NH/ASTS/ASAS, katrol nilai, e-Rapor, dan absensi kelas Anda.
                </p>

                <form onSubmit={handleTeacherSubmit} className="space-y-3.5 pt-1">
                  <div>
                    <label
                      htmlFor="login-teacher-username"
                      className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1"
                    >
                      Username Guru
                    </label>
                    <div className="relative">
                      <span
                        aria-hidden="true"
                        className="absolute left-3 top-1/2 -translate-y-1/2 text-xs font-mono font-bold text-slate-400 select-none"
                      >
                        @
                      </span>
                      <input
                        id="login-teacher-username"
                        type="text"
                        required
                        autoComplete="username"
                        autoCapitalize="none"
                        spellCheck={false}
                        disabled={isBusy}
                        value={teacherUsername}
                        onChange={(e) => setTeacherUsername(e.target.value.toLowerCase())}
                        placeholder="contoh: siti.aminah"
                        className="w-full pl-7 pr-3 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm font-mono text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600 disabled:opacity-60"
                      />
                    </div>
                  </div>

                  <div>
                    <label
                      htmlFor="login-teacher-password"
                      className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1"
                    >
                      Kata Sandi
                    </label>
                    <div className="relative">
                      <input
                        id="login-teacher-password"
                        type={showTeacherPassword ? 'text' : 'password'}
                        required
                        autoComplete="current-password"
                        disabled={isBusy}
                        value={teacherPassword}
                        onChange={(e) => setTeacherPassword(e.target.value)}
                        placeholder="Masukkan kata sandi guru"
                        className="w-full pl-3 pr-10 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600 disabled:opacity-60"
                      />
                      <button
                        type="button"
                        onClick={() => setShowTeacherPassword((v) => !v)}
                        aria-label={
                          showTeacherPassword
                            ? 'Sembunyikan kata sandi guru'
                            : 'Tampilkan kata sandi guru'
                        }
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                      >
                        {showTeacherPassword ? (
                          <EyeOff className="w-4 h-4" />
                        ) : (
                          <Eye className="w-4 h-4" />
                        )}
                      </button>
                    </div>
                  </div>

                  <button
                    type="submit"
                    disabled={isBusy}
                    className="w-full inline-flex items-center justify-center gap-2 px-4 py-3 rounded-xl bg-blue-700 dark:bg-blue-600 text-white text-sm font-semibold hover:bg-blue-800 dark:hover:bg-blue-500 disabled:opacity-50 transition-colors whitespace-nowrap"
                  >
                    <KeyRound className="w-4 h-4 shrink-0" />
                    {isBusy && busyRole === 'teacher'
                      ? 'Memverifikasi Akun Guru...'
                      : 'Masuk sebagai Guru'}
                  </button>
                </form>
              </div>

              <ul className="space-y-2 text-xs text-slate-600 dark:text-slate-300 border-t border-slate-100 dark:border-slate-800 pt-3.5">
                <li className="flex items-center gap-2">
                  <BookOpenCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                  <span>Tidak memerlukan login Google maupun pengaturan domain.</span>
                </li>
                <li className="flex items-center gap-2">
                  <BookOpenCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                  <span>Belum punya username? Hubungi Admin sekolah Anda.</span>
                </li>
              </ul>
            </section>

            {/* Admin Login & First-Time Activation Card */}
            <section className="bg-white dark:bg-[#111A2E] rounded-2xl border border-slate-200/90 dark:border-slate-800 p-6 shadow-xs flex flex-col justify-between gap-5">
              <div className="space-y-4">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-start gap-3.5">
                    <div className="w-11 h-11 rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 flex items-center justify-center shrink-0">
                      <ShieldCheck className="w-5 h-5 text-emerald-700 dark:text-emerald-400" />
                    </div>
                    <div>
                      <span className="text-[11px] font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-400">
                        Portal Administrator Sekolah
                      </span>
                      <h2 className="text-lg font-bold text-slate-900 dark:text-white mt-0.5">
                        Masuk sebagai Admin
                      </h2>
                    </div>
                  </div>
                </div>

                {/* Mode Switcher: Masuk Admin vs Aktivasi Pertama */}
                <div
                  role="tablist"
                  aria-label="Mode masuk administrator"
                  className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-[#F8FAFC] dark:bg-[#17223B] border border-slate-200/80 dark:border-slate-800"
                >
                  <button
                    type="button"
                    role="tab"
                    aria-selected={adminMode === 'login'}
                    onClick={() => setAdminMode('login')}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
                      adminMode === 'login'
                        ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs border border-slate-200/80 dark:border-slate-700'
                        : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
                    }`}
                  >
                    Masuk Admin
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={adminMode === 'activate'}
                    onClick={() => setAdminMode('activate')}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
                      adminMode === 'activate'
                        ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs border border-slate-200/80 dark:border-slate-700'
                        : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
                    }`}
                  >
                    Aktivasi Pertama
                  </button>
                </div>

                <form onSubmit={handleAdminSubmit} className="space-y-3.5">
                  {adminMode === 'login' ? (
                    <>
                      <div>
                        <label
                          htmlFor="login-admin-identifier"
                          className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1"
                        >
                          Username atau Email Admin
                        </label>
                        <input
                          id="login-admin-identifier"
                          type="text"
                          required
                          autoComplete="username"
                          autoCapitalize="none"
                          spellCheck={false}
                          disabled={isBusy}
                          value={adminIdentifier}
                          onChange={(e) => setAdminIdentifier(e.target.value)}
                          placeholder={`admin atau ${ADMIN_EMAIL}`}
                          className="w-full px-3 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm font-mono text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-600 disabled:opacity-60"
                        />
                      </div>

                      <div>
                        <label
                          htmlFor="login-admin-password"
                          className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1"
                        >
                          Kata Sandi Admin
                        </label>
                        <div className="relative">
                          <input
                            id="login-admin-password"
                            type={showAdminPassword ? 'text' : 'password'}
                            required
                            autoComplete="current-password"
                            disabled={isBusy}
                            value={adminPassword}
                            onChange={(e) => setAdminPassword(e.target.value)}
                            placeholder="Masukkan kata sandi Admin"
                            className="w-full pl-3 pr-10 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-600 disabled:opacity-60"
                          />
                          <button
                            type="button"
                            onClick={() => setShowAdminPassword((v) => !v)}
                            aria-label={
                              showAdminPassword
                                ? 'Sembunyikan kata sandi Admin'
                                : 'Tampilkan kata sandi Admin'
                            }
                            className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                          >
                            {showAdminPassword ? (
                              <EyeOff className="w-4 h-4" />
                            ) : (
                              <Eye className="w-4 h-4" />
                            )}
                          </button>
                        </div>
                      </div>

                      <button
                        type="submit"
                        disabled={isBusy}
                        className="w-full inline-flex items-center justify-center gap-2 px-4 py-3 rounded-xl bg-[#0F172A] dark:bg-emerald-700 border border-slate-900 dark:border-emerald-600 text-white text-sm font-semibold hover:bg-slate-800 dark:hover:bg-emerald-600 disabled:opacity-50 transition-colors whitespace-nowrap"
                      >
                        <ShieldCheck className="w-4 h-4 shrink-0" />
                        {isBusy && busyRole === 'admin'
                          ? 'Membuka Portal Admin...'
                          : 'Masuk ke Portal Admin'}
                      </button>

                      <div className="flex items-center justify-between gap-2 pt-0.5">
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => {
                            void handleResetPasswordClick();
                          }}
                          className="text-xs font-semibold text-blue-700 dark:text-blue-400 hover:underline disabled:opacity-50 text-left"
                        >
                          Lupa kata sandi? Kirim reset ke email Admin
                        </button>
                      </div>
                    </>
                  ) : (
                    <>
                      <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                        Khusus penggunaan perdana jika password Admin belum dibuat. Hanya dapat diklaim 1 kali oleh pengelola sekolah dengan email resmi{' '}
                        <strong className="font-mono text-slate-800 dark:text-slate-200">
                          {ADMIN_EMAIL}
                        </strong>.
                      </p>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div>
                          <label
                            htmlFor="activate-admin-username"
                            className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1"
                          >
                            Username Admin
                          </label>
                          <input
                            id="activate-admin-username"
                            type="text"
                            required
                            autoCapitalize="none"
                            spellCheck={false}
                            disabled={isBusy}
                            value={activateUsername}
                            onChange={(e) =>
                              setActivateUsername(e.target.value.toLowerCase())
                            }
                            placeholder="admin"
                            className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm font-mono text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-600"
                          />
                        </div>
                        <div>
                          <label
                            htmlFor="activate-admin-email"
                            className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1"
                          >
                            Email Admin Sekolah
                          </label>
                          <input
                            id="activate-admin-email"
                            type="email"
                            required
                            disabled={isBusy}
                            value={activateEmail}
                            onChange={(e) => setActivateEmail(e.target.value)}
                            className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm font-mono text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-600"
                          />
                        </div>
                      </div>

                      <div>
                        <label
                          htmlFor="activate-admin-password"
                          className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1"
                        >
                          Buat Kata Sandi Admin (Minimal 8 karakter)
                        </label>
                        <div className="relative">
                          <input
                            id="activate-admin-password"
                            type={showActivatePassword ? 'text' : 'password'}
                            required
                            minLength={8}
                            autoComplete="new-password"
                            disabled={isBusy}
                            value={activatePassword}
                            onChange={(e) => setActivatePassword(e.target.value)}
                            placeholder="Minimal 8 karakter"
                            className="w-full pl-3 pr-10 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-600"
                          />
                          <button
                            type="button"
                            onClick={() => setShowActivatePassword((v) => !v)}
                            aria-label={
                              showActivatePassword
                                ? 'Sembunyikan kata sandi aktivasi'
                                : 'Tampilkan kata sandi aktivasi'
                            }
                            className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                          >
                            {showActivatePassword ? (
                              <EyeOff className="w-4 h-4" />
                            ) : (
                              <Eye className="w-4 h-4" />
                            )}
                          </button>
                        </div>
                      </div>

                      {bootstrapCodeRequired && (
                        <div>
                          <label
                            htmlFor="activate-admin-bootstrap"
                            className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1"
                          >
                            Kode Aktivasi Sekolah
                          </label>
                          <input
                            id="activate-admin-bootstrap"
                            type="password"
                            required
                            disabled={isBusy}
                            value={bootstrapCode}
                            onChange={(e) => setBootstrapCode(e.target.value)}
                            placeholder="Masukkan kode aktivasi dari server"
                            className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm font-mono text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-600"
                          />
                        </div>
                      )}

                      <button
                        type="submit"
                        disabled={isBusy}
                        className="w-full inline-flex items-center justify-center gap-2 px-4 py-3 rounded-xl bg-emerald-700 text-white text-sm font-semibold hover:bg-emerald-800 disabled:opacity-50 transition-colors whitespace-nowrap"
                      >
                        <CheckCircle2 className="w-4 h-4 shrink-0" />
                        {isBusy && busyRole === 'admin'
                          ? 'Mengaktifkan Akun Admin...'
                          : 'Aktifkan Akun Admin'}
                      </button>
                    </>
                  )}
                </form>
              </div>

              <div className="rounded-xl bg-[#F8FAFC] dark:bg-[#17223B] border border-slate-200/80 dark:border-slate-800 px-3.5 py-2.5 text-xs space-y-0.5 border-t">
                <span className="text-slate-500 dark:text-slate-400 block">
                  Koneksi Google Drive &amp; Sheets:
                </span>
                <span className="text-slate-700 dark:text-slate-300">
                  Tombol <strong>Hubung Google</strong> tersedia terpisah di dalam Portal Admin &amp; Pengaturan setelah Anda masuk.
                </span>
              </div>
            </section>
          </div>
        </div>
      </main>
    </div>
  );
}
