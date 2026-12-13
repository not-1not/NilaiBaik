import test from 'node:test';
import assert from 'node:assert/strict';
import type { GradingConfig, Student, Subject, SubjectScoreSheet } from '../types/nilai';
import { DEFAULT_KATROL_FINAL, DEFAULT_KATROL_QUICK } from './calculations';
import { formStudyGroups, formatGroupsForClipboard } from './groupFormation';

const gradingConfig: GradingConfig = {
  weightNH: 40,
  weightASTS: 30,
  weightASAS: 30,
  roundingMode: 'integer',
};

const mathSubject: Subject = {
  id: 'matematika',
  orderIndex: 0,
  name: 'Matematika',
  kktp: 75,
  nhColumns: Array.from({ length: 8 }, (_, idx) => ({
    key: `NH${idx + 1}`,
    label: `NH ${idx + 1}`,
    enabled: idx === 0,
    tp: idx === 0 ? 'Bilangan bulat' : '',
  })),
};

const ipaSubject: Subject = {
  ...mathSubject,
  id: 'ipas',
  name: 'IPAS',
};

function makeStudent(id: string, name: string, gender: 'L' | 'P', idx: number): Student {
  return {
    id,
    orderIndex: idx,
    nis: `10${idx}`,
    nisn: `0010${idx}`,
    name,
    gender,
    attendanceByMonth: {},
    p5Dimensions: [],
    positiveTags: [],
    improvementTags: [],
    homeroomNote: '',
  };
}

const students: Student[] = [
  makeStudent('s1', 'Andi', 'L', 0),
  makeStudent('s2', 'Budi', 'L', 1),
  makeStudent('s3', 'Cahyo', 'L', 2),
  makeStudent('s4', 'Doni', 'L', 3),
  makeStudent('s5', 'Eko', 'L', 4),
  makeStudent('s6', 'Siti', 'P', 5),
  makeStudent('s7', 'Rani', 'P', 6),
  makeStudent('s8', 'Dewi', 'P', 7),
  makeStudent('s9', 'Putri', 'P', 8),
  makeStudent('s10', 'Lina', 'P', 9),
  makeStudent('s11', 'Fajar', 'L', 10),
  makeStudent('s12', 'Nadia', 'P', 11),
];

function makeScoreSheet(subjectId: string, scoreMap: Record<string, number>): SubjectScoreSheet {
  const gradesByStudent: SubjectScoreSheet['gradesByStudent'] = {};
  for (const [stuId, val] of Object.entries(scoreMap)) {
    gradesByStudent[stuId] = {
      nh: [val, null, null, null, null, null, null, null],
      asts: val,
      asas: val,
    };
  }
  return {
    subjectId,
    gradesByStudent,
    katrolFinal: DEFAULT_KATROL_FINAL(75),
    katrolQuick: DEFAULT_KATROL_QUICK(75),
  };
}

const mathSheet = makeScoreSheet('matematika', {
  s1: 98,
  s2: 92,
  s3: 84,
  s4: 74,
  s5: 66,
  s11: 60,
  s6: 96,
  s7: 90,
  s8: 82,
  s9: 72,
  s10: 64,
  s12: 62,
});

// Inverted scores in IPAS to prove grouping adapts to selected subject
const ipaSheet = makeScoreSheet('ipas', {
  s1: 62,
  s2: 68,
  s3: 75,
  s4: 86,
  s5: 95,
  s11: 99,
  s6: 65,
  s7: 70,
  s8: 78,
  s9: 88,
  s10: 94,
  s12: 97,
});

test('balanced_subject_gender distributes L and P evenly across all groups', () => {
  const result = formStudyGroups({
    students,
    groupCount: 4,
    subject: mathSubject,
    scoreSheet: mathSheet,
    gradingConfig,
    mode: 'balanced_subject_gender',
    rng: () => 0.5,
  });

  assert.equal(result.groups.length, 4);
  assert.equal(result.maxMaleDiff, 1);
  assert.equal(result.maxFemaleDiff, 1);

  for (const g of result.groups) {
    assert.equal(g.members.length, 3);
    assert.ok(g.maleCount >= 1 && g.maleCount <= 2);
    assert.ok(g.femaleCount >= 1 && g.femaleCount <= 2);
  }
});

test('balanced_subject_gender keeps group averages tightly balanced', () => {
  const result = formStudyGroups({
    students,
    groupCount: 3,
    subject: mathSubject,
    scoreSheet: mathSheet,
    gradingConfig,
    mode: 'balanced_subject_gender',
    rng: () => 0.5,
  });

  assert.equal(result.groups.length, 3);
  assert.equal(result.maxMaleDiff, 0); // 6 L / 3 = 2 each
  assert.equal(result.maxFemaleDiff, 0); // 6 P / 3 = 2 each
  assert.ok(
    result.averageSpread <= 2.5,
    `Expected tight average spread, got ${result.averageSpread}`
  );
});

test('group scores reflect the currently selected subject rather than another subject', () => {
  const resMath = formStudyGroups({
    students,
    groupCount: 3,
    subject: mathSubject,
    scoreSheet: mathSheet,
    gradingConfig,
    mode: 'balanced_subject_gender',
    rng: () => 0.5,
  });

  const resIpa = formStudyGroups({
    students,
    groupCount: 3,
    subject: ipaSubject,
    scoreSheet: ipaSheet,
    gradingConfig,
    mode: 'balanced_subject_gender',
    rng: () => 0.5,
  });

  const s1MathScore = resMath.groups
    .flatMap((g) => g.members)
    .find((m) => m.student.id === 's1')?.score;
  const s1IpaScore = resIpa.groups
    .flatMap((g) => g.members)
    .find((m) => m.student.id === 's1')?.score;

  assert.equal(s1MathScore, 98);
  assert.equal(s1IpaScore, 62);
  assert.equal(resMath.subjectName, 'Matematika');
  assert.equal(resIpa.subjectName, 'IPAS');

  const text = formatGroupsForClipboard(resIpa, 'Kelas V-A');
  assert.ok(text.includes('IPAS'));
  assert.ok(text.includes('Kelompok 1'));
});
