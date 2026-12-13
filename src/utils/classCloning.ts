import type {
  ClassBundle,
  GradingConfig,
  Phase,
  Semester,
  Student,
  Subject,
  SubjectScoreSheet,
} from '../types/nilai';
import { DEFAULT_KATROL_FINAL, DEFAULT_KATROL_QUICK, DEFAULT_SCORE_ENTRY } from './calculations';

export type CloneMode = 'next_semester' | 'next_grade';

export interface CloneClassOptions {
  mode: CloneMode;
  targetClassName: string;
  targetPhase: Phase;
  targetSemester: Semester;
  targetAcademicYear: string;
  copyStudents: boolean;
  copySubjects: boolean;
  resetScores: boolean;
  resetAttendanceAndNotes: boolean;
}

export function inferGradeNumber(className: string): number | null {
  const match = className.match(/\b([1-6])([a-zA-Z]?)\b/);
  if (!match) return null;
  const num = Number(match[1]);
  return num >= 1 && num <= 6 ? num : null;
}

export function inferPhaseFromClassName(className: string, fallback: Phase): Phase {
  const grade = inferGradeNumber(className);
  if (!grade) return fallback;
  if (grade <= 2) return 'Fase A';
  if (grade <= 4) return 'Fase B';
  return 'Fase C';
}

export function incrementAcademicYear(academicYear: string): string {
  const match = academicYear.match(/(\d{4})\s*\/\s*(\d{4})/);
  if (!match) return academicYear;
  const start = Number(match[1]) + 1;
  const end = Number(match[2]) + 1;
  return `${start}/${end}`;
}

export function suggestCloneDefaults(
  source: ClassBundle,
  mode: CloneMode
): CloneClassOptions {
  const currentSemester = source.meta.schoolIdentity.semester;
  const currentYear = source.meta.schoolIdentity.academicYear;

  if (mode === 'next_semester') {
    const nextSem: Semester = currentSemester === '1' ? '2' : '1';
    const nextYear =
      currentSemester === '2' ? incrementAcademicYear(currentYear) : currentYear;
    return {
      mode,
      targetClassName: source.meta.name,
      targetPhase: source.meta.phase,
      targetSemester: nextSem,
      targetAcademicYear: nextYear,
      copyStudents: true,
      copySubjects: true,
      resetScores: true,
      resetAttendanceAndNotes: true,
    };
  }

  // mode === 'next_grade'
  const nextClassName = source.meta.name.replace(/\b([1-6])([a-zA-Z]?)\b/, (_m, g, suffix) => {
    const num = Number(g);
    const nextNum = num < 6 ? num + 1 : 6;
    return `${nextNum}${suffix || ''}`;
  });
  const nextPhase = inferPhaseFromClassName(nextClassName, source.meta.phase);
  return {
    mode,
    targetClassName:
      nextClassName === source.meta.name ? `${source.meta.name} (Baru)` : nextClassName,
    targetPhase: nextPhase,
    targetSemester: '1',
    targetAcademicYear: incrementAcademicYear(currentYear),
    copyStudents: true,
    copySubjects: true,
    resetScores: true,
    resetAttendanceAndNotes: true,
  };
}

function makeUid(prefix: string, index: number, seedStamp: number): string {
  return `${prefix}_${seedStamp.toString(36)}_${index}_${Math.random().toString(36).slice(2, 6)}`;
}

export function cloneClassForNextTerm(
  source: ClassBundle,
  options: CloneClassOptions
): ClassBundle {
  const now = new Date().toISOString();
  const stamp = Date.now();
  const newClassId = makeUid('cls', 0, stamp);

  const studentIdMap = new Map<string, string>();
  const clonedStudents: Student[] = options.copyStudents
    ? source.students.map((st, idx) => {
        const newId = makeUid('stu', idx, stamp);
        studentIdMap.set(st.id, newId);
        return {
          ...st,
          id: newId,
          attendanceByMonth: options.resetAttendanceAndNotes
            ? {}
            : structuredClone(st.attendanceByMonth || {}),
          p5Dimensions: options.resetAttendanceAndNotes ? [] : [...(st.p5Dimensions || [])],
          positiveTags: options.resetAttendanceAndNotes ? [] : [...(st.positiveTags || [])],
          improvementTags: options.resetAttendanceAndNotes ? [] : [...(st.improvementTags || [])],
          homeroomNote: options.resetAttendanceAndNotes ? '' : st.homeroomNote,
          ekskulRecords: options.resetAttendanceAndNotes
            ? []
            : structuredClone(st.ekskulRecords || []),
          achievements: options.resetAttendanceAndNotes ? [] : [...(st.achievements || [])],
        };
      })
    : [];

  const subjectIdMap = new Map<string, string>();
  const clonedSubjects: Subject[] = options.copySubjects
    ? source.subjects.map((sub, idx) => {
        const newSubId = makeUid('sub', idx, stamp);
        subjectIdMap.set(sub.id, newSubId);
        return {
          ...sub,
          id: newSubId,
          nhColumns: sub.nhColumns.map((col) => ({ ...col })),
        };
      })
    : [];

  const clonedScores: Record<string, SubjectScoreSheet> = {};
  for (const oldSub of source.subjects) {
    const newSubId = subjectIdMap.get(oldSub.id);
    if (!newSubId) continue;
    const oldSheet = source.scores[oldSub.id];
    const gradesByStudent: Record<string, ReturnType<typeof DEFAULT_SCORE_ENTRY>> = {};

    for (const oldStu of source.students) {
      const newStuId = studentIdMap.get(oldStu.id);
      if (!newStuId) continue;
      if (!options.resetScores && oldSheet?.gradesByStudent?.[oldStu.id]) {
        const oldEntry = oldSheet.gradesByStudent[oldStu.id];
        gradesByStudent[newStuId] = {
          nh: [...oldEntry.nh],
          asts: oldEntry.asts,
          asas: oldEntry.asas,
          ...(oldEntry.reverseTarget !== undefined
            ? { reverseTarget: oldEntry.reverseTarget }
            : {}),
          ...(oldEntry.reverseAutoCols
            ? { reverseAutoCols: [...oldEntry.reverseAutoCols] }
            : {}),
        };
      } else {
        gradesByStudent[newStuId] = DEFAULT_SCORE_ENTRY();
      }
    }

    clonedScores[newSubId] = {
      subjectId: newSubId,
      gradesByStudent,
      katrolFinal: options.resetScores
        ? DEFAULT_KATROL_FINAL(oldSub.kktp)
        : structuredClone(oldSheet?.katrolFinal ?? DEFAULT_KATROL_FINAL(oldSub.kktp)),
      katrolQuick: options.resetScores
        ? DEFAULT_KATROL_QUICK(oldSub.kktp)
        : structuredClone(oldSheet?.katrolQuick ?? DEFAULT_KATROL_QUICK(oldSub.kktp)),
      ...(!options.resetScores && oldSheet?.reverseGrading
        ? { reverseGrading: structuredClone(oldSheet.reverseGrading) }
        : {}),
    };
  }

  const gradingConfig: GradingConfig = { ...source.meta.gradingConfig };

  return {
    meta: {
      id: newClassId,
      name: options.targetClassName.trim() || source.meta.name,
      phase: options.targetPhase,
      schoolIdentity: {
        ...source.meta.schoolIdentity,
        semester: options.targetSemester,
        academicYear: options.targetAcademicYear.trim() || source.meta.schoolIdentity.academicYear,
      },
      classIdentity: { ...source.meta.classIdentity },
      gradingConfig,
      reminders: [],
      updatedAt: now,
    },
    students: clonedStudents,
    subjects: clonedSubjects,
    scores: clonedScores,
  };
}
