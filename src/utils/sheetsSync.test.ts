import test from 'node:test';
import assert from 'node:assert/strict';
import { createTestClassFixture as createSeedClassBundle } from './testFixtures';
import {
  formatClassNamesSummary,
  formatSheetSyncSummary,
  formatSheetTimestamp,
  hasSheetSyncChanges,
  parseGoogleSheetsToClassBundle,
  prepareFullDatabaseSheetData,
  SHEET_TITLE_DIRECTORY,
  SHEET_TITLE_LEGER,
  SHEET_TITLE_SCHOOL,
  SHEET_TITLE_STUDENTS,
} from './sheetsSync';

test('prepareFullDatabaseSheetData creates 1 file named with class + timestamp and 3 + subjects tabs with layout metadata', () => {
  const bundle = createSeedClassBundle();
  const sampleDate = '2026-12-14T08:45:00';
  const prepared = prepareFullDatabaseSheetData(bundle, sampleDate);

  assert.ok(prepared.spreadsheetTitle.includes(bundle.meta.name));
  assert.ok(prepared.spreadsheetTitle.includes('2026-12-14 08.45'));
  // 3 base tabs + 5 subject tabs
  assert.equal(prepared.tabs.length, 3 + bundle.subjects.length);
  assert.equal(prepared.tabs[0].title, SHEET_TITLE_SCHOOL);
  assert.equal(prepared.tabs[1].title, SHEET_TITLE_STUDENTS);
  assert.equal(prepared.tabs[2].title, SHEET_TITLE_LEGER);
  assert.equal(prepared.tabs[1].layout?.frozenRowCount, 3);
  assert.equal(prepared.tabs[1].layout?.frozenColumnCount, 5);
  assert.equal(prepared.tabs[2].layout?.headerRowIndex, 3);

  for (const subj of bundle.subjects) {
    assert.ok(
      prepared.tabs.some((t) => t.title === `Mapel - ${subj.name}`),
      `Missing tab for ${subj.name}`
    );
  }
});

test('parseGoogleSheetsToClassBundle applies CRUD edits for school, students (add/update/delete), and subject scores', () => {
  const bundle = createSeedClassBundle();
  const prepared = prepareFullDatabaseSheetData(bundle);

  // Convert numbers to strings like Sheets API returns
  const rawTabs = prepared.tabs.map((t) => ({
    title: t.title,
    values: t.rows.map((r) => r.map((c) => String(c))),
  }));

  // Unmodified round-trip should report no changes
  const noopDiff = parseGoogleSheetsToClassBundle(bundle, rawTabs);
  assert.equal(hasSheetSyncChanges(noopDiff), false);

  // 1. Update school name & teacher name in Identitas Sekolah
  const schoolTab = rawTabs.find((t) => t.title === SHEET_TITLE_SCHOOL)!;
  const schoolRow = schoolTab.values.find((r) => r[0] === 'Nama Sekolah')!;
  schoolRow[1] = 'SD Negeri Harapan Bangsa';

  // 2. Edit student 1 note, remove last student, and add a new student in Identitas Siswa
  const stuTab = rawTabs.find((t) => t.title === SHEET_TITLE_STUDENTS)!;
  const headerIdx = stuTab.values.findIndex((r) => r[4] === 'Nama Siswa');
  // Edit first student's homeroom note (col 9)
  stuTab.values[headerIdx + 1][9] = 'Aktif dan sangat rajin di kelas.';
  // Remove last student row
  stuTab.values.pop();
  // Add brand-new student row (blank ID Siswa)
  stuTab.values.push([
    '',
    '8',
    '2026999',
    '0149999999',
    'Zaki Pratama Baru',
    'L',
    'Mandiri, Kreatif',
    'Disiplin',
    '',
    'Siswa pindahan baru.',
    '0',
    '0',
    '0',
  ]);

  // 3. Edit score in Matematika tab (comma decimal, clear NH2, and new student score)
  const mathTab = rawTabs.find((t) => t.title === 'Mapel - Matematika')!;
  const mathHeaderIdx = mathTab.values.findIndex((r) => r[3] === 'Nama Siswa');
  // Col 4 is NH1, Col 5 is NH2, Col 12 is ASTS
  mathTab.values[mathHeaderIdx + 1][4] = '95,5';
  mathTab.values[mathHeaderIdx + 1][5] = '';
  mathTab.values[mathHeaderIdx + 1][12] = '91';
  // Add score row for newly added student matched by name
  mathTab.values.push([
    '',
    '8',
    '2026999',
    'Zaki Pratama Baru',
    '88',
    '90',
    '',
    '',
    '',
    '',
    '',
    '',
    '84',
    '86',
  ]);

  // 4. Add a brand-new Mapel tab in Google Sheets
  rawTabs.push({
    title: 'Mapel - Bahasa Inggris',
    values: [
      ['NILAI MATA PELAJARAN: BAHASA INGGRIS'],
      ['ID Mapel', '', 'Nama Mapel', 'Bahasa Inggris', 'KKTP', '76'],
      ['ID Siswa', 'No', 'NIS', 'Nama Siswa', 'NH1', 'ASTS', 'ASAS'],
      ['', '1', '240501', 'Adelia Putri Rahmawati', '89', '90', '92'],
    ],
  });

  const diff = parseGoogleSheetsToClassBundle(bundle, rawTabs);

  assert.equal(hasSheetSyncChanges(diff), true);
  assert.ok(formatSheetSyncSummary(diff).includes('1 siswa ditambahkan'));
  assert.equal(diff.schoolUpdated, true);
  assert.equal(
    diff.updatedBundle.meta.schoolIdentity.schoolName,
    'SD Negeri Harapan Bangsa'
  );
  assert.equal(diff.studentsAdded, 1);
  assert.equal(diff.studentsUpdated, 1);
  assert.equal(diff.studentsRemoved, 1);
  assert.equal(diff.updatedBundle.students.length, bundle.students.length);

  const firstStu = diff.updatedBundle.students[0];
  assert.equal(firstStu.homeroomNote, 'Aktif dan sangat rajin di kelas.');

  const addedStu = diff.updatedBundle.students.find(
    (s) => s.name === 'Zaki Pratama Baru'
  );
  assert.ok(addedStu);

  const mathSubject = diff.updatedBundle.subjects.find(
    (s) => s.name === 'Matematika'
  )!;
  const mathSheet = diff.updatedBundle.scores[mathSubject.id];
  assert.equal(mathSheet.gradesByStudent[firstStu.id].nh[0], 95.5);
  assert.equal(mathSheet.gradesByStudent[firstStu.id].nh[1], null);
  assert.equal(mathSheet.gradesByStudent[firstStu.id].asts, 91);
  assert.equal(mathSheet.gradesByStudent[addedStu.id].nh[0], 88);
  assert.equal(mathSheet.gradesByStudent[addedStu.id].asas, 86);

  const englishSubj = diff.updatedBundle.subjects.find(
    (s) => s.name === 'Bahasa Inggris'
  );
  assert.ok(englishSubj);
  assert.equal(englishSubj.kktp, 76);
  assert.equal(
    diff.updatedBundle.scores[englishSubj.id].gradesByStudent[firstStu.id].asts,
    90
  );
  assert.ok(diff.scoresUpdated >= 7);
});

test('parseGoogleSheetsToClassBundle preserves reverse grading metadata and handles sparse student arrays', () => {
  const bundle = createSeedClassBundle();
  const mathSubj = bundle.subjects[0];
  const firstStu = bundle.students[0];
  bundle.scores[mathSubj.id] = {
    ...bundle.scores[mathSubj.id],
    reverseGrading: {
      enabled: true,
      manualCols: ['NH1', 'ASTS'],
      defaultTarget: 84,
    },
    gradesByStudent: {
      ...bundle.scores[mathSubj.id].gradesByStudent,
      [firstStu.id]: {
        ...bundle.scores[mathSubj.id].gradesByStudent[firstStu.id],
        reverseTarget: 86,
        reverseAutoCols: ['NH2', 'NH3', 'NH4', 'ASAS'],
      },
    },
  };
  // Simulate legacy/partial student missing optional array fields
  (firstStu as unknown as { p5Dimensions?: string[] }).p5Dimensions = undefined;

  const prepared = prepareFullDatabaseSheetData(bundle);
  const rawTabs = prepared.tabs.map((t) => ({
    title: t.title,
    values: t.rows.map((r) => r.map((c) => String(c))),
  }));

  const diff = parseGoogleSheetsToClassBundle(bundle, rawTabs);
  const syncedEntry = diff.updatedBundle.scores[mathSubj.id].gradesByStudent[firstStu.id];
  assert.equal(syncedEntry.reverseTarget, 86);
  assert.deepEqual(syncedEntry.reverseAutoCols, ['NH2', 'NH3', 'NH4', 'ASAS']);
  assert.equal(diff.updatedBundle.scores[mathSubj.id].reverseGrading?.enabled, true);
});

test('formatClassNamesSummary and formatSheetTimestamp produce readable Drive-safe names', () => {
  const cls1 = createSeedClassBundle();
  cls1.meta.name = 'Kelas IV-A';
  const cls2 = createSeedClassBundle();
  cls2.meta.name = 'Kelas IV-B';
  const cls3 = createSeedClassBundle();
  cls3.meta.name = 'Kelas V-A';
  const cls4 = createSeedClassBundle();
  cls4.meta.name = 'Kelas VI-B';

  assert.equal(formatClassNamesSummary([cls1, cls2]), 'Kelas IV-A, Kelas IV-B');
  assert.equal(
    formatClassNamesSummary([cls1, cls2, cls3, cls4]),
    'Kelas IV-A, Kelas IV-B, Kelas V-A (+1 lainnya)'
  );
  assert.equal(formatSheetTimestamp('2026-12-14T09:05:00'), '2026-12-14 09.05');
});

test('prepareAllClassesDatabaseSheetData and parseAllClassesDatabaseSheets round-trip classes, templates, directory, and formatting metadata', async () => {
  const {
    prepareAllClassesDatabaseSheetData,
    parseAllClassesDatabaseSheets,
    SHEET_TITLE_DB_SUMMARY,
    SHEET_TITLE_TEMPLATES,
  } = await import('./sheetsSync');
  const { PRESET_TEMPLATE_KURIKULUM_MERDEKA_RESMI } = await import('./raporTemplates');

  const cls1 = createSeedClassBundle();
  cls1.meta.id = 'kelas_5a_real';
  cls1.meta.name = 'Kelas V-A';
  cls1.students[0].ekskulRecords = [{ name: 'Pramuka', description: 'Aktif berlatih.' }];
  cls1.students[0].achievements = ['Juara 1 Lomba Matematika'];

  const cls2 = createSeedClassBundle();
  cls2.meta.id = 'kelas_6b_real';
  cls2.meta.name = 'Kelas VI-B';
  cls2.meta.phase = 'Fase C';
  cls2.students = cls2.students.slice(0, 3);

  const customTpl = {
    ...PRESET_TEMPLATE_KURIKULUM_MERDEKA_RESMI,
    id: 'tpl_custom_1',
    name: 'Template Kustom Sekolah',
    source: 'custom' as const,
  };
  const templateStore = {
    activeTemplateId: customTpl.id,
    customTemplates: [customTpl],
  };

  const teacherAccounts = [
    {
      id: 'guru_1',
      name: 'Ibu Sari Rahayu, S.Pd',
      username: 'sarirahayu',
      nip: '198705012015022001',
      active: true,
      assignedClassIds: ['kelas_5a_real'],
      updatedAt: '2026-12-14T08:00:00.000Z',
    },
  ];
  const globalSchoolIdentity = {
    schoolName: 'SD Negeri Nusantara 01',
    npsn: '20202020',
    address: 'Jl. Merdeka No. 10',
    academicYear: '2026/2027',
    semester: '1' as const,
    principalName: 'Drs. Ahmad Budiman, M.Pd',
    principalNip: '197001011998021001',
  };

  const exportedAt = '2026-12-14T14:30:00';
  const prepared = prepareAllClassesDatabaseSheetData(
    [cls1, cls2],
    cls2.meta.id,
    templateStore,
    exportedAt,
    { teacherAccounts, globalSchoolIdentity }
  );

  assert.ok(prepared.spreadsheetTitle.includes('Database Lengkap'));
  assert.ok(prepared.spreadsheetTitle.includes('Kelas V-A, Kelas VI-B'));
  assert.ok(prepared.spreadsheetTitle.includes('2 Kelas'));
  assert.ok(prepared.spreadsheetTitle.includes('2026-12-14 14.30'));
  assert.equal(prepared.tabs[0].title, SHEET_TITLE_DB_SUMMARY);
  assert.equal(prepared.tabs[1].title, SHEET_TITLE_TEMPLATES);
  assert.equal(prepared.tabs[2].title, SHEET_TITLE_DIRECTORY);
  assert.equal(prepared.tabs[0].layout?.tabTheme, 'navy');
  assert.equal(prepared.tabs[0].layout?.frozenRowCount, 4);
  assert.ok(prepared.tabs.some((t) => t.title.startsWith('K1 - ') && t.title.includes('Kelas V-A')));
  assert.ok(prepared.tabs.some((t) => t.title.startsWith('K2 - ') && t.title.includes('Kelas VI-B')));

  const rawTabs = prepared.tabs.map((t) => ({
    title: t.title,
    values: t.rows.map((r) => r.map((c) => String(c))),
  }));

  const restored = parseAllClassesDatabaseSheets(rawTabs);
  assert.equal(restored.classes.length, 2);
  assert.equal(restored.activeClassId, 'kelas_6b_real');
  assert.equal(restored.classes[0].meta.name, 'Kelas V-A');
  assert.equal(restored.classes[1].meta.name, 'Kelas VI-B');
  assert.equal(restored.classes[1].students.length, 3);
  assert.equal(
    restored.classes[0].students[0].ekskulRecords?.[0]?.name,
    'Pramuka'
  );
  assert.equal(
    restored.classes[0].students[0].achievements?.[0],
    'Juara 1 Lomba Matematika'
  );
  assert.equal(restored.raporTemplates?.activeTemplateId, 'tpl_custom_1');
  assert.equal(restored.raporTemplates?.customTemplates.length, 1);
  assert.equal(
    restored.raporTemplates?.customTemplates[0]?.name,
    'Template Kustom Sekolah'
  );
  assert.equal(restored.teacherAccounts?.length, 1);
  assert.equal(restored.teacherAccounts?.[0]?.username, 'sarirahayu');
  assert.deepEqual(restored.teacherAccounts?.[0]?.assignedClassIds, ['kelas_5a_real']);
  assert.equal(restored.globalSchoolIdentity?.schoolName, 'SD Negeri Nusantara 01');
  assert.equal(restored.globalSchoolIdentity?.npsn, '20202020');
});


