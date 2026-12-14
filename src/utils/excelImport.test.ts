import test from 'node:test';
import assert from 'node:assert/strict';
import * as XLSX from 'xlsx';
import { createTestClassFixture as createSeedClassBundle } from './testFixtures';
import {
  detectScoreImportPreview,
  detectStudentImportPreview,
  parseWorkbookGrid,
} from './excelImport';

test('detectStudentImportPreview parses Dapodik-style headers and detects existing vs new students', () => {
  const bundle = createSeedClassBundle();
  const existing = bundle.students.slice(0, 2);

  const wb = XLSX.utils.book_new();
  const sheetData = [
    ['DAFTAR PESERTA DIDIK DAPODIK'],
    ['No', 'Nama Peserta Didik', 'NIPD', 'NISN', 'JK'],
    [1, existing[0].name, existing[0].nis, existing[0].nisn, existing[0].gender],
    [2, 'Siswa Baru Nusantara', '202699', '0159998887', 'P'],
  ];
  const ws = XLSX.utils.aoa_to_sheet(sheetData);
  XLSX.utils.book_append_sheet(wb, ws, 'Peserta Didik');
  const buf = XLSX.write(wb, { type: 'array', bookType: 'xlsx' }) as ArrayBuffer;

  const { rows, sheetName } = parseWorkbookGrid(buf);
  const preview = detectStudentImportPreview(rows, existing, sheetName);

  assert.equal(preview.warnings.length, 0);
  assert.equal(preview.rows.length, 2);
  assert.equal(preview.rows[0].action, 'update');
  assert.equal(preview.rows[0].matchedStudentId, existing[0].id);
  assert.equal(preview.rows[1].action, 'create');
  assert.equal(preview.rows[1].gender, 'P');
  assert.equal(preview.rows[1].nis, '202699');
});

test('detectScoreImportPreview matches students by NISN/NIS/Name and parses NH/ASTS/ASAS', () => {
  const bundle = createSeedClassBundle();
  const subject = bundle.subjects[0];
  const s1 = bundle.students[0];
  const s2 = bundle.students[1];

  const wb = XLSX.utils.book_new();
  const sheetData = [
    ['NISN', 'Nama Siswa', 'NH1', 'NH2', 'ASTS', 'ASAS'],
    [s1.nisn, s1.name, 91, 88, 86, 90],
    ['', s2.name.toLowerCase(), '78,5', 80, 75, '84'],
    ['9999999999', 'Bukan Murid Kelas Ini', 70, 70, 70, 70],
  ];
  const ws = XLSX.utils.aoa_to_sheet(sheetData);
  XLSX.utils.book_append_sheet(wb, ws, 'Nilai');
  const buf = XLSX.write(wb, { type: 'array', bookType: 'xlsx' }) as ArrayBuffer;

  const { rows } = parseWorkbookGrid(buf);
  const preview = detectScoreImportPreview(rows, bundle.students, subject);

  assert.equal(preview.matchedCount, 2);
  assert.equal(preview.unmatchedCount, 1);
  assert.deepEqual(preview.detectedColumns, ['NH1', 'NH2', 'ASTS', 'ASAS']);
  assert.equal(preview.rows[0].matchedStudentId, s1.id);
  assert.equal(preview.rows[0].matchBy, 'nisn');
  assert.equal(preview.rows[0].entry.nh[0], 91);
  assert.equal(preview.rows[0].entry.asas, 90);
  assert.equal(preview.rows[1].matchedStudentId, s2.id);
  assert.equal(preview.rows[1].matchBy, 'name');
  assert.equal(preview.rows[1].entry.nh[0], 78.5);
});
