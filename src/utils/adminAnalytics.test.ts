import test from 'node:test';
import assert from 'node:assert/strict';
import { createEmptyClassBundle } from '../data/seedData';
import { DEFAULT_KATROL_FINAL, DEFAULT_KATROL_QUICK } from './calculations';
import {
  buildCrossClassGradeRows,
  computeAdminDashboardSummary,
} from './adminAnalytics';

function makeSampleClasses() {
  const c1 = createEmptyClassBundle({ id: 'kelas_1a', name: 'Kelas 1A', phase: 'Fase A' });
  c1.meta.classIdentity.teacherName = 'Ibu Ani';
  c1.students = [
    {
      id: 's1',
      orderIndex: 0,
      nis: '101',
      nisn: '001',
      name: 'Budi Santoso',
      gender: 'L',
      attendanceByMonth: {},
      p5Dimensions: [],
      positiveTags: [],
      improvementTags: [],
      homeroomNote: '',
    },
    {
      id: 's2',
      orderIndex: 1,
      nis: '102',
      nisn: '002',
      name: 'Citra Dewi',
      gender: 'P',
      attendanceByMonth: {},
      p5Dimensions: [],
      positiveTags: [],
      improvementTags: [],
      homeroomNote: '',
    },
  ];
  c1.subjects = [
    {
      id: 'mat',
      orderIndex: 0,
      name: 'Matematika',
      kktp: 75,
      nhColumns: Array.from({ length: 8 }, (_, i) => ({
        key: `NH${i + 1}`,
        label: `NH ${i + 1}`,
        enabled: i === 0,
        tp: 'Berhitung',
      })),
    },
  ];
  c1.scores = {
    mat: {
      subjectId: 'mat',
      katrolFinal: DEFAULT_KATROL_FINAL(75),
      katrolQuick: DEFAULT_KATROL_QUICK(75),
      gradesByStudent: {
        s1: { nh: [90, null, null, null, null, null, null, null], asts: 80, asas: 90 },
        s2: { nh: [60, null, null, null, null, null, null, null], asts: 60, asas: 60 },
      },
    },
  };

  const c2 = createEmptyClassBundle({ id: 'kelas_6b', name: 'Kelas 6B', phase: 'Fase C' });
  c2.meta.classIdentity.teacherName = 'Pak Joko';
  c2.students = [
    {
      id: 's3',
      orderIndex: 0,
      nis: '201',
      nisn: '003',
      name: 'Andi Wijaya',
      gender: 'L',
      attendanceByMonth: {},
      p5Dimensions: [],
      positiveTags: [],
      improvementTags: [],
      homeroomNote: '',
    },
  ];
  c2.subjects = [
    {
      id: 'mat2',
      orderIndex: 0,
      name: 'Matematika',
      kktp: 75,
      nhColumns: Array.from({ length: 8 }, (_, i) => ({
        key: `NH${i + 1}`,
        label: `NH ${i + 1}`,
        enabled: i === 0,
        tp: 'Pecahan',
      })),
    },
  ];
  c2.scores = {
    mat2: {
      subjectId: 'mat2',
      katrolFinal: DEFAULT_KATROL_FINAL(75),
      katrolQuick: DEFAULT_KATROL_QUICK(75),
      gradesByStudent: {
        s3: { nh: [80, null, null, null, null, null, null, null], asts: 80, asas: 80 },
      },
    },
  };

  return [c1, c2];
}

test('computeAdminDashboardSummary aggregates KPIs, averages, KKTP pass rates, and score bands across all classes', () => {
  const classes = makeSampleClasses();
  const summary = computeAdminDashboardSummary(classes);

  assert.equal(summary.totalClasses, 2);
  assert.equal(summary.totalStudents, 3);
  assert.equal(summary.totalSubjects, 2);
  assert.equal(summary.scoredCellsCount, 3);
  assert.equal(summary.totalTuntasCells, 2);
  assert.equal(summary.totalRemedialCells, 1);
  assert.equal(summary.schoolKktpPassRatePct, 67);
  assert.equal(summary.perClass.length, 2);

  const m1 = summary.perClass[0];
  assert.equal(m1.classId, 'kelas_1a');
  assert.equal(m1.tuntasCells, 1);
  assert.equal(m1.remedialCells, 1);
  assert.equal(m1.kktpPassRatePct, 50);
  assert.equal(m1.band85to100, 1);
  assert.equal(m1.band60to74, 1);
});

test('buildCrossClassGradeRows filters across classes by classId, subjectName, status, and searchQuery', () => {
  const classes = makeSampleClasses();

  const all = buildCrossClassGradeRows(classes);
  assert.equal(all.rows.length, 3);
  assert.deepEqual(all.availableSubjectNames, ['Matematika']);

  const remedialOnly = buildCrossClassGradeRows(classes, { status: 'remedial' });
  assert.equal(remedialOnly.rows.length, 1);
  assert.equal(remedialOnly.rows[0].studentName, 'Citra Dewi');

  const class2Only = buildCrossClassGradeRows(classes, {
    classId: 'kelas_6b',
    searchQuery: 'joko',
  });
  assert.equal(class2Only.rows.length, 1);
  assert.equal(class2Only.rows[0].studentName, 'Andi Wijaya');
});
