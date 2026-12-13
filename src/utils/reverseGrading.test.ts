import test from 'node:test';
import assert from 'node:assert/strict';
import type {
  AssessmentColumnKey,
  GradingConfig,
  Student,
  Subject,
  SubjectScoreSheet,
} from '../types/nilai';
import {
  calculateNhAverage,
  calculateWeightedFinal,
  computeSubjectResultsForClass,
  DEFAULT_KATROL_FINAL,
  DEFAULT_KATROL_QUICK,
  DEFAULT_SCORE_ENTRY,
  roundScore,
} from './calculations';
import {
  DEFAULT_REVERSE_GRADING,
  recalculateReverseGradingSheet,
  solveReverseGradingForStudent,
} from './reverseGrading';

const sampleSubject: Subject = {
  id: 'sub_ipa',
  orderIndex: 0,
  name: 'IPAS',
  kktp: 75,
  nhColumns: [
    { key: 'NH1', label: 'NH 1', enabled: true, tp: 'Tumbuhan hijau' },
    { key: 'NH2', label: 'NH 2', enabled: true, tp: 'Wujud zat' },
    { key: 'NH3', label: 'NH 3', enabled: true, tp: 'Gaya dan gerak' },
    { key: 'NH4', label: 'NH 4', enabled: false, tp: '' },
    { key: 'NH5', label: 'NH 5', enabled: false, tp: '' },
    { key: 'NH6', label: 'NH 6', enabled: false, tp: '' },
    { key: 'NH7', label: 'NH 7', enabled: false, tp: '' },
    { key: 'NH8', label: 'NH 8', enabled: false, tp: '' },
  ],
};

const intConfig: GradingConfig = {
  weightNH: 40,
  weightASTS: 30,
  weightASAS: 30,
  roundingMode: 'integer',
};

const decConfig: GradingConfig = {
  weightNH: 40,
  weightASTS: 30,
  weightASAS: 30,
  roundingMode: 'decimal2',
};

const makeStudent = (id: string, name: string): Student => ({
  id,
  orderIndex: 0,
  nis: '101',
  nisn: '001',
  name,
  gender: 'L',
  attendanceByMonth: {},
  p5Dimensions: [],
  positiveTags: [],
  improvementTags: [],
  homeroomNote: '',
});

function verifyExactFinal(
  entry: SubjectScoreSheet['gradesByStudent'][string],
  subject: Subject,
  config: GradingConfig
): number | null {
  const nhAvg = calculateNhAverage(entry.nh, subject);
  const raw = calculateWeightedFinal(nhAvg, entry.asts, entry.asas, config);
  return raw !== null ? roundScore(raw, config.roundingMode) : null;
}

test('reverse grading preserves manual columns and hits integer target exactly', () => {
  const entry = {
    nh: [78, null, null, null, null, null, null, null],
    asts: 80,
    asas: null,
  };
  const manualCols: AssessmentColumnKey[] = ['NH1', 'ASTS'];
  const solved = solveReverseGradingForStudent({
    studentId: 'stu_1',
    subject: sampleSubject,
    entry,
    targetScore: 84,
    manualCols,
    config: intConfig,
  });

  assert.equal(solved.status, 'ok');
  assert.equal(solved.achievable, true);
  // Manual scores must remain untouched
  assert.equal(solved.nextEntry.nh[0], 78);
  assert.equal(solved.nextEntry.asts, 80);
  // All active auto columns must be filled within 0-100
  assert.ok(solved.nextEntry.nh[1] !== null && solved.nextEntry.nh[1] >= 0 && solved.nextEntry.nh[1] <= 100);
  assert.ok(solved.nextEntry.nh[2] !== null && solved.nextEntry.nh[2] >= 0 && solved.nextEntry.nh[2] <= 100);
  assert.ok(solved.nextEntry.asas !== null && solved.nextEntry.asas >= 0 && solved.nextEntry.asas <= 100);
  // Final score after rounding matches target 84
  assert.equal(verifyExactFinal(solved.nextEntry, sampleSubject, intConfig), 84);
});

test('reverse grading hits decimal2 target precisely even with single auto column', () => {
  const entry = {
    nh: [80, 82, 84, null, null, null, null, null],
    asts: 85,
    asas: null,
  };
  const solved = solveReverseGradingForStudent({
    studentId: 'stu_2',
    subject: sampleSubject,
    entry,
    targetScore: 84.75,
    manualCols: ['NH1', 'NH2', 'NH3', 'ASTS'],
    config: decConfig,
  });

  assert.equal(solved.status, 'ok');
  assert.equal(solved.achievable, true);
  assert.equal(verifyExactFinal(solved.nextEntry, sampleSubject, decConfig), 84.75);
});

test('reverse grading introduces reasonable variation across auto components and across students', () => {
  const s1 = solveReverseGradingForStudent({
    studentId: 'stu_a',
    subject: sampleSubject,
    entry: DEFAULT_SCORE_ENTRY(),
    targetScore: 85,
    manualCols: [],
    config: intConfig,
  });
  const s2 = solveReverseGradingForStudent({
    studentId: 'stu_b',
    subject: sampleSubject,
    entry: DEFAULT_SCORE_ENTRY(),
    targetScore: 85,
    manualCols: [],
    config: intConfig,
  });

  const vals1 = [
    s1.nextEntry.nh[0],
    s1.nextEntry.nh[1],
    s1.nextEntry.nh[2],
    s1.nextEntry.asts,
    s1.nextEntry.asas,
  ];
  const vals2 = [
    s2.nextEntry.nh[0],
    s2.nextEntry.nh[1],
    s2.nextEntry.nh[2],
    s2.nextEntry.asts,
    s2.nextEntry.asas,
  ];

  // Not all components identical for student 1
  assert.ok(new Set(vals1).size >= 3, `Expected varied components, got ${vals1.join(', ')}`);
  // Different students don't get the exact same copy-pasted pattern
  assert.notDeepEqual(vals1, vals2);
  // Both still achieve exact target 85
  assert.equal(verifyExactFinal(s1.nextEntry, sampleSubject, intConfig), 85);
  assert.equal(verifyExactFinal(s2.nextEntry, sampleSubject, intConfig), 85);
});

test('reverse grading detects unachievable targets (too high and too low) and clamps 0-100', () => {
  const lowManualEntry = {
    nh: [20, 20, 20, null, null, null, null, null],
    asts: 20,
    asas: null,
  };
  const tooHigh = solveReverseGradingForStudent({
    studentId: 'stu_low',
    subject: sampleSubject,
    entry: lowManualEntry,
    targetScore: 80,
    manualCols: ['NH1', 'NH2', 'NH3', 'ASTS'],
    config: intConfig,
  });
  assert.equal(tooHigh.status, 'unachievable');
  assert.equal(tooHigh.achievable, false);
  assert.equal(tooHigh.nextEntry.asas, 100);
  assert.ok(tooHigh.warning && tooHigh.warning.includes('tidak dapat dicapai'));

  const highManualEntry = {
    nh: [95, 95, 95, null, null, null, null, null],
    asts: 95,
    asas: null,
  };
  const tooLow = solveReverseGradingForStudent({
    studentId: 'stu_high',
    subject: sampleSubject,
    entry: highManualEntry,
    targetScore: 50,
    manualCols: ['NH1', 'NH2', 'NH3', 'ASTS'],
    config: intConfig,
  });
  assert.equal(tooLow.status, 'unachievable');
  assert.equal(tooLow.achievable, false);
  assert.equal(tooLow.nextEntry.asas, 0);
});

test('reverse grading reports missing_manual without altering manual values', () => {
  const partialEntry = {
    nh: [82, null, null, null, null, null, null, null],
    asts: null,
    asas: null,
  };
  const res = solveReverseGradingForStudent({
    studentId: 'stu_m',
    subject: sampleSubject,
    entry: partialEntry,
    targetScore: 85,
    manualCols: ['NH1', 'ASTS'],
    config: intConfig,
  });
  assert.equal(res.status, 'missing_manual');
  assert.equal(res.achievable, false);
  assert.deepEqual(res.missingManualCols, ['ASTS']);
  assert.equal(res.nextEntry.nh[0], 82);
  assert.equal(res.nextEntry.asts, null);
});

test('batch sheet recalculation integrates directly with computeSubjectResultsForClass', () => {
  const students = [makeStudent('s1', 'Andi'), makeStudent('s2', 'Budi')];
  const sheet: SubjectScoreSheet = {
    subjectId: sampleSubject.id,
    gradesByStudent: {
      s1: {
        nh: [76, null, null, null, null, null, null, null],
        asts: 80,
        asas: null,
        reverseTarget: 82,
      },
      s2: {
        nh: [90, null, null, null, null, null, null, null],
        asts: 88,
        asas: null,
        reverseTarget: 91,
      },
    },
    katrolFinal: DEFAULT_KATROL_FINAL(sampleSubject.kktp),
    katrolQuick: DEFAULT_KATROL_QUICK(sampleSubject.kktp),
    reverseGrading: {
      ...DEFAULT_REVERSE_GRADING(sampleSubject.kktp),
      enabled: true,
      manualCols: ['NH1', 'ASTS'],
    },
  };

  const { nextSheet } = recalculateReverseGradingSheet({
    students,
    subject: sampleSubject,
    sheet,
    config: intConfig,
  });

  const computed = computeSubjectResultsForClass(students, sampleSubject, nextSheet, intConfig);
  assert.equal(computed.s1.finalScore, 82);
  assert.equal(computed.s2.finalScore, 91);
});
