import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDownToLine,
  Eraser,
  ExternalLink,
  FileSpreadsheet,
  FileUp,
  Info,
  Wand2,
} from 'lucide-react';
import { getWorkspaceAccessToken } from '../../services/firebase';
import {
  createFullDatabaseGoogleSheet,
  readAndParseGoogleSheet,
  type SheetExportResult,
} from '../../services/googleWorkspace';
import type {
  ClassBundle,
  StudentScoreEntry,
  SubjectScoreSheet,
} from '../../types/nilai';
import {
  computeSubjectResultsForClass,
  DEFAULT_KATROL_FINAL,
  DEFAULT_KATROL_QUICK,
  DEFAULT_SCORE_ENTRY,
  formatScoreDisplay,
  parseScoreInput,
} from '../../utils/calculations';
import type { ParsedScoreImportRow } from '../../utils/excelImport';
import {
  formatSheetSyncSummary,
  hasSheetSyncChanges,
  type SheetSyncDiffSummary,
} from '../../utils/sheetsSync';
import { ConfirmDialog } from '../common/ConfirmDialog';
import { ExcelImportModal } from './ExcelImportModal';

interface GradesViewProps {
  activeClass: ClassBundle;
  userEmail?: string | null;
  onUpdateScoreSheet: (subjectId: string, sheet: SubjectScoreSheet) => void;
  onApplyClassBundle: (bundle: ClassBundle) => void;
  onRequestGoogleSignIn: () => Promise<string | null>;
  onNotify: (type: 'success' | 'error' | 'info', message: string) => void;
}

export function GradesView({
  activeClass,
  userEmail,
  onUpdateScoreSheet,
  onApplyClassBundle,
  onRequestGoogleSignIn,
  onNotify,
}: GradesViewProps) {
  const [selectedSubjectId, setSelectedSubjectId] = useState<string>(
    activeClass.subjects[0]?.id ?? ''
  );
  // Preserves in-progress decimal input like "85." or "85," without stripping mid-typing
  const [editingCell, setEditingCell] = useState<{ key: string; value: string } | null>(
    null
  );
  const [batchTargetCol, setBatchTargetCol] = useState<string>('asts');
  const [batchFillScore, setBatchFillScore] = useState<string>('75');
  const [showBatchClearConfirm, setShowBatchClearConfirm] = useState(false);
  const [showExcelScoreModal, setShowExcelScoreModal] = useState(false);

  // Google Sheets Backup & CRUD state
  const [showSheetBackupConfirm, setShowSheetBackupConfirm] = useState(false);
  const [isSheetBusy, setIsSheetBusy] = useState(false);
  const [createdSheet, setCreatedSheet] = useState<SheetExportResult | null>(null);
  const [pendingSheetPull, setPendingSheetPull] = useState<{
    title: string;
    diff: SheetSyncDiffSummary;
  } | null>(null);

  const cellRefs = useRef<Record<string, HTMLInputElement | null>>({});

  useEffect(() => {
    if (!activeClass.subjects.some((s) => s.id === selectedSubjectId)) {
      setSelectedSubjectId(activeClass.subjects[0]?.id ?? '');
    }
    setEditingCell(null);
  }, [activeClass.meta.id, activeClass.subjects, selectedSubjectId]);

  useEffect(() => {
    setCreatedSheet(null);
  }, [activeClass.meta.id]);

  const subject =
    activeClass.subjects.find((s) => s.id === selectedSubjectId) ??
    activeClass.subjects[0] ??
    null;

  const sheet: SubjectScoreSheet | undefined = subject
    ? activeClass.scores[subject.id]
    : undefined;

  const enabledNhIndices = useMemo(() => {
    if (!subject) return [];
    return subject.nhColumns
      .map((col, idx) => ({ col, idx }))
      .filter((item) => item.col.enabled);
  }, [subject]);

  const editableCols = useMemo(() => {
    const cols: { type: 'nh' | 'asts' | 'asas'; nhIdx?: number; key: string; label: string }[] =
      enabledNhIndices.map((item) => ({
        type: 'nh',
        nhIdx: item.idx,
        key: `nh_${item.idx}`,
        label: item.col.label || item.col.key,
      }));
    cols.push({ type: 'asts', key: 'asts', label: 'ASTS' });
    cols.push({ type: 'asas', key: 'asas', label: 'ASAS' });
    return cols;
  }, [enabledNhIndices]);

  const computedResults = useMemo(() => {
    if (!subject) return {};
    return computeSubjectResultsForClass(
      activeClass.students,
      subject,
      sheet,
      activeClass.meta.gradingConfig
    );
  }, [activeClass.students, activeClass.meta.gradingConfig, subject, sheet]);

  if (!subject || activeClass.students.length === 0) {
    return (
      <div className="bg-white rounded-xl border border-slate-200 py-14 px-6 text-center">
        <Info className="w-10 h-10 text-slate-300 mx-auto mb-3" />
        <h2 className="text-base font-bold text-slate-800">
          Siapkan Data Siswa & Mata Pelajaran
        </h2>
        <p className="text-sm text-slate-500 mt-1 max-w-md mx-auto">
          Pengolahan nilai membutuhkan minimal 1 siswa dan 1 mata pelajaran di kelas{' '}
          {activeClass.meta.name}.
        </p>
      </div>
    );
  }

  const ensureSheet = (): SubjectScoreSheet =>
    sheet ?? {
      subjectId: subject.id,
      gradesByStudent: {},
      katrolFinal: DEFAULT_KATROL_FINAL(subject.kktp),
      katrolQuick: DEFAULT_KATROL_QUICK(subject.kktp),
    };

  const commitCellValue = (
    studentId: string,
    col: { type: 'nh' | 'asts' | 'asas'; nhIdx?: number },
    parsed: number | null
  ) => {
    const currentSheet = ensureSheet();
    const prevEntry: StudentScoreEntry =
      currentSheet.gradesByStudent[studentId] ?? DEFAULT_SCORE_ENTRY();
    const nextEntry: StudentScoreEntry = {
      nh: [...prevEntry.nh],
      asts: prevEntry.asts,
      asas: prevEntry.asas,
    };
    if (col.type === 'nh' && col.nhIdx !== undefined) {
      nextEntry.nh[col.nhIdx] = parsed;
    } else if (col.type === 'asts') {
      nextEntry.asts = parsed;
    } else if (col.type === 'asas') {
      nextEntry.asas = parsed;
    }

    onUpdateScoreSheet(subject.id, {
      ...currentSheet,
      gradesByStudent: {
        ...currentSheet.gradesByStudent,
        [studentId]: nextEntry,
      },
    });
  };

  const handleCellChange = (
    cellKey: string,
    studentId: string,
    col: { type: 'nh' | 'asts' | 'asas'; nhIdx?: number },
    rawValue: string
  ) => {
    setEditingCell({ key: cellKey, value: rawValue });
    // Avoid overwriting user's trailing "." or "," while typing a decimal
    if (/^\d+[.,]$/.test(rawValue.trim())) {
      return;
    }
    const parsed = parseScoreInput(rawValue);
    commitCellValue(studentId, col, parsed);
  };

  const handleCellBlur = (
    studentId: string,
    col: { type: 'nh' | 'asts' | 'asas'; nhIdx?: number },
    rawValue: string
  ) => {
    const parsed = parseScoreInput(rawValue);
    commitCellValue(studentId, col, parsed);
    setEditingCell(null);
  };

  const handleBatchFillEmpty = () => {
    const col = editableCols.find((c) => c.key === batchTargetCol);
    if (!col) return;
    const parsed = parseScoreInput(batchFillScore);
    if (parsed === null) {
      onNotify('error', 'Masukkan angka nilai 0–100 untuk isi cepat kolom.');
      return;
    }

    const currentSheet = ensureSheet();
    const nextGrades = { ...currentSheet.gradesByStudent };
    let filledCount = 0;

    for (const stu of activeClass.students) {
      const prev = nextGrades[stu.id] ?? DEFAULT_SCORE_ENTRY();
      const entry: StudentScoreEntry = {
        nh: [...prev.nh],
        asts: prev.asts,
        asas: prev.asas,
      };
      if (col.type === 'nh' && col.nhIdx !== undefined && entry.nh[col.nhIdx] === null) {
        entry.nh[col.nhIdx] = parsed;
        filledCount++;
      } else if (col.type === 'asts' && entry.asts === null) {
        entry.asts = parsed;
        filledCount++;
      } else if (col.type === 'asas' && entry.asas === null) {
        entry.asas = parsed;
        filledCount++;
      }
      nextGrades[stu.id] = entry;
    }

    onUpdateScoreSheet(subject.id, { ...currentSheet, gradesByStudent: nextGrades });
    onNotify(
      filledCount > 0 ? 'success' : 'info',
      filledCount > 0
        ? `${filledCount} sel kosong pada kolom ${col.label} diisi nilai ${parsed}.`
        : `Semua sel pada kolom ${col.label} sudah terisi.`
    );
  };

  const handleConfirmClearColumn = () => {
    const col = editableCols.find((c) => c.key === batchTargetCol);
    if (!col) {
      setShowBatchClearConfirm(false);
      return;
    }
    const currentSheet = ensureSheet();
    const nextGrades = { ...currentSheet.gradesByStudent };

    for (const stu of activeClass.students) {
      const prev = nextGrades[stu.id] ?? DEFAULT_SCORE_ENTRY();
      const entry: StudentScoreEntry = {
        nh: [...prev.nh],
        asts: prev.asts,
        asas: prev.asas,
      };
      if (col.type === 'nh' && col.nhIdx !== undefined) {
        entry.nh[col.nhIdx] = null;
      } else if (col.type === 'asts') {
        entry.asts = null;
      } else if (col.type === 'asas') {
        entry.asas = null;
      }
      nextGrades[stu.id] = entry;
    }

    onUpdateScoreSheet(subject.id, { ...currentSheet, gradesByStudent: nextGrades });
    setShowBatchClearConfirm(false);
    onNotify('info', `Kolom ${col.label} pada mapel ${subject.name} dikosongkan.`);
  };

  const handleGridPaste = (
    e: React.ClipboardEvent<HTMLInputElement>,
    startRow: number,
    startCol: number
  ) => {
    const text = e.clipboardData.getData('text/plain');
    if (!text.includes('\t') && !text.includes('\n')) {
      return;
    }
    e.preventDefault();
    const rows = text
      .replace(/\r\n/g, '\n')
      .replace(/\r/g, '\n')
      .split('\n');
    if (rows.length > 0 && rows[rows.length - 1] === '') {
      rows.pop();
    }

    const currentSheet = ensureSheet();
    const nextGradesByStudent = { ...currentSheet.gradesByStudent };
    let updatedCount = 0;

    rows.forEach((line, rOffset) => {
      const targetRow = startRow + rOffset;
      if (targetRow >= activeClass.students.length) return;
      const student = activeClass.students[targetRow];
      const prevEntry = nextGradesByStudent[student.id] ?? DEFAULT_SCORE_ENTRY();
      const entry: StudentScoreEntry = {
        nh: [...prevEntry.nh],
        asts: prevEntry.asts,
        asas: prevEntry.asas,
      };
      const cells = line.split('\t');
      cells.forEach((cellVal, cOffset) => {
        const targetCol = startCol + cOffset;
        if (targetCol >= editableCols.length) return;
        const colDef = editableCols[targetCol];
        const parsed = parseScoreInput(cellVal);
        if (colDef.type === 'nh' && colDef.nhIdx !== undefined) {
          entry.nh[colDef.nhIdx] = parsed;
        } else if (colDef.type === 'asts') {
          entry.asts = parsed;
        } else if (colDef.type === 'asas') {
          entry.asas = parsed;
        }
        updatedCount++;
      });
      nextGradesByStudent[student.id] = entry;
    });

    onUpdateScoreSheet(subject.id, {
      ...currentSheet,
      gradesByStudent: nextGradesByStudent,
    });
    setEditingCell(null);
    onNotify('success', `${updatedCount} sel nilai berhasil ditempel dari Excel.`);
  };

  const handleKeyDown = (
    e: React.KeyboardEvent<HTMLInputElement>,
    rowIdx: number,
    colIdx: number
  ) => {
    let nextRow = rowIdx;
    let nextCol = colIdx;
    if (e.key === 'Enter' || e.key === 'ArrowDown') {
      e.preventDefault();
      nextRow = Math.min(activeClass.students.length - 1, rowIdx + 1);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      nextRow = Math.max(0, rowIdx - 1);
    } else if (e.key === 'ArrowRight') {
      const input = e.currentTarget;
      if (input.selectionStart === input.value.length) {
        e.preventDefault();
        nextCol = Math.min(editableCols.length - 1, colIdx + 1);
      } else {
        return;
      }
    } else if (e.key === 'ArrowLeft') {
      const input = e.currentTarget;
      if (input.selectionStart === 0) {
        e.preventDefault();
        nextCol = Math.max(0, colIdx - 1);
      } else {
        return;
      }
    } else {
      return;
    }

    const targetEl = cellRefs.current[`${nextRow}_${nextCol}`];
    if (targetEl) {
      targetEl.focus();
      targetEl.select();
    }
  };

  const rounding = activeClass.meta.gradingConfig.roundingMode;
  const isKatrolAny =
    Boolean(sheet?.katrolFinal.enabled) || Boolean(sheet?.katrolQuick.enabled);
  const selectedBatchColLabel =
    editableCols.find((c) => c.key === batchTargetCol)?.label ?? 'ASTS';

  const handleConfirmBackupSheets = async () => {
    setIsSheetBusy(true);
    try {
      let token = getWorkspaceAccessToken();
      if (!token) {
        token = await onRequestGoogleSignIn();
      }
      if (!token) {
        onNotify('error', 'Login Google diperlukan untuk membuat backup Google Sheets.');
        return;
      }
      const res = await createFullDatabaseGoogleSheet(token, activeClass);
      setCreatedSheet(res);
      onNotify(
        'success',
        `Backup Google Sheets "${res.title}" dibuat (${3 + activeClass.subjects.length} sheet).`
      );
    } catch (err) {
      onNotify(
        'error',
        err instanceof Error ? err.message : 'Gagal membuat backup Google Sheets.'
      );
    } finally {
      setIsSheetBusy(false);
      setShowSheetBackupConfirm(false);
    }
  };

  const handlePreviewPullFromCreatedSheet = async () => {
    if (!createdSheet) return;
    setIsSheetBusy(true);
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
        onNotify('info', 'Belum ada perubahan di Google Sheets dibanding aplikasi.');
        return;
      }
      setPendingSheetPull({ title, diff });
    } catch (err) {
      onNotify(
        'error',
        err instanceof Error ? err.message : 'Gagal membaca pembaruan Google Sheets.'
      );
    } finally {
      setIsSheetBusy(false);
    }
  };

  const handleApplyExcelScores = (rows: ParsedScoreImportRow[]) => {
    const currentSheet = ensureSheet();
    const nextGrades = { ...currentSheet.gradesByStudent };
    let appliedStudents = 0;

    for (const row of rows) {
      if (!row.matchedStudentId) continue;
      const prev = nextGrades[row.matchedStudentId] ?? DEFAULT_SCORE_ENTRY();
      const mergedNh = [...prev.nh];
      for (let i = 0; i < 8; i++) {
        if (row.entry.nh[i] !== null) {
          mergedNh[i] = row.entry.nh[i];
        }
      }
      nextGrades[row.matchedStudentId] = {
        nh: mergedNh,
        asts: row.entry.asts !== null ? row.entry.asts : prev.asts,
        asas: row.entry.asas !== null ? row.entry.asas : prev.asas,
      };
      appliedStudents++;
    }

    onUpdateScoreSheet(subject.id, {
      ...currentSheet,
      gradesByStudent: nextGrades,
    });
    setEditingCell(null);
    onNotify(
      'success',
      `Nilai Excel berhasil diterapkan untuk ${appliedStudents} siswa pada ${subject.name}.`
    );
  };

  return (
    <div className="space-y-4">
      {/* Subject Selector & Backup / Import Bar */}
      <div className="bg-white rounded-xl border border-slate-200 p-4 flex flex-col xl:flex-row xl:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5 min-w-0">
          {activeClass.subjects.map((s) => (
            <button
              key={s.id}
              type="button"
              onClick={() => {
                setSelectedSubjectId(s.id);
                setEditingCell(null);
              }}
              className={`px-3 py-1.5 rounded-lg text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap shrink-0 ${
                s.id === subject.id
                  ? 'bg-blue-700 text-white'
                  : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
              }`}
            >
              {s.name}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600 tabular-nums shrink-0">
          <span className="whitespace-nowrap">
            KKTP <strong className="text-slate-900">{subject.kktp}</strong>
          </span>
          <span aria-hidden="true">·</span>
          <span className="whitespace-nowrap">
            Bobot {activeClass.meta.gradingConfig.weightNH}/
            {activeClass.meta.gradingConfig.weightASTS}/
            {activeClass.meta.gradingConfig.weightASAS}%
          </span>
          {isKatrolAny && (
            <>
              <span aria-hidden="true">·</span>
              <span className="font-semibold text-blue-700 whitespace-nowrap">Katrol Aktif</span>
            </>
          )}
          <button
            type="button"
            onClick={() => setShowExcelScoreModal(true)}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-300 bg-white text-slate-700 text-xs font-semibold hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
          >
            <FileUp className="w-3.5 h-3.5 text-blue-700" />
            Impor Excel
          </button>
          <button
            type="button"
            disabled={isSheetBusy}
            onClick={() => setShowSheetBackupConfirm(true)}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-emerald-700 text-white text-xs font-semibold hover:bg-emerald-800 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
          >
            <FileSpreadsheet className="w-3.5 h-3.5" />
            Backup Google Sheets
          </button>
        </div>
      </div>

      {createdSheet && (
        <div className="bg-emerald-50 border border-emerald-200 rounded-xl px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-xs sm:text-sm text-emerald-950">
          <span>
            Google Sheets aktif: <strong>{createdSheet.title}</strong> (input/edit nilai di Sheets lalu tarik kembali ke sini).
          </span>
          <div className="flex flex-wrap items-center gap-2">
            <a
              href={createdSheet.spreadsheetUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-white border border-emerald-300 text-emerald-800 text-xs font-semibold hover:bg-emerald-100/60"
            >
              Buka Google Sheets <ExternalLink className="w-3.5 h-3.5" />
            </a>
            <button
              type="button"
              disabled={isSheetBusy}
              onClick={handlePreviewPullFromCreatedSheet}
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-blue-700 text-white text-xs font-semibold hover:bg-blue-800 disabled:opacity-50"
            >
              <ArrowDownToLine className="w-3.5 h-3.5" />
              Tarik Edit dari Sheets
            </button>
          </div>
        </div>
      )}

      {/* Quick Column Tools & Helper Banner */}
      <div className="bg-white rounded-xl border border-slate-200 p-3.5 flex flex-col xl:flex-row xl:items-center justify-between gap-3">
        <div className="text-xs text-slate-600">
          Navigasi panah / <span className="font-semibold text-slate-800">Enter</span> seperti spreadsheet · Mendukung desimal (<span className="font-mono">85.5</span>) &amp; tempel massal dari Excel.
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <label htmlFor="batch-col-select" className="sr-only">
            Pilih kolom untuk aksi cepat
          </label>
          <select
            id="batch-col-select"
            value={batchTargetCol}
            onChange={(e) => setBatchTargetCol(e.target.value)}
            className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700"
          >
            {editableCols.map((c) => (
              <option key={c.key} value={c.key}>
                Kolom {c.label}
              </option>
            ))}
          </select>

          <input
            type="text"
            inputMode="decimal"
            value={batchFillScore}
            onChange={(e) => setBatchFillScore(e.target.value)}
            aria-label="Nilai isi cepat kolom"
            className="w-16 rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs font-mono text-center tabular-nums"
          />

          <button
            type="button"
            onClick={handleBatchFillEmpty}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800 transition-colors whitespace-nowrap"
          >
            <Wand2 className="w-3.5 h-3.5" />
            Isi Sel Kosong
          </button>

          <button
            type="button"
            onClick={() => setShowBatchClearConfirm(true)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 text-slate-700 text-xs font-semibold hover:bg-red-50 hover:text-red-700 hover:border-red-200 transition-colors whitespace-nowrap"
          >
            <Eraser className="w-3.5 h-3.5" />
            Kosongkan Kolom
          </button>
        </div>
      </div>

      {/* Spreadsheet Grade Grid */}
      <div className="bg-white rounded-xl border border-slate-200 overflow-hidden shadow-xs">
        <div className="overflow-x-auto">
          <table className="w-full text-xs sm:text-sm text-left border-collapse">
            <thead className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-700">
              <tr>
                <th className="px-2.5 py-3 w-11 text-center border-r border-slate-200">
                  No
                </th>
                <th className="px-3 py-3 min-w-[200px] sticky left-0 bg-slate-50 z-20 border-r border-slate-200">
                  Nama Siswa
                </th>
                {enabledNhIndices.map(({ col }) => (
                  <th
                    key={col.key}
                    className="px-2 py-3 min-w-[78px] text-center border-r border-slate-200"
                    title={col.tp || col.label}
                  >
                    <div className="font-bold text-slate-800">{col.label}</div>
                    <div className="text-[11px] font-normal text-slate-400">{col.key}</div>
                  </th>
                ))}
                <th className="px-2.5 py-3 min-w-[80px] text-center bg-slate-100/80 border-r border-slate-200">
                  Rata NH
                </th>
                <th className="px-2 py-3 min-w-[78px] text-center border-r border-slate-200">
                  ASTS
                </th>
                <th className="px-2 py-3 min-w-[78px] text-center border-r border-slate-200">
                  ASAS
                </th>
                <th className="px-3 py-3 min-w-[96px] text-center bg-blue-50/70 text-blue-900 border-r border-slate-200">
                  Nilai Akhir
                </th>
                <th className="px-3 py-3 min-w-[116px] text-center">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {activeClass.students.map((stu, rowIdx) => {
                const entry = sheet?.gradesByStudent?.[stu.id] ?? DEFAULT_SCORE_ENTRY();
                const res = computedResults[stu.id];
                const displayNhAvg = sheet?.katrolQuick?.enabled
                  ? res?.effectiveNhAvg ?? null
                  : res?.rawNhAvg ?? null;

                return (
                  <tr key={stu.id} className="hover:bg-slate-50/60">
                    <td className="px-2.5 py-2 text-center text-slate-500 border-r border-slate-200 tabular-nums">
                      {rowIdx + 1}
                    </td>
                    <td className="px-3 py-2 font-semibold text-slate-900 sticky left-0 bg-white z-10 border-r border-slate-200 truncate max-w-[220px]">
                      {stu.name}
                    </td>

                    {editableCols.map((colDef, colIdx) => {
                      const cellKey = `${stu.id}_${colDef.key}`;
                      const rawVal =
                        colDef.type === 'nh' && colDef.nhIdx !== undefined
                          ? entry.nh[colDef.nhIdx]
                          : colDef.type === 'asts'
                          ? entry.asts
                          : entry.asas;
                      const isEmpty = rawVal === null || rawVal === undefined;
                      const isBelowKktp = !isEmpty && rawVal < subject.kktp;
                      const displayVal =
                        editingCell?.key === cellKey
                          ? editingCell.value
                          : isEmpty
                          ? ''
                          : String(rawVal);

                      const cellNode = (
                        <td
                          key={colDef.key}
                          className={`p-1 border-r border-slate-100 ${
                            isEmpty ? 'bg-slate-50/70' : ''
                          }`}
                        >
                          <input
                            ref={(el) => {
                              cellRefs.current[`${rowIdx}_${colIdx}`] = el;
                            }}
                            type="text"
                            inputMode="decimal"
                            aria-label={`${colDef.label} untuk ${stu.name}`}
                            value={displayVal}
                            placeholder="–"
                            onFocus={() =>
                              setEditingCell({
                                key: cellKey,
                                value: isEmpty ? '' : String(rawVal),
                              })
                            }
                            onChange={(e) =>
                              handleCellChange(cellKey, stu.id, colDef, e.target.value)
                            }
                            onBlur={(e) => handleCellBlur(stu.id, colDef, e.target.value)}
                            onPaste={(e) => handleGridPaste(e, rowIdx, colIdx)}
                            onKeyDown={(e) => handleKeyDown(e, rowIdx, colIdx)}
                            className={`w-full text-center py-1.5 px-1 rounded font-mono text-xs sm:text-sm tabular-nums focus:outline-none focus:ring-2 focus:ring-blue-600 focus:bg-white ${
                              isEmpty
                                ? 'bg-transparent text-slate-400 placeholder:text-slate-300'
                                : isBelowKktp
                                ? 'bg-red-50/70 text-red-700 font-semibold'
                                : 'bg-white text-slate-900 font-medium'
                            }`}
                          />
                        </td>
                      );

                      if (colDef.type === 'asts') {
                        return (
                          <React.Fragment key={`wrap_${colDef.key}`}>
                            <td className="px-2.5 py-2 text-center font-mono font-semibold text-slate-800 bg-slate-50 border-r border-slate-200 tabular-nums">
                              {formatScoreDisplay(displayNhAvg, rounding)}
                            </td>
                            {cellNode}
                          </React.Fragment>
                        );
                      }

                      return cellNode;
                    })}

                    <td className="px-3 py-2 text-center font-mono font-bold text-slate-900 bg-blue-50/50 border-r border-slate-200 tabular-nums">
                      <span>{formatScoreDisplay(res?.finalScore ?? null, rounding)}</span>
                      {res?.isKatrolApplied && (
                        <span className="block text-[11px] font-medium text-blue-700">
                          (awal {formatScoreDisplay(res.rawFinal, rounding)})
                        </span>
                      )}
                    </td>

                    <td className="px-3 py-2 text-center text-xs font-semibold whitespace-nowrap">
                      {res?.tuntas === null ? (
                        <span className="text-slate-400">Belum Dinilai</span>
                      ) : res?.tuntas ? (
                        <span className="text-emerald-700">
                          Tuntas ({res.predikat})
                        </span>
                      ) : (
                        <span className="text-red-600">
                          Remedial ({res?.predikat})
                        </span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      <ConfirmDialog
        open={showBatchClearConfirm}
        title={`Kosongkan Kolom ${selectedBatchColLabel}?`}
        description={`Semua nilai siswa pada kolom ${selectedBatchColLabel} untuk mata pelajaran ${subject.name} akan dihapus.`}
        confirmLabel="Ya, Kosongkan Kolom"
        onConfirm={handleConfirmClearColumn}
        onCancel={() => setShowBatchClearConfirm(false)}
      />

      <ConfirmDialog
        open={showSheetBackupConfirm}
        variant="primary"
        busy={isSheetBusy}
        title="Buat Backup Google Sheets di Drive?"
        description={`Aplikasi akan membuat 1 file Google Sheets baru di Google Drive akun ${
          userEmail || 'Google terdaftar Anda'
        } berisi Identitas Sekolah, Identitas Siswa, Leger & Peringkat, serta ${
          activeClass.subjects.length
        } sheet nilai terpisah per mata pelajaran untuk ${activeClass.meta.name}.`}
        confirmLabel="Ya, Buat Google Sheets"
        onConfirm={handleConfirmBackupSheets}
        onCancel={() => setShowSheetBackupConfirm(false)}
      />

      <ExcelImportModal
        open={showExcelScoreModal}
        mode="scores"
        students={activeClass.students}
        subject={subject}
        onApplyScores={handleApplyExcelScores}
        onClose={() => setShowExcelScoreModal(false)}
        onNotify={onNotify}
      />

      <ConfirmDialog
        open={Boolean(pendingSheetPull)}
        variant="primary"
        title="Terapkan Perubahan dari Google Sheets?"
        description={
          pendingSheetPull
            ? `Sumber: "${pendingSheetPull.title}". Perubahan terdeteksi: ${formatSheetSyncSummary(
                pendingSheetPull.diff
              )}. Data nilai dan kelas aktif akan diperbarui.`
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
