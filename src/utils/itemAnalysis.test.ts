import test from 'node:test';
import assert from 'node:assert/strict';
import { createTestClassFixture as createSeedClassBundle } from './testFixtures';
import {
  computeAssessmentItemAnalysis,
  computeCrossSubjectRemedialMatrix,
} from './itemAnalysis';

test('computeCrossSubjectRemedialMatrix counts remedial students across all subjects', () => {
  const bundle = createSeedClassBundle();
  const matrix = computeCrossSubjectRemedialMatrix(bundle);

  assert.equal(matrix.studentRows.length, bundle.students.length);
  for (const row of matrix.studentRows) {
    assert.equal(Object.keys(row.cells).length, bundle.subjects.length);
    const countedRemedial = Object.values(row.cells).filter((c) => c.isRemedial).length;
    assert.equal(row.remedialCount, countedRemedial);
  }
  const sumSubjectRemedial = Object.values(matrix.remedialCountBySubject).reduce(
    (a, b) => a + b,
    0
  );
  assert.equal(sumSubjectRemedial, matrix.totalRemedialCells);
});

test('computeAssessmentItemAnalysis calculates mean, difficulty index, and discrimination index', () => {
  const bundle = createSeedClassBundle();
  const subj = bundle.subjects[0];
  const sheet = bundle.scores[subj.id];

  const metrics = computeAssessmentItemAnalysis(bundle.students, subj, sheet);
  const enabledCount = subj.nhColumns.filter((c) => c.enabled).length;
  // enabled NH + ASTS + ASAS
  assert.equal(metrics.length, enabledCount + 2);

  const astsMetric = metrics.find((m) => m.key === 'ASTS');
  assert.ok(astsMetric);
  assert.ok(astsMetric.filledCount > 0);
  assert.ok(astsMetric.difficultyIndex !== null && astsMetric.difficultyIndex >= 0 && astsMetric.difficultyIndex <= 1);
  if (astsMetric.filledCount >= 6) {
    assert.ok(astsMetric.discriminationIndex !== null);
  }
});
