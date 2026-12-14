import { createEmptyClassBundle } from '../data/seedData';
import type {
  AttendanceMonth,
  ClassBundle,
  NhColumnConfig,
  Phase,
  RaporEkskulItem,
  RaporTemplateConfig,
  RaporTemplateStore,
  RoundingMode,
  SchoolIdentity,
  Semester,
  Student,
  StudentScoreEntry,
  Subject,
  SubjectScoreSheet,
  TeacherAccount,
  WorkspaceBackupPayload,
} from '../types/nilai';
import {
  computeClassRanks,
  computeSubjectResultsForClass,
  DEFAULT_KATROL_FINAL,
  DEFAULT_KATROL_QUICK,
  DEFAULT_SCORE_ENTRY,
  formatScoreDisplay,
  generateERaporDescription,
  getStudentTotalAttendance,
  parseScoreInput,
} from './calculations';
import {
  BUILTIN_RAPOR_TEMPLATES,
  normalizeRaporTemplate,
  PRESET_TEMPLATE_KURIKULUM_MERDEKA_RESMI,
} from './raporTemplates';

export const SHEET_TITLE_DB_SUMMARY = 'Ringkasan Database';
export const SHEET_TITLE_TEMPLATES = 'Template Rapor';
export const SHEET_TITLE_DIRECTORY = 'Sekolah & Direktori Guru';
export const SHEET_TITLE_SCHOOL = 'Identitas Sekolah';
export const SHEET_TITLE_STUDENTS = 'Identitas Siswa';
export const SHEET_TITLE_LEGER = 'Leger & Peringkat';
export const SUBJECT_TAB_PREFIX = 'Mapel - ';

export type SheetTabThemeColor =
  | 'navy'
  | 'blue'
  | 'emerald'
  | 'teal'
  | 'amber'
  | 'slate';

export interface SheetTabLayout {
  headerRowIndex: number;
  frozenRowCount: number;
  frozenColumnCount?: number;
  bannerRowCount: number;
  columnCount: number;
  wideColumnIndices?: number[];
  tabTheme: SheetTabThemeColor;
}

export interface PreparedGoogleSheetTab {
  title: string;
  rows: (string | number)[][];
  layout?: SheetTabLayout;
}

export interface PreparedFullDatabaseSheet {
  spreadsheetTitle: string;
  tabs: PreparedGoogleSheetTab[];
}

export function formatSheetTimestamp(isoOrDate?: string): string {
  const parsed = isoOrDate ? new Date(isoOrDate) : new Date();
  const date = Number.isNaN(parsed.getTime()) ? new Date() : parsed;
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  const hours = String(date.getHours()).padStart(2, '0');
  const minutes = String(date.getMinutes()).padStart(2, '0');
  return `${year}-${month}-${day} ${hours}.${minutes}`;
}

export function formatClassNamesSummary(
  classes: Pick<ClassBundle, 'meta'>[],
  maxShown = 3
): string {
  const names = Array.from(
    new Set(
      classes
        .map((c) => c.meta.name.replace(/[\r\n\t]+/g, ' ').trim())
        .filter(Boolean)
    )
  );
  if (names.length === 0) return 'Kosong';
  if (names.length <= maxShown) return names.join(', ');
  return `${names.slice(0, maxShown).join(', ')} (+${names.length - maxShown} lainnya)`;
}

export interface SheetSyncDiffSummary {
  updatedBundle: ClassBundle;
  schoolUpdated: boolean;
  studentsAdded: number;
  studentsUpdated: number;
  studentsRemoved: number;
  subjectsUpdated: number;
  scoresUpdated: number;
  warnings: string[];
}

export function sanitizeSheetTabTitle(
  rawTitle: string,
  usedTitles: Set<string>
): string {
  const cleaned = rawTitle
    .replace(/[:\\/?*[\]]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 90) || 'Mapel';

  let candidate = cleaned;
  let counter = 2;
  while (usedTitles.has(candidate.toLowerCase())) {
    const suffix = ` (${counter})`;
    candidate = `${cleaned.slice(0, 90 - suffix.length)}${suffix}`;
    counter++;
  }
  usedTitles.add(candidate.toLowerCase());
  return candidate;
}

export function prepareFullDatabaseSheetData(
  bundle: ClassBundle,
  exportedAt = new Date().toISOString()
): PreparedFullDatabaseSheet {
  const { meta, students, subjects, scores } = bundle;
  const rounding = meta.gradingConfig.roundingMode;
  const timestamp = formatSheetTimestamp(exportedAt);
  const spreadsheetTitle = `NILAIBAIK - ${meta.name} (${meta.schoolIdentity.academicYear} Sem ${meta.schoolIdentity.semester}) · ${timestamp}`;

  const usedTitles = new Set<string>([
    SHEET_TITLE_SCHOOL.toLowerCase(),
    SHEET_TITLE_STUDENTS.toLowerCase(),
    SHEET_TITLE_LEGER.toLowerCase(),
  ]);

  // 1. Sheet: Identitas Sekolah & Pengaturan Kelas
  const schoolRows: (string | number)[][] = [
    [`IDENTITAS SEKOLAH, KELAS & PENGATURAN NILAI · ${meta.name.toUpperCase()}`, ''],
    ['Petunjuk: Ubah kolom Nilai untuk mengedit identitas sekolah/kelas atau bobot lalu tarik kembali ke aplikasi.', ''],
    ['Field', 'Nilai'],
    ['ID Kelas', meta.id],
    ['Nama Kelas', meta.name],
    ['Fase Kurikulum', meta.phase],
    ['Nama Sekolah', meta.schoolIdentity.schoolName],
    ['NPSN', meta.schoolIdentity.npsn],
    ['Alamat Sekolah', meta.schoolIdentity.address],
    ['Tahun Pelajaran', meta.schoolIdentity.academicYear],
    ['Semester', meta.schoolIdentity.semester],
    ['Nama Kepala Sekolah', meta.schoolIdentity.principalName],
    ['NIP Kepala Sekolah', meta.schoolIdentity.principalNip],
    ['Nama Wali Kelas', meta.classIdentity.teacherName],
    ['NIP Wali Kelas', meta.classIdentity.teacherNip],
    ['Guru Mata Pelajaran', meta.classIdentity.subjectTeacherName],
    ['Bobot NH (%)', meta.gradingConfig.weightNH],
    ['Bobot ASTS (%)', meta.gradingConfig.weightASTS],
    ['Bobot ASAS (%)', meta.gradingConfig.weightASAS],
    ['Mode Pembulatan', meta.gradingConfig.roundingMode],
    ['Diekspor Pada', timestamp],
  ];

  // 2. Sheet: Identitas Siswa
  const studentRows: (string | number)[][] = [
    [`IDENTITAS SISWA · ${meta.name.toUpperCase()} (${meta.schoolIdentity.schoolName})`],
    [
      'Petunjuk CRUD: Edit baris siswa, tambah baris baru (kosongkan ID Siswa), atau hapus baris siswa lalu tarik kembali ke aplikasi.',
    ],
    [
      'ID Siswa',
      'No',
      'NIS',
      'NISN',
      'Nama Siswa',
      'L/P',
      'Dimensi P5',
      'Sikap Positif',
      'Area Peningkatan',
      'Catatan Wali Kelas',
      'Total Sakit',
      'Total Izin',
      'Total Alpa',
      'Ekstrakurikuler',
      'Prestasi',
      'Rincian Absensi Bulanan',
    ],
    ...students.map((stu, idx) => {
      const att = getStudentTotalAttendance(stu);
      const ekskulStr = (stu.ekskulRecords ?? [])
        .map((e) => `${e.name}${e.description ? `: ${e.description}` : ''}`)
        .join(' | ');
      const achStr = (stu.achievements ?? []).join('; ');
      const attMapEntries = Object.entries(stu.attendanceByMonth ?? {})
        .filter(([, m]) => (m.sakit || 0) + (m.izin || 0) + (m.alpa || 0) > 0)
        .map(([month, m]) => `${month}:${m.sakit || 0}/${m.izin || 0}/${m.alpa || 0}`)
        .join('; ');
      return [
        stu.id,
        idx + 1,
        stu.nis,
        stu.nisn,
        stu.name,
        stu.gender,
        (stu.p5Dimensions ?? []).join('; '),
        (stu.positiveTags ?? []).join('; '),
        (stu.improvementTags ?? []).join('; '),
        stu.homeroomNote ?? '',
        att.sakit,
        att.izin,
        att.alpa,
        ekskulStr,
        achStr,
        attMapEntries,
      ];
    }),
  ];

  // 3. Sheet: Leger & Peringkat
  const computedBySubject = subjects.map((subj) => ({
    subject: subj,
    results: computeSubjectResultsForClass(
      students,
      subj,
      scores[subj.id],
      meta.gradingConfig
    ),
  }));

  const studentAverages = students.map((stu) => {
    let total = 0;
    let count = 0;
    for (const item of computedBySubject) {
      const f = item.results[stu.id]?.finalScore;
      if (f !== null && f !== undefined) {
        total += f;
        count++;
      }
    }
    return {
      id: stu.id,
      total,
      avg: count > 0 ? total / count : 0,
      count,
    };
  });

  const rankMap = computeClassRanks(studentAverages);

  const legerRows: (string | number)[][] = [
    [
      `LEGER NILAI KELAS ${meta.name.toUpperCase()} - ${meta.schoolIdentity.schoolName.toUpperCase()}`,
    ],
    [
      `Tahun Pelajaran: ${meta.schoolIdentity.academicYear}`,
      `Semester: ${meta.schoolIdentity.semester === '1' ? '1 (Ganjil)' : '2 (Genap)'}`,
      `Wali Kelas: ${meta.classIdentity.teacherName}`,
    ],
    [],
    [
      'No',
      'NIS',
      'NISN',
      'Nama Siswa',
      'L/P',
      ...subjects.map((s) => `${s.name} (KKTP ${s.kktp})`),
      'Jumlah Nilai',
      'Rata-rata',
      'Peringkat',
    ],
    ...students.map((stu, idx) => {
      const stat = studentAverages.find((s) => s.id === stu.id)!;
      return [
        idx + 1,
        stu.nis,
        stu.nisn,
        stu.name,
        stu.gender,
        ...computedBySubject.map((item) => {
          const val = item.results[stu.id]?.finalScore ?? null;
          return val !== null ? Number(formatScoreDisplay(val, rounding)) : '-';
        }),
        stat.count > 0 ? Number(formatScoreDisplay(stat.total, rounding)) : '-',
        stat.count > 0 ? Number(stat.avg.toFixed(2)) : '-',
        stat.count > 0 ? rankMap.get(stu.id) ?? '-' : '-',
      ];
    }),
  ];

  // 4. Dedicated Sheet Tab per Mapel
  const subjectTabs: PreparedGoogleSheetTab[] = computedBySubject.map(
    (item, subjIdx) => {
      const subj = item.subject;
      const sheet = scores[subj.id];
      const tabTitle = sanitizeSheetTabTitle(
        `${SUBJECT_TAB_PREFIX}${subj.name || `Mapel ${subjIdx + 1}`}`,
        usedTitles
      );

      const nhHeaders = subj.nhColumns.map((col, idx) => {
        const label = col.label?.trim() || `NH ${idx + 1}`;
        return col.enabled ? `NH${idx + 1} (${label})` : `NH${idx + 1} [Nonaktif]`;
      });

      const tpRow: (string | number)[] = [
        'Tujuan Pembelajaran (TP)',
        '',
        '',
        '',
        ...subj.nhColumns.map((col) => col.tp ?? ''),
        '',
        '',
        '',
        '',
        '',
        '',
        '',
      ];

      const headerRow: (string | number)[] = [
        'ID Siswa',
        'No',
        'NIS',
        'Nama Siswa',
        ...nhHeaders,
        'ASTS',
        'ASAS',
        'Rata NH',
        'Nilai Akhir',
        'Predikat',
        'Ketuntasan',
        'Deskripsi e-Rapor',
      ];

      const rows: (string | number)[][] = [
        [`NILAI MATA PELAJARAN: ${subj.name.toUpperCase()} (${meta.name})`],
        ['ID Mapel', subj.id, 'Nama Mapel', subj.name, 'KKTP', subj.kktp],
        tpRow,
        headerRow,
        ...students.map((stu, stuIdx) => {
          const entry = sheet?.gradesByStudent?.[stu.id];
          const res = item.results[stu.id];
          const desc = generateERaporDescription(
            stu.name,
            subj,
            entry,
            sheet?.katrolQuick
          );
          return [
            stu.id,
            stuIdx + 1,
            stu.nis,
            stu.name,
            ...[0, 1, 2, 3, 4, 5, 6, 7].map((i) => {
              const v = entry?.nh[i] ?? null;
              return v !== null && v !== undefined ? v : '';
            }),
            entry?.asts !== null && entry?.asts !== undefined ? entry.asts : '',
            entry?.asas !== null && entry?.asas !== undefined ? entry.asas : '',
            res?.effectiveNhAvg !== null && res?.effectiveNhAvg !== undefined
              ? Number(formatScoreDisplay(res.effectiveNhAvg, rounding))
              : '-',
            res?.finalScore !== null && res?.finalScore !== undefined
              ? Number(formatScoreDisplay(res.finalScore, rounding))
              : '-',
            res?.predikat ?? '-',
            res?.tuntas === null
              ? 'Belum Lengkap'
              : res?.tuntas
              ? 'Tuntas'
              : 'Remedial',
            desc.text,
          ];
        }),
      ];

      return {
        title: tabTitle,
        rows,
        layout: {
          headerRowIndex: 3,
          frozenRowCount: 4,
          frozenColumnCount: 4,
          bannerRowCount: 3,
          columnCount: headerRow.length,
          wideColumnIndices: [headerRow.length - 1],
          tabTheme: 'teal',
        },
      };
    }
  );

  return {
    spreadsheetTitle,
    tabs: [
      {
        title: SHEET_TITLE_SCHOOL,
        rows: schoolRows,
        layout: {
          headerRowIndex: 2,
          frozenRowCount: 3,
          frozenColumnCount: 1,
          bannerRowCount: 2,
          columnCount: 2,
          wideColumnIndices: [1],
          tabTheme: 'navy',
        },
      },
      {
        title: SHEET_TITLE_STUDENTS,
        rows: studentRows,
        layout: {
          headerRowIndex: 2,
          frozenRowCount: 3,
          frozenColumnCount: 5,
          bannerRowCount: 2,
          columnCount: 16,
          wideColumnIndices: [9, 13, 14, 15],
          tabTheme: 'blue',
        },
      },
      {
        title: SHEET_TITLE_LEGER,
        rows: legerRows,
        layout: {
          headerRowIndex: 3,
          frozenRowCount: 4,
          frozenColumnCount: 5,
          bannerRowCount: 3,
          columnCount: 8 + subjects.length,
          tabTheme: 'emerald',
        },
      },
      ...subjectTabs,
    ],
  };
}

const P5_FAITH_LABEL = 'Beriman, Bertakwa kepada Tuhan YME, dan Berakhlak Mulia';

function splitTags(raw: string | undefined): string[] {
  if (!raw) return [];
  const trimmed = raw.trim();
  if (!trimmed || trimmed === '-') return [];
  if (trimmed.includes(';')) {
    return trimmed
      .split(';')
      .map((s) => s.trim())
      .filter((s) => s.length > 0 && s !== '-');
  }
  const placeholder = '__P5_FAITH__';
  const normalized = trimmed.replaceAll(P5_FAITH_LABEL, placeholder);
  return normalized
    .split(',')
    .map((s) => s.trim().replaceAll(placeholder, P5_FAITH_LABEL))
    .filter((s) => s.length > 0 && s !== '-');
}

function cellStr(row: unknown[], colIdx: number): string {
  if (colIdx < 0 || colIdx >= row.length) return '';
  const val = row[colIdx];
  return val === null || val === undefined ? '' : String(val).trim();
}

function parseCellScore(raw: string): number | null {
  const cleaned = raw.trim();
  if (!cleaned || cleaned === '-' || cleaned === '–') return null;
  return parseScoreInput(cleaned);
}

function normalizePhase(raw: string, fallback: Phase): Phase {
  const val = raw.trim();
  if (val === 'Fase A' || val === 'Fase B' || val === 'Fase C') return val;
  return fallback;
}

function normalizeSemester(raw: string, fallback: Semester): Semester {
  const val = raw.trim();
  if (val.startsWith('2')) return '2';
  if (val.startsWith('1')) return '1';
  return fallback;
}

function normalizeRounding(raw: string, fallback: RoundingMode): RoundingMode {
  const val = raw.trim().toLowerCase();
  if (val === 'decimal2' || val.includes('desimal')) return 'decimal2';
  if (val === 'integer' || val.includes('bulat')) return 'integer';
  return fallback;
}

function padNhColumns(cols: NhColumnConfig[]): NhColumnConfig[] {
  const result = cols.slice(0, 8).map((c) => ({ ...c }));
  while (result.length < 8) {
    const idx = result.length;
    result.push({
      key: `NH${idx + 1}`,
      label: idx < 4 ? `NH ${idx + 1}` : `Tugas ${idx + 1}`,
      enabled: false,
      tp: '',
    });
  }
  return result;
}

export function parseGoogleSheetsToClassBundle(
  currentBundle: ClassBundle,
  sheetsData: { title: string; values: string[][] }[]
): SheetSyncDiffSummary {
  const warnings: string[] = [];
  const nextMeta = {
    ...currentBundle.meta,
    schoolIdentity: { ...currentBundle.meta.schoolIdentity },
    classIdentity: { ...currentBundle.meta.classIdentity },
    gradingConfig: { ...currentBundle.meta.gradingConfig },
    updatedAt: new Date().toISOString(),
  };

  let schoolUpdated = false;
  let studentsAdded = 0;
  let studentsUpdated = 0;
  let studentsRemoved = 0;
  let subjectsUpdated = 0;
  let scoresUpdated = 0;

  // 1. Parse Identitas Sekolah tab
  const schoolSheet = sheetsData.find(
    (s) => s.title.trim().toLowerCase() === SHEET_TITLE_SCHOOL.toLowerCase()
  );

  if (schoolSheet && schoolSheet.values.length > 0) {
    const kv = new Map<string, string>();
    for (const row of schoolSheet.values) {
      const k = cellStr(row, 0).toLowerCase();
      const v = cellStr(row, 1);
      if (k && k !== 'field') {
        kv.set(k, v);
      }
    }

    const applyStr = (key: string, currentVal: string, assign: (v: string) => void) => {
      if (!kv.has(key)) return;
      const incoming = kv.get(key)!;
      if (incoming !== currentVal) {
        assign(incoming);
        schoolUpdated = true;
      }
    };

    applyStr('nama kelas', nextMeta.name, (v) => {
      if (v) nextMeta.name = v;
    });
    if (kv.has('fase kurikulum')) {
      const p = normalizePhase(kv.get('fase kurikulum')!, nextMeta.phase);
      if (p !== nextMeta.phase) {
        nextMeta.phase = p;
        schoolUpdated = true;
      }
    }
    applyStr('nama sekolah', nextMeta.schoolIdentity.schoolName, (v) => {
      if (v) nextMeta.schoolIdentity.schoolName = v;
    });
    applyStr('npsn', nextMeta.schoolIdentity.npsn, (v) => {
      nextMeta.schoolIdentity.npsn = v;
    });
    applyStr('alamat sekolah', nextMeta.schoolIdentity.address, (v) => {
      nextMeta.schoolIdentity.address = v;
    });
    applyStr('tahun pelajaran', nextMeta.schoolIdentity.academicYear, (v) => {
      if (v) nextMeta.schoolIdentity.academicYear = v;
    });
    if (kv.has('semester')) {
      const sem = normalizeSemester(kv.get('semester')!, nextMeta.schoolIdentity.semester);
      if (sem !== nextMeta.schoolIdentity.semester) {
        nextMeta.schoolIdentity.semester = sem;
        schoolUpdated = true;
      }
    }
    applyStr('nama kepala sekolah', nextMeta.schoolIdentity.principalName, (v) => {
      nextMeta.schoolIdentity.principalName = v;
    });
    applyStr('nip kepala sekolah', nextMeta.schoolIdentity.principalNip, (v) => {
      nextMeta.schoolIdentity.principalNip = v;
    });
    applyStr('nama wali kelas', nextMeta.classIdentity.teacherName, (v) => {
      nextMeta.classIdentity.teacherName = v;
    });
    applyStr('nip wali kelas', nextMeta.classIdentity.teacherNip, (v) => {
      nextMeta.classIdentity.teacherNip = v;
    });
    applyStr('guru mata pelajaran', nextMeta.classIdentity.subjectTeacherName, (v) => {
      nextMeta.classIdentity.subjectTeacherName = v;
    });

    const wNh = Number(kv.get('bobot nh (%)') ?? nextMeta.gradingConfig.weightNH);
    const wAsts = Number(kv.get('bobot asts (%)') ?? nextMeta.gradingConfig.weightASTS);
    const wAsas = Number(kv.get('bobot asas (%)') ?? nextMeta.gradingConfig.weightASAS);
    if (
      Number.isFinite(wNh) &&
      Number.isFinite(wAsts) &&
      Number.isFinite(wAsas) &&
      wNh >= 0 &&
      wAsts >= 0 &&
      wAsas >= 0
    ) {
      if (wNh + wAsts + wAsas === 100) {
        if (
          wNh !== nextMeta.gradingConfig.weightNH ||
          wAsts !== nextMeta.gradingConfig.weightASTS ||
          wAsas !== nextMeta.gradingConfig.weightASAS
        ) {
          nextMeta.gradingConfig.weightNH = wNh;
          nextMeta.gradingConfig.weightASTS = wAsts;
          nextMeta.gradingConfig.weightASAS = wAsas;
          schoolUpdated = true;
        }
      } else {
        warnings.push(
          `Total bobot di Google Sheets (${wNh + wAsts + wAsas}%) tidak sama dengan 100%, bobot lama dipertahankan.`
        );
      }
    }

    if (kv.has('mode pembulatan')) {
      const rMode = normalizeRounding(
        kv.get('mode pembulatan')!,
        nextMeta.gradingConfig.roundingMode
      );
      if (rMode !== nextMeta.gradingConfig.roundingMode) {
        nextMeta.gradingConfig.roundingMode = rMode;
        schoolUpdated = true;
      }
    }
  }

  // 2. Parse Identitas Siswa tab
  let nextStudents: Student[] = currentBundle.students.map((s) => ({ ...s }));
  const studentSheet = sheetsData.find(
    (s) => s.title.trim().toLowerCase() === SHEET_TITLE_STUDENTS.toLowerCase()
  );

  if (studentSheet && studentSheet.values.length > 0) {
    const headerIdx = studentSheet.values.findIndex((row) =>
      row.some((c) => String(c).trim().toLowerCase() === 'nama siswa')
    );
    if (headerIdx >= 0) {
      const headers = studentSheet.values[headerIdx].map((h) =>
        String(h).trim().toLowerCase()
      );
      const colId = headers.indexOf('id siswa');
      const colNis = headers.indexOf('nis');
      const colNisn = headers.indexOf('nisn');
      const colName = headers.indexOf('nama siswa');
      const colGender = headers.indexOf('l/p');
      const colP5 = headers.indexOf('dimensi p5');
      const colPos = headers.indexOf('sikap positif');
      const colImp = headers.indexOf('area peningkatan');
      const colNote = headers.indexOf('catatan wali kelas');
      const colEkskul = headers.indexOf('ekstrakurikuler');
      const colAch = headers.indexOf('prestasi');
      const colAttDetail = headers.indexOf('rincian absensi bulanan');

      const parseEkskulCell = (raw: string): RaporEkskulItem[] => {
        if (!raw.trim()) return [];
        return raw
          .split('|')
          .map((part) => part.trim())
          .filter(Boolean)
          .map((part) => {
            const colonIdx = part.indexOf(':');
            if (colonIdx > 0) {
              return {
                name: part.slice(0, colonIdx).trim(),
                description: part.slice(colonIdx + 1).trim(),
              };
            }
            return { name: part, description: '' };
          });
      };

      const parseAttendanceDetailCell = (
        raw: string
      ): Record<string, AttendanceMonth> => {
        const out: Record<string, AttendanceMonth> = {};
        if (!raw.trim()) return out;
        for (const chunk of raw.split(';')) {
          const trimmed = chunk.trim();
          const colonIdx = trimmed.indexOf(':');
          if (colonIdx <= 0) continue;
          const month = trimmed.slice(0, colonIdx).trim();
          const parts = trimmed
            .slice(colonIdx + 1)
            .split('/')
            .map((n) => Math.max(0, parseInt(n.trim(), 10) || 0));
          if (month && parts.length === 3) {
            out[month] = { sakit: parts[0], izin: parts[1], alpa: parts[2] };
          }
        }
        return out;
      };

      const existingById = new Map(currentBundle.students.map((s) => [s.id, s]));
      const existingByNis = new Map(
        currentBundle.students
          .filter((s) => s.nis.trim())
          .map((s) => [s.nis.trim(), s])
      );

      const parsedStudents: Student[] = [];
      const seenIds = new Set<string>();

      for (let r = headerIdx + 1; r < studentSheet.values.length; r++) {
        const row = studentSheet.values[r];
        const name = cellStr(row, colName);
        if (!name) continue;

        const rawId = cellStr(row, colId);
        const nis = cellStr(row, colNis);
        const nisn = cellStr(row, colNisn);
        const genderRaw = cellStr(row, colGender).toUpperCase();
        const gender: 'L' | 'P' = genderRaw === 'P' ? 'P' : 'L';
        const p5Dimensions =
          colP5 >= 0 ? splitTags(cellStr(row, colP5)) : undefined;
        const positiveTags =
          colPos >= 0 ? splitTags(cellStr(row, colPos)) : undefined;
        const improvementTags =
          colImp >= 0 ? splitTags(cellStr(row, colImp)) : undefined;
        const homeroomNote = colNote >= 0 ? cellStr(row, colNote) : undefined;
        const ekskulRecords =
          colEkskul >= 0 ? parseEkskulCell(cellStr(row, colEkskul)) : undefined;
        const achievements =
          colAch >= 0 ? splitTags(cellStr(row, colAch)) : undefined;
        const attendanceByMonth =
          colAttDetail >= 0
            ? parseAttendanceDetailCell(cellStr(row, colAttDetail))
            : undefined;

        const existing =
          (rawId ? existingById.get(rawId) : undefined) ??
          (nis ? existingByNis.get(nis) : undefined);

        if (existing) {
          seenIds.add(existing.id);
          const updated: Student = {
            ...existing,
            orderIndex: parsedStudents.length,
            nis,
            nisn,
            name,
            gender,
            p5Dimensions: p5Dimensions ?? existing.p5Dimensions,
            positiveTags: positiveTags ?? existing.positiveTags,
            improvementTags: improvementTags ?? existing.improvementTags,
            homeroomNote: homeroomNote ?? existing.homeroomNote,
            ...(ekskulRecords !== undefined
              ? { ekskulRecords }
              : existing.ekskulRecords
              ? { ekskulRecords: existing.ekskulRecords }
              : {}),
            ...(achievements !== undefined
              ? { achievements }
              : existing.achievements
              ? { achievements: existing.achievements }
              : {}),
            attendanceByMonth:
              attendanceByMonth !== undefined
                ? attendanceByMonth
                : existing.attendanceByMonth,
          };
          const canonicalAttendance = (
            att: Record<string, { sakit: number; izin: number; alpa: number }> | undefined
          ) =>
            Object.entries(att ?? {})
              .filter(([, m]) => (m.sakit || 0) + (m.izin || 0) + (m.alpa || 0) > 0)
              .sort(([a], [b]) => a.localeCompare(b))
              .map(([month, m]) => `${month}:${m.sakit || 0}/${m.izin || 0}/${m.alpa || 0}`)
              .join(';');
          const canonicalEkskul = (
            items: { name: string; description: string }[] | undefined
          ) =>
            (items ?? [])
              .map((e) => `${e.name.trim()}:${(e.description ?? '').trim()}`)
              .join('|');
          const changed =
            updated.nis !== existing.nis ||
            updated.nisn !== existing.nisn ||
            updated.name !== existing.name ||
            updated.gender !== existing.gender ||
            updated.homeroomNote !== existing.homeroomNote ||
            (updated.p5Dimensions ?? []).join(',') !==
              (existing.p5Dimensions ?? []).join(',') ||
            (updated.positiveTags ?? []).join(',') !==
              (existing.positiveTags ?? []).join(',') ||
            (updated.improvementTags ?? []).join(',') !==
              (existing.improvementTags ?? []).join(',') ||
            canonicalEkskul(updated.ekskulRecords) !==
              canonicalEkskul(existing.ekskulRecords) ||
            (updated.achievements ?? []).join(',') !==
              (existing.achievements ?? []).join(',') ||
            canonicalAttendance(updated.attendanceByMonth) !==
              canonicalAttendance(existing.attendanceByMonth);
          if (changed) studentsUpdated++;
          parsedStudents.push(updated);
        } else {
          const newId =
            rawId ||
            `stu_gs_${Date.now().toString(36)}_${parsedStudents.length + 1}`;
          seenIds.add(newId);
          studentsAdded++;
          parsedStudents.push({
            id: newId,
            orderIndex: parsedStudents.length,
            nis,
            nisn,
            name,
            gender,
            attendanceByMonth: attendanceByMonth ?? {},
            p5Dimensions: p5Dimensions ?? [],
            positiveTags: positiveTags ?? [],
            improvementTags: improvementTags ?? [],
            homeroomNote: homeroomNote ?? '',
            ...(ekskulRecords && ekskulRecords.length > 0 ? { ekskulRecords } : {}),
            ...(achievements && achievements.length > 0 ? { achievements } : {}),
          });
        }
      }

      for (const oldStu of currentBundle.students) {
        if (!seenIds.has(oldStu.id)) {
          studentsRemoved++;
        }
      }

      nextStudents = parsedStudents;
    }
  }

  // Helper lookup maps for matching score rows to students
  const studentById = new Map(nextStudents.map((s) => [s.id, s]));
  const studentByNis = new Map(
    nextStudents.filter((s) => s.nis.trim()).map((s) => [s.nis.trim(), s])
  );
  const studentByName = new Map(
    nextStudents.map((s) => [s.name.trim().toLowerCase(), s])
  );

  // 3. Parse Mapel tabs (`Mapel - ...` or any tab containing an `ID Mapel` or score header)
  const nextSubjects: Subject[] = currentBundle.subjects.map((s) => ({
    ...s,
    nhColumns: padNhColumns(s.nhColumns),
  }));
  const nextScores: Record<string, SubjectScoreSheet> = {};

  for (const [subjId, sheet] of Object.entries(currentBundle.scores)) {
    const filteredGrades: Record<string, StudentScoreEntry> = {};
    for (const [stuId, entry] of Object.entries(sheet.gradesByStudent ?? {})) {
      if (studentById.has(stuId)) {
        filteredGrades[stuId] = {
          nh: [...entry.nh],
          asts: entry.asts,
          asas: entry.asas,
          ...(entry.reverseTarget !== undefined
            ? { reverseTarget: entry.reverseTarget }
            : {}),
          ...(Array.isArray(entry.reverseAutoCols)
            ? { reverseAutoCols: [...entry.reverseAutoCols] }
            : {}),
        };
      }
    }
    nextScores[subjId] = {
      ...sheet,
      gradesByStudent: filteredGrades,
    };
  }

  const subjectById = new Map(nextSubjects.map((s) => [s.id, s]));
  const subjectByName = new Map(
    nextSubjects.map((s) => [s.name.trim().toLowerCase(), s])
  );

  for (const tab of sheetsData) {
    const titleLower = tab.title.trim().toLowerCase();
    if (
      titleLower === SHEET_TITLE_SCHOOL.toLowerCase() ||
      titleLower === SHEET_TITLE_STUDENTS.toLowerCase() ||
      titleLower === SHEET_TITLE_LEGER.toLowerCase() ||
      titleLower === SHEET_TITLE_DB_SUMMARY.toLowerCase() ||
      titleLower === SHEET_TITLE_TEMPLATES.toLowerCase() ||
      titleLower === SHEET_TITLE_DIRECTORY.toLowerCase()
    ) {
      continue;
    }

    const values = tab.values;
    if (!values || values.length === 0) continue;

    // Locate metadata row (`ID Mapel`) and header row (`Nama Siswa`)
    let subjIdFromSheet = '';
    let subjNameFromSheet = tab.title.startsWith(SUBJECT_TAB_PREFIX)
      ? tab.title.slice(SUBJECT_TAB_PREFIX.length).trim()
      : tab.title.trim();
    let kktpFromSheet: number | null = null;

    for (let r = 0; r < Math.min(5, values.length); r++) {
      const row = values[r];
      for (let c = 0; c < row.length - 1; c++) {
        const label = cellStr(row, c).toLowerCase();
        const val = cellStr(row, c + 1);
        if (label === 'id mapel' && val) subjIdFromSheet = val;
        if (label === 'nama mapel' && val) subjNameFromSheet = val;
        if (label === 'kktp' && val) {
          const parsedKktp = parseScoreInput(val);
          if (parsedKktp !== null) kktpFromSheet = parsedKktp;
        }
      }
    }

    const headerIdx = values.findIndex((row) =>
      row.some((c) => String(c).trim().toLowerCase() === 'nama siswa')
    );
    if (headerIdx < 0) continue;

    const headers = values[headerIdx].map((h) => String(h).trim());
    const headersLower = headers.map((h) => h.toLowerCase());

    const colStuId = headersLower.indexOf('id siswa');
    const colNis = headersLower.indexOf('nis');
    const colStuName = headersLower.indexOf('nama siswa');
    const colAsts = headersLower.indexOf('asts');
    const colAsas = headersLower.indexOf('asas');

    const nhColIndices: number[] = [-1, -1, -1, -1, -1, -1, -1, -1];
    headersLower.forEach((h, idx) => {
      for (let i = 1; i <= 8; i++) {
        if (
          h === `nh${i}` ||
          h === `nh ${i}` ||
          h.startsWith(`nh${i} (`) ||
          h.startsWith(`nh${i} [`) ||
          h.startsWith(`nh ${i} (`)
        ) {
          nhColIndices[i - 1] = idx;
        }
      }
    });

    if (
      colAsts < 0 &&
      colAsas < 0 &&
      nhColIndices.every((idx) => idx < 0)
    ) {
      continue;
    }

    let subject =
      (subjIdFromSheet ? subjectById.get(subjIdFromSheet) : undefined) ??
      subjectByName.get(subjNameFromSheet.toLowerCase());

    if (!subject) {
      // Newly created subject tab in Google Sheets
      const newSubjId =
        subjIdFromSheet ||
        `subj_gs_${Date.now().toString(36)}_${nextSubjects.length + 1}`;
      const derivedCols = padNhColumns([]).map((col, i) => {
        const colIdx = nhColIndices[i];
        if (colIdx < 0) return col;
        const rawHdr = headers[colIdx] || '';
        const activeMatch = rawHdr.match(/^NH\s*\d+\s*\((.+)\)$/i);
        if (activeMatch) {
          return {
            ...col,
            label: activeMatch[1].trim() || col.label,
            enabled: true,
          };
        }
        const disabledMatch = rawHdr.match(/^NH\s*\d+\s*\[Nonaktif\]$/i);
        if (disabledMatch) {
          return { ...col, enabled: false };
        }
        return { ...col, enabled: true };
      });
      subject = {
        id: newSubjId,
        orderIndex: nextSubjects.length,
        name: subjNameFromSheet || `Mapel ${nextSubjects.length + 1}`,
        kktp: kktpFromSheet ?? 75,
        nhColumns: derivedCols,
      };
      nextSubjects.push(subject);
      subjectById.set(subject.id, subject);
      subjectByName.set(subject.name.toLowerCase(), subject);
      subjectsUpdated++;
    } else {
      let subjChanged = false;
      if (subjNameFromSheet && subjNameFromSheet !== subject.name) {
        subject.name = subjNameFromSheet;
        subjChanged = true;
      }
      if (kktpFromSheet !== null && kktpFromSheet !== subject.kktp) {
        subject.kktp = kktpFromSheet;
        subjChanged = true;
      }
      if (subjChanged) subjectsUpdated++;
    }

    // Check optional TP row right above header
    const tpRow = headerIdx > 0 ? values[headerIdx - 1] : null;
    if (
      tpRow &&
      cellStr(tpRow, 0).toLowerCase().includes('tujuan pembelajaran')
    ) {
      for (let i = 0; i < 8; i++) {
        const colIdx = nhColIndices[i];
        if (colIdx >= 0) {
          const tpVal = cellStr(tpRow, colIdx);
          if (tpVal !== subject.nhColumns[i].tp) {
            subject.nhColumns[i].tp = tpVal;
          }
        }
      }
    }

    const existingSheet = nextScores[subject.id] ?? {
      subjectId: subject.id,
      gradesByStudent: {},
      katrolFinal: DEFAULT_KATROL_FINAL(subject.kktp),
      katrolQuick: DEFAULT_KATROL_QUICK(subject.kktp),
    };

    const nextGrades: Record<string, StudentScoreEntry> = {
      ...existingSheet.gradesByStudent,
    };

    for (let r = headerIdx + 1; r < values.length; r++) {
      const row = values[r];
      const stuIdRaw = cellStr(row, colStuId);
      const stuNisRaw = cellStr(row, colNis);
      const stuNameRaw = cellStr(row, colStuName);
      if (!stuIdRaw && !stuNameRaw) continue;

      const matchedStudent =
        (stuIdRaw ? studentById.get(stuIdRaw) : undefined) ??
        (stuNisRaw ? studentByNis.get(stuNisRaw) : undefined) ??
        (stuNameRaw ? studentByName.get(stuNameRaw.toLowerCase()) : undefined);

      if (!matchedStudent) {
        warnings.push(
          `Baris "${stuNameRaw || stuIdRaw}" di sheet "${tab.title}" tidak cocok dengan daftar di Identitas Siswa.`
        );
        continue;
      }

      const prevEntry = nextGrades[matchedStudent.id] ?? DEFAULT_SCORE_ENTRY();
      const nextEntry: StudentScoreEntry = {
        nh: [...prevEntry.nh],
        asts: prevEntry.asts,
        asas: prevEntry.asas,
        ...(prevEntry.reverseTarget !== undefined
          ? { reverseTarget: prevEntry.reverseTarget }
          : {}),
        ...(Array.isArray(prevEntry.reverseAutoCols)
          ? { reverseAutoCols: [...prevEntry.reverseAutoCols] }
          : {}),
      };

      for (let i = 0; i < 8; i++) {
        const colIdx = nhColIndices[i];
        if (colIdx < 0) continue;
        const parsed = parseCellScore(cellStr(row, colIdx));
        if (parsed !== null && !subject.nhColumns[i].enabled) {
          subject.nhColumns[i].enabled = true;
        }
        if (parsed !== prevEntry.nh[i]) {
          nextEntry.nh[i] = parsed;
          scoresUpdated++;
        }
      }

      if (colAsts >= 0) {
        const parsedAsts = parseCellScore(cellStr(row, colAsts));
        if (parsedAsts !== prevEntry.asts) {
          nextEntry.asts = parsedAsts;
          scoresUpdated++;
        }
      }

      if (colAsas >= 0) {
        const parsedAsas = parseCellScore(cellStr(row, colAsas));
        if (parsedAsas !== prevEntry.asas) {
          nextEntry.asas = parsedAsas;
          scoresUpdated++;
        }
      }

      nextGrades[matchedStudent.id] = nextEntry;
    }

    nextScores[subject.id] = {
      ...existingSheet,
      gradesByStudent: nextGrades,
    };
  }

  return {
    updatedBundle: {
      meta: nextMeta,
      students: nextStudents,
      subjects: nextSubjects,
      scores: nextScores,
    },
    schoolUpdated,
    studentsAdded,
    studentsUpdated,
    studentsRemoved,
    subjectsUpdated,
    scoresUpdated,
    warnings,
  };
}

export function hasSheetSyncChanges(diff: SheetSyncDiffSummary): boolean {
  return (
    diff.schoolUpdated ||
    diff.studentsAdded > 0 ||
    diff.studentsUpdated > 0 ||
    diff.studentsRemoved > 0 ||
    diff.subjectsUpdated > 0 ||
    diff.scoresUpdated > 0
  );
}

export function formatSheetSyncSummary(diff: SheetSyncDiffSummary): string {
  const parts: string[] = [];
  if (diff.schoolUpdated) parts.push('identitas sekolah/kelas/bobot diperbarui');
  if (diff.studentsAdded > 0) parts.push(`${diff.studentsAdded} siswa ditambahkan`);
  if (diff.studentsUpdated > 0) parts.push(`${diff.studentsUpdated} siswa diperbarui`);
  if (diff.studentsRemoved > 0) parts.push(`${diff.studentsRemoved} siswa dihapus`);
  if (diff.subjectsUpdated > 0) parts.push(`${diff.subjectsUpdated} pengaturan mapel diperbarui`);
  if (diff.scoresUpdated > 0) parts.push(`${diff.scoresUpdated} nilai siswa diperbarui`);
  if (parts.length === 0) {
    return 'Tidak ada perbedaan data antara Google Sheets dan aplikasi.';
  }
  return parts.join(', ');
}

// --- Full Multi-Class Database Google Sheets Backup & Restore ---

const MULTI_CLASS_TAB_THEMES: SheetTabThemeColor[] = [
  'blue',
  'emerald',
  'teal',
  'amber',
];

export interface PrepareAllClassesSheetOptions {
  teacherAccounts?: TeacherAccount[];
  globalSchoolIdentity?: SchoolIdentity;
}

export function prepareAllClassesDatabaseSheetData(
  classes: ClassBundle[],
  activeClassId: string,
  raporTemplates?: RaporTemplateStore,
  exportedAt = new Date().toISOString(),
  options?: PrepareAllClassesSheetOptions
): PreparedFullDatabaseSheet {
  const timestamp = formatSheetTimestamp(exportedAt);
  const classNamesSummary = formatClassNamesSummary(classes);
  const spreadsheetTitle = `NILAIBAIK - Database Lengkap (${classNamesSummary} · ${classes.length} Kelas) · ${timestamp}`;

  const usedTitles = new Set<string>([
    SHEET_TITLE_DB_SUMMARY.toLowerCase(),
    SHEET_TITLE_TEMPLATES.toLowerCase(),
    SHEET_TITLE_DIRECTORY.toLowerCase(),
  ]);

  const totalStudents = classes.reduce((sum, c) => sum + c.students.length, 0);
  const totalSubjects = classes.reduce((sum, c) => sum + c.subjects.length, 0);

  const perClassTabNames: string[][] = [];
  const classTabs: PreparedGoogleSheetTab[] = [];

  classes.forEach((cls, idx) => {
    const code = `K${idx + 1}`;
    const tabTheme = MULTI_CLASS_TAB_THEMES[idx % MULTI_CLASS_TAB_THEMES.length];
    const singlePrepared = prepareFullDatabaseSheetData(cls, exportedAt);
    const shortClass = cls.meta.name.replace(/[:\\/?*[\]]/g, ' ').trim().slice(0, 22);
    const createdNamesForClass: string[] = [];

    for (const tab of singlePrepared.tabs) {
      let desiredTitle = `${code} - ${tab.title}`;
      if (
        tab.title === SHEET_TITLE_SCHOOL ||
        tab.title === SHEET_TITLE_STUDENTS ||
        tab.title === SHEET_TITLE_LEGER
      ) {
        desiredTitle = `${code} - ${tab.title} - ${shortClass}`;
      } else if (tab.title.startsWith(SUBJECT_TAB_PREFIX)) {
        const subjPart = tab.title.slice(SUBJECT_TAB_PREFIX.length);
        desiredTitle = `${code} - ${SUBJECT_TAB_PREFIX}${subjPart} (${shortClass})`;
      }
      const uniqueTitle = sanitizeSheetTabTitle(desiredTitle, usedTitles);
      createdNamesForClass.push(uniqueTitle);
      classTabs.push({
        title: uniqueTitle,
        rows: tab.rows,
        layout: tab.layout
          ? {
              ...tab.layout,
              tabTheme,
            }
          : {
              headerRowIndex: 2,
              frozenRowCount: 3,
              bannerRowCount: 2,
              columnCount: tab.rows[0]?.length || 1,
              tabTheme,
            },
      });
    }

    perClassTabNames.push(createdNamesForClass);
  });

  const summaryHeader: (string | number)[] = [
    'No',
    'Kode Tab',
    'ID Kelas',
    'Nama Kelas',
    'Fase',
    'Nama Sekolah',
    'Tahun Pelajaran',
    'Semester',
    'Wali Kelas',
    'Jumlah Siswa',
    'Jumlah Mapel',
    'Daftar Tab Kelas',
    'Diperbarui',
  ];

  const summaryRows: (string | number)[][] = [
    [`DATABASE LENGKAP APLIKASI NILAIBAIK — ${classNamesSummary.toUpperCase()} (${timestamp})`],
    [
      'Versi',
      2,
      'Diekspor Pada',
      exportedAt,
      'Waktu Ekspor',
      timestamp,
      'Kelas Aktif ID',
      activeClassId,
      'Total Kelas',
      classes.length,
      'Total Siswa',
      totalStudents,
      'Total Mapel',
      totalSubjects,
    ],
    [],
    summaryHeader,
    ...classes.map((cls, idx) => [
      idx + 1,
      `K${idx + 1}`,
      cls.meta.id,
      cls.meta.name,
      cls.meta.phase,
      cls.meta.schoolIdentity.schoolName,
      cls.meta.schoolIdentity.academicYear,
      cls.meta.schoolIdentity.semester,
      cls.meta.classIdentity.teacherName,
      cls.students.length,
      cls.subjects.length,
      perClassTabNames[idx].join(' | '),
      cls.meta.updatedAt,
    ]),
  ];

  const customTemplates = raporTemplates?.customTemplates ?? [];
  const templateHeader: (string | number)[] = [
    'ID Template',
    'Nama Template',
    'Sumber',
    'Judul Dokumen',
    'Layout 2 Halaman',
    'Diperbarui',
    'Konfigurasi Lengkap JSON',
  ];

  const templateRows: (string | number)[][] = [
    [`TEMPLATE RAPOR KUSTOM & OCR · ${timestamp}`],
    [
      'Template Aktif ID',
      raporTemplates?.activeTemplateId ?? PRESET_TEMPLATE_KURIKULUM_MERDEKA_RESMI.id,
      'Total Template Kustom',
      customTemplates.length,
    ],
    [],
    templateHeader,
    ...customTemplates.map((tpl) => [
      tpl.id,
      tpl.name,
      tpl.source,
      tpl.documentTitle,
      tpl.twoPageLayout ? 'Ya' : 'Tidak',
      tpl.updatedAt,
      JSON.stringify(tpl),
    ]),
  ];

  const resolvedGlobalSchool =
    options?.globalSchoolIdentity ?? classes[0]?.meta.schoolIdentity;
  const teacherAccounts = options?.teacherAccounts ?? [];
  const classNameById = new Map(classes.map((c) => [c.meta.id, c.meta.name]));

  const directoryHeader: (string | number)[] = [
    'ID Guru',
    'Nama Guru',
    'Username',
    'Email',
    'NIP',
    'Status Aktif',
    'ID Kelas Ditugaskan',
    'Nama Kelas Ditugaskan',
    'Diperbarui',
  ];

  const directoryRows: (string | number)[][] = [
    [`IDENTITAS SEKOLAH GLOBAL & DIREKTORI GURU · ${classNamesSummary.toUpperCase()} (${timestamp})`],
    [
      'Nama Sekolah Global',
      resolvedGlobalSchool?.schoolName ?? '',
      'NPSN Global',
      resolvedGlobalSchool?.npsn ?? '',
      'Tahun Pelajaran',
      resolvedGlobalSchool?.academicYear ?? '',
      'Semester Global',
      resolvedGlobalSchool?.semester ?? '1',
      'Total Akun Guru',
      teacherAccounts.length,
    ],
    [
      'Alamat Sekolah Global',
      resolvedGlobalSchool?.address ?? '',
      'Kepala Sekolah',
      resolvedGlobalSchool?.principalName ?? '',
      'NIP Kepala Sekolah',
      resolvedGlobalSchool?.principalNip ?? '',
      'Sumber Identitas Global',
      options?.globalSchoolIdentity ? 'Eksplisit' : 'Kelas Pertama',
      '',
      '',
    ],
    [],
    directoryHeader,
    ...teacherAccounts.map((acc) => [
      acc.id,
      acc.name,
      acc.username,
      acc.email ?? '',
      acc.nip ?? '',
      acc.active ? 'Aktif' : 'Nonaktif',
      acc.assignedClassIds.join('; '),
      acc.assignedClassIds
        .map((cid) => classNameById.get(cid) ?? cid)
        .filter(Boolean)
        .join(', '),
      acc.updatedAt,
    ]),
  ];

  return {
    spreadsheetTitle,
    tabs: [
      {
        title: SHEET_TITLE_DB_SUMMARY,
        rows: summaryRows,
        layout: {
          headerRowIndex: 3,
          frozenRowCount: 4,
          frozenColumnCount: 4,
          bannerRowCount: 2,
          columnCount: summaryHeader.length,
          wideColumnIndices: [11],
          tabTheme: 'navy',
        },
      },
      {
        title: SHEET_TITLE_TEMPLATES,
        rows: templateRows,
        layout: {
          headerRowIndex: 3,
          frozenRowCount: 4,
          frozenColumnCount: 2,
          bannerRowCount: 2,
          columnCount: templateHeader.length,
          wideColumnIndices: [6],
          tabTheme: 'slate',
        },
      },
      {
        title: SHEET_TITLE_DIRECTORY,
        rows: directoryRows,
        layout: {
          headerRowIndex: 4,
          frozenRowCount: 5,
          frozenColumnCount: 3,
          bannerRowCount: 3,
          columnCount: directoryHeader.length,
          wideColumnIndices: [1, 7],
          tabTheme: 'slate',
        },
      },
      ...classTabs,
    ],
  };
}

export function parseAllClassesDatabaseSheets(
  sheetsData: { title: string; values: string[][] }[],
  fallbackTemplates?: RaporTemplateStore
): WorkspaceBackupPayload {
  const summarySheet = sheetsData.find(
    (s) => s.title.trim().toLowerCase() === SHEET_TITLE_DB_SUMMARY.toLowerCase()
  );

  // Extract activeClassId & exportedAt from Ringkasan Database
  let exportedAt = new Date().toISOString();
  let preferredActiveClassId = '';
  const summaryMetaByCode = new Map<
    string,
    { id: string; name: string; phase: Phase }
  >();

  if (summarySheet && summarySheet.values.length > 0) {
    for (const row of summarySheet.values.slice(0, 4)) {
      for (let c = 0; c < row.length - 1; c++) {
        const label = cellStr(row, c).toLowerCase();
        const val = cellStr(row, c + 1);
        if (label === 'diekspor pada' && val) exportedAt = val;
        if (label === 'kelas aktif id' && val) preferredActiveClassId = val;
      }
    }

    const headerIdx = summarySheet.values.findIndex((row) =>
      row.some((cell) => String(cell).trim().toLowerCase() === 'kode tab')
    );
    if (headerIdx >= 0) {
      const headers = summarySheet.values[headerIdx].map((h) =>
        String(h).trim().toLowerCase()
      );
      const colCode = headers.indexOf('kode tab');
      const colId = headers.indexOf('id kelas');
      const colName = headers.indexOf('nama kelas');
      const colPhase = headers.indexOf('fase');

      for (let r = headerIdx + 1; r < summarySheet.values.length; r++) {
        const row = summarySheet.values[r];
        const code = cellStr(row, colCode);
        const id = cellStr(row, colId);
        const name = cellStr(row, colName);
        if (!code || !name) continue;
        summaryMetaByCode.set(code.toUpperCase(), {
          id: id || `kelas_gs_${Date.now().toString(36)}_${r}`,
          name,
          phase: normalizePhase(cellStr(row, colPhase), 'Fase C'),
        });
      }
    }
  }

  // Group class tabs by `K1 - ...`, `K2 - ...` prefix
  const tabsByCode = new Map<string, { title: string; values: string[][] }[]>();
  const prefixRegex = /^(K\d+)\s*-\s*(.+)$/i;

  for (const tab of sheetsData) {
    const match = tab.title.trim().match(prefixRegex);
    if (!match) continue;
    const code = match[1].toUpperCase();
    const rawSubTitle = match[2].trim();
    const subLower = rawSubTitle.toLowerCase();

    let canonicalTitle = rawSubTitle;
    if (subLower.startsWith(SHEET_TITLE_SCHOOL.toLowerCase())) {
      canonicalTitle = SHEET_TITLE_SCHOOL;
    } else if (subLower.startsWith(SHEET_TITLE_STUDENTS.toLowerCase())) {
      canonicalTitle = SHEET_TITLE_STUDENTS;
    } else if (subLower.startsWith(SHEET_TITLE_LEGER.toLowerCase())) {
      canonicalTitle = SHEET_TITLE_LEGER;
    }

    const group = tabsByCode.get(code) ?? [];
    group.push({ title: canonicalTitle, values: tab.values });
    tabsByCode.set(code, group);
  }

  const classes: ClassBundle[] = [];

  if (tabsByCode.size > 0) {
    const orderedCodes = Array.from(
      new Set([...summaryMetaByCode.keys(), ...tabsByCode.keys()])
    );

    for (const code of orderedCodes) {
      const classTabs = tabsByCode.get(code);
      if (!classTabs || classTabs.length === 0) continue;

      const summaryMeta = summaryMetaByCode.get(code);
      // Also peek ID Kelas inside Identitas Sekolah tab if present
      let idFromSchoolTab = summaryMeta?.id ?? '';
      let nameFromSchoolTab = summaryMeta?.name ?? `Kelas ${code}`;
      const schoolTab = classTabs.find(
        (t) => t.title.toLowerCase() === SHEET_TITLE_SCHOOL.toLowerCase()
      );
      if (schoolTab) {
        for (const row of schoolTab.values) {
          const k = cellStr(row, 0).toLowerCase();
          const v = cellStr(row, 1);
          if (k === 'id kelas' && v) idFromSchoolTab = v;
          if (k === 'nama kelas' && v) nameFromSchoolTab = v;
        }
      }

      const skeleton = createEmptyClassBundle({
        id: idFromSchoolTab || `kelas_gs_${code.toLowerCase()}_${Date.now().toString(36)}`,
        name: nameFromSchoolTab,
        phase: summaryMeta?.phase ?? 'Fase C',
      });

      const parsed = parseGoogleSheetsToClassBundle(skeleton, classTabs);
      classes.push(parsed.updatedBundle);
    }
  } else {
    // Fallback: single-class Google Sheet format (no [K1] prefix)
    let idFromSchool = '';
    let nameFromSchool = 'Kelas Impor Sheets';
    const schoolTab = sheetsData.find(
      (s) => s.title.trim().toLowerCase() === SHEET_TITLE_SCHOOL.toLowerCase()
    );
    if (schoolTab) {
      for (const row of schoolTab.values) {
        const k = cellStr(row, 0).toLowerCase();
        const v = cellStr(row, 1);
        if (k === 'id kelas' && v) idFromSchool = v;
        if (k === 'nama kelas' && v) nameFromSchool = v;
      }
    }
    const skeleton = createEmptyClassBundle({
      id: idFromSchool || `kelas_gs_${Date.now().toString(36)}`,
      name: nameFromSchool,
    });
    const parsed = parseGoogleSheetsToClassBundle(skeleton, sheetsData);
    classes.push(parsed.updatedBundle);
  }

  // Parse Template Rapor tab if present
  let raporTemplates: RaporTemplateStore | undefined = fallbackTemplates;
  const tplSheet = sheetsData.find(
    (s) => s.title.trim().toLowerCase() === SHEET_TITLE_TEMPLATES.toLowerCase()
  );
  if (tplSheet && tplSheet.values.length > 0) {
    let activeTplId =
      fallbackTemplates?.activeTemplateId ?? PRESET_TEMPLATE_KURIKULUM_MERDEKA_RESMI.id;
    for (const row of tplSheet.values.slice(0, 4)) {
      if (cellStr(row, 0).toLowerCase() === 'template aktif id' && cellStr(row, 1)) {
        activeTplId = cellStr(row, 1);
      }
    }

    const headerIdx = tplSheet.values.findIndex((row) =>
      row.some((c) => String(c).trim().toLowerCase() === 'konfigurasi lengkap json')
    );
    const parsedTemplates: RaporTemplateConfig[] = [];
    if (headerIdx >= 0) {
      const headers = tplSheet.values[headerIdx].map((h) =>
        String(h).trim().toLowerCase()
      );
      const colJson = headers.indexOf('konfigurasi lengkap json');
      for (let r = headerIdx + 1; r < tplSheet.values.length; r++) {
        const rawJson = cellStr(tplSheet.values[r], colJson);
        if (!rawJson) continue;
        try {
          const parsedObj = JSON.parse(rawJson) as Record<string, unknown>;
          parsedTemplates.push(normalizeRaporTemplate(parsedObj));
        } catch {
          // ignore malformed template row
        }
      }
    }

    const validIds = new Set([
      ...BUILTIN_RAPOR_TEMPLATES.map((t) => t.id),
      ...parsedTemplates.map((t) => t.id),
    ]);
    raporTemplates = {
      activeTemplateId: validIds.has(activeTplId)
        ? activeTplId
        : PRESET_TEMPLATE_KURIKULUM_MERDEKA_RESMI.id,
      customTemplates: parsedTemplates,
    };
  }

  // Parse Sekolah & Direktori Guru tab if present
  let globalSchoolIdentity: SchoolIdentity | undefined;
  let teacherAccounts: TeacherAccount[] | undefined;
  const dirSheet = sheetsData.find(
    (s) => s.title.trim().toLowerCase() === SHEET_TITLE_DIRECTORY.toLowerCase()
  );

  if (dirSheet && dirSheet.values.length > 0) {
    const dirKv = new Map<string, string>();
    for (const row of dirSheet.values.slice(0, 4)) {
      for (let c = 0; c < row.length - 1; c += 2) {
        const label = cellStr(row, c).toLowerCase();
        const val = cellStr(row, c + 1);
        if (label) dirKv.set(label, val);
      }
    }

    const isExplicitGlobal =
      dirKv.get('sumber identitas global')?.toLowerCase() === 'eksplisit';
    const parsedSchoolName = dirKv.get('nama sekolah global') ?? '';
    if (isExplicitGlobal && parsedSchoolName) {
      globalSchoolIdentity = {
        schoolName: parsedSchoolName,
        npsn: dirKv.get('npsn global') ?? '',
        address: dirKv.get('alamat sekolah global') ?? '',
        academicYear: dirKv.get('tahun pelajaran') ?? '2025/2026',
        semester: normalizeSemester(dirKv.get('semester global') ?? '1', '1'),
        principalName: dirKv.get('kepala sekolah') ?? '',
        principalNip: dirKv.get('nip kepala sekolah') ?? '',
      };
    }

    const dirHeaderIdx = dirSheet.values.findIndex((row) =>
      row.some((c) => String(c).trim().toLowerCase() === 'id guru')
    );
    if (dirHeaderIdx >= 0) {
      const headers = dirSheet.values[dirHeaderIdx].map((h) =>
        String(h).trim().toLowerCase()
      );
      const colId = headers.indexOf('id guru');
      const colName = headers.indexOf('nama guru');
      const colUser = headers.indexOf('username');
      const colEmail = headers.indexOf('email');
      const colNip = headers.indexOf('nip');
      const colActive = headers.indexOf('status aktif');
      const colClassIds = headers.indexOf('id kelas ditugaskan');
      const colUpdated = headers.indexOf('diperbarui');

      const parsedTeachers: TeacherAccount[] = [];
      for (let r = dirHeaderIdx + 1; r < dirSheet.values.length; r++) {
        const row = dirSheet.values[r];
        const id = cellStr(row, colId);
        const name = cellStr(row, colName);
        if (!id && !name) continue;
        const username = cellStr(row, colUser) || name.toLowerCase().replace(/\s+/g, '');
        const email = cellStr(row, colEmail);
        const rawActive = cellStr(row, colActive).toLowerCase();
        const assignedClassIds = cellStr(row, colClassIds)
          .split(/[;,]/)
          .map((s) => s.trim())
          .filter(Boolean);

        parsedTeachers.push({
          id: id || `guru_gs_${r}`,
          name: name || username,
          username,
          ...(email ? { email } : {}),
          nip: cellStr(row, colNip),
          active: rawActive !== 'nonaktif' && rawActive !== 'false',
          assignedClassIds,
          updatedAt: cellStr(row, colUpdated) || exportedAt,
        });
      }

      if (parsedTeachers.length > 0) {
        teacherAccounts = parsedTeachers;
      }
    }
  }

  const activeClassId = classes.some((c) => c.meta.id === preferredActiveClassId)
    ? preferredActiveClassId
    : classes[0]?.meta.id ?? '';

  return {
    version: 2,
    exportedAt,
    activeClassId,
    classes,
    ...(raporTemplates ? { raporTemplates } : {}),
    ...(teacherAccounts ? { teacherAccounts } : {}),
    ...(globalSchoolIdentity ? { globalSchoolIdentity } : {}),
  };
}

