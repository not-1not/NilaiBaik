import { useEffect, useMemo, useState } from 'react';
import {
  ArrowDownToLine,
  CheckCircle2,
  Download,
  ExternalLink,
  FileSpreadsheet,
  Layers,
  Printer,
  ScanText,
  Search,
  Table,
} from 'lucide-react';
import { exportMultiSheetLegerXlsx } from '../../services/excelExport';
import { getWorkspaceAccessToken } from '../../services/firebase';
import {
  exportLegerToGoogleSheets,
  readAndParseGoogleSheet,
  type SheetExportResult,
} from '../../services/googleWorkspace';
import type {
  ClassBundle,
  RaporTemplateConfig,
  RaporTemplateStore,
} from '../../types/nilai';
import {
  computeClassRanks,
  computeSubjectResultsForClass,
  formatScoreDisplay,
} from '../../utils/calculations';
import {
  BUILTIN_RAPOR_TEMPLATES,
  PRESET_TEMPLATE_KURIKULUM_MERDEKA_RESMI,
} from '../../utils/raporTemplates';
import {
  formatSheetSyncSummary,
  hasSheetSyncChanges,
  type SheetSyncDiffSummary,
} from '../../utils/sheetsSync';
import { ConfirmDialog } from '../common/ConfirmDialog';
import { AstsSlipRenderer } from './AstsSlipRenderer';
import { RaporTemplateModal } from './RaporTemplateModal';
import { RaporTemplateRenderer } from './RaporTemplateRenderer';

interface ReportsViewProps {
  activeClass: ClassBundle;
  userEmail?: string | null;
  isSignedIn?: boolean;
  templateStore: RaporTemplateStore;
  onUpdateTemplateStore: (
    updater: (prev: RaporTemplateStore) => RaporTemplateStore
  ) => void;
  onApplyClassBundle: (bundle: ClassBundle) => void;
  onRequestGoogleSignIn: () => Promise<string | null>;
  onNotify: (type: 'success' | 'error' | 'info', message: string) => void;
}

export function ReportsView({
  activeClass,
  userEmail,
  isSignedIn = false,
  templateStore,
  onUpdateTemplateStore,
  onApplyClassBundle,
  onRequestGoogleSignIn,
  onNotify,
}: ReportsViewProps) {
  const [viewMode, setViewMode] = useState<'leger' | 'rapor' | 'asts'>('leger');
  const [compareKatrol, setCompareKatrol] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedStudentId, setSelectedStudentId] = useState<string>(
    activeClass.students[0]?.id ?? ''
  );
  const [printScope, setPrintScope] = useState<'single' | 'all'>('single');
  const [showTemplateModal, setShowTemplateModal] = useState(false);
  const [showSheetsConfirm, setShowSheetsConfirm] = useState(false);
  const [isExportingSheets, setIsExportingSheets] = useState(false);
  const [createdSheet, setCreatedSheet] = useState<SheetExportResult | null>(null);
  const [pendingSheetPull, setPendingSheetPull] = useState<{
    title: string;
    diff: SheetSyncDiffSummary;
  } | null>(null);

  const customTemplates = templateStore.customTemplates;
  const activeTemplateId = templateStore.activeTemplateId;

  const allTemplates = useMemo(
    () => [...BUILTIN_RAPOR_TEMPLATES, ...customTemplates],
    [customTemplates]
  );

  const activeTemplate = useMemo(
    () =>
      allTemplates.find((t) => t.id === activeTemplateId) ??
      PRESET_TEMPLATE_KURIKULUM_MERDEKA_RESMI,
    [allTemplates, activeTemplateId]
  );

  useEffect(() => {
    setSelectedStudentId((prev) =>
      activeClass.students.some((s) => s.id === prev)
        ? prev
        : activeClass.students[0]?.id ?? ''
    );
  }, [activeClass.meta.id, activeClass.students]);

  useEffect(() => {
    setCreatedSheet(null);
  }, [activeClass.meta.id]);

  const { students, subjects, scores, meta } = activeClass;
  const rounding = meta.gradingConfig.roundingMode;

  const legerData = useMemo(() => {
    const computedBySubject = subjects.map((subj) => ({
      subject: subj,
      results: computeSubjectResultsForClass(students, subj, scores[subj.id], meta.gradingConfig),
    }));

    const rows = students.map((stu) => {
      let total = 0;
      let count = 0;
      for (const item of computedBySubject) {
        const score = item.results[stu.id]?.finalScore;
        if (score !== null && score !== undefined) {
          total += score;
          count++;
        }
      }
      const avg = count > 0 ? total / count : 0;
      return {
        student: stu,
        total,
        avg,
        count,
      };
    });

    const rankMap = computeClassRanks(
      rows.map((r) => ({ id: r.student.id, avg: r.avg, count: r.count }))
    );

    return { computedBySubject, rows, rankMap };
  }, [students, subjects, scores, meta.gradingConfig]);

  const filteredLegerRows = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return legerData.rows;
    return legerData.rows.filter(
      (r) =>
        r.student.name.toLowerCase().includes(q) ||
        r.student.nis.toLowerCase().includes(q)
    );
  }, [legerData.rows, searchQuery]);

  const selectedStudent =
    students.find((s) => s.id === selectedStudentId) ?? students[0] ?? null;

  const handleSelectTemplate = (id: string) => {
    onUpdateTemplateStore((prev) => ({
      ...prev,
      activeTemplateId: id,
    }));
  };

  const handleSaveTemplate = (tpl: RaporTemplateConfig) => {
    onUpdateTemplateStore((prev) => {
      const idx = prev.customTemplates.findIndex((item) => item.id === tpl.id);
      const nextCustom =
        idx >= 0
          ? prev.customTemplates.map((item, i) => (i === idx ? tpl : item))
          : [...prev.customTemplates, tpl];
      return {
        ...prev,
        customTemplates: nextCustom,
      };
    });
  };

  const handleDeleteTemplate = (id: string) => {
    onUpdateTemplateStore((prev) => ({
      activeTemplateId:
        prev.activeTemplateId === id
          ? PRESET_TEMPLATE_KURIKULUM_MERDEKA_RESMI.id
          : prev.activeTemplateId,
      customTemplates: prev.customTemplates.filter((item) => item.id !== id),
    }));
    onNotify('info', 'Template custom dihapus.');
  };

  const handleConfirmExportSheets = async () => {
    setIsExportingSheets(true);
    try {
      let token = getWorkspaceAccessToken();
      if (!token) {
        token = await onRequestGoogleSignIn();
      }
      if (!token) {
        onNotify('error', 'Login Google diperlukan untuk membuat Google Sheets.');
        setIsExportingSheets(false);
        setShowSheetsConfirm(false);
        return;
      }
      const res = await exportLegerToGoogleSheets(token, activeClass);
      setCreatedSheet(res);
      onNotify(
        'success',
        `Backup Google Sheets "${res.title}" berhasil dibuat (${3 + subjects.length} sheet)!`
      );
    } catch (err) {
      onNotify(
        'error',
        err instanceof Error ? err.message : 'Gagal mengekspor ke Google Sheets.'
      );
    } finally {
      setIsExportingSheets(false);
      setShowSheetsConfirm(false);
    }
  };

  const handlePreviewPullSheets = async () => {
    if (!createdSheet) return;
    setIsExportingSheets(true);
    try {
      let token = getWorkspaceAccessToken();
      if (!token) {
        token = await onRequestGoogleSignIn();
      }
      if (!token) return;
      const { title, diff } = await readAndParseGoogleSheet(
        token,
        createdSheet.spreadsheetId,
        activeClass
      );
      if (!hasSheetSyncChanges(diff) && diff.warnings.length === 0) {
        onNotify('info', 'Belum ada perubahan di Google Sheets dibanding data aplikasi.');
        return;
      }
      setPendingSheetPull({ title, diff });
    } catch (err) {
      onNotify(
        'error',
        err instanceof Error ? err.message : 'Gagal membaca Google Sheets.'
      );
    } finally {
      setIsExportingSheets(false);
    }
  };

  if (students.length === 0 || subjects.length === 0) {
    return (
      <div className="bg-white dark:bg-[#111A2E] rounded-2xl border border-slate-200/85 dark:border-slate-800 shadow-xs py-14 px-6 text-center">
        <FileSpreadsheet className="w-10 h-10 text-slate-300 dark:text-slate-600 mx-auto mb-3" />
        <h2 className="text-base font-bold text-slate-800 dark:text-slate-100">
          Leger &amp; Rapor Belum Tersedia
        </h2>
        <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
          Lengkapi data siswa dan mata pelajaran terlebih dahulu untuk melihat rekap nilai.
        </p>
      </div>
    );
  }

  const targetStudentsForPrint =
    printScope === 'all' ? students : selectedStudent ? [selectedStudent] : [];

  return (
    <div className="space-y-6">
      {/* Control Toolbar (Hidden on Print) */}
      <div className="bg-white dark:bg-[#111A2E] rounded-2xl border border-slate-200/85 dark:border-slate-800 p-4 shadow-xs flex flex-col gap-3.5 no-print">
        <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3">
          {/* Segmented Mode Switcher */}
          <div className="inline-flex flex-wrap items-center gap-1 p-1 bg-slate-100/90 dark:bg-slate-800/80 rounded-xl self-start">
            <button
              type="button"
              onClick={() => setViewMode('leger')}
              className={`px-3.5 py-2 rounded-lg text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap shrink-0 ${
                viewMode === 'leger'
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              Leger Nilai Kelas
            </button>
            <button
              type="button"
              onClick={() => setViewMode('rapor')}
              className={`px-3.5 py-2 rounded-lg text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap shrink-0 ${
                viewMode === 'rapor'
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              Rapor Resmi &amp; Bayangan
            </button>
            <button
              type="button"
              onClick={() => setViewMode('asts')}
              className={`px-3.5 py-2 rounded-lg text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap shrink-0 ${
                viewMode === 'asts'
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              Slip Nilai ASTS
            </button>
          </div>

          {/* Primary Actions */}
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={async () => {
                try {
                  await exportMultiSheetLegerXlsx(activeClass);
                  onNotify('success', 'Leger multi-sheet Excel (.xlsx) berhasil diunduh.');
                } catch {
                  onNotify('error', 'Gagal mengekspor leger ke Excel (.xlsx).');
                }
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs sm:text-sm font-semibold hover:bg-slate-50 dark:hover:bg-slate-700 whitespace-nowrap shrink-0"
            >
              <Download className="w-4 h-4 text-emerald-700 dark:text-emerald-400" />
              Unduh Excel (.xlsx)
            </button>

            <button
              type="button"
              onClick={() => setShowSheetsConfirm(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-emerald-300 dark:border-emerald-800/70 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-300 text-xs sm:text-sm font-semibold hover:bg-emerald-100 dark:hover:bg-emerald-950/70 whitespace-nowrap shrink-0"
            >
              <Table className="w-4 h-4" />
              Backup Google Sheets
            </button>

            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#0F172A] dark:bg-blue-600 text-white text-xs sm:text-sm font-semibold hover:bg-slate-800 dark:hover:bg-blue-500 whitespace-nowrap shrink-0"
            >
              <Printer className="w-4 h-4" />
              {viewMode !== 'leger' && printScope === 'all'
                ? `Cetak Semua (${students.length})`
                : 'Cetak / PDF'}
            </button>
          </div>
        </div>

        {/* Context-Specific Sub-bar */}
        <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          {viewMode === 'leger' ? (
            <div className="flex flex-wrap items-center gap-3">
              <div className="relative">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Cari siswa di leger..."
                  aria-label="Cari siswa di leger"
                  className="pl-9 pr-3 py-1.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 dark:placeholder:text-slate-500 text-xs sm:text-sm w-52 focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>
              <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-700 dark:text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={compareKatrol}
                  onChange={(e) => setCompareKatrol(e.target.checked)}
                  className="w-4 h-4 rounded border-slate-300 dark:border-slate-600 text-blue-700"
                />
                Bandingkan Sebelum &amp; Sesudah Katrol
              </label>
            </div>
          ) : (
            <div className="flex flex-wrap items-center gap-2.5">
              <label
                htmlFor="rapor-student-select"
                className="text-xs font-semibold text-slate-600 dark:text-slate-300 whitespace-nowrap"
              >
                Siswa:
              </label>
              <select
                id="rapor-student-select"
                value={selectedStudent?.id ?? ''}
                disabled={printScope === 'all'}
                onChange={(e) => setSelectedStudentId(e.target.value)}
                className="rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-1.5 text-xs sm:text-sm font-semibold text-slate-800 dark:text-slate-100 disabled:opacity-50 focus:outline-none focus:ring-2 focus:ring-blue-600"
              >
                {students.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
              <div className="inline-flex items-center gap-1 p-1 bg-slate-100/90 dark:bg-slate-800/80 rounded-xl text-xs">
                <button
                  type="button"
                  onClick={() => setPrintScope('single')}
                  className={`px-2.5 py-1 rounded-lg font-semibold whitespace-nowrap shrink-0 ${
                    printScope === 'single'
                      ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                  }`}
                >
                  1 Siswa
                </button>
                <button
                  type="button"
                  onClick={() => setPrintScope('all')}
                  className={`px-2.5 py-1 rounded-lg font-semibold whitespace-nowrap shrink-0 ${
                    printScope === 'all'
                      ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                  }`}
                >
                  Semua ({students.length})
                </button>
              </div>
            </div>
          )}

          {viewMode === 'rapor' && (
            <div className="flex flex-wrap items-center gap-2.5">
              <span className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-700 dark:text-slate-200 whitespace-nowrap">
                <Layers className="w-4 h-4 text-blue-700 dark:text-blue-400" />
                Template:
              </span>
              <select
                aria-label="Pilih template rapor"
                value={activeTemplate.id}
                onChange={(e) => handleSelectTemplate(e.target.value)}
                className="rounded-xl border border-slate-300 dark:border-slate-700 px-3 py-1.5 text-xs sm:text-sm font-semibold text-slate-800 dark:text-slate-100 bg-white dark:bg-slate-900 max-w-[240px] focus:outline-none focus:ring-2 focus:ring-blue-600"
              >
                {allTemplates.map((tpl) => (
                  <option key={tpl.id} value={tpl.id}>
                    {tpl.name}
                  </option>
                ))}
              </select>
              {isSignedIn && (
                <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700 dark:text-emerald-400 whitespace-nowrap">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  Tersinkron Cloud
                </span>
              )}
              <button
                type="button"
                onClick={() => setShowTemplateModal(true)}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl border border-blue-300 dark:border-blue-800/70 bg-blue-50 dark:bg-blue-950/50 text-blue-800 dark:text-blue-300 text-xs font-semibold hover:bg-blue-100 dark:hover:bg-blue-950/80 whitespace-nowrap shrink-0"
              >
                <ScanText className="w-4 h-4" />
                Atur Template &amp; OCR PDF
              </button>
            </div>
          )}

          {viewMode === 'asts' && (
            <span className="text-xs text-slate-500 dark:text-slate-400">
              Menampilkan rekap Nilai Harian (NH), nilai ASTS, dan status ketuntasan KKTP tengah semester.
            </span>
          )}
        </div>
      </div>

      {createdSheet && (
        <div className="bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800/70 rounded-2xl px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-xs sm:text-sm text-emerald-900 dark:text-emerald-200 no-print">
          <span>
            Spreadsheet Google Sheets aktif: <strong>{createdSheet.title}</strong> ({3 + subjects.length} sheet).
          </span>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <a
              href={createdSheet.spreadsheetUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-white dark:bg-slate-800 border border-emerald-300 dark:border-emerald-700 text-emerald-800 dark:text-emerald-300 text-xs font-semibold hover:bg-emerald-100/60 dark:hover:bg-slate-700 whitespace-nowrap shrink-0"
            >
              Buka Google Sheets <ExternalLink className="w-3.5 h-3.5" />
            </a>
            <button
              type="button"
              disabled={isExportingSheets}
              onClick={handlePreviewPullSheets}
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-blue-700 dark:bg-blue-600 text-white text-xs font-semibold hover:bg-blue-800 dark:hover:bg-blue-500 disabled:opacity-50 whitespace-nowrap shrink-0"
            >
              <ArrowDownToLine className="w-3.5 h-3.5" />
              Tarik Edit dari Sheets
            </button>
          </div>
        </div>
      )}

      {viewMode === 'leger' && (
        <div className="bg-white dark:bg-[#111A2E] rounded-2xl border border-slate-200/85 dark:border-slate-800 overflow-hidden shadow-xs print:border-0 print:shadow-none print-landscape">
          <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800">
            <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
              Leger Nilai Akhir · {meta.name} ({meta.phase})
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {meta.schoolIdentity.schoolName} · Semester {meta.schoolIdentity.semester} · TA{' '}
              {meta.schoolIdentity.academicYear}
            </p>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs sm:text-sm text-left border-collapse">
              <thead className="bg-[#F8FAFC] dark:bg-[#17223B] border-b border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300 font-semibold">
                <tr>
                  <th className="px-3 py-3 text-center w-10">No</th>
                  <th className="px-4 py-3 min-w-[180px]">Nama Siswa</th>
                  {subjects.map((sub) => (
                    <th key={sub.id} className="px-3 py-3 text-center min-w-[90px]">
                      <div>{sub.name}</div>
                      <div className="text-[11px] font-normal text-slate-400 dark:text-slate-500">
                        KKTP {sub.kktp}
                      </div>
                    </th>
                  ))}
                  <th className="px-3 py-3 text-center bg-blue-50/50 dark:bg-blue-950/40">Total</th>
                  <th className="px-3 py-3 text-center bg-blue-50/50 dark:bg-blue-950/40">Rata-rata</th>
                  <th className="px-3 py-3 text-center bg-blue-50/50 dark:bg-blue-950/40">Peringkat</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                {filteredLegerRows.map((row, idx) => {
                  const rank = legerData.rankMap.get(row.student.id);
                  return (
                    <tr key={row.student.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/50">
                      <td className="px-3 py-2.5 text-center text-slate-500 dark:text-slate-400 tabular-nums">
                        {idx + 1}
                      </td>
                      <td className="px-4 py-2.5 font-semibold text-slate-900 dark:text-slate-100">
                        {row.student.name}
                      </td>
                      {legerData.computedBySubject.map((item) => {
                        const r = item.results[row.student.id];
                        const low =
                          r?.finalScore !== null &&
                          r?.finalScore !== undefined &&
                          r.finalScore < item.subject.kktp;
                        return (
                          <td
                            key={item.subject.id}
                            className={`px-3 py-2.5 text-center font-mono tabular-nums ${
                              low
                                ? 'text-red-700 dark:text-red-400 font-bold bg-red-50/30 dark:bg-red-950/30'
                                : 'text-slate-800 dark:text-slate-200'
                            }`}
                          >
                            <div>{formatScoreDisplay(r?.finalScore ?? null, rounding)}</div>
                            {compareKatrol && r?.isKatrolApplied && (
                              <div className="text-[10px] text-slate-400 dark:text-slate-500">
                                ({formatScoreDisplay(r.rawFinal, rounding)} → +{r.delta})
                              </div>
                            )}
                          </td>
                        );
                      })}
                      <td className="px-3 py-2.5 text-center font-mono font-semibold text-slate-800 dark:text-slate-200 bg-blue-50/20 dark:bg-blue-950/20 tabular-nums">
                        {row.count > 0 ? row.total.toFixed(1) : '–'}
                      </td>
                      <td className="px-3 py-2.5 text-center font-mono font-bold text-blue-800 dark:text-blue-300 bg-blue-50/20 dark:bg-blue-950/20 tabular-nums">
                        {row.count > 0 ? row.avg.toFixed(1) : '–'}
                      </td>
                      <td className="px-3 py-2.5 text-center font-mono font-bold text-slate-900 dark:text-slate-100 bg-blue-50/20 dark:bg-blue-950/20 tabular-nums">
                        {rank ? `#${rank}` : '–'}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {viewMode === 'rapor' && (
        <div className="space-y-8 print:space-y-0">
          {targetStudentsForPrint.map((stu, idx) => (
            <RaporTemplateRenderer
              key={stu.id}
              student={stu}
              bundle={activeClass}
              template={activeTemplate}
              pageBreakBeforeFirstPage={idx > 0}
            />
          ))}
        </div>
      )}

      {viewMode === 'asts' && (
        <div className="space-y-8 print:space-y-0">
          {targetStudentsForPrint.map((stu, idx) => (
            <AstsSlipRenderer
              key={stu.id}
              student={stu}
              bundle={activeClass}
              pageBreakBefore={idx > 0}
              onNotify={onNotify}
            />
          ))}
        </div>
      )}

      <RaporTemplateModal
        open={showTemplateModal}
        templates={allTemplates}
        activeTemplateId={activeTemplate.id}
        onSelectTemplate={handleSelectTemplate}
        onSaveTemplate={handleSaveTemplate}
        onDeleteTemplate={handleDeleteTemplate}
        onClose={() => setShowTemplateModal(false)}
        onNotify={onNotify}
      />

      <ConfirmDialog
        open={showSheetsConfirm}
        variant="primary"
        busy={isExportingSheets}
        title="Buat Backup Google Sheets?"
        description={`Aplikasi akan membuat 1 file Google Sheets baru di Google Drive akun ${
          userEmail || 'Google terdaftar Anda'
        } untuk ${meta.name} berisi ${3 + subjects.length} sheet: Identitas Sekolah, Identitas Siswa, Leger & Peringkat, serta ${subjects.length} sheet terpisah per mata pelajaran (mendukung edit CRUD dua arah).`}
        confirmLabel="Ya, Buat Google Sheets"
        onConfirm={handleConfirmExportSheets}
        onCancel={() => setShowSheetsConfirm(false)}
      />

      <ConfirmDialog
        open={Boolean(pendingSheetPull)}
        variant="primary"
        title="Terapkan Perubahan dari Google Sheets?"
        description={
          pendingSheetPull
            ? `Sumber: "${pendingSheetPull.title}". Perubahan terdeteksi: ${formatSheetSyncSummary(
                pendingSheetPull.diff
              )}. Data leger dan kelas aktif akan diperbarui.`
            : ''
        }
        confirmLabel="Ya, Terapkan Perubahan"
        onConfirm={() => {
          if (!pendingSheetPull) return;
          onApplyClassBundle(pendingSheetPull.diff.updatedBundle);
          onNotify(
            'success',
            `Perubahan dari Google Sheets diterapkan (${formatSheetSyncSummary(
              pendingSheetPull.diff
            )}).`
          );
          setPendingSheetPull(null);
        }}
        onCancel={() => setPendingSheetPull(null)}
      />
    </div>
  );
}

