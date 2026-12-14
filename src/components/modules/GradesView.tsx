import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowDownToLine,
  ArrowUpDown,
  Award,
  BookOpen,
  Eraser,
  ExternalLink,
  FileSpreadsheet,
  FileUp,
  Info,
  SlidersHorizontal,
  Sparkles,
  Trophy,
  Wand2,
} from 'lucide-react';
import { getWorkspaceAccessToken } from '../../services/firebase';
import {
  createFullDatabaseGoogleSheet,
  readAndParseGoogleSheet,
  type SheetExportResult,
} from '../../services/googleWorkspace';
import type {
  AssessmentColumnKey,
  ClassBundle,
  ReverseGradingConfig,
  StudentScoreEntry,
  SubjectScoreSheet,
} from '../../types/nilai';
import {
  computeClassRanks,
  computeSubjectRankMap,
  computeSubjectResultsForClass,
  DEFAULT_KATROL_FINAL,
  DEFAULT_KATROL_QUICK,
  DEFAULT_SCORE_ENTRY,
  formatScoreDisplay,
  parseScoreInput,
  roundScore,
} from '../../utils/calculations';
import type { ParsedScoreImportRow } from '../../utils/excelImport';
import {
  DEFAULT_REVERSE_GRADING,
  recalculateReverseGradingSheet,
  solveReverseGradingForStudent,
  type ReverseSolveResult,
} from '../../utils/reverseGrading';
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
  canUseGoogleWorkspace?: boolean;
  onUpdateScoreSheet: (subjectId: string, sheet: SubjectScoreSheet) => void;
  onApplyClassBundle: (bundle: ClassBundle) => void;
  onRequestGoogleSignIn: () => Promise<string | null>;
  onNotify: (type: 'success' | 'error' | 'info', message: string) => void;
}

export function GradesView({
  activeClass,
  userEmail,
  canUseGoogleWorkspace = false,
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
  const [batchReverseTargetInput, setBatchReverseTargetInput] = useState<string>('75');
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

  // Rapot card sorting & rank badge visibility
  const [rapotSortMode, setRapotSortMode] = useState<'order' | 'rank'>('order');

  const cellRefs = useRef<Record<string, HTMLInputElement | null>>({});
  const targetRefs = useRef<Record<number, HTMLInputElement | null>>({});

  useEffect(() => {
    if (!activeClass.subjects.some((s) => s.id === selectedSubjectId)) {
      setSelectedSubjectId(activeClass.subjects[0]?.id ?? '');
      setEditingCell(null);
    }
  }, [activeClass.subjects, selectedSubjectId]);

  useEffect(() => {
    setCreatedSheet(null);
    setEditingCell(null);
  }, [activeClass.meta.id]);

  const subject =
    activeClass.subjects.find((s) => s.id === selectedSubjectId) ??
    activeClass.subjects[0] ??
    null;

  const sheet: SubjectScoreSheet | undefined = subject
    ? activeClass.scores[subject.id]
    : undefined;

  const reverseConfig: ReverseGradingConfig = useMemo(() => {
    const kktp = subject?.kktp ?? 75;
    return sheet?.reverseGrading ?? DEFAULT_REVERSE_GRADING(kktp);
  }, [sheet?.reverseGrading, subject?.kktp]);

  useEffect(() => {
    if (!subject) return;
    const baseTarget =
      sheet?.reverseGrading?.defaultTarget ?? subject.kktp ?? 75;
    setBatchReverseTargetInput(String(baseTarget));
  }, [subject?.id, subject?.kktp, sheet?.reverseGrading?.defaultTarget]);

  const enabledNhIndices = useMemo(() => {
    if (!subject) return [];
    return subject.nhColumns
      .map((col, idx) => ({ col, idx }))
      .filter((item) => item.col.enabled);
  }, [subject]);

  const editableCols = useMemo(() => {
    const cols: {
      type: 'nh' | 'asts' | 'asas';
      nhIdx?: number;
      key: string;
      assessmentKey: AssessmentColumnKey;
      label: string;
    }[] = enabledNhIndices.map((item) => ({
      type: 'nh',
      nhIdx: item.idx,
      key: `nh_${item.idx}`,
      assessmentKey: `NH${item.idx + 1}` as AssessmentColumnKey,
      label: item.col.label || item.col.key,
    }));
    cols.push({
      type: 'asts',
      key: 'asts',
      assessmentKey: 'ASTS',
      label: 'ASTS',
    });
    cols.push({
      type: 'asas',
      key: 'asas',
      assessmentKey: 'ASAS',
      label: 'ASAS',
    });
    return cols;
  }, [enabledNhIndices]);

  useEffect(() => {
    if (!editableCols.some((c) => c.key === batchTargetCol)) {
      setBatchTargetCol('asts');
    }
  }, [editableCols, batchTargetCol]);

  const computedResults = useMemo(() => {
    if (!subject) return {};
    return computeSubjectResultsForClass(
      activeClass.students,
      subject,
      sheet,
      activeClass.meta.gradingConfig
    );
  }, [activeClass.students, activeClass.meta.gradingConfig, subject, sheet]);

  const activeSubjectRankMap = useMemo(() => {
    if (!subject) return new Map<string, number>();
    return computeSubjectRankMap(activeClass.students, computedResults);
  }, [activeClass.students, computedResults, subject]);

  const rapotSummary = useMemo(() => {
    const subjects = activeClass.subjects;
    const students = activeClass.students;
    const config = activeClass.meta.gradingConfig;

    const perSubject = subjects.map((subj) => {
      const results = computeSubjectResultsForClass(
        students,
        subj,
        activeClass.scores[subj.id],
        config
      );
      const ranks = computeSubjectRankMap(students, results);
      return { subject: subj, results, ranks };
    });

    const studentRows = students.map((stu, idx) => {
      let total = 0;
      let scoredCount = 0;
      const bySubject: Record<
        string,
        {
          finalScore: number | null;
          rank: number | undefined;
          tuntas: boolean | null;
          predikat: string;
        }
      > = {};

      for (const item of perSubject) {
        const res = item.results[stu.id];
        const finalScore = res?.finalScore ?? null;
        if (finalScore !== null) {
          total += finalScore;
          scoredCount++;
        }
        bySubject[item.subject.id] = {
          finalScore,
          rank: item.ranks.get(stu.id),
          tuntas: res?.tuntas ?? null,
          predikat: res?.predikat ?? '-',
        };
      }

      const avg = scoredCount > 0 ? total / scoredCount : 0;
      return {
        student: stu,
        orderNo: idx + 1,
        bySubject,
        total,
        avg,
        scoredCount,
      };
    });

    const rapotRankMap = computeClassRanks(
      studentRows.map((r) => ({
        id: r.student.id,
        avg: r.avg,
        count: r.scoredCount,
      }))
    );

    const rowsWithRank = studentRows.map((r) => ({
      ...r,
      rapotRank: rapotRankMap.get(r.student.id),
    }));

    const scoredAvgs = rowsWithRank
      .filter((r) => r.scoredCount > 0)
      .map((r) => r.avg);
    const classAvg =
      scoredAvgs.length > 0
        ? scoredAvgs.reduce((acc, v) => acc + v, 0) / scoredAvgs.length
        : null;

    return {
      rows: rowsWithRank,
      rankedCount: scoredAvgs.length,
      classAvg,
    };
  }, [
    activeClass.subjects,
    activeClass.students,
    activeClass.scores,
    activeClass.meta.gradingConfig,
  ]);

  const reverseDiagnostics = useMemo(() => {
    const byStudent: Record<string, ReverseSolveResult> = {};
    let unachievableCount = 0;
    let missingManualCount = 0;
    let okCount = 0;
    let noAutoCount = 0;

    if (!subject || !reverseConfig.enabled) {
      return {
        byStudent,
        unachievableCount,
        missingManualCount,
        okCount,
        noAutoCount,
      };
    }

    for (const stu of activeClass.students) {
      const entry = sheet?.gradesByStudent?.[stu.id] ?? DEFAULT_SCORE_ENTRY();
      const res = solveReverseGradingForStudent({
        studentId: stu.id,
        subject,
        entry,
        targetScore: entry.reverseTarget,
        manualCols: reverseConfig.manualCols,
        config: activeClass.meta.gradingConfig,
      });
      byStudent[stu.id] = res;
      if (res.status === 'ok') okCount++;
      else if (res.status === 'unachievable') unachievableCount++;
      else if (res.status === 'missing_manual') missingManualCount++;
      else if (res.status === 'no_auto') noAutoCount++;
    }

    return {
      byStudent,
      unachievableCount,
      missingManualCount,
      okCount,
      noAutoCount,
    };
  }, [
    subject,
    reverseConfig.enabled,
    reverseConfig.manualCols,
    activeClass.students,
    activeClass.meta.gradingConfig,
    sheet?.gradesByStudent,
  ]);

  if (!subject || activeClass.students.length === 0) {
    return (
      <div className="bg-white dark:bg-[#111A2E] rounded-2xl border border-slate-200/85 dark:border-slate-800 py-14 px-6 text-center shadow-xs">
        <Info className="w-10 h-10 text-slate-300 dark:text-slate-600 mx-auto mb-3" />
        <h2 className="text-base font-bold text-slate-800 dark:text-slate-100">
          Siapkan Data Siswa & Mata Pelajaran
        </h2>
        <p className="text-sm text-slate-500 dark:text-slate-400 mt-1 max-w-md mx-auto">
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
      reverseGrading: DEFAULT_REVERSE_GRADING(subject.kktp),
    };

  const applyReverseToEntryIfActive = (
    studentId: string,
    draftEntry: StudentScoreEntry,
    activeReverseCfg: ReverseGradingConfig
  ): StudentScoreEntry => {
    if (
      !activeReverseCfg.enabled ||
      draftEntry.reverseTarget === null ||
      draftEntry.reverseTarget === undefined
    ) {
      return draftEntry;
    }
    return solveReverseGradingForStudent({
      studentId,
      subject,
      entry: draftEntry,
      targetScore: draftEntry.reverseTarget,
      manualCols: activeReverseCfg.manualCols,
      config: activeClass.meta.gradingConfig,
    }).nextEntry;
  };

  const commitCellValue = (
    studentId: string,
    col: { type: 'nh' | 'asts' | 'asas'; nhIdx?: number },
    parsed: number | null
  ) => {
    const currentSheet = ensureSheet();
    const activeReverseCfg =
      currentSheet.reverseGrading ?? DEFAULT_REVERSE_GRADING(subject.kktp);
    const prevEntry: StudentScoreEntry =
      currentSheet.gradesByStudent[studentId] ?? DEFAULT_SCORE_ENTRY();
    const prevValue =
      col.type === 'nh' && col.nhIdx !== undefined
        ? prevEntry.nh[col.nhIdx]
        : col.type === 'asts'
        ? prevEntry.asts
        : prevEntry.asas;
    if (prevValue === parsed) {
      return;
    }

    const draftEntry: StudentScoreEntry = {
      nh: [...prevEntry.nh],
      asts: prevEntry.asts,
      asas: prevEntry.asas,
      reverseTarget: prevEntry.reverseTarget,
      reverseAutoCols: prevEntry.reverseAutoCols
        ? [...prevEntry.reverseAutoCols]
        : undefined,
    };
    if (col.type === 'nh' && col.nhIdx !== undefined) {
      draftEntry.nh[col.nhIdx] = parsed;
    } else if (col.type === 'asts') {
      draftEntry.asts = parsed;
    } else if (col.type === 'asas') {
      draftEntry.asas = parsed;
    }

    const nextEntry = applyReverseToEntryIfActive(
      studentId,
      draftEntry,
      activeReverseCfg
    );

    onUpdateScoreSheet(subject.id, {
      ...currentSheet,
      reverseGrading: activeReverseCfg,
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

  const handleToggleReverseGrading = () => {
    const currentSheet = ensureSheet();
    const prevReverse =
      currentSheet.reverseGrading ?? DEFAULT_REVERSE_GRADING(subject.kktp);
    const nextEnabled = !prevReverse.enabled;
    const nextReverse: ReverseGradingConfig = {
      ...prevReverse,
      enabled: nextEnabled,
    };

    if (nextEnabled) {
      const { nextSheet } = recalculateReverseGradingSheet({
        students: activeClass.students,
        subject,
        sheet: { ...currentSheet, reverseGrading: nextReverse },
        config: activeClass.meta.gradingConfig,
      });
      onUpdateScoreSheet(subject.id, nextSheet);
      onNotify(
        'info',
        `Perhitungan Nilai Terbalik diaktifkan untuk ${subject.name}.`
      );
    } else {
      onUpdateScoreSheet(subject.id, {
        ...currentSheet,
        reverseGrading: nextReverse,
      });
      onNotify(
        'info',
        `Perhitungan Nilai Terbalik dinonaktifkan. Mode input reguler aktif kembali.`
      );
    }
    setEditingCell(null);
  };

  const handleToggleManualCol = (colKey: AssessmentColumnKey) => {
    const currentSheet = ensureSheet();
    const prevReverse =
      currentSheet.reverseGrading ?? DEFAULT_REVERSE_GRADING(subject.kktp);
    const exists = prevReverse.manualCols.includes(colKey);
    const nextManualCols = exists
      ? prevReverse.manualCols.filter((c) => c !== colKey)
      : [...prevReverse.manualCols, colKey];

    const { nextSheet } = recalculateReverseGradingSheet({
      students: activeClass.students,
      subject,
      sheet: {
        ...currentSheet,
        reverseGrading: {
          ...prevReverse,
          enabled: true,
          manualCols: nextManualCols,
        },
      },
      config: activeClass.meta.gradingConfig,
    });
    onUpdateScoreSheet(subject.id, nextSheet);
    setEditingCell(null);
  };

  const handleTargetChange = (studentId: string, rawValue: string) => {
    const cellKey = `${studentId}_reverseTarget`;
    setEditingCell({ key: cellKey, value: rawValue });
    if (/^\d+[.,]$/.test(rawValue.trim())) {
      return;
    }
    const parsed = parseScoreInput(rawValue);
    const targetRounded =
      parsed !== null
        ? roundScore(parsed, activeClass.meta.gradingConfig.roundingMode)
        : null;

    const currentSheet = ensureSheet();
    const activeReverseCfg =
      currentSheet.reverseGrading ?? DEFAULT_REVERSE_GRADING(subject.kktp);
    const prevEntry =
      currentSheet.gradesByStudent[studentId] ?? DEFAULT_SCORE_ENTRY();

    const draftEntry: StudentScoreEntry = {
      nh: [...prevEntry.nh],
      asts: prevEntry.asts,
      asas: prevEntry.asas,
      reverseTarget: targetRounded,
      reverseAutoCols:
        targetRounded === null ? [] : prevEntry.reverseAutoCols,
    };

    const nextEntry = applyReverseToEntryIfActive(
      studentId,
      draftEntry,
      activeReverseCfg
    );

    onUpdateScoreSheet(subject.id, {
      ...currentSheet,
      reverseGrading: activeReverseCfg,
      gradesByStudent: {
        ...currentSheet.gradesByStudent,
        [studentId]: nextEntry,
      },
    });
  };

  const handleTargetBlur = (studentId: string, rawValue: string) => {
    const parsed = parseScoreInput(rawValue);
    const targetRounded =
      parsed !== null
        ? roundScore(parsed, activeClass.meta.gradingConfig.roundingMode)
        : null;

    const currentSheet = ensureSheet();
    const activeReverseCfg =
      currentSheet.reverseGrading ?? DEFAULT_REVERSE_GRADING(subject.kktp);
    const prevEntry =
      currentSheet.gradesByStudent[studentId] ?? DEFAULT_SCORE_ENTRY();
    if ((prevEntry.reverseTarget ?? null) === targetRounded) {
      setEditingCell(null);
      return;
    }

    const draftEntry: StudentScoreEntry = {
      nh: [...prevEntry.nh],
      asts: prevEntry.asts,
      asas: prevEntry.asas,
      reverseTarget: targetRounded,
      reverseAutoCols:
        targetRounded === null ? [] : prevEntry.reverseAutoCols,
    };

    const nextEntry = applyReverseToEntryIfActive(
      studentId,
      draftEntry,
      activeReverseCfg
    );

    onUpdateScoreSheet(subject.id, {
      ...currentSheet,
      reverseGrading: activeReverseCfg,
      gradesByStudent: {
        ...currentSheet.gradesByStudent,
        [studentId]: nextEntry,
      },
    });
    setEditingCell(null);
  };

  const handleApplyBatchTarget = () => {
    const parsed = parseScoreInput(batchReverseTargetInput);
    if (parsed === null) {
      onNotify('error', 'Masukkan target nilai akhir rapor antara 0–100.');
      return;
    }
    const targetRounded = roundScore(
      parsed,
      activeClass.meta.gradingConfig.roundingMode
    );
    const currentSheet = ensureSheet();
    const prevReverse =
      currentSheet.reverseGrading ?? DEFAULT_REVERSE_GRADING(subject.kktp);
    const nextGrades = { ...currentSheet.gradesByStudent };

    for (const stu of activeClass.students) {
      const prev = nextGrades[stu.id] ?? DEFAULT_SCORE_ENTRY();
      nextGrades[stu.id] = {
        nh: [...prev.nh],
        asts: prev.asts,
        asas: prev.asas,
        reverseTarget: targetRounded,
        reverseAutoCols: prev.reverseAutoCols,
      };
    }

    const { nextSheet, resultsByStudent } = recalculateReverseGradingSheet({
      students: activeClass.students,
      subject,
      sheet: {
        ...currentSheet,
        reverseGrading: {
          ...prevReverse,
          enabled: true,
          defaultTarget: targetRounded,
        },
        gradesByStudent: nextGrades,
      },
      config: activeClass.meta.gradingConfig,
    });

    onUpdateScoreSheet(subject.id, nextSheet);
    setBatchReverseTargetInput(String(targetRounded));
    setEditingCell(null);

    const resultsList = Object.values(resultsByStudent);
    const unachievable = resultsList.filter((r) => r.status === 'unachievable').length;
    const missing = resultsList.filter((r) => r.status === 'missing_manual').length;

    if (unachievable > 0 || missing > 0) {
      onNotify(
        'info',
        `Target ${targetRounded} diterapkan. ${unachievable > 0 ? `${unachievable} siswa targetnya belum dapat dicapai.` : ''} ${missing > 0 ? `${missing} siswa masih menunggu nilai manual.` : ''}`.trim()
      );
    } else {
      onNotify(
        'success',
        `Target nilai akhir ${targetRounded} diterapkan dan dihitung otomatis untuk ${activeClass.students.length} siswa.`
      );
    }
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
    const activeReverseCfg =
      currentSheet.reverseGrading ?? DEFAULT_REVERSE_GRADING(subject.kktp);
    if (
      activeReverseCfg.enabled &&
      !activeReverseCfg.manualCols.includes(col.assessmentKey)
    ) {
      onNotify(
        'error',
        `Kolom ${col.label} sedang dalam mode Otomatis. Jadikan Manual terlebih dahulu jika ingin mengisinya.`
      );
      return;
    }

    const nextGrades = { ...currentSheet.gradesByStudent };
    let filledCount = 0;

    for (const stu of activeClass.students) {
      const prev = nextGrades[stu.id] ?? DEFAULT_SCORE_ENTRY();
      const entry: StudentScoreEntry = {
        nh: [...prev.nh],
        asts: prev.asts,
        asas: prev.asas,
        reverseTarget: prev.reverseTarget,
        reverseAutoCols: prev.reverseAutoCols
          ? [...prev.reverseAutoCols]
          : undefined,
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
      nextGrades[stu.id] = applyReverseToEntryIfActive(
        stu.id,
        entry,
        activeReverseCfg
      );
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
    const activeReverseCfg =
      currentSheet.reverseGrading ?? DEFAULT_REVERSE_GRADING(subject.kktp);
    if (
      activeReverseCfg.enabled &&
      !activeReverseCfg.manualCols.includes(col.assessmentKey)
    ) {
      setShowBatchClearConfirm(false);
      onNotify(
        'error',
        `Kolom ${col.label} sedang dalam mode Otomatis. Jadikan Manual terlebih dahulu jika ingin mengosongkannya.`
      );
      return;
    }
    const nextGrades = { ...currentSheet.gradesByStudent };

    for (const stu of activeClass.students) {
      const prev = nextGrades[stu.id] ?? DEFAULT_SCORE_ENTRY();
      const entry: StudentScoreEntry = {
        nh: [...prev.nh],
        asts: prev.asts,
        asas: prev.asas,
        reverseTarget: prev.reverseTarget,
        reverseAutoCols: prev.reverseAutoCols
          ? [...prev.reverseAutoCols]
          : undefined,
      };
      if (col.type === 'nh' && col.nhIdx !== undefined) {
        entry.nh[col.nhIdx] = null;
      } else if (col.type === 'asts') {
        entry.asts = null;
      } else if (col.type === 'asas') {
        entry.asas = null;
      }
      nextGrades[stu.id] = applyReverseToEntryIfActive(
        stu.id,
        entry,
        activeReverseCfg
      );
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
    const activeReverseCfg =
      currentSheet.reverseGrading ?? DEFAULT_REVERSE_GRADING(subject.kktp);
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
        reverseTarget: prevEntry.reverseTarget,
        reverseAutoCols: prevEntry.reverseAutoCols
          ? [...prevEntry.reverseAutoCols]
          : undefined,
      };
      const cells = line.split('\t');
      cells.forEach((cellVal, cOffset) => {
        const targetCol = startCol + cOffset;
        if (targetCol >= editableCols.length) return;
        const colDef = editableCols[targetCol];
        if (
          activeReverseCfg.enabled &&
          !activeReverseCfg.manualCols.includes(colDef.assessmentKey)
        ) {
          return;
        }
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
      nextGradesByStudent[student.id] = applyReverseToEntryIfActive(
        student.id,
        entry,
        activeReverseCfg
      );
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
    const activeReverseCfg =
      currentSheet.reverseGrading ?? DEFAULT_REVERSE_GRADING(subject.kktp);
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
      const mergedEntry: StudentScoreEntry = {
        nh: mergedNh,
        asts: row.entry.asts !== null ? row.entry.asts : prev.asts,
        asas: row.entry.asas !== null ? row.entry.asas : prev.asas,
        reverseTarget: prev.reverseTarget,
        reverseAutoCols: prev.reverseAutoCols
          ? [...prev.reverseAutoCols]
          : undefined,
      };
      nextGrades[row.matchedStudentId] = applyReverseToEntryIfActive(
        row.matchedStudentId,
        mergedEntry,
        activeReverseCfg
      );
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

  const sortedRapotRows =
    rapotSortMode === 'rank'
      ? [...rapotSummary.rows].sort((a, b) => {
          if (a.rapotRank !== undefined && b.rapotRank !== undefined) {
            if (a.rapotRank !== b.rapotRank) return a.rapotRank - b.rapotRank;
          } else if (a.rapotRank !== undefined) {
            return -1;
          } else if (b.rapotRank !== undefined) {
            return 1;
          }
          return a.orderNo - b.orderNo;
        })
      : rapotSummary.rows;

  return (
    <div className="space-y-4">
      {/* Subject Selector & Backup / Import Bar */}
      <div className="bg-white dark:bg-[#111A2E] rounded-2xl border border-slate-200/85 dark:border-slate-800 p-4 shadow-xs flex flex-col xl:flex-row xl:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5 min-w-0">
          {activeClass.subjects.map((s) => (
            <button
              key={s.id}
              type="button"
              onClick={() => {
                setSelectedSubjectId(s.id);
                setEditingCell(null);
              }}
              className={`px-3.5 py-2 rounded-xl text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap shrink-0 ${
                s.id === subject.id
                  ? 'bg-[#0F172A] dark:bg-blue-600 text-white shadow-xs'
                  : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-200/80 dark:hover:bg-slate-700'
              }`}
            >
              {s.name}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600 dark:text-slate-400 tabular-nums shrink-0">
          <span className="whitespace-nowrap">
            KKTP <strong className="text-slate-900 dark:text-slate-100">{subject.kktp}</strong>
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
              <span className="font-semibold text-blue-700 dark:text-blue-400 whitespace-nowrap">Katrol Aktif</span>
            </>
          )}
          <button
            type="button"
            role="switch"
            aria-checked={reverseConfig.enabled}
            onClick={handleToggleReverseGrading}
            className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
              reverseConfig.enabled
                ? 'bg-blue-700 border-blue-700 text-white hover:bg-blue-800 dark:bg-blue-600 dark:border-blue-600 dark:hover:bg-blue-500'
                : 'bg-white dark:bg-slate-900 border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800'
            }`}
          >
            <SlidersHorizontal className="w-3.5 h-3.5" />
            Nilai Terbalik: {reverseConfig.enabled ? 'Aktif' : 'Nonaktif'}
          </button>
          <button
            type="button"
            onClick={() => setShowExcelScoreModal(true)}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 text-xs font-semibold hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
          >
            <FileUp className="w-3.5 h-3.5 text-blue-700 dark:text-blue-400" />
            Impor Excel
          </button>
          {canUseGoogleWorkspace && (
            <button
              type="button"
              disabled={isSheetBusy}
              onClick={() => setShowSheetBackupConfirm(true)}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-emerald-700 text-white text-xs font-semibold hover:bg-emerald-800 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
            >
              <FileSpreadsheet className="w-3.5 h-3.5" />
              Backup Google Sheets
            </button>
          )}
        </div>
      </div>

      {reverseConfig.enabled && (
        <div className="bg-sky-50/75 dark:bg-sky-950/35 border border-sky-200 dark:border-sky-800/70 rounded-2xl p-4 shadow-xs space-y-3">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
                <Sparkles className="w-4 h-4 text-blue-700 dark:text-blue-400 shrink-0" />
                Mode Perhitungan Nilai Terbalik Aktif
              </h3>
              <p className="text-xs text-slate-600 dark:text-slate-300 mt-0.5">
                Pilih komponen yang diisi manual, lalu tentukan <strong>Target Rapor</strong> per siswa atau secara massal. Komponen lain dihitung otomatis secara merata dengan variasi wajar.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <label
                htmlFor="reverse-batch-target"
                className="text-xs font-semibold text-slate-800 dark:text-slate-200 whitespace-nowrap"
              >
                Target Massal:
              </label>
              <input
                id="reverse-batch-target"
                type="text"
                inputMode="decimal"
                value={batchReverseTargetInput}
                onChange={(e) => setBatchReverseTargetInput(e.target.value)}
                className="w-20 rounded-xl border border-sky-300 dark:border-sky-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-xs font-mono text-center font-semibold text-slate-900 dark:text-slate-100 tabular-nums focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
              <button
                type="button"
                onClick={handleApplyBatchTarget}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-blue-700 dark:bg-blue-600 text-white text-xs font-semibold hover:bg-blue-800 dark:hover:bg-blue-500 transition-colors whitespace-nowrap shrink-0"
              >
                Terapkan ke Semua Siswa
              </button>
            </div>
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pt-2 border-t border-sky-200/80 dark:border-sky-800/60">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-xs font-semibold text-slate-800 dark:text-slate-200 mr-1 whitespace-nowrap">
                Komponen Manual:
              </span>
              {editableCols.map((colDef) => {
                const isManual = reverseConfig.manualCols.includes(
                  colDef.assessmentKey
                );
                return (
                  <button
                    key={colDef.key}
                    type="button"
                    onClick={() => handleToggleManualCol(colDef.assessmentKey)}
                    className={`px-2.5 py-1 rounded-md border text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                      isManual
                        ? 'bg-[#0F172A] dark:bg-slate-700 border-[#0F172A] dark:border-slate-500 text-white'
                        : 'bg-white dark:bg-slate-900 border-sky-300 dark:border-sky-700 text-blue-800 dark:text-sky-300 hover:bg-sky-100/70 dark:hover:bg-sky-900/50'
                    }`}
                    title={
                      isManual
                        ? `${colDef.label}: diisi manual (klik untuk jadikan Otomatis)`
                        : `${colDef.label}: dihitung otomatis (klik untuk jadikan Manual)`
                    }
                  >
                    {colDef.label} · {isManual ? 'Manual' : 'Otomatis'}
                  </button>
                );
              })}
            </div>

            <div className="flex items-center gap-3 text-[11px] text-slate-700 dark:text-slate-300 tabular-nums shrink-0">
              <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
                <span className="inline-block w-3 h-3 rounded bg-sky-100 dark:bg-sky-900/80 border border-sky-300 dark:border-sky-600" />
                Otomatis
              </span>
              <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
                <span className="inline-block w-3 h-3 rounded bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-600" />
                Manual
              </span>
            </div>
          </div>

          {(reverseDiagnostics.unachievableCount > 0 ||
            reverseDiagnostics.missingManualCount > 0 ||
            reverseDiagnostics.noAutoCount > 0 ||
            isKatrolAny) && (
            <div className="flex flex-col gap-1.5 pt-1 text-xs">
              {reverseDiagnostics.unachievableCount > 0 && (
                <div className="flex items-center gap-2 rounded-lg border border-amber-300 dark:border-amber-700/70 bg-amber-50 dark:bg-amber-950/50 px-3 py-2 text-amber-950 dark:text-amber-200 font-medium">
                  <AlertTriangle className="w-4 h-4 text-amber-700 dark:text-amber-400 shrink-0" />
                  <span>
                    <strong>Peringatan:</strong> {reverseDiagnostics.unachievableCount} siswa memiliki target nilai yang tidak dapat dicapai dengan nilai manual saat ini (nilai otomatis dibatasi pada rentang 0–100).
                  </span>
                </div>
              )}
              {reverseDiagnostics.missingManualCount > 0 && (
                <div className="flex items-center gap-2 rounded-lg border border-blue-200 dark:border-blue-800/70 bg-white/90 dark:bg-slate-900/80 px-3 py-2 text-slate-700 dark:text-slate-300">
                  <Info className="w-4 h-4 text-blue-700 dark:text-blue-400 shrink-0" />
                  <span>
                    {reverseDiagnostics.missingManualCount} siswa menunggu pengisian seluruh komponen manual sebelum komponen otomatis dihitung.
                  </span>
                </div>
              )}
              {reverseDiagnostics.noAutoCount > 0 && (
                <div className="flex items-center gap-2 rounded-lg border border-amber-300 dark:border-amber-700/70 bg-amber-50 dark:bg-amber-950/50 px-3 py-2 text-amber-950 dark:text-amber-200">
                  <AlertTriangle className="w-4 h-4 text-amber-700 dark:text-amber-400 shrink-0" />
                  <span>
                    Semua komponen saat ini dipilih sebagai Manual. Sisakan minimal 1 komponen Otomatis agar sistem dapat menghitung nilai.
                  </span>
                </div>
              )}
              {isKatrolAny && (
                <div className="flex items-center gap-2 rounded-lg border border-blue-200 dark:border-blue-800/70 bg-white/90 dark:bg-slate-900/80 px-3 py-2 text-slate-700 dark:text-slate-300">
                  <Info className="w-4 h-4 text-blue-700 dark:text-blue-400 shrink-0" />
                  <span>
                    Katrol nilai aktif pada mapel ini: Nilai Terbalik menargetkan nilai akhir murni sebelum penyesuaian katrol.
                  </span>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {canUseGoogleWorkspace && createdSheet && (
        <div className="bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800/70 rounded-2xl px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-xs sm:text-sm text-emerald-950 dark:text-emerald-200">
          <span>
            Google Sheets aktif: <strong>{createdSheet.title}</strong> (input/edit nilai di Sheets lalu tarik kembali ke sini).
          </span>
          <div className="flex flex-wrap items-center gap-2">
            <a
              href={createdSheet.spreadsheetUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-white dark:bg-slate-900 border border-emerald-300 dark:border-emerald-700 text-emerald-800 dark:text-emerald-300 text-xs font-semibold hover:bg-emerald-100/60 dark:hover:bg-emerald-900/40 whitespace-nowrap shrink-0"
            >
              Buka Google Sheets <ExternalLink className="w-3.5 h-3.5" />
            </a>
            <button
              type="button"
              disabled={isSheetBusy}
              onClick={handlePreviewPullFromCreatedSheet}
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-blue-700 dark:bg-blue-600 text-white text-xs font-semibold hover:bg-blue-800 dark:hover:bg-blue-500 disabled:opacity-50 whitespace-nowrap shrink-0"
            >
              <ArrowDownToLine className="w-3.5 h-3.5" />
              Tarik Edit dari Sheets
            </button>
          </div>
        </div>
      )}

      {/* Quick Column Tools & Helper Banner */}
      <div className="bg-white dark:bg-[#111A2E] rounded-2xl border border-slate-200/85 dark:border-slate-800 p-3.5 shadow-xs flex flex-col xl:flex-row xl:items-center justify-between gap-3">
        <div className="text-xs text-slate-600 dark:text-slate-400">
          Navigasi panah / <span className="font-semibold text-slate-800 dark:text-slate-200">Enter</span> seperti spreadsheet · Mendukung desimal (<span className="font-mono">85.5</span>) &amp; tempel massal dari Excel.
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <label htmlFor="batch-col-select" className="sr-only">
            Pilih kolom untuk aksi cepat
          </label>
          <select
            id="batch-col-select"
            value={batchTargetCol}
            onChange={(e) => setBatchTargetCol(e.target.value)}
            className="rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-blue-600"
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
            className="w-16 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-xs font-mono text-center text-slate-900 dark:text-slate-100 tabular-nums focus:outline-none focus:ring-2 focus:ring-blue-600"
          />

          <button
            type="button"
            onClick={handleBatchFillEmpty}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#0F172A] dark:bg-blue-600 text-white text-xs font-semibold hover:bg-slate-800 dark:hover:bg-blue-500 transition-colors whitespace-nowrap shrink-0"
          >
            <Wand2 className="w-3.5 h-3.5" />
            Isi Sel Kosong
          </button>

          <button
            type="button"
            onClick={() => setShowBatchClearConfirm(true)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 text-xs font-semibold hover:bg-red-50 dark:hover:bg-red-950/50 hover:text-red-700 dark:hover:text-red-400 hover:border-red-200 dark:hover:border-red-800/70 transition-colors whitespace-nowrap shrink-0"
          >
            <Eraser className="w-3.5 h-3.5" />
            Kosongkan Kolom
          </button>
        </div>
      </div>

      {/* Spreadsheet Grade Grid */}
      <div className="bg-white dark:bg-[#111A2E] rounded-2xl border border-slate-200/85 dark:border-slate-800 overflow-hidden shadow-xs">
        <div className="overflow-x-auto">
          <table className="w-full text-xs sm:text-sm text-left border-collapse">
            <thead className="bg-[#F8FAFC] dark:bg-[#17223B] border-b border-slate-200 dark:border-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200">
              <tr>
                <th className="px-2.5 py-3 w-11 text-center border-r border-slate-200 dark:border-slate-800">
                  No
                </th>
                <th className="px-3 py-3 min-w-[200px] sticky left-0 bg-[#F8FAFC] dark:bg-[#17223B] z-20 border-r border-slate-200 dark:border-slate-800">
                  Nama Siswa
                </th>
                {enabledNhIndices.map(({ col }) => {
                  const colKey = col.key as AssessmentColumnKey;
                  const isManual = reverseConfig.manualCols.includes(colKey);
                  return (
                    <th
                      key={col.key}
                      className="px-2 py-3 min-w-[82px] text-center border-r border-slate-200 dark:border-slate-800"
                      title={col.tp || col.label}
                    >
                      <div className="font-bold text-slate-800 dark:text-slate-100">{col.label}</div>
                      <div className="text-[11px] font-normal text-slate-400 dark:text-slate-400">
                        {col.key}
                        {reverseConfig.enabled && (
                          <span
                            className={`ml-1 font-semibold ${
                              isManual ? 'text-slate-600 dark:text-slate-300' : 'text-blue-700 dark:text-sky-400'
                            }`}
                          >
                            · {isManual ? 'M' : 'Auto'}
                          </span>
                        )}
                      </div>
                    </th>
                  );
                })}
                <th className="px-2.5 py-3 min-w-[80px] text-center bg-slate-100/80 dark:bg-slate-800/80 border-r border-slate-200 dark:border-slate-800">
                  Rata NH
                </th>
                <th className="px-2 py-3 min-w-[82px] text-center border-r border-slate-200 dark:border-slate-800">
                  <div>ASTS</div>
                  {reverseConfig.enabled && (
                    <div
                      className={`text-[10px] font-semibold ${
                        reverseConfig.manualCols.includes('ASTS')
                          ? 'text-slate-600 dark:text-slate-300'
                          : 'text-blue-700 dark:text-sky-400'
                      }`}
                    >
                      {reverseConfig.manualCols.includes('ASTS') ? 'Manual' : 'Otomatis'}
                    </div>
                  )}
                </th>
                <th className="px-2 py-3 min-w-[82px] text-center border-r border-slate-200 dark:border-slate-800">
                  <div>ASAS</div>
                  {reverseConfig.enabled && (
                    <div
                      className={`text-[10px] font-semibold ${
                        reverseConfig.manualCols.includes('ASAS')
                          ? 'text-slate-600 dark:text-slate-300'
                          : 'text-blue-700 dark:text-sky-400'
                      }`}
                    >
                      {reverseConfig.manualCols.includes('ASAS') ? 'Manual' : 'Otomatis'}
                    </div>
                  )}
                </th>
                {reverseConfig.enabled && (
                  <th className="px-2.5 py-3 min-w-[96px] text-center bg-sky-100/70 dark:bg-sky-950/60 text-slate-900 dark:text-sky-100 border-r border-slate-200 dark:border-slate-800">
                    <div>Target Rapor</div>
                    <div className="text-[10px] font-normal text-blue-700 dark:text-sky-400">
                      0–100
                    </div>
                  </th>
                )}
                <th className="px-3 py-3 min-w-[96px] text-center bg-blue-50/70 dark:bg-blue-950/60 text-blue-900 dark:text-blue-200 border-r border-slate-200 dark:border-slate-800">
                  Nilai Akhir
                </th>
                <th className="px-2.5 py-3 min-w-[84px] text-center bg-amber-50/60 dark:bg-amber-950/35 text-amber-900 dark:text-amber-200 border-r border-slate-200 dark:border-slate-800">
                  Rank Mapel
                </th>
                <th className="px-3 py-3 min-w-[136px] text-center">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
              {activeClass.students.map((stu, rowIdx) => {
                const entry = sheet?.gradesByStudent?.[stu.id] ?? DEFAULT_SCORE_ENTRY();
                const res = computedResults[stu.id];
                const subjectRank = activeSubjectRankMap.get(stu.id);
                const revDiag = reverseDiagnostics.byStudent[stu.id];
                const displayNhAvg = sheet?.katrolQuick?.enabled
                  ? res?.effectiveNhAvg ?? null
                  : res?.rawNhAvg ?? null;

                const targetKey = `${stu.id}_reverseTarget`;
                const targetVal = entry.reverseTarget;
                const targetDisplay =
                  editingCell?.key === targetKey
                    ? editingCell.value
                    : targetVal !== null && targetVal !== undefined
                    ? String(targetVal)
                    : '';

                return (
                  <tr key={stu.id} className="hover:bg-slate-50/60 dark:hover:bg-slate-800/40">
                    <td className="px-2.5 py-2 text-center text-slate-500 dark:text-slate-400 border-r border-slate-200 dark:border-slate-800 tabular-nums">
                      {rowIdx + 1}
                    </td>
                    <td className="px-3 py-2 font-semibold text-slate-900 dark:text-slate-100 sticky left-0 bg-white dark:bg-[#111A2E] z-10 border-r border-slate-200 dark:border-slate-800 truncate max-w-[220px]">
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
                      const isAutoMarked =
                        reverseConfig.enabled &&
                        !reverseConfig.manualCols.includes(colDef.assessmentKey) &&
                        Boolean(entry.reverseAutoCols?.includes(colDef.assessmentKey)) &&
                        !isEmpty;
                      const isAutoColumnInReverse =
                        reverseConfig.enabled &&
                        !reverseConfig.manualCols.includes(colDef.assessmentKey);

                      const displayVal =
                        editingCell?.key === cellKey
                          ? editingCell.value
                          : isEmpty
                          ? ''
                          : String(rawVal);

                      const cellNode = (
                        <td
                          key={colDef.key}
                          className={`p-1 border-r border-slate-100 dark:border-slate-800/80 ${
                            isAutoMarked
                              ? 'bg-sky-50/70 dark:bg-sky-950/35'
                              : isEmpty
                              ? 'bg-slate-50/70 dark:bg-slate-900/50'
                              : ''
                          }`}
                        >
                          <div className="relative">
                            <input
                              ref={(el) => {
                                cellRefs.current[`${rowIdx}_${colIdx}`] = el;
                              }}
                              type="text"
                              inputMode="decimal"
                              readOnly={isAutoColumnInReverse}
                              aria-label={`${colDef.label} untuk ${stu.name}${
                                isAutoMarked ? ' (nilai otomatis)' : ''
                              }`}
                              title={
                                isAutoColumnInReverse
                                  ? 'Nilai dihitung otomatis oleh Nilai Terbalik. Ubah target atau tandai kolom sebagai Manual untuk mengedit.'
                                  : undefined
                              }
                              value={displayVal}
                              placeholder="–"
                              onFocus={() => {
                                if (isAutoColumnInReverse) return;
                                setEditingCell({
                                  key: cellKey,
                                  value: isEmpty ? '' : String(rawVal),
                                });
                              }}
                              onChange={(e) => {
                                if (isAutoColumnInReverse) return;
                                handleCellChange(cellKey, stu.id, colDef, e.target.value);
                              }}
                              onBlur={(e) => {
                                if (isAutoColumnInReverse) return;
                                handleCellBlur(stu.id, colDef, e.target.value);
                              }}
                              onPaste={(e) => handleGridPaste(e, rowIdx, colIdx)}
                              onKeyDown={(e) => handleKeyDown(e, rowIdx, colIdx)}
                              className={`w-full text-center py-1.5 px-1 rounded font-mono text-xs sm:text-sm tabular-nums focus:outline-none focus:ring-2 ${
                                isAutoMarked
                                  ? 'bg-sky-50/95 dark:bg-sky-950/70 border border-sky-300 dark:border-sky-700 text-sky-950 dark:text-sky-100 font-semibold pr-8 focus:ring-blue-500 cursor-default'
                                  : isAutoColumnInReverse
                                  ? 'bg-sky-50/40 dark:bg-sky-950/25 border border-dashed border-sky-200 dark:border-sky-800 text-slate-500 dark:text-slate-400 cursor-default focus:ring-blue-400'
                                  : isEmpty
                                  ? 'bg-transparent text-slate-400 dark:text-slate-500 placeholder:text-slate-300 dark:placeholder:text-slate-600 focus:ring-blue-600 focus:bg-white dark:focus:bg-slate-900'
                                  : isBelowKktp
                                  ? 'bg-red-50/70 dark:bg-red-950/50 text-red-700 dark:text-red-300 font-semibold focus:ring-blue-600 focus:bg-white dark:focus:bg-slate-900'
                                  : 'bg-white dark:bg-slate-900/90 text-slate-900 dark:text-slate-100 font-medium focus:ring-blue-600 focus:bg-white dark:focus:bg-slate-900'
                              }`}
                            />
                            {isAutoMarked && (
                              <span
                                aria-hidden="true"
                                className="pointer-events-none absolute right-1 top-1/2 -translate-y-1/2 rounded bg-sky-200/80 dark:bg-sky-800/90 px-1 py-0.5 text-[9px] font-bold uppercase tracking-tight text-sky-950 dark:text-sky-100"
                              >
                                Auto
                              </span>
                            )}
                          </div>
                        </td>
                      );

                      if (colDef.type === 'asts') {
                        return (
                          <React.Fragment key={`wrap_${colDef.key}`}>
                            <td className="px-2.5 py-2 text-center font-mono font-semibold text-slate-800 dark:text-slate-200 bg-slate-50 dark:bg-slate-800/50 border-r border-slate-200 dark:border-slate-800 tabular-nums">
                              {formatScoreDisplay(displayNhAvg, rounding)}
                            </td>
                            {cellNode}
                          </React.Fragment>
                        );
                      }

                      return cellNode;
                    })}

                    {reverseConfig.enabled && (
                      <td
                        className={`p-1 border-r border-slate-200 dark:border-slate-800 ${
                          revDiag?.status === 'unachievable'
                            ? 'bg-amber-50 dark:bg-amber-950/40'
                            : 'bg-sky-50/40 dark:bg-sky-950/25'
                        }`}
                      >
                        <input
                          ref={(el) => {
                            targetRefs.current[rowIdx] = el;
                          }}
                          type="text"
                          inputMode="decimal"
                          aria-label={`Target nilai rapor untuk ${stu.name}`}
                          placeholder="Target"
                          value={targetDisplay}
                          onFocus={() =>
                            setEditingCell({
                              key: targetKey,
                              value:
                                targetVal !== null && targetVal !== undefined
                                  ? String(targetVal)
                                  : '',
                            })
                          }
                          onChange={(e) =>
                            handleTargetChange(stu.id, e.target.value)
                          }
                          onBlur={(e) =>
                            handleTargetBlur(stu.id, e.target.value)
                          }
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' || e.key === 'ArrowDown') {
                              e.preventDefault();
                              const nextEl =
                                targetRefs.current[
                                  Math.min(activeClass.students.length - 1, rowIdx + 1)
                                ];
                              nextEl?.focus();
                              nextEl?.select();
                            } else if (e.key === 'ArrowUp') {
                              e.preventDefault();
                              const prevEl =
                                targetRefs.current[Math.max(0, rowIdx - 1)];
                              prevEl?.focus();
                              prevEl?.select();
                            }
                          }}
                          className={`w-full text-center py-1.5 px-1 rounded font-mono text-xs sm:text-sm font-semibold tabular-nums focus:outline-none focus:ring-2 ${
                            revDiag?.status === 'unachievable'
                              ? 'bg-amber-100/80 dark:bg-amber-950/70 border border-amber-400 dark:border-amber-600 text-amber-950 dark:text-amber-200 focus:ring-amber-600'
                              : 'bg-white dark:bg-slate-900 border border-sky-300 dark:border-sky-700 text-slate-900 dark:text-slate-100 focus:ring-blue-600'
                          }`}
                        />
                      </td>
                    )}

                    <td className="px-3 py-2 text-center font-mono font-bold text-slate-900 dark:text-slate-100 bg-blue-50/50 dark:bg-blue-950/35 border-r border-slate-200 dark:border-slate-800 tabular-nums">
                      <span>{formatScoreDisplay(res?.finalScore ?? null, rounding)}</span>
                      {res?.isKatrolApplied && (
                        <span className="block text-[11px] font-medium text-blue-700 dark:text-blue-400">
                          (awal {formatScoreDisplay(res.rawFinal, rounding)})
                        </span>
                      )}
                    </td>

                    <td className="px-2.5 py-2 text-center bg-amber-50/30 dark:bg-amber-950/20 border-r border-slate-200 dark:border-slate-800 tabular-nums">
                      {subjectRank !== undefined ? (
                        <span
                          className={`inline-flex items-center justify-center min-w-[34px] px-2 py-0.5 rounded-md font-mono text-xs font-bold ${
                            subjectRank === 1
                              ? 'bg-amber-100 dark:bg-amber-900/60 text-amber-900 dark:text-amber-200'
                              : subjectRank <= 3
                              ? 'bg-blue-100/80 dark:bg-blue-900/50 text-blue-800 dark:text-blue-200'
                              : 'text-slate-700 dark:text-slate-300'
                          }`}
                        >
                          #{subjectRank}
                        </span>
                      ) : (
                        <span className="text-slate-400 dark:text-slate-500 font-mono">–</span>
                      )}
                    </td>

                    <td className="px-3 py-2 text-center text-xs font-semibold">
                      <div className="whitespace-nowrap">
                        {res?.tuntas === null ? (
                          <span className="text-slate-400 dark:text-slate-500">Belum Dinilai</span>
                        ) : res?.tuntas ? (
                          <span className="text-emerald-700 dark:text-emerald-400">
                            Tuntas ({res.predikat})
                          </span>
                        ) : (
                          <span className="text-red-600 dark:text-red-400">
                            Remedial ({res?.predikat})
                          </span>
                        )}
                      </div>
                      {reverseConfig.enabled && revDiag?.warning && (
                        <div
                          className={`mt-0.5 text-[10px] font-medium leading-tight ${
                            revDiag.status === 'unachievable' ||
                            revDiag.status === 'no_auto'
                              ? 'text-amber-700 dark:text-amber-400'
                              : 'text-blue-700 dark:text-blue-400'
                          }`}
                          title={revDiag.warning}
                        >
                          {revDiag.status === 'unachievable'
                            ? `Rentang: ${revDiag.minAchievable}–${revDiag.maxAchievable}`
                            : revDiag.status === 'missing_manual'
                            ? 'Lengkapi nilai manual'
                            : 'Sisakan 1 kolom Auto'}
                        </div>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Kartu Nilai Rapot Gabungan Semua Mata Pelajaran & Peringkat */}
      <section
        aria-labelledby="rapot-summary-card-title"
        className="bg-white dark:bg-[#111A2E] rounded-2xl border border-slate-200/85 dark:border-slate-800 overflow-hidden shadow-xs"
      >
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 bg-[#F8FAFC] dark:bg-[#17223B] flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-blue-100/80 dark:bg-blue-950/70 border border-blue-200/80 dark:border-blue-800/60 text-blue-700 dark:text-blue-300 flex items-center justify-center shrink-0">
              <Award className="w-5 h-5" />
            </div>
            <div>
              <h2
                id="rapot-summary-card-title"
                className="text-sm sm:text-base font-bold text-slate-900 dark:text-slate-100 flex flex-wrap items-center gap-2"
              >
                <span>Nilai Rapot &amp; Peringkat Kelas</span>
                <span className="text-xs font-semibold px-2 py-0.5 rounded-md bg-blue-100/80 dark:bg-blue-900/60 text-blue-800 dark:text-blue-200 tabular-nums">
                  {activeClass.subjects.length} Mapel
                </span>
              </h2>
              <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">
                Gabungan Nilai Akhir &amp; ranking per mata pelajaran secara real-time beserta rata-rata dan Ranking Rapot keseluruhan. Klik nama mapel pada kolom untuk berpindah mengolah nilainya.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <div className="px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-600 dark:text-slate-300 tabular-nums">
              Rata-rata Kelas:{' '}
              <strong className="font-mono text-slate-900 dark:text-slate-100">
                {rapotSummary.classAvg !== null
                  ? rapotSummary.classAvg.toFixed(2)
                  : '–'}
              </strong>
              <span className="mx-1.5 text-slate-300 dark:text-slate-600">·</span>
              <span>
                {rapotSummary.rankedCount}/{activeClass.students.length} siswa dinilai
              </span>
            </div>

            <div className="inline-flex rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-0.5">
              <button
                type="button"
                onClick={() => setRapotSortMode('order')}
                className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
                  rapotSortMode === 'order'
                    ? 'bg-[#0F172A] dark:bg-blue-600 text-white'
                    : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                Urutan Absen
              </button>
              <button
                type="button"
                onClick={() => setRapotSortMode('rank')}
                className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
                  rapotSortMode === 'rank'
                    ? 'bg-[#0F172A] dark:bg-blue-600 text-white'
                    : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                <ArrowUpDown className="w-3 h-3" />
                Ranking Rapot
              </button>
            </div>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-xs sm:text-sm text-left border-collapse">
            <thead className="bg-[#F8FAFC] dark:bg-[#17223B] border-b border-slate-200 dark:border-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200">
              <tr>
                <th className="px-2.5 py-3 w-11 text-center border-r border-slate-200 dark:border-slate-800">
                  No
                </th>
                <th className="px-3 py-3 min-w-[195px] sticky left-0 bg-[#F8FAFC] dark:bg-[#17223B] z-20 border-r border-slate-200 dark:border-slate-800">
                  Nama Siswa
                </th>
                {activeClass.subjects.map((subj) => {
                  const isCurrent = subj.id === subject.id;
                  return (
                    <th
                      key={subj.id}
                      className={`px-2.5 py-2.5 min-w-[104px] text-center border-r border-slate-200 dark:border-slate-800 ${
                        isCurrent
                          ? 'bg-blue-50/90 dark:bg-blue-950/60 text-blue-900 dark:text-blue-200'
                          : ''
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedSubjectId(subj.id);
                          setEditingCell(null);
                        }}
                        title={`Klik untuk mengolah nilai ${subj.name} (KKTP ${subj.kktp})`}
                        className="w-full text-center group"
                      >
                        <div className="font-bold truncate max-w-[130px] mx-auto group-hover:text-blue-700 dark:group-hover:text-blue-300 transition-colors flex items-center justify-center gap-1">
                          {isCurrent && <BookOpen className="w-3 h-3 shrink-0" />}
                          <span className="truncate">{subj.name}</span>
                        </div>
                        <div className="text-[10px] font-normal text-slate-500 dark:text-slate-400">
                          KKTP {subj.kktp} · Rank
                        </div>
                      </button>
                    </th>
                  );
                })}
                <th className="px-3 py-3 min-w-[82px] text-center bg-slate-100/80 dark:bg-slate-800/80 border-r border-slate-200 dark:border-slate-800">
                  Total
                </th>
                <th className="px-3 py-3 min-w-[88px] text-center bg-blue-50/70 dark:bg-blue-950/60 text-blue-900 dark:text-blue-200 border-r border-slate-200 dark:border-slate-800">
                  Rata-rata
                </th>
                <th className="px-3 py-3 min-w-[110px] text-center bg-amber-50/70 dark:bg-amber-950/40 text-amber-900 dark:text-amber-200">
                  Ranking Rapot
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
              {sortedRapotRows.map((row) => (
                <tr
                  key={row.student.id}
                  className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40"
                >
                  <td className="px-2.5 py-2.5 text-center text-slate-500 dark:text-slate-400 border-r border-slate-200 dark:border-slate-800 tabular-nums">
                    {row.orderNo}
                  </td>
                  <td className="px-3 py-2.5 font-semibold text-slate-900 dark:text-slate-100 sticky left-0 bg-white dark:bg-[#111A2E] z-10 border-r border-slate-200 dark:border-slate-800 truncate max-w-[220px]">
                    {row.student.name}
                  </td>
                  {activeClass.subjects.map((subj) => {
                    const cell = row.bySubject[subj.id];
                    const isCurrent = subj.id === subject.id;
                    const belowKktp =
                      cell?.finalScore !== null &&
                      cell?.finalScore !== undefined &&
                      cell.finalScore < subj.kktp;

                    return (
                      <td
                        key={subj.id}
                        className={`px-2.5 py-2 text-center border-r border-slate-100 dark:border-slate-800/80 tabular-nums ${
                          isCurrent ? 'bg-blue-50/35 dark:bg-blue-950/25' : ''
                        }`}
                      >
                        {cell?.finalScore !== null && cell?.finalScore !== undefined ? (
                          <div className="flex flex-col items-center leading-tight">
                            <span
                              className={`font-mono font-bold text-xs sm:text-sm ${
                                belowKktp
                                  ? 'text-red-600 dark:text-red-400'
                                  : 'text-slate-900 dark:text-slate-100'
                              }`}
                            >
                              {formatScoreDisplay(cell.finalScore, rounding)}
                            </span>
                            {cell.rank !== undefined && (
                              <span
                                className={`mt-0.5 text-[10px] font-mono font-semibold px-1.5 py-0.2 rounded ${
                                  cell.rank === 1
                                    ? 'bg-amber-100 dark:bg-amber-900/60 text-amber-800 dark:text-amber-200'
                                    : cell.rank <= 3
                                    ? 'bg-blue-100/80 dark:bg-blue-900/50 text-blue-700 dark:text-blue-200'
                                    : 'text-slate-500 dark:text-slate-400'
                                }`}
                              >
                                #{cell.rank}
                              </span>
                            )}
                          </div>
                        ) : (
                          <span className="font-mono text-slate-400 dark:text-slate-500">–</span>
                        )}
                      </td>
                    );
                  })}
                  <td className="px-3 py-2.5 text-center font-mono font-semibold text-slate-800 dark:text-slate-200 bg-slate-50/70 dark:bg-slate-800/40 border-r border-slate-200 dark:border-slate-800 tabular-nums">
                    {row.scoredCount > 0 ? formatScoreDisplay(row.total, rounding) : '–'}
                  </td>
                  <td className="px-3 py-2.5 text-center font-mono font-bold text-slate-900 dark:text-slate-100 bg-blue-50/45 dark:bg-blue-950/30 border-r border-slate-200 dark:border-slate-800 tabular-nums">
                    {row.scoredCount > 0 ? row.avg.toFixed(2) : '–'}
                  </td>
                  <td className="px-3 py-2.5 text-center bg-amber-50/25 dark:bg-amber-950/15 tabular-nums">
                    {row.rapotRank !== undefined ? (
                      <span
                        className={`inline-flex items-center justify-center gap-1 px-2.5 py-1 rounded-lg font-mono text-xs font-bold ${
                          row.rapotRank === 1
                            ? 'bg-amber-100 dark:bg-amber-900/60 text-amber-900 dark:text-amber-200'
                            : row.rapotRank <= 3
                            ? 'bg-blue-100 dark:bg-blue-900/55 text-blue-800 dark:text-blue-200'
                            : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300'
                        }`}
                      >
                        {row.rapotRank <= 3 && <Trophy className="w-3 h-3 shrink-0" />}
                        #{row.rapotRank}
                      </span>
                    ) : (
                      <span className="font-mono text-slate-400 dark:text-slate-500">–</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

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
