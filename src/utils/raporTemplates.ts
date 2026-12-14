import type {
  ClassBundle,
  RaporEkskulItem,
  RaporTemplateConfig,
  Student,
} from '../types/nilai';
import {
  computeSubjectResultsForClass,
  formatScoreDisplay,
  generateERaporDescription,
  generateHomeroomNote,
  getStudentTotalAttendance,
} from './calculations';

export const PRESET_TEMPLATE_KURIKULUM_MERDEKA_RESMI: RaporTemplateConfig = {
  id: 'builtin_km_resmi_2hal',
  name: 'Kurikulum Merdeka Resmi (2 Halaman)',
  source: 'builtin',
  description:
    'Mengikuti tata letak resmi Laporan Hasil Belajar SD 2 halaman (Identitas 2 kolom, Tabel Mapel Wajib, Kokurikuler, Ekstrakurikuler, Halaman 2: Ketidakhadiran, Catatan Wali Kelas, Keterangan Kenaikan Kelas, Tanggapan Orang Tua, & 3 kolom tanda tangan).',
  twoPageLayout: true,
  repeatHeaderOnPage2: true,
  documentTitle: 'LAPORAN HASIL BELAJAR',
  showSchoolBanner: false,
  showSchoolLogo: true,
  metadataLabels: {
    studentNameLabel: 'Nama Murid',
    nisNisnLabel: 'NIS/NISN',
    schoolLabel: 'Sekolah',
    addressLabel: 'Alamat',
    classLabel: 'Kelas',
    phaseLabel: 'Fase',
    semesterLabel: 'Semester',
    academicYearLabel: 'Tahun Ajaran',
  },
  subjectGroupLabel: 'Mata Pelajaran Wajib',
  showSubjectNumbers: true,
  firstSubjectNumberOnly: false,
  showKktpSubtext: false,
  showKokurikuler: true,
  kokurikulerTitle: 'Kokurikuler',
  kokurikulerActivityName: 'Membuat karya seni dari barang bekas',
  kokurikulerCustomText: '',
  showEkstrakurikuler: true,
  ekstrakurikulerTitle: 'Ekstrakurikuler',
  ekstrakurikulerItems: [
    {
      name: 'Pramuka',
      description:
        'Ananda {nama} sudah menunjukkan keaktifan dan kedisiplinan yang tinggi dalam mengikuti kegiatan rutin dan kegiatan khusus pramuka.',
    },
  ],
  showAchievements: true,
  achievementsTitle: 'Prestasi',
  showAttendance: true,
  attendanceTitle: 'Ketidakhadiran',
  showHomeroomNote: true,
  homeroomNoteTitle: 'Catatan Wali Kelas',
  showPromotionBanner: true,
  promotionPrefix: 'Keterangan Kenaikan Kelas',
  promotionTextOverride: '',
  showParentResponse: true,
  parentResponseTitle: 'Tanggapan Orang Tua/Wali Murid',
  cityDateText: '',
  signatureLeftLabel: 'Orang Tua Murid',
  signatureCenterLabel: 'Kepala Sekolah',
  signatureRightLabel: 'Wali Kelas',
  showPageFooter: true,
  updatedAt: '2026-06-20T00:00:00.000Z',
};

export const PRESET_TEMPLATE_RINGKAS_1_HALAMAN: RaporTemplateConfig = {
  id: 'builtin_ringkas_1hal',
  name: 'Rapor Bayangan Ringkas (1 Halaman)',
  source: 'builtin',
  description:
    'Format ringkas satu halaman dengan kop sekolah di atas, KKTP & predikat per mapel, ketidakhadiran, catatan wali kelas, dan tanda tangan.',
  twoPageLayout: false,
  repeatHeaderOnPage2: false,
  documentTitle: 'LAPORAN HASIL BELAJAR SISWA (RAPOR BAYANGAN)',
  showSchoolBanner: true,
  showSchoolLogo: true,
  metadataLabels: {
    studentNameLabel: 'Nama Peserta Didik',
    nisNisnLabel: 'NIS / NISN',
    schoolLabel: 'Sekolah',
    addressLabel: 'Alamat',
    classLabel: 'Kelas',
    phaseLabel: 'Fase',
    semesterLabel: 'Semester',
    academicYearLabel: 'Tahun Ajaran',
  },
  subjectGroupLabel: '',
  showSubjectNumbers: true,
  firstSubjectNumberOnly: false,
  showKktpSubtext: true,
  showKokurikuler: false,
  kokurikulerTitle: 'Kokurikuler',
  kokurikulerActivityName: '',
  kokurikulerCustomText: '',
  showEkstrakurikuler: false,
  ekstrakurikulerTitle: 'Ekstrakurikuler',
  ekstrakurikulerItems: [],
  showAchievements: true,
  achievementsTitle: 'Prestasi',
  showAttendance: true,
  attendanceTitle: 'Ketidakhadiran',
  showHomeroomNote: true,
  homeroomNoteTitle: 'Catatan Wali Kelas & P5',
  showPromotionBanner: false,
  promotionPrefix: 'Keterangan Kenaikan Kelas',
  promotionTextOverride: '',
  showParentResponse: false,
  parentResponseTitle: 'Tanggapan Orang Tua/Wali Murid',
  cityDateText: '',
  signatureLeftLabel: 'Orang Tua / Wali',
  signatureCenterLabel: 'Kepala Sekolah',
  signatureRightLabel: 'Wali Kelas',
  showPageFooter: false,
  updatedAt: '2026-06-20T00:00:00.000Z',
};

export const BUILTIN_RAPOR_TEMPLATES: RaporTemplateConfig[] = [
  PRESET_TEMPLATE_KURIKULUM_MERDEKA_RESMI,
  PRESET_TEMPLATE_RINGKAS_1_HALAMAN,
];

const ROMAN_GRADES = ['', 'I', 'II', 'III', 'IV', 'V', 'VI'] as const;

export function inferNextClassPromotionText(
  className: string,
  semester: '1' | '2'
): string {
  if (semester === '1') {
    return 'Lanjut ke Semester 2 (Genap)';
  }
  const match = className.match(/\b([1-6])[a-zA-Z]?\b/);
  if (match) {
    const grade = Number(match[1]);
    if (grade >= 1 && grade < 6) {
      return `Naik ke kelas ${ROMAN_GRADES[grade + 1]}`;
    }
    if (grade === 6) {
      return 'Lulus dari Satuan Pendidikan';
    }
  }
  return 'Naik ke tingkat berikutnya';
}

export function extractCityDateFallback(bundle: ClassBundle): string {
  const addr = bundle.meta.schoolIdentity.address || '';
  const cityMatch = addr.match(/(?:Kab\.?|Kota|Kec\.?)\s+([A-Za-zÀ-ÿ\s]{3,24})/i);
  const city = cityMatch
    ? cityMatch[1].trim().split(/[,\n]/)[0].trim()
    : 'Tempat';
  const dateLabel =
    bundle.meta.schoolIdentity.semester === '2' ? '20 Juni' : '20 Desember';
  const yearParts = bundle.meta.schoolIdentity.academicYear.split('/');
  const year =
    bundle.meta.schoolIdentity.semester === '2'
      ? yearParts[1]?.trim() || '2026'
      : yearParts[0]?.trim() || '2025';
  return `${city}, ${dateLabel} ${year}`;
}

export function normalizeRaporTemplate(
  raw: Partial<RaporTemplateConfig> & Record<string, unknown>,
  fallbackName = 'Template Rapor Custom'
): RaporTemplateConfig {
  const base = PRESET_TEMPLATE_KURIKULUM_MERDEKA_RESMI;
  const rawLabels =
    (raw.metadataLabels as Partial<RaporTemplateConfig['metadataLabels']>) || {};
  const rawEkskul = Array.isArray(raw.ekstrakurikulerItems)
    ? raw.ekstrakurikulerItems
    : base.ekstrakurikulerItems;

  const source =
    raw.source === 'builtin' || raw.source === 'ocr' || raw.source === 'custom'
      ? raw.source
      : 'custom';

  const cleanEkskul: RaporEkskulItem[] = rawEkskul
    .filter(
      (item): item is RaporEkskulItem =>
        Boolean(item) &&
        typeof item === 'object' &&
        typeof (item as RaporEkskulItem).name === 'string' &&
        (item as RaporEkskulItem).name.trim().length > 0
    )
    .map((item) => {
      const cleanedName =
        source === 'ocr'
          ? item.name.trim().replace(/\s+kelas\s+[0-9ivx]+$/i, '').trim()
          : item.name.trim();
      return {
        name: cleanedName || item.name.trim(),
        description: (item.description || '').trim(),
      };
    });

  const id =
    typeof raw.id === 'string' && raw.id.trim()
      ? raw.id.trim()
      : `tpl_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;

  return {
    id,
    name:
      typeof raw.name === 'string' && raw.name.trim()
        ? raw.name.trim()
        : fallbackName,
    source,
    sourceFileName:
      typeof raw.sourceFileName === 'string' ? raw.sourceFileName : undefined,
    description:
      typeof raw.description === 'string' && raw.description.trim()
        ? raw.description.trim()
        : undefined,
    twoPageLayout:
      typeof raw.twoPageLayout === 'boolean' ? raw.twoPageLayout : base.twoPageLayout,
    repeatHeaderOnPage2:
      typeof raw.repeatHeaderOnPage2 === 'boolean'
        ? raw.repeatHeaderOnPage2
        : base.repeatHeaderOnPage2,
    documentTitle:
      typeof raw.documentTitle === 'string' && raw.documentTitle.trim()
        ? raw.documentTitle.trim()
        : base.documentTitle,
    showSchoolBanner:
      typeof raw.showSchoolBanner === 'boolean'
        ? raw.showSchoolBanner
        : base.showSchoolBanner,
    showSchoolLogo:
      typeof raw.showSchoolLogo === 'boolean'
        ? raw.showSchoolLogo
        : base.showSchoolLogo,
    metadataLabels: {
      studentNameLabel:
        typeof rawLabels.studentNameLabel === 'string' &&
        rawLabels.studentNameLabel.trim()
          ? rawLabels.studentNameLabel.trim()
          : base.metadataLabels.studentNameLabel,
      nisNisnLabel:
        typeof rawLabels.nisNisnLabel === 'string' && rawLabels.nisNisnLabel.trim()
          ? rawLabels.nisNisnLabel.trim()
          : base.metadataLabels.nisNisnLabel,
      schoolLabel:
        typeof rawLabels.schoolLabel === 'string' && rawLabels.schoolLabel.trim()
          ? rawLabels.schoolLabel.trim()
          : base.metadataLabels.schoolLabel,
      addressLabel:
        typeof rawLabels.addressLabel === 'string' && rawLabels.addressLabel.trim()
          ? rawLabels.addressLabel.trim()
          : base.metadataLabels.addressLabel,
      classLabel:
        typeof rawLabels.classLabel === 'string' && rawLabels.classLabel.trim()
          ? rawLabels.classLabel.trim()
          : base.metadataLabels.classLabel,
      phaseLabel:
        typeof rawLabels.phaseLabel === 'string' && rawLabels.phaseLabel.trim()
          ? rawLabels.phaseLabel.trim()
          : base.metadataLabels.phaseLabel,
      semesterLabel:
        typeof rawLabels.semesterLabel === 'string' && rawLabels.semesterLabel.trim()
          ? rawLabels.semesterLabel.trim()
          : base.metadataLabels.semesterLabel,
      academicYearLabel:
        typeof rawLabels.academicYearLabel === 'string' &&
        rawLabels.academicYearLabel.trim()
          ? rawLabels.academicYearLabel.trim()
          : base.metadataLabels.academicYearLabel,
    },
    subjectGroupLabel:
      typeof raw.subjectGroupLabel === 'string'
        ? raw.subjectGroupLabel.trim()
        : base.subjectGroupLabel,
    showSubjectNumbers:
      typeof raw.showSubjectNumbers === 'boolean'
        ? raw.showSubjectNumbers
        : base.showSubjectNumbers,
    firstSubjectNumberOnly:
      typeof raw.firstSubjectNumberOnly === 'boolean'
        ? raw.firstSubjectNumberOnly
        : base.firstSubjectNumberOnly,
    showKktpSubtext:
      typeof raw.showKktpSubtext === 'boolean'
        ? raw.showKktpSubtext
        : base.showKktpSubtext,
    showKokurikuler:
      typeof raw.showKokurikuler === 'boolean'
        ? raw.showKokurikuler
        : base.showKokurikuler,
    kokurikulerTitle:
      typeof raw.kokurikulerTitle === 'string' && raw.kokurikulerTitle.trim()
        ? raw.kokurikulerTitle.trim()
        : base.kokurikulerTitle,
    kokurikulerActivityName:
      typeof raw.kokurikulerActivityName === 'string'
        ? raw.kokurikulerActivityName.trim()
        : base.kokurikulerActivityName,
    kokurikulerCustomText:
      typeof raw.kokurikulerCustomText === 'string'
        ? raw.kokurikulerCustomText.trim()
        : '',
    showEkstrakurikuler:
      typeof raw.showEkstrakurikuler === 'boolean'
        ? raw.showEkstrakurikuler
        : base.showEkstrakurikuler,
    ekstrakurikulerTitle:
      typeof raw.ekstrakurikulerTitle === 'string' &&
      raw.ekstrakurikulerTitle.trim()
        ? raw.ekstrakurikulerTitle.trim()
        : base.ekstrakurikulerTitle,
    ekstrakurikulerItems:
      cleanEkskul.length > 0 ? cleanEkskul : base.ekstrakurikulerItems,
    showAchievements:
      typeof raw.showAchievements === 'boolean'
        ? raw.showAchievements
        : base.showAchievements,
    achievementsTitle:
      typeof raw.achievementsTitle === 'string' && raw.achievementsTitle.trim()
        ? raw.achievementsTitle.trim()
        : base.achievementsTitle,
    showAttendance:
      typeof raw.showAttendance === 'boolean'
        ? raw.showAttendance
        : base.showAttendance,
    attendanceTitle:
      typeof raw.attendanceTitle === 'string' && raw.attendanceTitle.trim()
        ? raw.attendanceTitle.trim()
        : base.attendanceTitle,
    showHomeroomNote:
      typeof raw.showHomeroomNote === 'boolean'
        ? raw.showHomeroomNote
        : base.showHomeroomNote,
    homeroomNoteTitle:
      typeof raw.homeroomNoteTitle === 'string' && raw.homeroomNoteTitle.trim()
        ? raw.homeroomNoteTitle.trim()
        : base.homeroomNoteTitle,
    showPromotionBanner:
      typeof raw.showPromotionBanner === 'boolean'
        ? raw.showPromotionBanner
        : base.showPromotionBanner,
    promotionPrefix:
      typeof raw.promotionPrefix === 'string' && raw.promotionPrefix.trim()
        ? raw.promotionPrefix.trim().replace(/[:：\s]+$/, '').trim() ||
          base.promotionPrefix
        : base.promotionPrefix,
    promotionTextOverride:
      typeof raw.promotionTextOverride === 'string'
        ? raw.promotionTextOverride.trim().replace(/^[:：\s]+/, '').trim()
        : '',
    showParentResponse:
      typeof raw.showParentResponse === 'boolean'
        ? raw.showParentResponse
        : base.showParentResponse,
    parentResponseTitle:
      typeof raw.parentResponseTitle === 'string' && raw.parentResponseTitle.trim()
        ? raw.parentResponseTitle.trim()
        : base.parentResponseTitle,
    cityDateText:
      typeof raw.cityDateText === 'string' ? raw.cityDateText.trim() : '',
    signatureLeftLabel:
      typeof raw.signatureLeftLabel === 'string' && raw.signatureLeftLabel.trim()
        ? raw.signatureLeftLabel.trim()
        : base.signatureLeftLabel,
    signatureCenterLabel:
      typeof raw.signatureCenterLabel === 'string' &&
      raw.signatureCenterLabel.trim()
        ? raw.signatureCenterLabel.trim()
        : base.signatureCenterLabel,
    signatureRightLabel:
      typeof raw.signatureRightLabel === 'string' &&
      raw.signatureRightLabel.trim()
        ? raw.signatureRightLabel.trim()
        : base.signatureRightLabel,
    showPageFooter:
      typeof raw.showPageFooter === 'boolean'
        ? raw.showPageFooter
        : base.showPageFooter,
    detectedSubjectsSummary: Array.isArray(raw.detectedSubjectsSummary)
      ? raw.detectedSubjectsSummary.filter(
          (s): s is string => typeof s === 'string' && s.trim().length > 0
        )
      : undefined,
    ocrNotes: typeof raw.ocrNotes === 'string' ? raw.ocrNotes.trim() : undefined,
    updatedAt:
      typeof raw.updatedAt === 'string' && raw.updatedAt.trim()
        ? raw.updatedAt
        : new Date().toISOString(),
  };
}

export interface RaporPrintSubjectRow {
  subjectId: string;
  numberLabel: string;
  subjectName: string;
  kktp: number;
  predikat: string;
  scoreDisplay: string;
  competencyLines: string[];
}

export interface RaporPrintModel {
  metadataLeft: { label: string; value: string }[];
  metadataRight: { label: string; value: string }[];
  subjectRows: RaporPrintSubjectRow[];
  kokurikulerLines: string[];
  ekstrakurikulerRows: { name: string; description: string }[];
  achievements: string[];
  attendance: { sakit: number; izin: number; alpa: number };
  homeroomNote: string;
  promotionText: string;
  cityDateText: string;
  footerLeftPage1: string;
  footerLeftPage2: string;
}

function interpolateStudentPlaceholders(
  rawText: string,
  student: Student,
  className: string
): string {
  const shortName = student.name.split(' ')[0] || student.name;
  return rawText
    .replace(/\{nama\}/gi, shortName)
    .replace(/\{nama_lengkap\}/gi, student.name)
    .replace(/\{kelas\}/gi, className);
}

export function formatOfficialCompetencyLines(
  highestTp: string | null,
  lowestTp: string | null,
  fallbackText: string
): string[] {
  if (!highestTp && !lowestTp) {
    return [fallbackText];
  }
  const lines: string[] = [];
  if (highestTp) {
    lines.push(
      `Mencapai Kompetensi dengan sangat baik dalam hal ${highestTp.replace(/\.$/, '')}.`
    );
  }
  if (lowestTp && lowestTp !== highestTp) {
    lines.push(
      `Perlu peningkatan dalam hal ${lowestTp.replace(/\.$/, '')}.`
    );
  }
  return lines;
}

export function buildRaporPrintModel(
  student: Student,
  bundle: ClassBundle,
  template: RaporTemplateConfig
): RaporPrintModel {
  const { meta, students, subjects, scores } = bundle;
  const rounding = meta.gradingConfig.roundingMode;

  let scoreTotal = 0;
  let scoreCount = 0;

  const subjectRows: RaporPrintSubjectRow[] = subjects.map((subj, idx) => {
    const resMap = computeSubjectResultsForClass(
      students,
      subj,
      scores[subj.id],
      meta.gradingConfig
    );
    const res = resMap[student.id];
    const sheet = scores[subj.id];
    if (res?.finalScore !== null && res?.finalScore !== undefined) {
      scoreTotal += res.finalScore;
      scoreCount++;
    }

    const desc = generateERaporDescription(
      student.name,
      subj,
      sheet?.gradesByStudent?.[student.id],
      sheet?.katrolQuick
    );

    const savedAiDesc = sheet?.eraporDescriptions?.[student.id]?.trim();
    const competencyLines = savedAiDesc
      ? [savedAiDesc]
      : template.twoPageLayout
      ? formatOfficialCompetencyLines(desc.highestTp, desc.lowestTp, desc.text)
      : [desc.text];

    let numberLabel = '';
    if (template.showSubjectNumbers) {
      if (template.firstSubjectNumberOnly) {
        numberLabel = idx === 0 ? '1' : '';
      } else {
        numberLabel = String(idx + 1);
      }
    }

    return {
      subjectId: subj.id,
      numberLabel,
      subjectName: subj.name,
      kktp: subj.kktp,
      predikat: res?.predikat ?? '-',
      scoreDisplay: formatScoreDisplay(res?.finalScore ?? null, rounding),
      competencyLines,
    };
  });

  const avg = scoreCount > 0 ? scoreTotal / scoreCount : null;
  const shortName = student.name.split(' ')[0] || student.name;

  // Kokurikuler narrative aligned with the attached official PDF layout
  const kokurikulerLines: string[] = [];
  if (template.kokurikulerCustomText.trim()) {
    kokurikulerLines.push(
      interpolateStudentPlaceholders(
        template.kokurikulerCustomText,
        student,
        meta.name
      )
    );
  } else {
    const activity =
      template.kokurikulerActivityName.trim() ||
      'Projek Penguatan Profil Pelajar Pancasila (P5)';
    kokurikulerLines.push(
      `Pada semester ini, ananda ${shortName} menunjukkan capaian yang baik dalam penguatan profil lulusan, yang ditunjukkan melalui kegiatan kokurikuler ${activity}.`
    );
    const dims = student.p5Dimensions.slice(0, 2);
    if (dims.length > 0) {
      for (const dim of dims) {
        kokurikulerLines.push(
          `Pada dimensi ${dim}, ananda ${shortName} menunjukkan perkembangan karakter yang baik dan konsisten.`
        );
      }
    } else {
      kokurikulerLines.push(
        `Pada dimensi kemandirian dan kreativitas, ananda ${shortName} cakap dalam menyelesaikan tugas proyek secara bertanggung jawab.`
      );
    }
  }

  // Ekstrakurikuler rows: prioritize student-specific records when present, else template defaults
  const classNumberMatch = meta.name.match(/\d+/);
  const classLevelSuffix = classNumberMatch ? ` Kelas ${classNumberMatch[0]}` : '';
  const studentSpecificEkskul = (student.ekskulRecords || []).filter(
    (item) => item && item.name.trim().length > 0
  );
  const sourceEkskulItems =
    studentSpecificEkskul.length > 0
      ? studentSpecificEkskul
      : template.ekstrakurikulerItems;

  const ekstrakurikulerRows = sourceEkskulItems.map((item) => {
    const rawName = item.name.trim();
    const displayName =
      studentSpecificEkskul.length > 0 ||
      rawName.toLowerCase().includes('kelas') ||
      !classLevelSuffix
        ? rawName
        : `${rawName}${classLevelSuffix}`;
    return {
      name: displayName,
      description: interpolateStudentPlaceholders(
        item.description ||
          `Ananda {nama} menunjukkan keaktifan dan kedisiplinan yang baik dalam mengikuti kegiatan ${rawName.toLowerCase()}.`,
        student,
        meta.name
      ),
    };
  });

  const achievements = (student.achievements || [])
    .map((a) => a.trim())
    .filter(Boolean);

  const attendance = getStudentTotalAttendance(student);
  const homeroomNote =
    student.homeroomNote.trim() || generateHomeroomNote(student, avg);

  const promotionText =
    template.promotionTextOverride.trim() ||
    inferNextClassPromotionText(meta.name, meta.schoolIdentity.semester);

  const cityDateText =
    template.cityDateText.trim() || extractCityDateFallback(bundle);

  const semesterDisplay =
    meta.schoolIdentity.semester === '1' ? '1 (Ganjil)' : '2 (Genap)';

  const labels = template.metadataLabels;

  return {
    metadataLeft: [
      { label: labels.studentNameLabel, value: student.name },
      {
        label: labels.nisNisnLabel,
        value: `${student.nis || '-'} / ${student.nisn || '-'}`,
      },
      { label: labels.schoolLabel, value: meta.schoolIdentity.schoolName },
      { label: labels.addressLabel, value: meta.schoolIdentity.address },
    ],
    metadataRight: [
      { label: labels.classLabel, value: meta.name },
      { label: labels.phaseLabel, value: meta.phase },
      { label: labels.semesterLabel, value: semesterDisplay },
      {
        label: labels.academicYearLabel,
        value: meta.schoolIdentity.academicYear,
      },
    ],
    subjectRows,
    kokurikulerLines,
    ekstrakurikulerRows,
    achievements,
    attendance,
    homeroomNote,
    promotionText,
    cityDateText,
    footerLeftPage1: `${meta.name.toUpperCase()}  |  ${student.name}  |  ${student.nis || '-'}`,
    footerLeftPage2: `${meta.name.toUpperCase()}  |  ${student.name}  |  ${student.nis || '-'}`,
  };
}
