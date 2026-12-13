import type {
  AssessmentColumnKey,
  GradingConfig,
  ReverseGradingConfig,
  Student,
  StudentScoreEntry,
  Subject,
  SubjectScoreSheet,
} from '../types/nilai';
import {
  calculateNhAverage,
  calculateWeightedFinal,
  clampScore,
  DEFAULT_SCORE_ENTRY,
  roundScore,
} from './calculations';

export const DEFAULT_REVERSE_GRADING = (kktp = 75): ReverseGradingConfig => ({
  enabled: false,
  manualCols: [],
  defaultTarget: clampScore(kktp),
});

export function getActiveAssessmentColumns(subject: Subject): AssessmentColumnKey[] {
  const cols: AssessmentColumnKey[] = [];
  for (let i = 0; i < 8; i++) {
    if (subject.nhColumns[i]?.enabled) {
      cols.push(`NH${i + 1}` as AssessmentColumnKey);
    }
  }
  cols.push('ASTS', 'ASAS');
  return cols;
}

export function getAssessmentColumnLabel(
  subject: Subject,
  colKey: AssessmentColumnKey
): string {
  if (colKey === 'ASTS' || colKey === 'ASAS') return colKey;
  const idx = Number(colKey.slice(2)) - 1;
  const col = subject.nhColumns[idx];
  return col?.label?.trim() || colKey;
}

export function getEntryColumnValue(
  entry: StudentScoreEntry,
  colKey: AssessmentColumnKey
): number | null {
  if (colKey === 'ASTS') return entry.asts ?? null;
  if (colKey === 'ASAS') return entry.asas ?? null;
  const idx = Number(colKey.slice(2)) - 1;
  if (idx >= 0 && idx < 8) {
    const val = entry.nh[idx];
    return val === undefined ? null : val;
  }
  return null;
}

export function setEntryColumnValue(
  entry: StudentScoreEntry,
  colKey: AssessmentColumnKey,
  value: number | null
): StudentScoreEntry {
  const next: StudentScoreEntry = {
    nh: [...entry.nh],
    asts: entry.asts,
    asas: entry.asas,
    reverseTarget: entry.reverseTarget,
    reverseAutoCols: entry.reverseAutoCols ? [...entry.reverseAutoCols] : undefined,
  };
  while (next.nh.length < 8) next.nh.push(null);

  if (colKey === 'ASTS') {
    next.asts = value;
  } else if (colKey === 'ASAS') {
    next.asas = value;
  } else {
    const idx = Number(colKey.slice(2)) - 1;
    if (idx >= 0 && idx < 8) {
      next.nh[idx] = value;
    }
  }
  return next;
}

export function computeComponentWeights(
  subject: Subject,
  config: GradingConfig
): Record<AssessmentColumnKey, number> {
  const weights: Record<AssessmentColumnKey, number> = {
    NH1: 0,
    NH2: 0,
    NH3: 0,
    NH4: 0,
    NH5: 0,
    NH6: 0,
    NH7: 0,
    NH8: 0,
    ASTS: 0,
    ASAS: 0,
  };

  const enabledNhIndices: number[] = [];
  for (let i = 0; i < 8; i++) {
    if (subject.nhColumns[i]?.enabled) {
      enabledNhIndices.push(i);
    }
  }

  const wNhTotal = enabledNhIndices.length > 0 ? Math.max(0, config.weightNH) : 0;
  const wAsts = Math.max(0, config.weightASTS);
  const wAsas = Math.max(0, config.weightASAS);
  const totalW = wNhTotal + wAsts + wAsas;

  if (totalW <= 0) {
    const active = getActiveAssessmentColumns(subject);
    const eq = active.length > 0 ? 1 / active.length : 0;
    for (const col of active) weights[col] = eq;
    return weights;
  }

  if (enabledNhIndices.length > 0) {
    const perNh = wNhTotal / enabledNhIndices.length / totalW;
    for (const idx of enabledNhIndices) {
      weights[`NH${idx + 1}` as AssessmentColumnKey] = perNh;
    }
  }
  weights.ASTS = wAsts / totalW;
  weights.ASAS = wAsas / totalW;

  return weights;
}

function hashSeed(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function createPrng(seedStr: string): () => number {
  let state = hashSeed(seedStr) || 1;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function roundToDecimals(value: number, decimals: number): number {
  const factor = Math.pow(10, decimals);
  return Math.round(value * factor) / factor;
}

function buildBalancedOffsets(
  weights: number[],
  spread: number,
  seedStr: string
): number[] {
  const n = weights.length;
  if (n <= 1 || spread <= 0.25) {
    return new Array(n).fill(0);
  }

  const rand = createPrng(seedStr);
  const totalW = weights.reduce((a, b) => a + b, 0);
  if (totalW <= 1e-12) return new Array(n).fill(0);

  if (n === 2) {
    const sign = rand() < 0.5 ? -1 : 1;
    const magnitude = spread * (0.45 + 0.4 * rand());
    // Ensure w0 * d0 + w1 * d1 = 0 and both |d0|, |d1| <= spread
    const maxScale = Math.max(weights[0], weights[1]);
    const d0 = sign * magnitude * (weights[1] / maxScale);
    const d1 = -sign * magnitude * (weights[0] / maxScale);
    return [d0, d1];
  }

  const raw: number[] = [];
  for (let i = 0; i < n; i++) {
    raw.push(rand() * 2 - 1);
  }

  // Project onto weighted zero-sum hyperplane: sum(w_i * offset_i) = 0
  const weightedMean =
    raw.reduce((acc, r, idx) => acc + weights[idx] * r, 0) / totalW;
  let offsets = raw.map((r) => r - weightedMean);

  let maxAbs = Math.max(...offsets.map((o) => Math.abs(o)));
  if (maxAbs < 0.05) {
    // Fallback deterministic non-patterned offsets when draws cancel out
    offsets = weights.map((_, idx) => (idx === 0 ? 1 : idx === 1 ? -0.6 : -0.4));
    const m2 =
      offsets.reduce((acc, r, idx) => acc + weights[idx] * r, 0) / totalW;
    offsets = offsets.map((r) => r - m2);
    maxAbs = Math.max(...offsets.map((o) => Math.abs(o)));
  }

  const targetAmp = spread * (0.58 + 0.32 * rand());
  if (maxAbs > 1e-9) {
    offsets = offsets.map((o) => (o / maxAbs) * targetAmp);
  }
  return offsets;
}

export type ReverseSolveStatus =
  | 'idle'
  | 'ok'
  | 'missing_manual'
  | 'no_auto'
  | 'unachievable';

export interface ReverseSolveResult {
  status: ReverseSolveStatus;
  achievable: boolean;
  autoCols: AssessmentColumnKey[];
  missingManualCols: AssessmentColumnKey[];
  minAchievable: number | null;
  maxAchievable: number | null;
  actualFinal: number | null;
  warning: string | null;
  nextEntry: StudentScoreEntry;
}

function evaluateEntryRawFinal(
  entry: StudentScoreEntry,
  subject: Subject,
  config: GradingConfig
): number | null {
  const nhAvg = calculateNhAverage(entry.nh, subject);
  return calculateWeightedFinal(nhAvg, entry.asts, entry.asas, config);
}

function applyScoresMap(
  baseEntry: StudentScoreEntry,
  scoresMap: Map<AssessmentColumnKey, number>
): StudentScoreEntry {
  let cur: StudentScoreEntry = {
    nh: [...baseEntry.nh],
    asts: baseEntry.asts,
    asas: baseEntry.asas,
    reverseTarget: baseEntry.reverseTarget,
    reverseAutoCols: baseEntry.reverseAutoCols
      ? [...baseEntry.reverseAutoCols]
      : undefined,
  };
  for (const [col, val] of scoresMap.entries()) {
    cur = setEntryColumnValue(cur, col, val);
  }
  return cur;
}

export function solveReverseGradingForStudent(params: {
  studentId: string;
  subject: Subject;
  entry: StudentScoreEntry;
  targetScore: number | null | undefined;
  manualCols: AssessmentColumnKey[];
  config: GradingConfig;
}): ReverseSolveResult {
  const { studentId, subject, entry, targetScore, manualCols, config } = params;
  const activeCols = getActiveAssessmentColumns(subject);
  const manualSet = new Set(manualCols.filter((c) => activeCols.includes(c)));
  const activeManualCols = activeCols.filter((c) => manualSet.has(c));
  const autoCols = activeCols.filter((c) => !manualSet.has(c));

  const clonedBase: StudentScoreEntry = {
    nh: [...entry.nh],
    asts: entry.asts,
    asas: entry.asas,
    reverseTarget:
      targetScore !== null && targetScore !== undefined && Number.isFinite(targetScore)
        ? clampScore(targetScore)
        : null,
    reverseAutoCols: [],
  };

  if (
    clonedBase.reverseTarget === null ||
    clonedBase.reverseTarget === undefined
  ) {
    return {
      status: 'idle',
      achievable: true,
      autoCols: [],
      missingManualCols: [],
      minAchievable: null,
      maxAchievable: null,
      actualFinal: null,
      warning: null,
      nextEntry: clonedBase,
    };
  }

  if (autoCols.length === 0) {
    const rawFinal = evaluateEntryRawFinal(clonedBase, subject, config);
    const actualFinal =
      rawFinal !== null ? roundScore(rawFinal, config.roundingMode) : null;
    return {
      status: 'no_auto',
      achievable: false,
      autoCols: [],
      missingManualCols: [],
      minAchievable: actualFinal,
      maxAchievable: actualFinal,
      actualFinal,
      warning:
        'Semua komponen dipilih sebagai nilai manual. Sisakan minimal 1 komponen otomatis.',
      nextEntry: clonedBase,
    };
  }

  const missingManualCols = activeManualCols.filter(
    (c) => getEntryColumnValue(entry, c) === null
  );
  if (missingManualCols.length > 0) {
    const missingNames = missingManualCols
      .map((c) => getAssessmentColumnLabel(subject, c))
      .join(', ');
    return {
      status: 'missing_manual',
      achievable: false,
      autoCols,
      missingManualCols,
      minAchievable: null,
      maxAchievable: null,
      actualFinal: null,
      warning: `Isi nilai manual (${missingNames}) untuk menghitung komponen otomatis.`,
      nextEntry: clonedBase,
    };
  }

  const weights = computeComponentWeights(subject, config);
  const targetRounded = roundScore(clonedBase.reverseTarget, config.roundingMode);
  clonedBase.reverseTarget = targetRounded;

  let manualWeightedSum = 0;
  for (const col of activeManualCols) {
    const val = clampScore(getEntryColumnValue(entry, col) ?? 0);
    manualWeightedSum += weights[col] * val;
  }

  const weightedAuto = autoCols.filter((c) => weights[c] > 1e-12);
  const zeroWeightAuto = autoCols.filter((c) => weights[c] <= 1e-12);
  const weightAutoTotal = weightedAuto.reduce((acc, c) => acc + weights[c], 0);

  if (weightedAuto.length === 0 || weightAutoTotal <= 1e-12) {
    const roundedManualOnly = roundScore(manualWeightedSum, config.roundingMode);
    const scoresMap = new Map<AssessmentColumnKey, number>();
    const rand = createPrng(`${studentId}|${subject.id}|zero|${targetRounded}`);
    for (const col of zeroWeightAuto) {
      const jitter = Math.round((rand() - 0.5) * 4);
      scoresMap.set(col, clampScore(Math.round(targetRounded + jitter)));
    }
    const nextEntry = applyScoresMap(clonedBase, scoresMap);
    nextEntry.reverseAutoCols = [...autoCols];
    const achievable = Math.abs(roundedManualOnly - targetRounded) < 1e-9;
    return {
      status: achievable ? 'ok' : 'unachievable',
      achievable,
      autoCols,
      missingManualCols: [],
      minAchievable: roundedManualOnly,
      maxAchievable: roundedManualOnly,
      actualFinal: roundedManualOnly,
      warning: achievable
        ? null
        : `Target ${targetRounded} tidak dapat dicapai karena komponen berbobot sudah dikunci manual (hasil tetap ${roundedManualOnly}).`,
      nextEntry,
    };
  }

  const minRaw = manualWeightedSum;
  const maxRaw = manualWeightedSum + 100 * weightAutoTotal;
  const minAchievable = roundScore(minRaw, config.roundingMode);
  const maxAchievable = roundScore(maxRaw, config.roundingMode);

  if (targetRounded < minAchievable - 1e-9 || targetRounded > maxAchievable + 1e-9) {
    const boundaryVal = targetRounded < minAchievable ? 0 : 100;
    const scoresMap = new Map<AssessmentColumnKey, number>();
    for (const col of autoCols) {
      scoresMap.set(col, boundaryVal);
    }
    const nextEntry = applyScoresMap(clonedBase, scoresMap);
    nextEntry.reverseAutoCols = [...autoCols];
    const rawFinal = evaluateEntryRawFinal(nextEntry, subject, config);
    const actualFinal =
      rawFinal !== null ? roundScore(rawFinal, config.roundingMode) : null;

    return {
      status: 'unachievable',
      achievable: false,
      autoCols,
      missingManualCols: [],
      minAchievable,
      maxAchievable,
      actualFinal,
      warning: `Target ${targetRounded} tidak dapat dicapai dengan nilai manual saat ini (rentang mungkin: ${minAchievable}–${maxAchievable}).`,
      nextEntry,
    };
  }

  const effectiveRawTarget = Math.min(maxRaw, Math.max(minRaw, targetRounded));
  const vReq = clampScore((effectiveRawTarget - manualWeightedSum) / weightAutoTotal);
  const headroom = Math.min(vReq, 100 - vReq);
  const spread = Math.min(6, headroom);

  const manualSig = activeManualCols
    .map((c) => `${c}:${getEntryColumnValue(entry, c)}`)
    .join(',');
  const seedStr = `${studentId}|${subject.id}|${targetRounded}|${manualSig}|${autoCols.join(',')}`;

  const autoWeights = weightedAuto.map((c) => weights[c]);
  const offsets = buildBalancedOffsets(autoWeights, spread, seedStr);

  // Build initial integer candidates with natural variation around vReq
  const candidates = weightedAuto.map((_, idx) =>
    Math.round(clampScore(vReq + offsets[idx]))
  );

  // If 2+ auto cols ended up completely identical despite generous headroom, nudge a pair slightly
  if (
    weightedAuto.length >= 2 &&
    spread >= 1.5 &&
    candidates.every((v) => v === candidates[0]) &&
    candidates[0] >= 1 &&
    candidates[0] <= 99
  ) {
    candidates[0] = clampScore(candidates[0] + 1);
    candidates[weightedAuto.length - 1] = clampScore(
      candidates[weightedAuto.length - 1] - 1
    );
  }

  const evalArr = (arr: number[]): { rawFinal: number; rounded: number } => {
    const scoresMap = new Map<AssessmentColumnKey, number>();
    weightedAuto.forEach((col, idx) => scoresMap.set(col, arr[idx]));
    for (const zCol of zeroWeightAuto) scoresMap.set(zCol, Math.round(vReq));
    const candidateEntry = applyScoresMap(clonedBase, scoresMap);
    const rawFinal = evaluateEntryRawFinal(candidateEntry, subject, config) ?? 0;
    return {
      rawFinal,
      rounded: roundScore(rawFinal, config.roundingMode),
    };
  };

  // Greedy integer coordinate refinement toward effectiveRawTarget
  for (let step = 0; step < 80; step++) {
    const cur = evalArr(candidates);
    const curErr = Math.abs(cur.rawFinal - effectiveRawTarget);
    if (Math.abs(cur.rounded - targetRounded) < 1e-9 && curErr < 0.25) {
      break;
    }

    let bestIdx = -1;
    let bestDelta = 0;
    let bestErr = curErr;

    for (let i = 0; i < weightedAuto.length; i++) {
      for (const delta of [-1, 1]) {
        const nextVal = candidates[i] + delta;
        if (nextVal < 0 || nextVal > 100) continue;
        // Prefer keeping values distinct from vReq when possible
        const trial = [...candidates];
        trial[i] = nextVal;
        const res = evalArr(trial);
        const err = Math.abs(res.rawFinal - effectiveRawTarget);
        if (err < bestErr - 1e-9) {
          bestErr = err;
          bestIdx = i;
          bestDelta = delta;
        }
      }
    }

    if (bestIdx === -1) break;
    candidates[bestIdx] += bestDelta;
  }

  let finalValues = [...candidates];
  let currentEval = evalArr(finalValues);

  // If integer scores alone don't hit targetRounded (e.g., decimal2 targets like 84.75
  // or 1 auto component requiring decimal precision), refine one auto column precisely
  if (Math.abs(currentEval.rounded - targetRounded) > 1e-9) {
    // Order indices preferring largest headroom around vReq so values stay well inside [0, 100]
    const indexOrder = weightedAuto
      .map((_, i) => i)
      .sort((a, b) => weights[weightedAuto[b]] - weights[weightedAuto[a]]);

    let solved = false;
    for (const decimals of [2, 3, 4, 6]) {
      for (const idx of indexOrder) {
        const colWeight = weights[weightedAuto[idx]];
        if (colWeight <= 1e-12) continue;

        const trialBase = [...finalValues];
        const curRaw = evalArr(trialBase).rawFinal;
        const exactNeeded = clampScore(
          trialBase[idx] + (effectiveRawTarget - curRaw) / colWeight
        );

        const stepUnit = decimals <= 4 ? Math.pow(10, -decimals) : 0;
        const probes =
          stepUnit > 0
            ? [
                roundToDecimals(exactNeeded, decimals),
                roundToDecimals(clampScore(exactNeeded - stepUnit), decimals),
                roundToDecimals(clampScore(exactNeeded + stepUnit), decimals),
                roundToDecimals(clampScore(exactNeeded - 2 * stepUnit), decimals),
                roundToDecimals(clampScore(exactNeeded + 2 * stepUnit), decimals),
              ]
            : [exactNeeded];

        for (const p of probes) {
          const candidateTrial = [...trialBase];
          candidateTrial[idx] = p;
          const res = evalArr(candidateTrial);
          if (Math.abs(res.rounded - targetRounded) < 1e-9) {
            finalValues = candidateTrial;
            currentEval = res;
            solved = true;
            break;
          }
        }
        if (solved) break;
      }
      if (solved) break;
    }

    // Fallback: if adjusting a single column hit [0, 100] boundary before closing the gap,
    // set all weighted auto columns to exact vReq (rounded safely)
    if (!solved) {
      const uniformFallback = weightedAuto.map(() => roundToDecimals(vReq, 4));
      const resUniform = evalArr(uniformFallback);
      if (Math.abs(resUniform.rounded - targetRounded) < 1e-9) {
        finalValues = uniformFallback;
        currentEval = resUniform;
      } else {
        finalValues = weightedAuto.map(() => vReq);
        currentEval = evalArr(finalValues);
      }
    }
  }

  const finalMap = new Map<AssessmentColumnKey, number>();
  weightedAuto.forEach((col, idx) => {
    finalMap.set(col, clampScore(finalValues[idx]));
  });

  // Fill any zero-weight active columns cleanly so all components are populated
  if (zeroWeightAuto.length > 0) {
    const zRand = createPrng(`${seedStr}|zero_auto`);
    for (const zCol of zeroWeightAuto) {
      const zMaxShift = Math.min(4, headroom);
      const zShift = (zRand() * 2 - 1) * zMaxShift;
      finalMap.set(zCol, clampScore(Math.round(vReq + zShift)));
    }
  }

  const nextEntry = applyScoresMap(clonedBase, finalMap);
  nextEntry.reverseAutoCols = [...autoCols];
  const verifiedRaw = evaluateEntryRawFinal(nextEntry, subject, config);
  const actualFinal =
    verifiedRaw !== null ? roundScore(verifiedRaw, config.roundingMode) : currentEval.rounded;

  return {
    status: 'ok',
    achievable: Math.abs(actualFinal - targetRounded) < 1e-9,
    autoCols,
    missingManualCols: [],
    minAchievable,
    maxAchievable,
    actualFinal,
    warning:
      Math.abs(actualFinal - targetRounded) < 1e-9
        ? null
        : `Target ${targetRounded} mendekati batas pembulatan (hasil ${actualFinal}).`,
    nextEntry,
  };
}

export function recalculateReverseGradingSheet(params: {
  students: Student[];
  subject: Subject;
  sheet: SubjectScoreSheet;
  config: GradingConfig;
}): {
  nextSheet: SubjectScoreSheet;
  resultsByStudent: Record<string, ReverseSolveResult>;
} {
  const { students, subject, sheet, config } = params;
  const reverseConfig =
    sheet.reverseGrading ?? DEFAULT_REVERSE_GRADING(subject.kktp);
  const nextGrades: Record<string, StudentScoreEntry> = {
    ...sheet.gradesByStudent,
  };
  const resultsByStudent: Record<string, ReverseSolveResult> = {};

  for (const stu of students) {
    const prevEntry = nextGrades[stu.id] ?? DEFAULT_SCORE_ENTRY();
    const solved = solveReverseGradingForStudent({
      studentId: stu.id,
      subject,
      entry: prevEntry,
      targetScore: prevEntry.reverseTarget,
      manualCols: reverseConfig.manualCols,
      config,
    });
    resultsByStudent[stu.id] = solved;
    nextGrades[stu.id] = solved.nextEntry;
  }

  return {
    nextSheet: {
      ...sheet,
      reverseGrading: reverseConfig,
      gradesByStudent: nextGrades,
    },
    resultsByStudent,
  };
}
