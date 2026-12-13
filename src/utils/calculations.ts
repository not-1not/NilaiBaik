import type {
  AssessmentColumnKey,
  ClassBundle,
  ComputedStudentSubjectResult,
  GradingConfig,
  KatrolFinalConfig,
  KatrolQuickConfig,
  RoundingMode,
  Student,
  StudentScoreEntry,
  Subject,
  SubjectScoreSheet,
} from '../types/nilai';

export const DEFAULT_SCORE_ENTRY = (): StudentScoreEntry => ({
  nh: [null, null, null, null, null, null, null, null],
  asts: null,
  asas: null,
});

export const DEFAULT_KATROL_FINAL = (kktp = 75): KatrolFinalConfig => ({
  enabled: false,
  method: 'to_kktp',
  alpha: 0.65,
  kktpTarget: kktp,
  tierLowBoost: 12,
  tierMidBoost: 7,
  tierHighBoost: 2,
  propMinTarget: kktp,
  propMaxTarget: 96,
  manualBoost: 5,
});

export const DEFAULT_KATROL_QUICK = (kktp = 75): KatrolQuickConfig => ({
  enabled: false,
  targetColumn: 'ASTS',
  method: 'sqrt',
  flatPoints: 10,
  kktpTarget: kktp,
});

export function clampScore(val: number): number {
  if (Number.isNaN(val)) return 0;
  return Math.max(0, Math.min(100, val));
}

export function parseScoreInput(raw: string): number | null {
  const trimmed = raw.trim().replace(',', '.');
  if (trimmed === '') return null;
  const num = Number(trimmed);
  if (!Number.isFinite(num)) return null;
  return clampScore(num);
}

export function roundScore(value: number, mode: RoundingMode): number {
  if (mode === 'integer') {
    return Math.round(value);
  }
  return Math.round(value * 100) / 100;
}

export function formatScoreDisplay(value: number | null, mode: RoundingMode): string {
  if (value === null || Number.isNaN(value)) return '–';
  if (mode === 'integer') {
    return String(Math.round(value));
  }
  return value.toFixed(2).replace(/\.00$/, '');
}

export function calculateQuickAdjustedColumnValue(
  raw: number | null,
  colKey: AssessmentColumnKey,
  katrolQuick: KatrolQuickConfig
): number | null {
  if (raw === null) return null;
  if (!katrolQuick.enabled || katrolQuick.targetColumn !== colKey) {
    return raw;
  }
  let adjusted = raw;
  if (katrolQuick.method === 'sqrt') {
    adjusted = Math.sqrt(Math.max(0, raw)) * 10;
  } else if (katrolQuick.method === 'flat_add') {
    adjusted = raw + katrolQuick.flatPoints;
  } else if (katrolQuick.method === 'raise_to_kktp') {
    adjusted = raw < katrolQuick.kktpTarget ? katrolQuick.kktpTarget : raw;
  }
  // Never lower student's original score, cap at 100
  return clampScore(Math.max(raw, adjusted));
}

export function calculateNhAverage(
  nhValues: (number | null)[],
  subject: Subject
): number | null {
  const activeFilled: number[] = [];
  for (let i = 0; i < 8; i++) {
    if (subject.nhColumns[i]?.enabled) {
      const v = nhValues[i];
      if (v !== null && v !== undefined && !Number.isNaN(v)) {
        activeFilled.push(v);
      }
    }
  }
  if (activeFilled.length === 0) return null;
  const sum = activeFilled.reduce((acc, cur) => acc + cur, 0);
  return sum / activeFilled.length;
}

export function calculateWeightedFinal(
  nhAvg: number | null,
  asts: number | null,
  asas: number | null,
  config: GradingConfig
): number | null {
  let weightedSum = 0;
  let activeWeight = 0;

  if (nhAvg !== null) {
    weightedSum += nhAvg * config.weightNH;
    activeWeight += config.weightNH;
  }
  if (asts !== null) {
    weightedSum += asts * config.weightASTS;
    activeWeight += config.weightASTS;
  }
  if (asas !== null) {
    weightedSum += asas * config.weightASAS;
    activeWeight += config.weightASAS;
  }

  if (activeWeight === 0) return null;
  return clampScore(weightedSum / activeWeight);
}

export function getPredikat(
  score: number | null,
  kktp: number
): 'A' | 'B' | 'C' | 'D' | '-' {
  if (score === null) return '-';
  if (score < kktp) return 'D';
  const interval = Math.max(1, (100 - kktp) / 3);
  if (score >= kktp + 2 * interval) return 'A';
  if (score >= kktp + interval) return 'B';
  return 'C';
}

export function getPredikatLabel(predikat: 'A' | 'B' | 'C' | 'D' | '-'): string {
  switch (predikat) {
    case 'A':
      return 'Sangat Baik';
    case 'B':
      return 'Baik';
    case 'C':
      return 'Cukup';
    case 'D':
      return 'Perlu Bimbingan';
    default:
      return 'Belum Ada Nilai';
  }
}

export function computeClassRanks(
  rows: { id: string; avg: number; count: number }[]
): Map<string, number> {
  const rankMap = new Map<string, number>();
  const scored = rows
    .filter((r) => r.count > 0)
    .sort((a, b) => b.avg - a.avg);

  let currentRank = 1;
  for (let i = 0; i < scored.length; i++) {
    if (i > 0 && Math.abs(scored[i].avg - scored[i - 1].avg) > 1e-6) {
      currentRank = i + 1;
    }
    rankMap.set(scored[i].id, currentRank);
  }
  return rankMap;
}

export function computeSubjectRankMap(
  students: Student[],
  results: Record<string, ComputedStudentSubjectResult>
): Map<string, number> {
  return computeClassRanks(
    students.map((stu) => {
      const score = results[stu.id]?.finalScore ?? null;
      return {
        id: stu.id,
        avg: score ?? 0,
        count: score !== null && !Number.isNaN(score) ? 1 : 0,
      };
    })
  );
}

export function computeSubjectResultsForClass(
  students: Student[],
  subject: Subject,
  sheet: SubjectScoreSheet | undefined,
  config: GradingConfig
): Record<string, ComputedStudentSubjectResult> {
  const gradesByStudent = sheet?.gradesByStudent ?? {};
  const katrolFinal = sheet?.katrolFinal ?? DEFAULT_KATROL_FINAL(subject.kktp);
  const katrolQuick = sheet?.katrolQuick ?? DEFAULT_KATROL_QUICK(subject.kktp);

  const intermediate: Record<
    string,
    {
      rawNhAvg: number | null;
      effectiveNhAvg: number | null;
      rawAsts: number | null;
      effectiveAsts: number | null;
      rawAsas: number | null;
      effectiveAsas: number | null;
      rawFinal: number | null;
      quickAdjustedFinal: number | null;
    }
  > = {};

  let minClassScore = Infinity;
  let maxClassScore = -Infinity;

  for (const student of students) {
    const entry = gradesByStudent[student.id] ?? DEFAULT_SCORE_ENTRY();

    const rawNhAvg = calculateNhAverage(entry.nh, subject);
    const effectiveNhArr = entry.nh.map((val, idx) =>
      calculateQuickAdjustedColumnValue(
        val,
        `NH${idx + 1}` as AssessmentColumnKey,
        katrolQuick
      )
    );
    const effectiveNhAvg = calculateNhAverage(effectiveNhArr, subject);

    const rawAsts = entry.asts;
    const effectiveAsts = calculateQuickAdjustedColumnValue(
      rawAsts,
      'ASTS',
      katrolQuick
    );

    const rawAsas = entry.asas;
    const effectiveAsas = calculateQuickAdjustedColumnValue(
      rawAsas,
      'ASAS',
      katrolQuick
    );

    const rawFinalUnrounded = calculateWeightedFinal(
      rawNhAvg,
      rawAsts,
      rawAsas,
      config
    );
    const quickAdjustedUnrounded = calculateWeightedFinal(
      effectiveNhAvg,
      effectiveAsts,
      effectiveAsas,
      config
    );

    if (quickAdjustedUnrounded !== null) {
      if (quickAdjustedUnrounded < minClassScore) minClassScore = quickAdjustedUnrounded;
      if (quickAdjustedUnrounded > maxClassScore) maxClassScore = quickAdjustedUnrounded;
    }

    intermediate[student.id] = {
      rawNhAvg: rawNhAvg !== null ? roundScore(rawNhAvg, config.roundingMode) : null,
      effectiveNhAvg:
        effectiveNhAvg !== null ? roundScore(effectiveNhAvg, config.roundingMode) : null,
      rawAsts,
      effectiveAsts,
      rawAsas,
      effectiveAsas,
      rawFinal:
        rawFinalUnrounded !== null
          ? roundScore(rawFinalUnrounded, config.roundingMode)
          : null,
      quickAdjustedFinal: quickAdjustedUnrounded,
    };
  }

  const results: Record<string, ComputedStudentSubjectResult> = {};
  const targetKktp = katrolFinal.kktpTarget || subject.kktp;

  for (const student of students) {
    const base = intermediate[student.id];
    const baseScore = base.quickAdjustedFinal;
    let finalUnrounded = baseScore;

    if (baseScore !== null && katrolFinal.enabled) {
      if (katrolFinal.method === 'to_kktp') {
        if (baseScore < targetKktp) {
          finalUnrounded = baseScore + katrolFinal.alpha * (targetKktp - baseScore);
        } else {
          finalUnrounded = baseScore;
        }
      } else if (katrolFinal.method === 'tiered') {
        if (baseScore < targetKktp - 15) {
          finalUnrounded = baseScore + katrolFinal.tierLowBoost;
        } else if (baseScore < targetKktp) {
          finalUnrounded = baseScore + katrolFinal.tierMidBoost;
        } else {
          finalUnrounded = baseScore + katrolFinal.tierHighBoost;
        }
      } else if (katrolFinal.method === 'proportional') {
        if (maxClassScore > minClassScore) {
          const scaled =
            katrolFinal.propMinTarget +
            ((baseScore - minClassScore) / (maxClassScore - minClassScore)) *
              (katrolFinal.propMaxTarget - katrolFinal.propMinTarget);
          finalUnrounded = Math.max(baseScore, scaled);
        } else {
          finalUnrounded = Math.max(baseScore, katrolFinal.propMinTarget);
        }
      } else if (katrolFinal.method === 'manual') {
        finalUnrounded = baseScore + katrolFinal.manualBoost;
      }

      finalUnrounded = clampScore(Math.max(baseScore, finalUnrounded ?? baseScore));
    }

    const finalScore =
      finalUnrounded !== null ? roundScore(finalUnrounded, config.roundingMode) : null;
    const quickRounded =
      base.quickAdjustedFinal !== null
        ? roundScore(base.quickAdjustedFinal, config.roundingMode)
        : null;
    const delta =
      finalScore !== null && base.rawFinal !== null
        ? roundScore(finalScore - base.rawFinal, config.roundingMode)
        : 0;

    const predikat = getPredikat(finalScore, subject.kktp);
    const tuntas = finalScore !== null ? finalScore >= subject.kktp : null;

    results[student.id] = {
      rawNhAvg: base.rawNhAvg,
      effectiveNhAvg: base.effectiveNhAvg,
      rawAsts: base.rawAsts,
      effectiveAsts: base.effectiveAsts,
      rawAsas: base.rawAsas,
      effectiveAsas: base.effectiveAsas,
      rawFinal: base.rawFinal,
      quickAdjustedFinal: quickRounded,
      finalScore,
      delta,
      isKatrolApplied:
        (katrolFinal.enabled || katrolQuick.enabled) && delta > 0,
      predikat,
      tuntas,
    };
  }

  return results;
}

export function generateERaporDescription(
  studentName: string,
  subject: Subject,
  entry: StudentScoreEntry | undefined,
  katrolQuick?: KatrolQuickConfig
): { text: string; highestTp: string | null; lowestTp: string | null; hasData: boolean } {
  const firstName = studentName.trim() || 'Peserta didik';
  const tpScores: { tp: string; score: number; label: string }[] = [];

  for (let i = 0; i < 8; i++) {
    const col = subject.nhColumns[i];
    if (!col?.enabled || !col.tp.trim()) continue;
    const rawVal = entry?.nh[i] ?? null;
    if (rawVal === null) continue;
    const effectiveVal = katrolQuick
      ? calculateQuickAdjustedColumnValue(
          rawVal,
          `NH${i + 1}` as AssessmentColumnKey,
          katrolQuick
        ) ?? rawVal
      : rawVal;
    tpScores.push({ tp: col.tp.trim(), score: effectiveVal, label: col.label });
  }

  if (tpScores.length === 0) {
    return {
      text: `Belum ada nilai harian pada Tujuan Pembelajaran (TP) pada mata pelajaran ${subject.name}.`,
      highestTp: null,
      lowestTp: null,
      hasData: false,
    };
  }

  const sorted = [...tpScores].sort((a, b) => b.score - a.score);
  const highest = sorted[0];
  const lowest = sorted[sorted.length - 1];

  const cleanTp = (tp: string) => {
    const trimmed = tp.trim().replace(/\.$/, '');
    return trimmed.charAt(0).toLowerCase() + trimmed.slice(1);
  };

  if (sorted.length === 1) {
    if (highest.score >= subject.kktp) {
      return {
        text: `Menunjukkan penguasaan yang baik dalam ${cleanTp(highest.tp)}.`,
        highestTp: highest.tp,
        lowestTp: null,
        hasData: true,
      };
    }
    return {
      text: `Perlu pendampingan dan latihan lanjutan dalam ${cleanTp(highest.tp)}.`,
      highestTp: null,
      lowestTp: highest.tp,
      hasData: true,
    };
  }

  let highPhrase = '';
  if (highest.score >= subject.kktp + 12) {
    highPhrase = `Menunjukkan penguasaan yang sangat baik dalam ${cleanTp(highest.tp)}.`;
  } else if (highest.score >= subject.kktp) {
    highPhrase = `Menunjukkan penguasaan yang baik dalam ${cleanTp(highest.tp)}.`;
  } else {
    highPhrase = `Menunjukkan perkembangan awal dalam ${cleanTp(highest.tp)}.`;
  }

  let lowPhrase = '';
  if (lowest.score < subject.kktp) {
    lowPhrase = ` Perlu bimbingan dan pendampingan lebih lanjut dalam ${cleanTp(lowest.tp)}.`;
  } else if (lowest.tp !== highest.tp) {
    lowPhrase = ` Perlu penguatan konsistensi dalam ${cleanTp(lowest.tp)}.`;
  }

  return {
    text: `${firstName}: ${highPhrase}${lowPhrase}`.replace(`${firstName}: `, ''),
    highestTp: highest.tp,
    lowestTp: lowest.tp !== highest.tp ? lowest.tp : null,
    hasData: true,
  };
}

export function getStudentTotalAttendance(student: Student): {
  sakit: number;
  izin: number;
  alpa: number;
} {
  let sakit = 0;
  let izin = 0;
  let alpa = 0;
  for (const rec of Object.values(student.attendanceByMonth || {})) {
    sakit += rec.sakit || 0;
    izin += rec.izin || 0;
    alpa += rec.alpa || 0;
  }
  return { sakit, izin, alpa };
}

export function generateHomeroomNote(
  student: Student,
  avgFinal: number | null,
  kktpBaseline = 75
): string {
  const firstName = student.name.split(' ')[0] || student.name;
  const { sakit, izin, alpa } = getStudentTotalAttendance(student);
  const pos = student.positiveTags;
  const imp = student.improvementTags;
  const p5 = student.p5Dimensions;

  const parts: string[] = [];

  if (pos.length > 0) {
    parts.push(
      `Ananda ${student.name} menunjukkan sikap ${pos.slice(0, 3).join(', ').toLowerCase()} selama kegiatan belajar di kelas.`
    );
  } else {
    parts.push(
      `Ananda ${student.name} mengikuti kegiatan pembelajaran semester ini dengan baik.`
    );
  }

  if (avgFinal !== null) {
    if (avgFinal >= kktpBaseline + 12) {
      parts.push(
        `Capaian akademik Ananda sangat memuaskan dengan rata-rata nilai ${avgFinal.toFixed(1)}, pertahankan semangat belajar dan rasa ingin tahunya.`
      );
    } else if (avgFinal >= kktpBaseline) {
      parts.push(
        `Capaian akademik Ananda sudah memenuhi ketuntasan belajar dengan rata-rata ${avgFinal.toFixed(1)}.`
      );
    } else {
      parts.push(
        `Dari sisi akademik, Ananda masih perlu pendampingan terarah di rumah dan sekolah agar dapat mencapai ketuntasan belajar secara optimal.`
      );
    }
  }

  if (p5.length > 0) {
    parts.push(
      `Penguatan karakter Profil Pelajar Pancasila tampak menonjol pada dimensi ${p5.slice(0, 2).join(' dan ')}.`
    );
  }

  if (imp.length > 0) {
    parts.push(
      `Ke depan, ${firstName} diharapkan lebih melatih ${imp.slice(0, 2).join(' serta ').toLowerCase()}.`
    );
  }

  if (alpa >= 3) {
    parts.push(
      `Kehadiran perlu menjadi perhatian bersama (tercatat ${alpa} hari tanpa keterangan) agar proses belajar Ananda tetap terjaga.`
    );
  } else if (sakit + izin === 0 && alpa === 0) {
    parts.push(`Kedisiplinan kehadiran Ananda sangat baik dengan catatan kehadiran penuh.`);
  }

  return parts.join(' ');
}

export function buildClassContextForAI(bundle: ClassBundle): string {
  const { meta, students, subjects, scores } = bundle;
  const lines: string[] = [
    `Kelas: ${meta.name} (${meta.phase}), Sekolah: ${meta.schoolIdentity.schoolName}, Semester ${meta.schoolIdentity.semester} TA ${meta.schoolIdentity.academicYear}`,
    `Wali Kelas: ${meta.classIdentity.teacherName} · Jumlah Siswa: ${students.length} · Jumlah Mapel: ${subjects.length}`,
    `Bobot: NH ${meta.gradingConfig.weightNH}%, ASTS ${meta.gradingConfig.weightASTS}%, ASAS ${meta.gradingConfig.weightASAS}%`,
    '',
    'Ringkasan Mata Pelajaran:',
  ];

  for (const subj of subjects) {
    const res = computeSubjectResultsForClass(
      students,
      subj,
      scores[subj.id],
      meta.gradingConfig
    );
    const finals = Object.values(res)
      .map((r) => r.finalScore)
      .filter((v): v is number => v !== null);
    const avg =
      finals.length > 0
        ? (finals.reduce((a, b) => a + b, 0) / finals.length).toFixed(1)
        : '-';
    const remedialNames = students
      .filter((s) => {
        const f = res[s.id]?.finalScore;
        return f !== null && f !== undefined && f < subj.kktp;
      })
      .map((s) => s.name);
    const tps = subj.nhColumns
      .filter((c) => c.enabled && c.tp.trim())
      .map((c) => `${c.label}: ${c.tp.trim()}`);

    lines.push(
      `- ${subj.name} (KKTP ${subj.kktp}): Rata-rata ${avg}, Dinilai ${finals.length}/${students.length}, Perlu Remedial (${remedialNames.length}): ${remedialNames.slice(0, 6).join(', ') || 'Tidak ada'}`
    );
    if (tps.length > 0) {
      lines.push(`  TP: ${tps.join(' | ')}`);
    }
  }

  return lines.join('\n');
}

export const P5_DIMENSIONS_LIST = [
  'Beriman, Bertakwa kepada Tuhan YME, dan Berakhlak Mulia',
  'Berkebinekaan Global',
  'Bergotong Royong',
  'Mandiri',
  'Bernalar Kritis',
  'Kreatif',
] as const;

export const POSITIVE_ATTITUDE_TAGS = [
  'Disiplin',
  'Jujur & Amanah',
  'Aktif Bertanya',
  'Peduli Teman',
  'Tanggung Jawab',
  'Percaya Diri',
  'Rapi & Teliti',
  'Sopan Santun',
] as const;

export const IMPROVEMENT_AREA_TAGS = [
  'Ketelitian Membaca Soal',
  'Keberanian Mengemukakan Pendapat',
  'Manajemen Waktu Belajar',
  'Fokus Saat Diskusi Kelompok',
  'Kemandirian Mengerjakan Tugas',
  'Ketuntasan Tugas Harian',
] as const;

export const MONTHS_BY_SEMESTER: Record<'1' | '2', string[]> = {
  '1': ['Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'],
  '2': ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni'],
};
