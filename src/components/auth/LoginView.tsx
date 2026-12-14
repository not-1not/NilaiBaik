import {
  AlertCircle,
  BookOpenCheck,
  GraduationCap,
  Moon,
  ShieldCheck,
  Sun,
} from 'lucide-react';
import type { ThemeMode } from '../../hooks/useTheme';
import { ADMIN_EMAIL } from '../../utils/workspaceMerge';

interface LoginViewProps {
  theme: ThemeMode;
  isBusy: boolean;
  busyRole: 'admin' | 'teacher' | null;
  errorMessage: string | null;
  onToggleTheme: () => void;
  onSignInTeacher: () => void;
  onSignInAdmin: () => void;
}

export function LoginView({
  theme,
  isBusy,
  busyRole,
  errorMessage,
  onToggleTheme,
  onSignInTeacher,
  onSignInAdmin,
}: LoginViewProps) {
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
      <main className="flex-1 flex items-center justify-center px-4 sm:px-6 py-10">
        <div className="w-full max-w-4xl space-y-6">
          <div className="text-center max-w-2xl mx-auto space-y-2">
            <p className="text-xs font-bold uppercase tracking-wider text-blue-700 dark:text-blue-400">
              Portal Autentikasi Terpadu
            </p>
            <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-slate-900 dark:text-white">
              Masuk ke Ruang Kerja Penilaian Sekolah
            </h1>
            <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
              Pilih akses masuk sesuai peran Anda. Akun Guru diarahkan langsung ke kelas yang diampu, sedangkan akun Admin mengelola seluruh kelas, akun guru, dan rekap nilai sekolah.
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

          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            {/* Teacher Login Card */}
            <section className="bg-white dark:bg-[#111A2E] rounded-2xl border border-slate-200/90 dark:border-slate-800 p-6 shadow-xs flex flex-col justify-between gap-6">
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
                  Diarahkan langsung ke kelas yang ditugaskan kepada Anda untuk mengelola data siswa, input nilai NH/ASTS/ASAS, katrol nilai, e-Rapor, absensi, dan rapor.
                </p>

                <ul className="space-y-2 text-xs text-slate-600 dark:text-slate-300 border-t border-slate-100 dark:border-slate-800 pt-3">
                  <li className="flex items-center gap-2">
                    <BookOpenCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                    <span>Gunakan email Google yang telah didaftarkan Admin.</span>
                  </li>
                  <li className="flex items-center gap-2">
                    <BookOpenCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                    <span>Seluruh perubahan nilai tersinkron otomatis ke database kelas.</span>
                  </li>
                </ul>
              </div>

              <button
                type="button"
                disabled={isBusy}
                onClick={onSignInTeacher}
                className="w-full inline-flex items-center justify-center gap-2.5 px-4 py-3 rounded-xl bg-blue-700 dark:bg-blue-600 text-white text-sm font-semibold hover:bg-blue-800 dark:hover:bg-blue-500 disabled:opacity-50 transition-colors whitespace-nowrap"
              >
                <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                  <path
                    fill="currentColor"
                    d="M21.35 11.1H12v2.98h5.37c-.23 1.48-1.73 4.35-5.37 4.35-3.23 0-5.87-2.68-5.87-5.98s2.64-5.98 5.87-5.98c1.84 0 3.07.79 3.77 1.47l2.57-2.48C16.69 3.92 14.56 3 12 3 7.03 3 3 7.03 3 12s4.03 9 9 9c5.19 0 8.64-3.65 8.64-8.79 0-.59-.07-1.05-.15-1.11z"
                  />
                </svg>
                {isBusy && busyRole === 'teacher'
                  ? 'Memverifikasi Akun Guru...'
                  : 'Masuk dengan Google (Guru)'}
              </button>
            </section>

            {/* Admin Login Card */}
            <section className="bg-white dark:bg-[#111A2E] rounded-2xl border border-slate-200/90 dark:border-slate-800 p-6 shadow-xs flex flex-col justify-between gap-6">
              <div className="space-y-4">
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

                <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
                  Akses khusus pengelola sekolah untuk memantau nilai &amp; grafik seluruh kelas, mengatur akun guru, mengelola identitas sekolah, serta cadangan Google Sheets &amp; Drive.
                </p>

                <div className="rounded-xl bg-[#F8FAFC] dark:bg-[#17223B] border border-slate-200/80 dark:border-slate-800 px-3.5 py-2.5 text-xs">
                  <span className="text-slate-500 dark:text-slate-400 block">
                    Email Admin Terdaftar:
                  </span>
                  <span className="font-mono font-semibold text-slate-800 dark:text-slate-200 break-all">
                    {ADMIN_EMAIL}
                  </span>
                </div>
              </div>

              <button
                type="button"
                disabled={isBusy}
                onClick={onSignInAdmin}
                className="w-full inline-flex items-center justify-center gap-2.5 px-4 py-3 rounded-xl bg-[#0F172A] dark:bg-slate-800 border border-slate-900 dark:border-slate-700 text-white text-sm font-semibold hover:bg-slate-800 dark:hover:bg-slate-700 disabled:opacity-50 transition-colors whitespace-nowrap"
              >
                <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                  <path
                    fill="currentColor"
                    d="M21.35 11.1H12v2.98h5.37c-.23 1.48-1.73 4.35-5.37 4.35-3.23 0-5.87-2.68-5.87-5.98s2.64-5.98 5.87-5.98c1.84 0 3.07.79 3.77 1.47l2.57-2.48C16.69 3.92 14.56 3 12 3 7.03 3 3 7.03 3 12s4.03 9 9 9c5.19 0 8.64-3.65 8.64-8.79 0-.59-.07-1.05-.15-1.11z"
                  />
                </svg>
                {isBusy && busyRole === 'admin'
                  ? 'Membuka Portal Admin...'
                  : 'Masuk Admin (Google & Drive)'}
              </button>
            </section>
          </div>
        </div>
      </main>
    </div>
  );
}
