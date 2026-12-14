import type { ClassBundle, Phase } from '../types/nilai';
import { computeSubjectResultsForClass } from './calculations';

export interface AdminClassMetric {
  classId: string;
  className: string;
  shortName: string;
  phase: Phase;
  teacherName: string;
  assignedUsernames: string[];
  assignedEmails: string[];
  studentCount: number;
  subjectCount: number;
  scoredCells: number;
  expectedCells: number;
  completenessPct: number;
  avgScore: number;
  hasScores: boolean;
  kktpPassRatePct: number;
  tuntasCells: number;
  remedialCells: number;
  bandBelow60: number;
  band60to74: number;
  band75to84: number;
  band85to100: number;
}

export interface AdminDashboardSummary {
  totalClasses: number;
  totalStudents: number;
  totalSubjects: number;
  scoredCellsCount: number;
  expectedCellsCount: number;
  completenessPct: number;
  schoolAvgScore: number | null;
  schoolKktpPassRatePct: number | null;
  totalTuntasCells: number;
  totalRemedialCells: number;
  perClass: AdminClassMetric[];
}

export interface CrossClassStudentSubjectCell {
  subjectId: string;
  subjectName: string;
  kktp: number;
  finalScore: number | null;
  predikat: string;
  tuntas: boolean | null;
}

export interface CrossClassStudentRow {
  rowKey: string;
  studentId: string;
  studentName: string;
  nis: string;
  nisn: string;
  classId: string;
  className: string;
  phase: Phase;
  teacherName: string;
  scoredSubjectsCount: number;
  totalSubjectsCount: number;
  avgScore: number | null;
  tuntasCount: number;
  remedialCount: number;
  overallStatus: 'tuntas' | 'remedial' | 'incomplete';
  subjectScores: CrossClassStudentSubjectCell[];
}

export interface CrossClassGradeFilters {
  classId?: string;
  subjectName?: string;
  status?: 'all' | 'tuntas' | 'remedial' | 'incomplete';
  searchQuery?: string;
}

function abbreviateClassName(name: string): string {
  const cleaned = name.trim();
  if (cleaned.length <= 14) return cleaned;
  return `${cleaned.slice(0, 12)}…`;
}

export function computeAdminDashboardSummary(
  classes: ClassBundle[]
): AdminDashboardSummary {
  let totalStudents = 0;
  let totalSubjects = 0;
  let globalScoredCells = 0;
  let globalExpectedCells = 0;
  let globalScoreSum = 0;
  let globalTuntas = 0;
  let globalRemedial = 0;

  const perClass: AdminClassMetric[] = classes.map((cls) => {
    const studentCount = cls.students.length;
    const subjectCount = cls.subjects.length;
    const expectedCells = studentCount * subjectCount;

    totalStudents += studentCount;
    totalSubjects += subjectCount;
    globalExpectedCells += expectedCells;

    let scoredCells = 0;
    let scoreSum = 0;
    let tuntasCells = 0;
    let remedialCells = 0;
    let bandBelow60 = 0;
    let band60to74 = 0;
    let band75to84 = 0;
    let band85to100 = 0;

    for (const subj of cls.subjects) {
      const results = computeSubjectResultsForClass(
        cls.students,
        subj,
        cls.scores[subj.id],
        cls.meta.gradingConfig
      );
      for (const stu of cls.students) {
        const res = results[stu.id];
        if (!res || res.finalScore === null) continue;

        scoredCells++;
        scoreSum += res.finalScore;
        if (res.tuntas === true) tuntasCells++;
        else if (res.tuntas === false) remedialCells++;

        if (res.finalScore < 60) bandBelow60++;
        else if (res.finalScore < 75) band60to74++;
        else if (res.finalScore < 85) band75to84++;
        else band85to100++;
      }
    }

    globalScoredCells += scoredCells;
    globalScoreSum += scoreSum;
    globalTuntas += tuntasCells;
    globalRemedial += remedialCells;

    const avgScore =
      scoredCells > 0 ? Number((scoreSum / scoredCells).toFixed(1)) : 0;
    const kktpPassRatePct =
      scoredCells > 0 ? Math.round((tuntasCells / scoredCells) * 100) : 0;
    const completenessPct =
      expectedCells > 0 ? Math.round((scoredCells / expectedCells) * 100) : 0;

    return {
      classId: cls.meta.id,
      className: cls.meta.name,
      shortName: abbreviateClassName(cls.meta.name),
      phase: cls.meta.phase,
      teacherName: cls.meta.classIdentity.teacherName || 'Belum diisi',
      assignedUsernames: cls.meta.assignedTeacherUsernames ?? [],
      assignedEmails: cls.meta.assignedTeacherEmails ?? [],
      studentCount,
      subjectCount,
      scoredCells,
      expectedCells,
      completenessPct,
      avgScore,
      hasScores: scoredCells > 0,
      kktpPassRatePct,
      tuntasCells,
      remedialCells,
      bandBelow60,
      band60to74,
      band75to84,
      band85to100,
    };
  });

  const schoolAvgScore =
    globalScoredCells > 0
      ? Number((globalScoreSum / globalScoredCells).toFixed(1))
      : null;
  const schoolKktpPassRatePct =
    globalScoredCells > 0
      ? Math.round((globalTuntas / globalScoredCells) * 100)
      : null;
  const completenessPct =
    globalExpectedCells > 0
      ? Math.round((globalScoredCells / globalExpectedCells) * 100)
      : 0;

  return {
    totalClasses: classes.length,
    totalStudents,
    totalSubjects,
    scoredCellsCount: globalScoredCells,
    expectedCellsCount: globalExpectedCells,
    completenessPct,
    schoolAvgScore,
    schoolKktpPassRatePct,
    totalTuntasCells: globalTuntas,
    totalRemedialCells: globalRemedial,
    perClass,
  };
}

export function buildCrossClassGradeRows(
  classes: ClassBundle[],
  filters: CrossClassGradeFilters = {}
): {
  rows: CrossClassStudentRow[];
  availableSubjectNames: string[];
} {
  const subjectNameSet = new Set<string>();
  const allRows: CrossClassStudentRow[] = [];

  for (const cls of classes) {
    for (const subj of cls.subjects) {
      if (subj.name.trim()) {
        subjectNameSet.add(subj.name.trim());
      }
    }

    if (filters.classId && filters.classId !== 'all' && cls.meta.id !== filters.classId) {
      continue;
    }

    const computedBySubject = cls.subjects.map((subj) => ({
      subject: subj,
      results: computeSubjectResultsForClass(
        cls.students,
        subj,
        cls.scores[subj.id],
        cls.meta.gradingConfig
      ),
    }));

    const selectedSubjectLower =
      filters.subjectName && filters.subjectName !== 'all'
        ? filters.subjectName.trim().toLowerCase()
        : '';

    for (const stu of cls.students) {
      const subjectScores: CrossClassStudentSubjectCell[] = [];
      let sum = 0;
      let scoredSubjectsCount = 0;
      let tuntasCount = 0;
      let remedialCount = 0;

      for (const item of computedBySubject) {
        if (
          selectedSubjectLower &&
          item.subject.name.trim().toLowerCase() !== selectedSubjectLower
        ) {
          continue;
        }
        const r = item.results[stu.id];
        const finalScore = r?.finalScore ?? null;
        if (finalScore !== null) {
          sum += finalScore;
          scoredSubjectsCount++;
          if (r?.tuntas === true) tuntasCount++;
          else if (r?.tuntas === false) remedialCount++;
        }
        subjectScores.push({
          subjectId: item.subject.id,
          subjectName: item.subject.name,
          kktp: item.subject.kktp,
          finalScore,
          predikat: r?.predikat ?? '-',
          tuntas: r?.tuntas ?? null,
        });
      }

      if (selectedSubjectLower && subjectScores.length === 0) {
        continue;
      }

      const overallStatus: CrossClassStudentRow['overallStatus'] =
        scoredSubjectsCount === 0
          ? 'incomplete'
          : remedialCount > 0
          ? 'remedial'
          : 'tuntas';

      allRows.push({
        rowKey: `${cls.meta.id}_${stu.id}`,
        studentId: stu.id,
        studentName: stu.name,
        nis: stu.nis,
        nisn: stu.nisn,
        classId: cls.meta.id,
        className: cls.meta.name,
        phase: cls.meta.phase,
        teacherName: cls.meta.classIdentity.teacherName || '-',
        scoredSubjectsCount,
        totalSubjectsCount: subjectScores.length,
        avgScore:
          scoredSubjectsCount > 0
            ? Number((sum / scoredSubjectsCount).toFixed(1))
            : null,
        tuntasCount,
        remedialCount,
        overallStatus,
        subjectScores,
      });
    }
  }

  const query = (filters.searchQuery ?? '').trim().toLowerCase();
  const statusFilter = filters.status ?? 'all';

  const filtered = allRows.filter((row) => {
    if (statusFilter !== 'all' && row.overallStatus !== statusFilter) {
      return false;
    }
    if (query) {
      const hay = `${row.studentName} ${row.nis} ${row.nisn} ${row.className} ${row.teacherName}`.toLowerCase();
      if (!hay.includes(query)) return false;
    }
    return true;
  });

  return {
    rows: filtered,
    availableSubjectNames: Array.from(subjectNameSet).sort((a, b) =>
      a.localeCompare(b, 'id')
    ),
  };
}
