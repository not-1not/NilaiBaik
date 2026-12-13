import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  FileSpreadsheet,
  FileUp,
  X,
} from 'lucide-react';
import * as XLSX from 'xlsx';
import type { Student, Subject } from '../../types/nilai';
import {
  detectScoreImportPreview,
  detectStudentImportPreview,
  parseWorkbookGrid,
  type ParsedScoreImportRow,
  type ParsedStudentImportRow,
} from '../../utils/excelImport';

interface ExcelImportModalProps {
  open: boolean;
  mode: 'students' | 'scores';
  students: Student[];
  subject?: Subject;
  onApplyStudents?: (
    rows: ParsedStudentImportRow[],
    strategy: 'merge' | 'append'
  ) => void;
  onApplyScores?: (rows: ParsedScoreImportRow[]) => void;
  onClose: () => void;
  onNotify: (type: 'success' | 'error' | 'info', message: string) => void;
}

export function ExcelImportModal({
  open,
  mode,
  students,
  subject,
  onApplyStudents,
  onApplyScores,
  onClose,
  onNotify,
}: ExcelImportModalProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [fileName, setFileName] = useState('');
  const [fileBuffer, setFileBuffer] = useState<ArrayBuffer | null>(null);
  const [sheetNames, setSheetNames] = useState<string[]>([]);
  const [selectedSheetIndex, setSelectedSheetIndex] = useState(0);
  const [grid, setGrid] = useState<unknown[][]>([]);
  const [studentStrategy, setStudentStrategy] = useState<'merge' | 'append'>('merge');

  useEffect(() => {
    if (!open) {
      setFileName('');
      setFileBuffer(null);
      setSheetNames([]);
      setSelectedSheetIndex(0);
      setGrid([]);
    }
  }, [open]);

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

  const handleFileChange = async (file: File | undefined) => {
    if (!file) return;
    try {
      const buf = await file.arrayBuffer();
      const parsed = parseWorkbookGrid(buf, 0);
      setFileName(file.name);
      setFileBuffer(buf);
      setSheetNames(parsed.sheetNames);
      setSelectedSheetIndex(0);
      setGrid(parsed.rows);
    } catch (err) {
      onNotify(
        'error',
        err instanceof Error
          ? err.message
          : 'Gagal membaca file Excel/CSV. Pastikan file valid.'
      );
    }
  };

  const handleSheetChange = (index: number) => {
    if (!fileBuffer) return;
    const parsed = parseWorkbookGrid(fileBuffer, index);
    setSelectedSheetIndex(index);
    setGrid(parsed.rows);
  };

  const handleDownloadSampleTemplate = () => {
    const wb = XLSX.utils.book_new();
    if (mode === 'students') {
      const ws = XLSX.utils.aoa_to_sheet([
        ['NIS', 'NISN', 'Nama Siswa', 'JK'],
        ['240501', '0154829101', 'Contoh Nama Siswa', 'L'],
        ['240502', '0154829102', 'Contoh Nama Siswi', 'P'],
      ]);
      XLSX.utils.book_append_sheet(wb, ws, 'Identitas Siswa');
      XLSX.writeFile(wb, 'Template_Impor_Siswa_NILAIBAIK.xlsx');
    } else if (subject) {
      const activeNhs = subject.nhColumns.filter((c) => c.enabled).map((c) => c.key);
      const headers = ['NIS', 'NISN', 'Nama Siswa', ...activeNhs, 'ASTS', 'ASAS'];
      const sampleRows = students.slice(0, 5).map((s) => [
        s.nis,
        s.nisn,
        s.name,
        ...activeNhs.map(() => ''),
        '',
        '',
      ]);
      const ws = XLSX.utils.aoa_to_sheet([headers, ...sampleRows]);
      XLSX.utils.book_append_sheet(wb, ws, subject.name.slice(0, 28) || 'Nilai');
      XLSX.writeFile(wb, `Template_Impor_Nilai_${subject.name.replace(/\s+/g, '_')}.xlsx`);
    }
    onNotify('success', 'File contoh format Excel (.xlsx) berhasil diunduh.');
  };

  const studentPreview = useMemo(() => {
    if (mode !== 'students' || grid.length === 0) return null;
    return detectStudentImportPreview(
      grid,
      students,
      sheetNames[selectedSheetIndex] || 'Sheet1'
    );
  }, [mode, grid, students, sheetNames, selectedSheetIndex]);

  const scorePreview = useMemo(() => {
    if (mode !== 'scores' || !subject || grid.length === 0) return null;
    return detectScoreImportPreview(
      grid,
      students,
      subject,
      sheetNames[selectedSheetIndex] || 'Sheet1'
    );
  }, [mode, subject, grid, students, sheetNames, selectedSheetIndex]);

  if (!open) return null;

  const canApply =
    mode === 'students'
      ? Boolean(studentPreview && studentPreview.rows.length > 0)
      : Boolean(scorePreview && scorePreview.matchedCount > 0);

  const handleApply = () => {
    if (mode === 'students' && studentPreview && onApplyStudents) {
      onApplyStudents(studentPreview.rows, studentStrategy);
      onClose();
    } else if (mode === 'scores' && scorePreview && onApplyScores) {
      onApplyScores(scorePreview.rows.filter((r) => r.matchedStudentId !== null));
      onClose();
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-[2px] no-print"
      role="dialog"
      aria-modal="true"
      aria-labelledby="excel-import-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          onClose();
        }
      }}
    >
      <div className="w-full max-w-3xl bg-white dark:bg-[#111A2E] text-slate-900 dark:text-slate-100 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-2xl max-h-[90vh] flex flex-col overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3">
          <div className="min-w-0">
            <h2
              id="excel-import-title"
              className="text-base sm:text-lg font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2"
            >
              <FileSpreadsheet className="w-5 h-5 text-emerald-700 dark:text-emerald-400 shrink-0" />
              <span className="truncate">
                {mode === 'students'
                  ? 'Impor File Excel / CSV Daftar Siswa (Format Dapodik)'
                  : `Impor Nilai dari Excel / CSV · ${subject?.name || 'Mapel'}`}
              </span>
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              {mode === 'students'
                ? 'Mendukung file .xlsx, .xls, dan .csv dengan kolom NIS/NIPD, NISN, Nama Siswa, dan JK (L/P).'
                : 'Otomatis mencocokkan siswa lewat NISN, NIS, atau Nama dan membaca kolom NH1–NH8, ASTS, serta ASAS.'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup dialog impor Excel"
            className="p-2 rounded-xl text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-6 space-y-4 overflow-y-auto flex-1">
          {/* Upload Zone */}
          <div className="border-2 border-dashed border-slate-300 dark:border-slate-700 rounded-2xl p-5 bg-[#F8FAFC] dark:bg-[#17223B] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-start gap-3 min-w-0">
              <div className="w-10 h-10 rounded-xl bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-400 flex items-center justify-center shrink-0">
                <FileUp className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <div className="text-sm font-bold text-slate-900 dark:text-slate-100 truncate">
                  {fileName || 'Pilih file Excel (.xlsx / .xls) atau CSV'}
                </div>
                <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  {sheetNames.length > 0
                    ? `${sheetNames.length} sheet terbaca`
                    : 'Header kolom terdeteksi otomatis dari 15 baris pertama'}
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={handleDownloadSampleTemplate}
                className="px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 whitespace-nowrap shrink-0"
              >
                Unduh Contoh Format
              </button>
              <input
                ref={fileInputRef}
                type="file"
                accept=".xlsx,.xls,.csv"
                className="hidden"
                onChange={(e) => {
                  void handleFileChange(e.target.files?.[0]);
                  e.target.value = '';
                }}
              />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-blue-700 dark:bg-blue-600 text-white text-xs font-semibold hover:bg-blue-800 dark:hover:bg-blue-500 whitespace-nowrap shrink-0"
              >
                <FileUp className="w-3.5 h-3.5" />
                {fileName ? 'Ganti File' : 'Pilih File Excel'}
              </button>
            </div>
          </div>

          {/* Multi-sheet picker + Strategy */}
          {sheetNames.length > 0 && (
            <div className="flex flex-wrap items-center justify-between gap-3 bg-white dark:bg-[#17223B] border border-slate-200 dark:border-slate-800 rounded-xl px-4 py-3 text-xs">
              <div className="flex items-center gap-2">
                <label htmlFor="excel-sheet-select" className="font-semibold text-slate-700 dark:text-slate-200">
                  Sheet Sumber:
                </label>
                <select
                  id="excel-sheet-select"
                  value={selectedSheetIndex}
                  onChange={(e) => handleSheetChange(Number(e.target.value))}
                  className="rounded-xl border border-slate-300 dark:border-slate-700 px-2.5 py-1.5 text-xs font-semibold text-slate-800 dark:text-slate-100 bg-white dark:bg-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
                >
                  {sheetNames.map((name, idx) => (
                    <option key={`${name}-${idx}`} value={idx}>
                      {name}
                    </option>
                  ))}
                </select>
              </div>

              {mode === 'students' && (
                <div className="flex items-center gap-2">
                  <span className="font-semibold text-slate-700 dark:text-slate-200">Mode Gabung:</span>
                  <select
                    aria-label="Strategi impor siswa"
                    value={studentStrategy}
                    onChange={(e) =>
                      setStudentStrategy(e.target.value as 'merge' | 'append')
                    }
                    className="rounded-xl border border-slate-300 dark:border-slate-700 px-2.5 py-1.5 text-xs font-semibold text-slate-800 dark:text-slate-100 bg-white dark:bg-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
                  >
                    <option value="merge">Perbarui yang Cocok + Tambah Baru</option>
                    <option value="append">Tambahkan Semua Sebagai Baru</option>
                  </select>
                </div>
              )}
            </div>
          )}

          {/* Warnings */}
          {((mode === 'students' && studentPreview?.warnings.length) ||
            (mode === 'scores' && scorePreview?.warnings.length)) ? (
            <div className="rounded-xl border border-amber-200 dark:border-amber-800/60 bg-amber-50 dark:bg-amber-950/40 px-4 py-3 text-xs text-amber-900 dark:text-amber-200 flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 text-amber-700 dark:text-amber-400 shrink-0 mt-0.5" />
              <div>
                {(mode === 'students'
                  ? studentPreview?.warnings
                  : scorePreview?.warnings
                )?.map((w, i) => (
                  <p key={i}>{w}</p>
                ))}
              </div>
            </div>
          ) : null}

          {/* Student Import Preview Table */}
          {mode === 'students' && studentPreview && studentPreview.rows.length > 0 && (
            <div className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600 dark:text-slate-300">
                <span>
                  Terdeteksi <strong>{studentPreview.rows.length}</strong> siswa pada sheet{' '}
                  <strong>{studentPreview.sheetName}</strong>
                </span>
                <span className="tabular-nums">
                  {studentPreview.rows.filter((r) => r.action === 'create').length} Baru ·{' '}
                  {studentPreview.rows.filter((r) => r.action === 'update').length} Perbarui
                </span>
              </div>
              <div className="border border-slate-200 dark:border-slate-800 rounded-xl overflow-x-auto max-h-72 overflow-y-auto">
                <table className="w-full text-xs text-left">
                  <thead className="bg-[#F8FAFC] dark:bg-[#17223B] border-b border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 font-semibold sticky top-0">
                    <tr>
                      <th className="px-3 py-2 w-12 text-center">Baris</th>
                      <th className="px-3 py-2">NIS</th>
                      <th className="px-3 py-2">NISN</th>
                      <th className="px-3 py-2">Nama Siswa</th>
                      <th className="px-3 py-2 text-center">L/P</th>
                      <th className="px-3 py-2 text-right">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                    {studentPreview.rows.map((r) => (
                      <tr key={r.rowNumber}>
                        <td className="px-3 py-2 text-center text-slate-400 dark:text-slate-500 tabular-nums">
                          {r.rowNumber}
                        </td>
                        <td className="px-3 py-2 font-mono">{r.nis || '–'}</td>
                        <td className="px-3 py-2 font-mono">{r.nisn || '–'}</td>
                        <td className="px-3 py-2 font-semibold text-slate-900 dark:text-slate-100">{r.name}</td>
                        <td className="px-3 py-2 text-center">{r.gender}</td>
                        <td className="px-3 py-2 text-right font-semibold">
                          {studentStrategy === 'append' || r.action === 'create' ? (
                            <span className="text-blue-700 dark:text-blue-400">Siswa Baru</span>
                          ) : (
                            <span className="text-emerald-700 dark:text-emerald-400">Perbarui Data</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* Score Import Preview Table */}
          {mode === 'scores' && scorePreview && scorePreview.rows.length > 0 && (
            <div className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600 dark:text-slate-300">
                <span>
                  Kolom nilai terdeteksi:{' '}
                  <strong className="text-slate-900 dark:text-slate-100">
                    {scorePreview.detectedColumns.join(', ')}
                  </strong>
                </span>
                <span className="tabular-nums">
                  <strong className="text-emerald-700 dark:text-emerald-400">{scorePreview.matchedCount}</strong> cocok
                  · <strong className="text-amber-700 dark:text-amber-400">{scorePreview.unmatchedCount}</strong>{' '}
                  tidak cocok
                </span>
              </div>
              <div className="border border-slate-200 dark:border-slate-800 rounded-xl overflow-x-auto max-h-72 overflow-y-auto">
                <table className="w-full text-xs text-left">
                  <thead className="bg-[#F8FAFC] dark:bg-[#17223B] border-b border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 font-semibold sticky top-0">
                    <tr>
                      <th className="px-3 py-2">Nama di File</th>
                      <th className="px-3 py-2">Cocok dengan Siswa</th>
                      <th className="px-3 py-2 text-center">Kolom Terisi</th>
                      <th className="px-3 py-2 text-center">ASTS</th>
                      <th className="px-3 py-2 text-center">ASAS</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                    {scorePreview.rows.map((r) => (
                      <tr
                        key={r.rowNumber}
                        className={r.matchedStudentId ? '' : 'bg-amber-50/40 dark:bg-amber-950/25'}
                      >
                        <td className="px-3 py-2 font-medium text-slate-800 dark:text-slate-200">
                          {r.rawName || r.rawNisn || r.rawNis}
                        </td>
                        <td className="px-3 py-2">
                          {r.matchedStudentName ? (
                            <span className="text-emerald-700 dark:text-emerald-400 font-semibold">
                              {r.matchedStudentName}{' '}
                              <span className="text-[10px] text-slate-400 dark:text-slate-500">
                                ({r.matchBy.toUpperCase()})
                              </span>
                            </span>
                          ) : (
                            <span className="text-amber-700 dark:text-amber-400">Tidak ditemukan di kelas</span>
                          )}
                        </td>
                        <td className="px-3 py-2 text-center font-mono tabular-nums">
                          {r.importedFieldsCount} kolom
                        </td>
                        <td className="px-3 py-2 text-center font-mono tabular-nums">
                          {r.entry.asts ?? '–'}
                        </td>
                        <td className="px-3 py-2 text-center font-mono tabular-nums">
                          {r.entry.asas ?? '–'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>

        <div className="px-6 py-4 border-t border-slate-200 dark:border-slate-800 bg-[#F8FAFC] dark:bg-[#17223B] flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs sm:text-sm font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 whitespace-nowrap shrink-0"
          >
            Batal
          </button>
          <button
            type="button"
            disabled={!canApply}
            onClick={handleApply}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-700 dark:bg-emerald-600 text-white text-xs sm:text-sm font-semibold hover:bg-emerald-800 dark:hover:bg-emerald-500 disabled:opacity-50 whitespace-nowrap shrink-0"
          >
            <CheckCircle2 className="w-4 h-4" />
            {mode === 'students'
              ? `Terapkan (${studentPreview?.rows.length ?? 0} Siswa)`
              : `Terapkan Nilai (${scorePreview?.matchedCount ?? 0} Siswa)`}
          </button>
        </div>
      </div>
    </div>
  );
}
