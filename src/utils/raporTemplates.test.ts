import test from 'node:test';
import assert from 'node:assert/strict';
import { createTestClassFixture as createSeedClassBundle } from './testFixtures';
import {
  BUILTIN_RAPOR_TEMPLATES,
  PRESET_TEMPLATE_KURIKULUM_MERDEKA_RESMI,
  PRESET_TEMPLATE_RINGKAS_1_HALAMAN,
  buildRaporPrintModel,
  inferNextClassPromotionText,
  normalizeRaporTemplate,
} from './raporTemplates';

test('builtin presets include official 2-page Kurikulum Merdeka template and compact template', () => {
  assert.equal(BUILTIN_RAPOR_TEMPLATES.length, 2);
  assert.equal(PRESET_TEMPLATE_KURIKULUM_MERDEKA_RESMI.twoPageLayout, true);
  assert.equal(
    PRESET_TEMPLATE_KURIKULUM_MERDEKA_RESMI.documentTitle,
    'LAPORAN HASIL BELAJAR'
  );
  assert.equal(
    PRESET_TEMPLATE_KURIKULUM_MERDEKA_RESMI.subjectGroupLabel,
    'Mata Pelajaran Wajib'
  );
  assert.equal(PRESET_TEMPLATE_RINGKAS_1_HALAMAN.twoPageLayout, false);
});

test('inferNextClassPromotionText produces Roman numerals for grades 1-5 and graduation for grade 6', () => {
  assert.equal(inferNextClassPromotionText('Kelas 1', '2'), 'Naik ke kelas II');
  assert.equal(inferNextClassPromotionText('Kelas 5B', '2'), 'Naik ke kelas VI');
  assert.equal(
    inferNextClassPromotionText('Kelas 6', '2'),
    'Lulus dari Satuan Pendidikan'
  );
  assert.equal(
    inferNextClassPromotionText('Kelas 1', '1'),
    'Lanjut ke Semester 2 (Genap)'
  );
});

test('buildRaporPrintModel formats official 2-page metadata, subjects, kokurikuler, ekskul, and signatures', () => {
  const bundle = createSeedClassBundle();
  const student = bundle.students[0];
  const model = buildRaporPrintModel(
    student,
    bundle,
    PRESET_TEMPLATE_KURIKULUM_MERDEKA_RESMI
  );

  assert.equal(model.metadataLeft.length, 4);
  assert.equal(model.metadataRight.length, 4);
  assert.equal(model.metadataLeft[0].label, 'Nama Murid');
  assert.equal(model.metadataLeft[0].value, student.name);
  assert.equal(model.metadataRight[0].value, bundle.meta.name);
  assert.equal(model.subjectRows.length, bundle.subjects.length);
  assert.equal(model.subjectRows[0].numberLabel, '1');
  assert.ok(model.kokurikulerLines.length >= 2);
  assert.ok(model.ekstrakurikulerRows.length >= 1);
  assert.ok(model.ekstrakurikulerRows[0].name.includes('Pramuka'));
  assert.ok(model.footerLeftPage1.includes(student.name));
  assert.ok(model.promotionText.length > 0);
});

test('normalizeRaporTemplate sanitizes partial OCR JSON, colons, and ekskul grade suffixes', () => {
  const normalized = normalizeRaporTemplate(
    {
      name: 'Rapor OCR SDN 3 Purwosari',
      source: 'ocr',
      sourceFileName: 'Rapor_Kelas_1.pdf',
      documentTitle: 'LAPORAN HASIL BELAJAR',
      twoPageLayout: true,
      promotionPrefix: 'Keterangan Kenaikan Kelas :',
      promotionTextOverride: ': Naik ke kelas II',
      cityDateText: 'Wonogiri, 20 Juni 2026',
      ekstrakurikulerItems: [
        { name: 'Pramuka Kelas 1', description: 'Ananda {nama} aktif sekali.' },
        { name: '   ', description: 'kosong' },
      ],
      detectedSubjectsSummary: ['Matematika', 'Bahasa Indonesia'],
    },
    'Fallback'
  );

  assert.equal(normalized.source, 'ocr');
  assert.equal(normalized.name, 'Rapor OCR SDN 3 Purwosari');
  assert.equal(normalized.cityDateText, 'Wonogiri, 20 Juni 2026');
  assert.equal(normalized.promotionPrefix, 'Keterangan Kenaikan Kelas');
  assert.equal(normalized.promotionTextOverride, 'Naik ke kelas II');
  assert.equal(normalized.ekstrakurikulerItems.length, 1);
  assert.equal(normalized.ekstrakurikulerItems[0].name, 'Pramuka');
  assert.deepEqual(normalized.detectedSubjectsSummary, [
    'Matematika',
    'Bahasa Indonesia',
  ]);
  assert.equal(normalized.metadataLabels.studentNameLabel, 'Nama Murid');
});

test('buildRaporPrintModel prioritizes student-specific ekskulRecords and includes achievements', () => {
  const bundle = createSeedClassBundle();
  const student = {
    ...bundle.students[0],
    ekskulRecords: [
      {
        name: 'Dokter Kecil',
        description: 'Ananda {nama} sangat sigap dalam kegiatan UKS.',
      },
    ],
    achievements: ['Juara 1 Lomba Cerdas Cermat Kecamatan'],
  };
  const model = buildRaporPrintModel(
    student,
    bundle,
    PRESET_TEMPLATE_KURIKULUM_MERDEKA_RESMI
  );

  assert.equal(model.ekstrakurikulerRows.length, 1);
  assert.equal(model.ekstrakurikulerRows[0].name, 'Dokter Kecil');
  assert.ok(model.ekstrakurikulerRows[0].description.includes(student.name.split(' ')[0]));
  assert.deepEqual(model.achievements, ['Juara 1 Lomba Cerdas Cermat Kecamatan']);
});

test('buildRaporPrintModel prioritizes persisted sheet.eraporDescriptions when available', () => {
  const bundle = createSeedClassBundle();
  const student = bundle.students[0];
  const subject = bundle.subjects[0];
  const customDesc = 'Deskripsi e-Rapor khusus hasil poles AI yang tersimpan permanen.';

  bundle.scores[subject.id] = {
    ...bundle.scores[subject.id],
    eraporDescriptions: {
      ...(bundle.scores[subject.id]?.eraporDescriptions ?? {}),
      [student.id]: customDesc,
    },
  };

  const withCustom = buildRaporPrintModel(
    student,
    bundle,
    PRESET_TEMPLATE_KURIKULUM_MERDEKA_RESMI
  );
  assert.deepEqual(withCustom.subjectRows[0].competencyLines, [customDesc]);

  bundle.scores[subject.id].eraporDescriptions = {};
  const fallbackModel = buildRaporPrintModel(
    student,
    bundle,
    PRESET_TEMPLATE_KURIKULUM_MERDEKA_RESMI
  );
  assert.notEqual(fallbackModel.subjectRows[0].competencyLines[0], customDesc);
  assert.ok(fallbackModel.subjectRows[0].competencyLines.length >= 1);
});

