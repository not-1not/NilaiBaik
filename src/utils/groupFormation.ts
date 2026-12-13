import type {
  GradingConfig,
  Student,
  Subject,
  SubjectScoreSheet,
} from '../types/nilai';
import { computeSubjectResultsForClass } from './calculations';

export type GroupFormationMode = 'balanced_subject_gender' | 'random';

export interface GroupMemberEntry {
  student: Student;
  score: number | null;
  effectiveScore: number;
}

export interface FormedGroup {
  index: number;
  name: string;
  members: GroupMemberEntry[];
  maleCount: number;
  femaleCount: number;
  scoredCount: number;
  averageScore: number | null;
}

export interface GroupFormationResult {
  groups: FormedGroup[];
  subjectId: string | null;
  subjectName: string;
  mode: GroupFormationMode;
  overallAverage: number | null;
  averageSpread: number;
  maxMaleDiff: number;
  maxFemaleDiff: number;
}

function getGroupAvg(members: GroupMemberEntry[]): number {
  if (members.length === 0) return 0;
  const total = members.reduce((sum, m) => sum + m.effectiveScore, 0);
  return total / members.length;
}

function objectiveScore(groups: GroupMemberEntry[][]): number {
  const avgs = groups.map((g) => getGroupAvg(g));
  const minAvg = Math.min(...avgs);
  const maxAvg = Math.max(...avgs);
  const globalAvg = avgs.reduce((a, b) => a + b, 0) / avgs.length;
  const variance = avgs.reduce((acc, a) => acc + (a - globalAvg) ** 2, 0);
  return (maxAvg - minAvg) * 1000 + variance;
}

function buildGroupSummary(
  index: number,
  members: GroupMemberEntry[]
): FormedGroup {
  const maleCount = members.filter((m) => m.student.gender === 'L').length;
  const femaleCount = members.filter((m) => m.student.gender === 'P').length;
  const scored = members.filter((m) => m.score !== null);
  const averageScore =
    scored.length > 0
      ? Number(
          (
            scored.reduce((sum, m) => sum + (m.score ?? 0), 0) / scored.length
          ).toFixed(2)
        )
      : null;

  return {
    index,
    name: `Kelompok ${index + 1}`,
    members,
    maleCount,
    femaleCount,
    scoredCount: scored.length,
    averageScore,
  };
}

export function formStudyGroups(params: {
  students: Student[];
  groupCount: number;
  subject: Subject | null;
  scoreSheet: SubjectScoreSheet | undefined;
  gradingConfig: GradingConfig;
  mode: GroupFormationMode;
  rng?: () => number;
}): GroupFormationResult {
  const {
    students,
    groupCount,
    subject,
    scoreSheet,
    gradingConfig,
    mode,
    rng = Math.random,
  } = params;

  const subjectName = subject?.name ?? 'Semua Mapel';
  const subjectId = subject?.id ?? null;

  if (students.length === 0) {
    return {
      groups: [],
      subjectId,
      subjectName,
      mode,
      overallAverage: null,
      averageSpread: 0,
      maxMaleDiff: 0,
      maxFemaleDiff: 0,
    };
  }

  const G = Math.max(1, Math.min(groupCount, students.length));

  // Compute subject-specific scores for each student
  const subjectResults = subject
    ? computeSubjectResultsForClass(students, subject, scoreSheet, gradingConfig)
    : {};

  const scoredValues: number[] = [];
  for (const stu of students) {
    const val = subjectResults[stu.id]?.finalScore ?? null;
    if (val !== null) scoredValues.push(val);
  }
  const overallAverage =
    scoredValues.length > 0
      ? Number(
          (
            scoredValues.reduce((a, b) => a + b, 0) / scoredValues.length
          ).toFixed(2)
        )
      : null;
  const fallbackScore = overallAverage ?? subject?.kktp ?? 75;

  const entries: GroupMemberEntry[] = students.map((stu) => {
    const rawScore = subjectResults[stu.id]?.finalScore ?? null;
    return {
      student: stu,
      score: rawScore,
      effectiveScore: rawScore ?? fallbackScore,
    };
  });

  const buckets: GroupMemberEntry[][] = Array.from({ length: G }, () => []);

  if (mode === 'random') {
    const shuffled = [...entries];
    for (let i = shuffled.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
    }
    shuffled.forEach((entry, idx) => {
      buckets[idx % G].push(entry);
    });
  } else {
    // Shuffle first so tied scores produce fresh balanced combinations when re-rolled
    const shuffled = [...entries];
    for (let i = shuffled.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
    }

    const males = shuffled
      .filter((e) => e.student.gender === 'L')
      .sort((a, b) => b.effectiveScore - a.effectiveScore);
    const females = shuffled
      .filter((e) => e.student.gender === 'P')
      .sort((a, b) => b.effectiveScore - a.effectiveScore);

    const M = males.length;
    const F = females.length;

    const targetMale = Array.from(
      { length: G },
      (_, g) => Math.floor(M / G) + (g < M % G ? 1 : 0)
    );
    const femaleStart = M % G;
    const targetFemale = Array.from(
      { length: G },
      (_, g) =>
        Math.floor(F / G) + (((g - femaleStart + G) % G) < F % G ? 1 : 0)
    );

    const maleCountInGroup = Array<number>(G).fill(0);
    const femaleCountInGroup = Array<number>(G).fill(0);

    // 1. Assign males descending to eligible group with lowest current average
    for (const entry of males) {
      let bestGroup = -1;
      let bestMetric = Infinity;
      for (let g = 0; g < G; g++) {
        if (maleCountInGroup[g] >= targetMale[g]) continue;
        const avg = buckets[g].length > 0 ? getGroupAvg(buckets[g]) : -1;
        const metric = avg * 1000 + buckets[g].length;
        if (metric < bestMetric) {
          bestMetric = metric;
          bestGroup = g;
        }
      }
      if (bestGroup >= 0) {
        buckets[bestGroup].push(entry);
        maleCountInGroup[bestGroup]++;
      }
    }

    // 2. Assign females descending to eligible group with lowest current average
    for (const entry of females) {
      let bestGroup = -1;
      let bestMetric = Infinity;
      for (let g = 0; g < G; g++) {
        if (femaleCountInGroup[g] >= targetFemale[g]) continue;
        const avg = buckets[g].length > 0 ? getGroupAvg(buckets[g]) : -1;
        const metric = avg * 1000 + buckets[g].length;
        if (metric < bestMetric) {
          bestMetric = metric;
          bestGroup = g;
        }
      }
      if (bestGroup >= 0) {
        buckets[bestGroup].push(entry);
        femaleCountInGroup[bestGroup]++;
      }
    }

    // 3. Same-gender pairwise swap optimization to tighten group average balance
    let improved = true;
    let iterations = 0;
    while (improved && iterations < 80) {
      improved = false;
      iterations++;
      let currentObj = objectiveScore(buckets);

      for (let g1 = 0; g1 < G; g1++) {
        for (let g2 = g1 + 1; g2 < G; g2++) {
          for (let i = 0; i < buckets[g1].length; i++) {
            for (let j = 0; j < buckets[g2].length; j++) {
              const a = buckets[g1][i];
              const b = buckets[g2][j];
              if (a.student.gender !== b.student.gender) continue;

              // Try swap
              buckets[g1][i] = b;
              buckets[g2][j] = a;
              const nextObj = objectiveScore(buckets);
              if (nextObj < currentObj - 1e-6) {
                currentObj = nextObj;
                improved = true;
              } else {
                // Revert
                buckets[g1][i] = a;
                buckets[g2][j] = b;
              }
            }
          }
        }
      }
    }

    // Sort members inside each group descending by score for clean display
    for (const bucket of buckets) {
      bucket.sort((a, b) => b.effectiveScore - a.effectiveScore);
    }
  }

  const formedGroups = buckets.map((members, idx) =>
    buildGroupSummary(idx, members)
  );

  const avgs = formedGroups
    .map((g) => g.averageScore)
    .filter((v): v is number => v !== null);
  const averageSpread =
    avgs.length > 1
      ? Number((Math.max(...avgs) - Math.min(...avgs)).toFixed(2))
      : 0;

  const maleCounts = formedGroups.map((g) => g.maleCount);
  const femaleCounts = formedGroups.map((g) => g.femaleCount);

  return {
    groups: formedGroups,
    subjectId,
    subjectName,
    mode,
    overallAverage,
    averageSpread,
    maxMaleDiff:
      maleCounts.length > 0 ? Math.max(...maleCounts) - Math.min(...maleCounts) : 0,
    maxFemaleDiff:
      femaleCounts.length > 0
        ? Math.max(...femaleCounts) - Math.min(...femaleCounts)
        : 0,
  };
}

export function formatGroupsForClipboard(
  result: GroupFormationResult,
  className: string
): string {
  const modeLabel =
    result.mode === 'balanced_subject_gender'
      ? `Seimbang Gender & Nilai ${result.subjectName}`
      : 'Acak';
  const lines: string[] = [
    `Pembagian Kelompok Belajar · ${className}`,
    `Dasar: ${modeLabel}`,
    '',
  ];

  for (const grp of result.groups) {
    const avgText = grp.averageScore !== null ? grp.averageScore.toFixed(1) : '–';
    lines.push(
      `${grp.name} (${grp.members.length} siswa · ${grp.maleCount}L/${grp.femaleCount}P · Rerata ${avgText}):`
    );
    grp.members.forEach((m, idx) => {
      const scoreText = m.score !== null ? ` (${m.score})` : '';
      lines.push(`  ${idx + 1}. ${m.student.name} [${m.student.gender}]${scoreText}`);
    });
    lines.push('');
  }

  return lines.join('\n').trim();
}
