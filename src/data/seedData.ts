import type { ClassBundle, SchoolIdentity } from '../types/nilai';

export const SAMPLE_CLASS_IDS = new Set(['kelas_5a_contoh']);

export function createDefaultSchoolIdentity(schoolName?: string): SchoolIdentity {
  return {
    schoolName: schoolName ?? 'SD Negeri 3 Purwosari',
    npsn: '',
    address: '',
    academicYear: '2026/2027',
    semester: '1',
    principalName: '',
    principalNip: '',
  };
}

export function stripSampleClasses(classes: ClassBundle[]): {
  cleaned: ClassBundle[];
  removedSample: boolean;
} {
  const cleaned = classes.filter((c) => !SAMPLE_CLASS_IDS.has(c.meta.id));
  return {
    cleaned,
    removedSample: cleaned.length !== classes.length,
  };
}

export function createEmptyClassBundle(params?: {
  id?: string;
  name?: string;
  phase?: 'Fase A' | 'Fase B' | 'Fase C';
  schoolName?: string;
}): ClassBundle {
  const rawId = params?.id ?? `kelas_${Date.now()}`;
  const id = rawId.replace(/[^a-zA-Z0-9_-]/g, '_') || `kelas_${Date.now()}`;
  return {
    meta: {
      id,
      name: params?.name ?? 'Kelas Baru',
      phase: params?.phase ?? 'Fase C',
      schoolIdentity: createDefaultSchoolIdentity(params?.schoolName),
      classIdentity: {
        teacherName: '',
        teacherNip: '',
        subjectTeacherName: '',
      },
      gradingConfig: {
        weightNH: 30,
        weightASTS: 30,
        weightASAS: 40,
        roundingMode: 'integer',
      },
      updatedAt: new Date().toISOString(),
    },
    students: [],
    subjects: [],
    scores: {},
  };
}
