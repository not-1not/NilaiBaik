import test from 'node:test';
import assert from 'node:assert/strict';
import {
  calculateNhAverage,
  calculateQuickAdjustedColumnValue,
  calculateWeightedFinal,
  computeClassRanks,
  computeSubjectRankMap,
  computeSubjectResultsForClass,
  DEFAULT_KATROL_FINAL,
  DEFAULT_KATROL_QUICK,
  generateERaporDescription,
  parseScoreInput,
} from './calculations';
import type { GradingConfig, Student, Subject, SubjectScoreSheet } from '../types/nilai';

const baseSubject: Subject = {
  id: 'sub_mtk',
  orderIndex: 0,
  name: 'Matematika',
  kktp: 75,
  nhColumns: [
    { key: 'NH1', label: 'NH 1', enabled: true, tp: 'Operasi hitung pecahan' },
    { key: 'NH2', label: 'NH 2', enabled: true, tp: 'Bangun ruang kubus dan balok' },
    { key: 'NH3', label: 'NH 3', enabled: false, tp: '' },
    { key: 'NH4', label: 'NH 4', enabled: false, tp: '' },
    { key: 'NH5', label: 'NH 5', enabled: false, tp: '' },
    { key: 'NH6', label: 'NH 6', enabled: false, tp: '' },
    { key: 'NH7', label: 'NH 7', enabled: false, tp: '' },
    { key: 'NH8', label: 'NH 8', enabled: false, tp: '' },
  ],
};

const baseConfig: GradingConfig = {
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

test('parseScoreInput parses integer, dot decimal, comma decimal, and clamps 0-100', () => {
  assert.equal(parseScoreInput(''), null);
  assert.equal(parseScoreInput('   '), null);
  assert.equal(parseScoreInput('85'), 85);
  assert.equal(parseScoreInput('85.5'), 85.5);
  assert.equal(parseScoreInput('85,75'), 85.75);
  assert.equal(parseScoreInput('120'), 100);
  assert.equal(parseScoreInput('-5'), 0);
  assert.equal(parseScoreInput('abc'), null);
});

test('calculateQuickAdjustedColumnValue never lowers scores and caps at 100', () => {
  const quick = { ...DEFAULT_KATROL_QUICK(75), enabled: true, targetColumn: 'ASTS' as const, method: 'flat_add' as const, flatPoints: 10 };
  assert.equal(calculateQuickAdjustedColumnValue(60, 'ASTS', quick), 70);
  assert.equal(calculateQuickAdjustedColumnValue(95, 'ASTS', quick), 100);
  assert.equal(calculateQuickAdjustedColumnValue(60, 'ASAS', quick), 60);

  const sqrtQuick = { ...DEFAULT_KATROL_QUICK(75), enabled: true, targetColumn: 'ASTS' as const, method: 'sqrt' as const };
  assert.equal(calculateQuickAdjustedColumnValue(64, 'ASTS', sqrtQuick), 80);
});

test('calculateNhAverage and calculateWeightedFinal handle partial grades', () => {
  const nhAvg = calculateNhAverage([80, 90, 10, null, null, null, null, null], baseSubject);
  // NH3 is disabled so 10 is ignored
  assert.equal(nhAvg, 85);
  const final = calculateWeightedFinal(85, 75, null, baseConfig);
  // (85*40 + 75*30) / 70 = 5650 / 70 = 80.714285...
  assert.ok(final !== null && Math.abs(final - 80.7142857) < 0.001);
});

test('computeClassRanks handles ties and excludes unscored students', () => {
  const ranks = computeClassRanks([
    { id: 's1', avg: 90, count: 3 },
    { id: 's2', avg: 90, count: 3 },
    { id: 's3', avg: 85, count: 3 },
    { id: 's4', avg: 0, count: 0 },
  ]);
  assert.equal(ranks.get('s1'), 1);
  assert.equal(ranks.get('s2'), 1);
  assert.equal(ranks.get('s3'), 3);
  assert.equal(ranks.get('s4'), undefined);
});

test('computeSubjectResultsForClass applies Katrol Final monotonically and builds e-Rapor description', () => {
  const stuA = makeStudent('a', 'Budi Santoso');
  const stuB = makeStudent('b', 'Siti Aminah');
  const sheet: SubjectScoreSheet = {
    subjectId: baseSubject.id,
    gradesByStudent: {
      a: { nh: [60, 70, null, null, null, null, null, null], asts: 60, asas: 60 },
      b: { nh: [92, 84, null, null, null, null, null, null], asts: 88, asas: 90 },
    },
    katrolFinal: { ...DEFAULT_KATROL_FINAL(75), enabled: true, method: 'to_kktp', alpha: 0.5, kktpTarget: 75 },
    katrolQuick: DEFAULT_KATROL_QUICK(75),
  };

  const results = computeSubjectResultsForClass([stuA, stuB], baseSubject, sheet, baseConfig);
  assert.equal(results.a.rawFinal, 62);
  assert.equal(results.a.finalScore, 68.5);
  assert.equal(results.a.isKatrolApplied, true);
  assert.equal(results.b.rawFinal, 88.6);
  assert.equal(results.b.finalScore, 88.6);

  const desc = generateERaporDescription(stuB.name, baseSubject, sheet.gradesByStudent.b);
  assert.equal(desc.hasData, true);
  assert.match(desc.text, /operasi hitung pecahan/i);
});

test('computeSubjectRankMap ranks students per subject with ties and skips unscored students', () => {
  const stuA = makeStudent('a', 'Siswa A');
  const stuB = makeStudent('b', 'Siswa B');
  const stuC = makeStudent('c', 'Siswa C');
  const stuD = makeStudent('d', 'Siswa D');
  const sheet: SubjectScoreSheet = {
    subjectId: baseSubject.id,
    gradesByStudent: {
      a: { nh: [80, 80, null, null, null, null, null, null], asts: 80, asas: 80 },
      b: { nh: [90, 90, null, null, null, null, null, null], asts: 90, asas: 90 },
      c: { nh: [80, 80, null, null, null, null, null, null], asts: 80, asas: 80 },
    },
    katrolFinal: DEFAULT_KATROL_FINAL(75),
    katrolQuick: DEFAULT_KATROL_QUICK(75),
  };

  const results = computeSubjectResultsForClass(
    [stuA, stuB, stuC, stuD],
    baseSubject,
    sheet,
    baseConfig
  );
  const rankMap = computeSubjectRankMap([stuA, stuB, stuC, stuD], results);
  assert.equal(rankMap.get('b'), 1);
  assert.equal(rankMap.get('a'), 2);
  assert.equal(rankMap.get('c'), 2);
  assert.equal(rankMap.get('d'), undefined);
});
