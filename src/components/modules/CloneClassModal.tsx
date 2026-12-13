import React, { useEffect, useMemo, useState } from 'react';
import { ArrowRightCircle, CopyPlus, X } from 'lucide-react';
import type { ClassBundle, Phase, Semester } from '../../types/nilai';
import {
  cloneClassForNextTerm,
  inferPhaseFromClassName,
  suggestCloneDefaults,
  type CloneClassOptions,
  type CloneMode,
} from '../../utils/classCloning';

interface CloneClassModalProps {
  open: boolean;
  sourceClass: ClassBundle;
  onConfirmClone: (cloned: ClassBundle) => void;
  onClose: () => void;
}

export function CloneClassModal({
  open,
  sourceClass,
  onConfirmClone,
  onClose,
}: CloneClassModalProps) {
  const [mode, setMode] = useState<CloneMode>('next_semester');
  const [options, setOptions] = useState<CloneClassOptions>(() =>
    suggestCloneDefaults(sourceClass, 'next_semester')
  );

  useEffect(() => {
    if (!open) return;
    const defaultMode: CloneMode =
      sourceClass.meta.schoolIdentity.semester === '1'
        ? 'next_semester'
        : 'next_grade';
    setMode(defaultMode);
    setOptions(suggestCloneDefaults(sourceClass, defaultMode));
  }, [open, sourceClass]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  const handleModeSwitch = (nextMode: CloneMode) => {
    setMode(nextMode);
    setOptions(suggestCloneDefaults(sourceClass, nextMode));
  };

  const summaryBadge = useMemo(() => {
    return mode === 'next_semester'
      ? `Semester ${sourceClass.meta.schoolIdentity.semester} → Semester ${options.targetSemester}`
      : `${sourceClass.meta.name} → ${options.targetClassName || 'Kelas Baru'}`;
  }, [mode, sourceClass, options.targetSemester, options.targetClassName]);

  if (!open) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!options.targetClassName.trim()) return;
    const cloned = cloneClassForNextTerm(sourceClass, options);
    onConfirmClone(cloned);
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-[2px] no-print"
      role="dialog"
      aria-modal="true"
      aria-labelledby="clone-class-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          onClose();
        }
      }}
    >
      <div className="w-full max-w-xl bg-white dark:bg-[#111A2E] text-slate-900 dark:text-slate-100 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden flex flex-col max-h-[90vh]">
        <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3">
          <div className="min-w-0">
            <h2
              id="clone-class-title"
              className="text-base sm:text-lg font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2"
            >
              <CopyPlus className="w-5 h-5 text-blue-700 dark:text-blue-400 shrink-0" />
              <span className="truncate">Salin Rombel / Kenaikan Kelas</span>
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 truncate">
              Sumber: {sourceClass.meta.name} ({sourceClass.students.length} siswa,{' '}
              {sourceClass.subjects.length} mapel) · {summaryBadge}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup dialog salin kelas"
            className="p-2 rounded-xl text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-5 overflow-y-auto">
          {/* Mode Selector */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={() => handleModeSwitch('next_semester')}
              className={`p-3 rounded-xl border text-left transition-colors ${
                mode === 'next_semester'
                  ? 'border-blue-700 dark:border-blue-500 bg-blue-50/70 dark:bg-blue-950/50'
                  : 'border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/60'
              }`}
            >
              <div className="text-xs sm:text-sm font-bold text-slate-900 dark:text-slate-100">
                Lanjut Semester Berikutnya
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                Pertahankan kelas & fase, pindah semester (mis. Sem 1 → Sem 2).
              </div>
            </button>
            <button
              type="button"
              onClick={() => handleModeSwitch('next_grade')}
              className={`p-3 rounded-xl border text-left transition-colors ${
                mode === 'next_grade'
                  ? 'border-blue-700 dark:border-blue-500 bg-blue-50/70 dark:bg-blue-950/50'
                  : 'border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/60'
              }`}
            >
              <div className="text-xs sm:text-sm font-bold text-slate-900 dark:text-slate-100">
                Naik Kelas Otomatis
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                Naikkan tingkat kelas, sesuaikan Fase (A/B/C) & Tahun Ajaran baru.
              </div>
            </button>
          </div>

          {/* Target Class Metadata */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label
                htmlFor="clone-target-name"
                className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1"
              >
                Nama Rombel / Kelas Baru
              </label>
              <input
                id="clone-target-name"
                type="text"
                required
                value={options.targetClassName}
                onChange={(e) => {
                  const val = e.target.value;
                  setOptions((prev) => ({
                    ...prev,
                    targetClassName: val,
                    targetPhase: inferPhaseFromClassName(val, prev.targetPhase),
                  }));
                }}
                className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 px-3 py-2 text-sm font-medium focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>

            <div>
              <label
                htmlFor="clone-target-phase"
                className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1"
              >
                Fase Kurikulum Merdeka
              </label>
              <select
                id="clone-target-phase"
                value={options.targetPhase}
                onChange={(e) =>
                  setOptions((prev) => ({
                    ...prev,
                    targetPhase: e.target.value as Phase,
                  }))
                }
                className="w-full rounded-xl border border-slate-300 dark:border-slate-700 px-3 py-2 text-sm bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
              >
                <option value="Fase A">Fase A (Kelas 1–2)</option>
                <option value="Fase B">Fase B (Kelas 3–4)</option>
                <option value="Fase C">Fase C (Kelas 5–6)</option>
              </select>
            </div>

            <div>
              <label
                htmlFor="clone-target-semester"
                className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1"
              >
                Semester
              </label>
              <select
                id="clone-target-semester"
                value={options.targetSemester}
                onChange={(e) =>
                  setOptions((prev) => ({
                    ...prev,
                    targetSemester: e.target.value as Semester,
                  }))
                }
                className="w-full rounded-xl border border-slate-300 dark:border-slate-700 px-3 py-2 text-sm bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
              >
                <option value="1">Semester 1 (Ganjil)</option>
                <option value="2">Semester 2 (Genap)</option>
              </select>
            </div>

            <div>
              <label
                htmlFor="clone-target-year"
                className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1"
              >
                Tahun Ajaran
              </label>
              <input
                id="clone-target-year"
                type="text"
                required
                value={options.targetAcademicYear}
                onChange={(e) =>
                  setOptions((prev) => ({
                    ...prev,
                    targetAcademicYear: e.target.value,
                  }))
                }
                placeholder="2026/2027"
                className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 dark:placeholder:text-slate-500 px-3 py-2 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>
          </div>

          {/* Data Copy & Reset Options */}
          <div className="bg-[#F8FAFC] dark:bg-[#17223B] border border-slate-200/80 dark:border-slate-800 rounded-xl p-4 space-y-2.5 text-xs">
            <div className="font-bold text-slate-700 dark:text-slate-200 mb-1">
              Opsi Data yang Disalin &amp; Direset
            </div>

            <label className="flex items-start gap-2.5 cursor-pointer">
              <input
                type="checkbox"
                checked={options.copyStudents}
                onChange={(e) =>
                  setOptions((prev) => ({ ...prev, copyStudents: e.target.checked }))
                }
                className="mt-0.5 w-4 h-4 rounded border-slate-300 dark:border-slate-600 text-blue-700"
              />
              <span>
                <strong className="text-slate-900 dark:text-slate-100">
                  Salin Daftar Siswa ({sourceClass.students.length} siswa)
                </strong>
                <span className="block text-slate-500 dark:text-slate-400">
                  NIS, NISN, nama lengkap, dan jenis kelamin tetap dipertahankan.
                </span>
              </span>
            </label>

            <label className="flex items-start gap-2.5 cursor-pointer">
              <input
                type="checkbox"
                checked={options.copySubjects}
                onChange={(e) =>
                  setOptions((prev) => ({ ...prev, copySubjects: e.target.checked }))
                }
                className="mt-0.5 w-4 h-4 rounded border-slate-300 dark:border-slate-600 text-blue-700"
              />
              <span>
                <strong className="text-slate-900 dark:text-slate-100">
                  Salin Mata Pelajaran, KKTP &amp; TP ({sourceClass.subjects.length} mapel)
                </strong>
                <span className="block text-slate-500 dark:text-slate-400">
                  Struktur NH1–NH8 beserta Tujuan Pembelajaran siap dipakai ulang.
                </span>
              </span>
            </label>

            <label className="flex items-start gap-2.5 cursor-pointer">
              <input
                type="checkbox"
                checked={options.resetScores}
                onChange={(e) =>
                  setOptions((prev) => ({ ...prev, resetScores: e.target.checked }))
                }
                className="mt-0.5 w-4 h-4 rounded border-slate-300 dark:border-slate-600 text-blue-700"
              />
              <span>
                <strong className="text-slate-900 dark:text-slate-100">
                  Mulai Lembar Nilai Kosong (Reset NH, ASTS, ASAS &amp; Katrol)
                </strong>
                <span className="block text-slate-500 dark:text-slate-400">
                  Direkomendasikan agar kelas baru siap diisi nilai semester berjalan.
                </span>
              </span>
            </label>

            <label className="flex items-start gap-2.5 cursor-pointer">
              <input
                type="checkbox"
                checked={options.resetAttendanceAndNotes}
                onChange={(e) =>
                  setOptions((prev) => ({
                    ...prev,
                    resetAttendanceAndNotes: e.target.checked,
                  }))
                }
                className="mt-0.5 w-4 h-4 rounded border-slate-300 dark:border-slate-600 text-blue-700"
              />
              <span>
                <strong className="text-slate-900 dark:text-slate-100">
                  Kosongkan Absensi, P5, Ekskul, Prestasi &amp; Catatan Wali Kelas
                </strong>
                <span className="block text-slate-500 dark:text-slate-400">
                  Data kelas lama tetap aman dan tidak berubah.
                </span>
              </span>
            </label>
          </div>

          <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs sm:text-sm font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 whitespace-nowrap shrink-0"
            >
              Batal
            </button>
            <button
              type="submit"
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-blue-700 dark:bg-blue-600 text-white text-xs sm:text-sm font-semibold hover:bg-blue-800 dark:hover:bg-blue-500 whitespace-nowrap shrink-0"
            >
              <ArrowRightCircle className="w-4 h-4" />
              Buat Rombel Baru
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
