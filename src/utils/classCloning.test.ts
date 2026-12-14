import test from 'node:test';
import assert from 'node:assert/strict';
import { createTestClassFixture as createSeedClassBundle } from './testFixtures';
import {
  cloneClassForNextTerm,
  incrementAcademicYear,
  inferPhaseFromClassName,
  suggestCloneDefaults,
} from './classCloning';

test('incrementAcademicYear and inferPhaseFromClassName advance grades and phases properly', () => {
  assert.equal(incrementAcademicYear('2025/2026'), '2026/2027');
  assert.equal(inferPhaseFromClassName('Kelas 1A', 'Fase C'), 'Fase A');
  assert.equal(inferPhaseFromClassName('Kelas 2', 'Fase C'), 'Fase A');
  assert.equal(inferPhaseFromClassName('Kelas 3B', 'Fase A'), 'Fase B');
  assert.equal(inferPhaseFromClassName('Kelas 5A', 'Fase A'), 'Fase C');
});

test('suggestCloneDefaults transitions semester 1->2 within same grade or 2->1 next grade', () => {
  const bundle = createSeedClassBundle();
  bundle.meta.name = 'Kelas 2A';
  bundle.meta.phase = 'Fase A';
  bundle.meta.schoolIdentity.semester = '1';
  bundle.meta.schoolIdentity.academicYear = '2025/2026';

  const sem2Opts = suggestCloneDefaults(bundle, 'next_semester');
  assert.equal(sem2Opts.targetClassName, 'Kelas 2A');
  assert.equal(sem2Opts.targetPhase, 'Fase A');
  assert.equal(sem2Opts.targetSemester, '2');
  assert.equal(sem2Opts.targetAcademicYear, '2025/2026');

  bundle.meta.schoolIdentity.semester = '2';
  const grade3Opts = suggestCloneDefaults(bundle, 'next_grade');
  assert.equal(grade3Opts.targetClassName, 'Kelas 3A');
  assert.equal(grade3Opts.targetPhase, 'Fase B');
  assert.equal(grade3Opts.targetSemester, '1');
  assert.equal(grade3Opts.targetAcademicYear, '2026/2027');
});

test('cloneClassForNextTerm creates fresh IDs and resets scores & attendance cleanly', () => {
  const bundle = createSeedClassBundle();
  bundle.students[0].homeroomNote = 'Catatan lama';
  bundle.students[0].achievements = ['Juara 1 Lomba Membaca'];
  bundle.students[0].ekskulRecords = [{ name: 'Pramuka', description: 'Aktif' }];

  const opts = suggestCloneDefaults(bundle, 'next_grade');
  const cloned = cloneClassForNextTerm(bundle, opts);

  assert.notEqual(cloned.meta.id, bundle.meta.id);
  assert.equal(cloned.students.length, bundle.students.length);
  assert.equal(cloned.subjects.length, bundle.subjects.length);
  assert.notEqual(cloned.students[0].id, bundle.students[0].id);
  assert.equal(cloned.students[0].name, bundle.students[0].name);
  assert.equal(cloned.students[0].homeroomNote, '');
  assert.deepEqual(cloned.students[0].achievements, []);
  assert.deepEqual(cloned.students[0].ekskulRecords, []);

  const firstSubId = cloned.subjects[0].id;
  const firstStuId = cloned.students[0].id;
  assert.equal(cloned.scores[firstSubId].gradesByStudent[firstStuId].asts, null);
  assert.equal(cloned.scores[firstSubId].gradesByStudent[firstStuId].asas, null);
  assert.deepEqual(
    cloned.scores[firstSubId].gradesByStudent[firstStuId].nh,
    [null, null, null, null, null, null, null, null]
  );
});
