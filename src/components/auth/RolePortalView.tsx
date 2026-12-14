import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDownToLine,
  ArrowRight,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  GraduationCap,
  HardDrive,
  Moon,
  Plus,
  RefreshCw,
  Search,
  ShieldCheck,
  Sun,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import type { ThemeMode } from '../../hooks/useTheme';
import type { DriveFileInfo } from '../../services/googleWorkspace';
import type { ClassBundle, Phase, SchoolIdentity } from '../../types/nilai';
import { ConfirmDialog } from '../common/ConfirmDialog';

interface RolePortalViewProps {
  classes: ClassBundle[];
  globalSchoolIdentity: SchoolIdentity;
  theme: ThemeMode;
  driveSheets: DriveFileInfo[];
  isLoadingSheets: boolean;
  onToggleTheme: () => void;
  onEnterAsTeacherClass: (classId: string) => void;
  onCreateClassAsTeacher: (params: {
    name: string;
    phase: Phase;
    teacherName?: string;
    schoolName?: string;
  }) => void;
  onEnterAsAdmin: () => void;
  onDownloadAllJson: () => void;
  onImportJsonFile: (file: File) => Promise<void>;
  onLoadDriveSheets: () => Promise<void>;
  onRestoreFromDriveSheet: (sheet: DriveFileInfo) => Promise<void>;
  onResetFullDatabase?: () => Promise<void> | void;
}

export function RolePortalView({
  classes,
  globalSchoolIdentity,
  theme,
  driveSheets,
  isLoadingSheets,
  onToggleTheme,
  onEnterAsTeacherClass,
  onCreateClassAsTeacher,
  onEnterAsAdmin,
  onDownloadAllJson,
  onImportJsonFile,
  onLoadDriveSheets,
  onRestoreFromDriveSheet,
  onResetFullDatabase,
}: RolePortalViewProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [showCreateForm, setShowCreateForm] = useState(false);
  const [newClassName, setNewClassName] = useState('');
  const [newClassPhase, setNewClassPhase] = useState<Phase>('Fase C');
  const [newTeacherName, setNewTeacherName] = useState('');
  const [newSchoolName, setNewSchoolName] = useState(
    globalSchoolIdentity.schoolName || ''
  );
  const [showResetDbConfirm, setShowResetDbConfirm] = useState(false);
  const [isResettingDb, setIsResettingDb] = useState(false);
  const jsonInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setNewSchoolName(globalSchoolIdentity.schoolName || '');
  }, [globalSchoolIdentity.schoolName]);

  const filteredClasses = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return classes;
    return classes.filter((cls) => {
      const name = cls.meta.name.toLowerCase();
      const phase = cls.meta.phase.toLowerCase();
      const teacher = (cls.meta.classIdentity.teacherName || '').toLowerCase();
      return name.includes(q) || phase.includes(q) || teacher.includes(q);
    });
  }, [classes, searchQuery]);

  const handleSubmitCreateClass = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedName = newClassName.trim();
    if (!trimmedName) return;
    onCreateClassAsTeacher({
      name: trimmedName,
      phase: newClassPhase,
      teacherName: newTeacherName.trim() || undefined,
      schoolName: newSchoolName.trim() || undefined,
    });
    setNewClassName('');
    setNewTeacherName('');
    setShowCreateForm(false);
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    await onImportJsonFile(file);
  };

  const schoolTitle =
    globalSchoolIdentity.schoolName?.trim() || 'Ruang Kerja Penilaian Sekolah';

  return (
    <div className="min-h-screen bg-[#F8FAFC] dark:bg-[#0B1120] text-slate-900 dark:text-slate-100 flex flex-col">
      {/* Top Header */}
      <header className="w-full border-b border-slate-200/85 dark:border-slate-800 bg-white dark:bg-[#0F172A]">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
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

          <div className="flex items-center gap-2.5 shrink-0">
            <div className="hidden sm:flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-[#F8FAFC] dark:bg-[#17223B] text-xs font-medium text-slate-600 dark:text-slate-300 whitespace-nowrap">
              <HardDrive className="w-3.5 h-3.5 text-blue-700 dark:text-blue-400 shrink-0" />
              <span>Tersimpan di Perangkat</span>
              <span className="text-slate-300 dark:text-slate-600">·</span>
              <span className="font-mono font-bold tabular-nums text-slate-900 dark:text-white">
                {classes.length} Kelas
              </span>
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
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 w-full max-w-6xl mx-auto px-4 sm:px-6 py-8 sm:py-10 space-y-6">
        <div className="max-w-3xl space-y-1.5">
          <p className="text-xs font-bold uppercase tracking-wider text-blue-700 dark:text-blue-400">
            Portal Akses Langsung · {schoolTitle}
          </p>
          <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-slate-900 dark:text-white">
            Pilih Peran &amp; Kelas Kerja Anda
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
            Masuk langsung tanpa akun atau kata sandi. Pilih kelas terdaftar untuk masuk sebagai Guru Kelas, buat kelas baru, atau buka Portal Admin untuk mengelola seluruh sekolah.
          </p>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Primary Section: Registered Classes (Guru Kelas) + Buat Kelas Baru */}
          <section className="lg:col-span-8 bg-white dark:bg-[#111A2E] rounded-2xl border border-slate-200/90 dark:border-slate-800 p-5 sm:p-6 shadow-xs space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-slate-100 dark:border-slate-800">
              <div className="flex items-start gap-3">
                <div className="w-10 h-10 rounded-xl bg-blue-50 dark:bg-blue-950/60 border border-blue-200/70 dark:border-blue-800/60 text-blue-700 dark:text-blue-400 flex items-center justify-center shrink-0">
                  <GraduationCap className="w-5 h-5" />
                </div>
                <div>
                  <span className="text-[11px] font-bold uppercase tracking-wider text-blue-700 dark:text-blue-400">
                    Peran Guru Kelas (Khusus Kelas Terpilih)
                  </span>
                  <h2 className="text-lg font-bold text-slate-900 dark:text-white mt-0.5">
                    Pilih Kelas yang Sudah Terdaftar ({classes.length})
                  </h2>
                </div>
              </div>

              {classes.length >= 4 && (
                <div className="relative w-full sm:w-56">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Cari kelas atau wali..."
                    aria-label="Cari kelas terdaftar"
                    className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-[#F8FAFC] dark:bg-slate-900 text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>
              )}
            </div>

            {/* Registered Classes List / Grid */}
            {classes.length === 0 ? (
              <div className="rounded-xl border border-dashed border-slate-300 dark:border-slate-700 bg-[#F8FAFC] dark:bg-[#17223B] px-5 py-8 text-center space-y-2">
                <GraduationCap className="w-8 h-8 text-slate-400 dark:text-slate-500 mx-auto" />
                <p className="text-sm font-bold text-slate-800 dark:text-slate-100">
                  Belum Ada Kelas Terdaftar di Perangkat Ini
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto leading-relaxed">
                  Tekan tombol <strong>Buat Kelas Baru</strong> di bawah ini untuk membuat kelas pertama Anda, atau pulihkan data kelas dari file JSON / Google Sheets.
                </p>
              </div>
            ) : filteredClasses.length === 0 ? (
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-[#F8FAFC] dark:bg-[#17223B] px-5 py-6 text-center text-xs text-slate-500 dark:text-slate-400">
                Tidak ada kelas yang cocok dengan kata kunci &quot;{searchQuery}&quot;.
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {filteredClasses.map((cls) => {
                  const teacherLabel =
                    cls.meta.classIdentity.teacherName?.trim() || 'Wali kelas belum diisi';
                  return (
                    <button
                      key={cls.meta.id}
                      type="button"
                      onClick={() => onEnterAsTeacherClass(cls.meta.id)}
                      className="group text-left rounded-xl border border-slate-200 dark:border-slate-800 bg-[#F8FAFC] dark:bg-[#17223B] hover:bg-blue-50/70 dark:hover:bg-blue-950/35 hover:border-blue-300 dark:hover:border-blue-700 p-4 transition-colors flex flex-col justify-between gap-3"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="text-base font-bold text-slate-900 dark:text-white group-hover:text-blue-800 dark:group-hover:text-blue-300 truncate">
                            {cls.meta.name}
                          </div>
                          <div className="text-xs text-slate-500 dark:text-slate-400 truncate mt-0.5">
                            {cls.meta.phase} · {teacherLabel}
                          </div>
                        </div>
                        <span className="inline-flex items-center gap-1 text-xs font-semibold text-blue-700 dark:text-blue-400 shrink-0 pt-0.5">
                          Masuk
                          <ArrowRight className="w-3.5 h-3.5 transition-transform group-hover:translate-x-0.5" />
                        </span>
                      </div>

                      <div className="flex items-center justify-between gap-2 pt-2.5 border-t border-slate-200/70 dark:border-slate-700/70 text-xs font-mono tabular-nums text-slate-600 dark:text-slate-300">
                        <span>{cls.students.length} Siswa</span>
                        <span className="text-slate-300 dark:text-slate-600">·</span>
                        <span>{cls.subjects.length} Mapel</span>
                        <span className="ml-auto text-[11px] font-sans font-medium text-slate-400 dark:text-slate-500">
                          Sem {cls.meta.schoolIdentity.semester}
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}

            {/* Action Directly Below Registered Classes: Buat Kelas Baru */}
            <div className="pt-2 border-t border-slate-100 dark:border-slate-800 space-y-4">
              {!showCreateForm ? (
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <button
                    type="button"
                    onClick={() => setShowCreateForm(true)}
                    className="inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl bg-blue-700 dark:bg-blue-600 text-white text-sm font-semibold hover:bg-blue-800 dark:hover:bg-blue-500 transition-colors whitespace-nowrap shrink-0"
                  >
                    <Plus className="w-4 h-4 shrink-0" />
                    Buat Kelas Baru
                  </button>

                  <div className="flex flex-wrap items-center gap-2">
                    <input
                      ref={jsonInputRef}
                      type="file"
                      accept=".json"
                      onChange={handleFileChange}
                      className="hidden"
                    />
                    <button
                      type="button"
                      onClick={() => jsonInputRef.current?.click()}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
                    >
                      <Upload className="w-3.5 h-3.5" />
                      Pulihkan JSON
                    </button>
                    <button
                      type="button"
                      disabled={isLoadingSheets}
                      onClick={() => {
                        void onLoadDriveSheets();
                      }}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl border border-emerald-300 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/50 text-xs font-semibold text-emerald-800 dark:text-emerald-300 hover:bg-emerald-100 dark:hover:bg-emerald-900/50 disabled:opacity-50 whitespace-nowrap shrink-0"
                    >
                      {isLoadingSheets ? (
                        <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <FileSpreadsheet className="w-3.5 h-3.5" />
                      )}
                      Pulihkan Google Sheets
                    </button>
                  </div>
                </div>
              ) : (
                <form
                  onSubmit={handleSubmitCreateClass}
                  className="rounded-xl border border-blue-200 dark:border-blue-800/80 bg-[#F8FAFC] dark:bg-[#17223B] p-4 sm:p-5 space-y-4"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <Plus className="w-4 h-4 text-blue-700 dark:text-blue-400" />
                      <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                        Formulir Buat Kelas Baru
                      </h3>
                    </div>
                    <button
                      type="button"
                      onClick={() => setShowCreateForm(false)}
                      aria-label="Tutup formulir kelas baru"
                      className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-white dark:hover:bg-slate-800"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label
                        htmlFor="portal-create-class-name"
                        className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1"
                      >
                        Nama Kelas / Rombel
                      </label>
                      <input
                        id="portal-create-class-name"
                        type="text"
                        required
                        autoFocus
                        value={newClassName}
                        onChange={(e) => setNewClassName(e.target.value)}
                        placeholder="Contoh: Kelas V-A"
                        className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
                      />
                    </div>

                    <div>
                      <label
                        htmlFor="portal-create-class-phase"
                        className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1"
                      >
                        Fase Kurikulum Merdeka
                      </label>
                      <select
                        id="portal-create-class-phase"
                        value={newClassPhase}
                        onChange={(e) => setNewClassPhase(e.target.value as Phase)}
                        className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
                      >
                        <option value="Fase A">Fase A (Kelas I – II)</option>
                        <option value="Fase B">Fase B (Kelas III – IV)</option>
                        <option value="Fase C">Fase C (Kelas V – VI)</option>
                      </select>
                    </div>

                    <div>
                      <label
                        htmlFor="portal-create-teacher-name"
                        className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1"
                      >
                        Nama Wali Kelas (Opsional)
                      </label>
                      <input
                        id="portal-create-teacher-name"
                        type="text"
                        value={newTeacherName}
                        onChange={(e) => setNewTeacherName(e.target.value)}
                        placeholder="Contoh: Siti Aminah, S.Pd."
                        className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
                      />
                    </div>

                    <div>
                      <label
                        htmlFor="portal-create-school-name"
                        className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1"
                      >
                        Nama Sekolah (Opsional)
                      </label>
                      <input
                        id="portal-create-school-name"
                        type="text"
                        value={newSchoolName}
                        onChange={(e) => setNewSchoolName(e.target.value)}
                        placeholder="SD Negeri..."
                        className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
                      />
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => setShowCreateForm(false)}
                      className="px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
                    >
                      Batal
                    </button>
                    <button
                      type="submit"
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-blue-700 dark:bg-blue-600 text-white text-xs sm:text-sm font-semibold hover:bg-blue-800 dark:hover:bg-blue-500 whitespace-nowrap"
                    >
                      <CheckCircle2 className="w-4 h-4" />
                      Simpan &amp; Buka Kelas
                    </button>
                  </div>
                </form>
              )}

              {/* Drive Google Sheets quick restore list when loaded */}
              {driveSheets.length > 0 && (
                <div className="rounded-xl border border-emerald-200 dark:border-emerald-800/70 bg-emerald-50/50 dark:bg-emerald-950/30 p-3.5 space-y-2">
                  <div className="text-xs font-bold text-emerald-900 dark:text-emerald-200">
                    Pilih File Google Sheets untuk Dipulihkan ({driveSheets.length})
                  </div>
                  <div className="border border-slate-200 dark:border-slate-800 rounded-xl bg-white dark:bg-slate-900 divide-y divide-slate-100 dark:divide-slate-800 max-h-44 overflow-y-auto">
                    {driveSheets.map((s) => (
                      <div
                        key={s.id}
                        className="px-3 py-2 flex items-center justify-between gap-2 text-xs"
                      >
                        <span className="truncate font-medium text-slate-800 dark:text-slate-200">
                          {s.name}
                        </span>
                        <button
                          type="button"
                          disabled={isLoadingSheets}
                          onClick={() => void onRestoreFromDriveSheet(s)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-blue-700 text-white text-[11px] font-semibold hover:bg-blue-800 shrink-0 whitespace-nowrap"
                        >
                          <ArrowDownToLine className="w-3 h-3" />
                          Pulihkan
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </section>

          {/* Secondary Column: Admin Entry + Local JSON Backup */}
          <div className="lg:col-span-4 space-y-5">
            <section className="bg-white dark:bg-[#111A2E] rounded-2xl border border-slate-200/90 dark:border-slate-800 p-5 sm:p-6 shadow-xs space-y-4">
              <div className="flex items-start gap-3">
                <div className="w-10 h-10 rounded-xl bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200/80 dark:border-emerald-800/70 text-emerald-700 dark:text-emerald-400 flex items-center justify-center shrink-0">
                  <ShieldCheck className="w-5 h-5" />
                </div>
                <div>
                  <span className="text-[11px] font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-400">
                    Akses Penuh Sekolah
                  </span>
                  <h2 className="text-lg font-bold text-slate-900 dark:text-white mt-0.5">
                    Masuk sebagai Admin
                  </h2>
                </div>
              </div>

              <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
                Kelola seluruh kelas terdaftar, grafik nilai antarkelas, identitas sekolah global, daftar wali kelas, dan cadangan lengkap database sekolah.
              </p>

              <ul className="space-y-2 text-xs text-slate-600 dark:text-slate-300 border-t border-slate-100 dark:border-slate-800 pt-3">
                <li className="flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                  <span>Akses lintas seluruh kelas ({classes.length} rombel)</span>
                </li>
                <li className="flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                  <span>Ekspor &amp; impor JSON serta Google Sheets semua kelas</span>
                </li>
              </ul>

              <button
                type="button"
                onClick={onEnterAsAdmin}
                className="w-full inline-flex items-center justify-center gap-2 px-4 py-3 rounded-xl bg-[#0F172A] dark:bg-emerald-700 text-white text-sm font-semibold hover:bg-slate-800 dark:hover:bg-emerald-600 transition-colors whitespace-nowrap"
              >
                <ShieldCheck className="w-4 h-4 shrink-0" />
                Masuk sebagai Admin
              </button>
            </section>

            {/* Quick Local Backup Card */}
            <section className="bg-white dark:bg-[#111A2E] rounded-2xl border border-slate-200/90 dark:border-slate-800 p-5 shadow-xs space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                  Cadangan Lokal &amp; Portabel
                </h3>
                <span className="font-mono text-xs font-bold tabular-nums text-blue-700 dark:text-blue-400">
                  {classes.length} kelas
                </span>
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                Data otomatis tersimpan di penyimpanan perangkat ini. Unduh cadangan <strong>.JSON</strong> secara berkala atau hubungkan Google Sheets di dalam ruang kerja.
              </p>
              {classes.length > 0 && (
                <button
                  type="button"
                  onClick={onDownloadAllJson}
                  className="w-full inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
                >
                  <Download className="w-3.5 h-3.5" />
                  Unduh Backup JSON ({classes.length} Kelas)
                </button>
              )}
              {onResetFullDatabase &&
                (classes.length > 0 || Boolean(globalSchoolIdentity.schoolName?.trim())) && (
                  <button
                    type="button"
                    onClick={() => setShowResetDbConfirm(true)}
                    className="w-full inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 rounded-xl border border-red-200 dark:border-red-900/70 bg-red-50/70 dark:bg-red-950/30 text-xs font-semibold text-red-700 dark:text-red-300 hover:bg-red-100 dark:hover:bg-red-900/40 whitespace-nowrap"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    Kosongkan Database (Reset Mentah)
                  </button>
                )}
              <div className="pt-2 border-t border-slate-100 dark:border-slate-800 text-[11px] text-slate-400 dark:text-slate-500 leading-relaxed">
                Pengaturan login akun &amp; database cloud Firebase tersimpan dalam mode arsip dan siap diaktifkan kembali kapan saja.
              </div>
            </section>
          </div>
        </div>
      </main>

      <ConfirmDialog
        open={showResetDbConfirm}
        busy={isResettingDb}
        title="Kosongkan Seluruh Database Menjadi Aplikasi Mentah?"
        description={`Tindakan ini akan menghapus permanen seluruh ${classes.length} kelas, siswa, mata pelajaran, nilai, identitas sekolah global, dan template kustom yang tersimpan di perangkat ini. File cadangan JSON atau Google Sheets Anda tetap aman.`}
        confirmLabel="Ya, Kosongkan Semua Database"
        onConfirm={async () => {
          if (!onResetFullDatabase) return;
          setIsResettingDb(true);
          try {
            await onResetFullDatabase();
          } finally {
            setIsResettingDb(false);
            setShowResetDbConfirm(false);
          }
        }}
        onCancel={() => setShowResetDbConfirm(false)}
      />
    </div>
  );
}
