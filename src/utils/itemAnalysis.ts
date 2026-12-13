import type {
  ClassBundle,
  Student,
  Subject,
  SubjectScoreSheet,
} from '../types/nilai';
import { computeSubjectResultsForClass } from './calculations';

export interface CrossSubjectCell {
  subjectId: string;
  finalScore: number | null;
  predikat: 'A' | 'B' | 'C' | 'D' | '-';
  tuntas: boolean | null;
  isRemedial: boolean;
}

export interface CrossSubjectStudentRow {
  student: Student;
  cells: Record<string, CrossSubjectCell>;
  remedialCount: number;
  scoredSubjectsCount: number;
  averageFinal: number | null;
}

export interface CrossSubjectRemedialMatrix {
  studentRows: CrossSubjectStudentRow[];
  remedialCountBySubject: Record<string, number>;
  passRateBySubject: Record<string, number>;
  totalRemedialCells: number;
}

export function computeCrossSubjectRemedialMatrix(
  bundle: ClassBundle
): CrossSubjectRemedialMatrix {
  const { meta, students, subjects, scores } = bundle;

  const subjectResults: Record<
    string,
    ReturnType<typeof computeSubjectResultsForClass>
  > = {};
  const remedialCountBySubject: Record<string, number> = {};
  const passRateBySubject: Record<string, number> = {};

  for (const subj of subjects) {
    const resMap = computeSubjectResultsForClass(
      students,
      subj,
      scores[subj.id],
      meta.gradingConfig
    );
    subjectResults[subj.id] = resMap;

    let scored = 0;
    let passed = 0;
    let remedial = 0;
    for (const stu of students) {
      const r = resMap[stu.id];
      if (r?.finalScore !== null && r?.finalScore !== undefined) {
        scored++;
        if (r.finalScore >= subj.kktp) passed++;
        else remedial++;
      }
    }
    remedialCountBySubject[subj.id] = remedial;
    passRateBySubject[subj.id] = scored > 0 ? Math.round((passed / scored) * 100) : 0;
  }

  let totalRemedialCells = 0;
  const studentRows: CrossSubjectStudentRow[] = students.map((student) => {
    const cells: Record<string, CrossSubjectCell> = {};
    let remedialCount = 0;
    let scoredSubjectsCount = 0;
    let sum = 0;

    for (const subj of subjects) {
      const r = subjectResults[subj.id]?.[student.id];
      const finalScore = r?.finalScore ?? null;
      const isRemedial = finalScore !== null && finalScore < subj.kktp;
      if (finalScore !== null) {
        scoredSubjectsCount++;
        sum += finalScore;
      }
      if (isRemedial) {
        remedialCount++;
        totalRemedialCells++;
      }
      cells[subj.id] = {
        subjectId: subj.id,
        finalScore,
        predikat: r?.predikat ?? '-',
        tuntas: r?.tuntas ?? null,
        isRemedial,
      };
    }

    return {
      student,
      cells,
      remedialCount,
      scoredSubjectsCount,
      averageFinal:
        scoredSubjectsCount > 0 ? Math.round((sum / scoredSubjectsCount) * 100) / 100 : null,
    };
  });

  return {
    studentRows,
    remedialCountBySubject,
    passRateBySubject,
    totalRemedialCells,
  };
}

export type DifficultyCategory = 'Mudah' | 'Sedang' | 'Sukar' | 'Belum Ada Data';
export type DiscriminationCategory =
  | 'Baik'
  | 'Cukup'
  | 'Perlu Revisi'
  | 'Sampel Terbatas';

export interface AssessmentItemMetric {
  key: string;
  label: string;
  tp: string;
  kind: 'NH' | 'ASTS' | 'ASAS';
  filledCount: number;
  mean: number | null;
  min: number | null;
  max: number | null;
  passCount: number;
  passRate: number | null;
  difficultyIndex: number | null;
  difficultyCategory: DifficultyCategory;
  discriminationIndex: number | null;
  discriminationCategory: DiscriminationCategory;
}

export function computeAssessmentItemAnalysis(
  students: Student[],
  subject: Subject,
  sheet: SubjectScoreSheet | undefined
): AssessmentItemMetric[] {
  const gradesByStudent = sheet?.gradesByStudent ?? {};

  const columns: {
    key: string;
    label: string;
    tp: string;
    kind: 'NH' | 'ASTS' | 'ASAS';
    getValue: (studentId: string) => number | null;
  }[] = [];

  subject.nhColumns.forEach((col, idx) => {
    if (!col.enabled) return;
    columns.push({
      key: col.key,
      label: col.label || col.key,
      tp: col.tp || '',
      kind: 'NH',
      getValue: (sid) => gradesByStudent[sid]?.nh?.[idx] ?? null,
    });
  });

  columns.push({
    key: 'ASTS',
    label: 'ASTS (Tengah Semester)',
    tp: 'Asesmen Sumatif Tengah Semester',
    kind: 'ASTS',
    getValue: (sid) => gradesByStudent[sid]?.asts ?? null,
  });

  columns.push({
    key: 'ASAS',
    label: 'ASAS (Akhir Semester)',
    tp: 'Asesmen Sumatif Akhir Semester',
    kind: 'ASAS',
    getValue: (sid) => gradesByStudent[sid]?.asas ?? null,
  });

  return columns.map((col) => {
    const entries: { studentId: string; score: number }[] = [];
    for (const s of students) {
      const val = col.getValue(s.id);
      if (val !== null && val !== undefined && !Number.isNaN(val)) {
        entries.push({ studentId: s.id, score: val });
      }
    }

    const filledCount = entries.length;
    if (filledCount === 0) {
      return {
        key: col.key,
        label: col.label,
        tp: col.tp,
        kind: col.kind,
        filledCount: 0,
        mean: null,
        min: null,
        max: null,
        passCount: 0,
        passRate: null,
        difficultyIndex: null,
        difficultyCategory: 'Belum Ada Data',
        discriminationIndex: null,
        discriminationCategory: 'Sampel Terbatas',
      };
    }

    let sum = 0;
    let min = Infinity;
    let max = -Infinity;
    let passCount = 0;

    for (const e of entries) {
      sum += e.score;
      if (e.score < min) min = e.score;
      if (e.score > max) max = e.score;
      if (e.score >= subject.kktp) passCount++;
    }

    const mean = Math.round((sum / filledCount) * 100) / 100;
    const passRate = Math.round((passCount / filledCount) * 100);
    const difficultyIndex = Math.round((mean / 100) * 100) / 100;

    let difficultyCategory: DifficultyCategory = 'Sedang';
    if (difficultyIndex >= 0.75) difficultyCategory = 'Mudah';
    else if (difficultyIndex < 0.35) difficultyCategory = 'Sukar';

    // 27% Upper-Lower Group Discrimination Index D = (meanTop - meanBottom) / 100
    let discriminationIndex: number | null = null;
    let discriminationCategory: DiscriminationCategory = 'Sampel Terbatas';

    if (filledCount >= 6) {
      const sorted = [...entries].sort((a, b) => b.score - a.score);
      const groupSize = Math.max(2, Math.round(filledCount * 0.27));
      const topGroup = sorted.slice(0, groupSize);
      const bottomGroup = sorted.slice(filledCount - groupSize);
      const topMean =
        topGroup.reduce((acc, cur) => acc + cur.score, 0) / topGroup.length;
      const bottomMean =
        bottomGroup.reduce((acc, cur) => acc + cur.score, 0) / bottomGroup.length;
      discriminationIndex = Math.round(((topMean - bottomMean) / 100) * 100) / 100;

      if (discriminationIndex >= 0.3) discriminationCategory = 'Baik';
      else if (discriminationIndex >= 0.2) discriminationCategory = 'Cukup';
      else discriminationCategory = 'Perlu Revisi';
    }

    return {
      key: col.key,
      label: col.label,
      tp: col.tp,
      kind: col.kind,
      filledCount,
      mean,
      min,
      max,
      passCount,
      passRate,
      difficultyIndex,
      difficultyCategory,
      discriminationIndex,
      discriminationCategory,
    };
  });
}
