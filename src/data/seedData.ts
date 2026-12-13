import type {
  ClassBundle,
  NhColumnConfig,
  Student,
  Subject,
  SubjectScoreSheet,
} from '../types/nilai';
import { DEFAULT_KATROL_FINAL, DEFAULT_KATROL_QUICK } from '../utils/calculations';

function buildNhColumns(tps: string[]): NhColumnConfig[] {
  return Array.from({ length: 8 }, (_, idx) => ({
    key: `NH${idx + 1}`,
    label: idx < tps.length ? `NH ${idx + 1}` : `Tugas ${idx + 1}`,
    enabled: idx < tps.length,
    tp: tps[idx] ?? '',
  }));
}

export function createEmptyClassBundle(params?: {
  id?: string;
  name?: string;
  phase?: 'Fase A' | 'Fase B' | 'Fase C';
  schoolName?: string;
}): ClassBundle {
  const id = params?.id ?? `kelas_${Date.now()}`;
  return {
    meta: {
      id,
      name: params?.name ?? 'Kelas Baru',
      phase: params?.phase ?? 'Fase C',
      schoolIdentity: {
        schoolName: params?.schoolName ?? 'SD Negeri 3 Purwosari',
        npsn: '20534118',
        address: 'Jl. Pendidikan No. 14, Kec. Purwosari',
        academicYear: '2026/2027',
        semester: '1',
        principalName: 'Drs. Hendra Wijaya, M.Pd.',
        principalNip: '196804121993031007',
      },
      classIdentity: {
        teacherName: 'Siti Aminah, S.Pd.SD',
        teacherNip: '198607152010012014',
        subjectTeacherName: 'Tim Guru Kelas',
      },
      gradingConfig: {
        weightNH: 30,
        weightASTS: 30,
        weightASAS: 40,
        roundingMode: 'integer',
      },
      updatedAt: new Date().toISOString(),
    },
    students: [],
    subjects: [],
    scores: {},
  };
}

export function createSeedClassBundle(): ClassBundle {
  const classId = 'kelas_5a_contoh';

  const students: Student[] = [
    {
      id: 'stu_01',
      orderIndex: 0,
      nis: '240501',
      nisn: '0154829101',
      name: 'Adelia Putri Rahmawati',
      gender: 'P',
      attendanceByMonth: {
        Juli: { sakit: 0, izin: 0, alpa: 0 },
        Agustus: { sakit: 1, izin: 0, alpa: 0 },
      },
      p5Dimensions: ['Bernalar Kritis', 'Mandiri'],
      positiveTags: ['Disiplin', 'Rapi & Teliti', 'Aktif Bertanya'],
      improvementTags: ['Keberanian Mengemukakan Pendapat'],
      homeroomNote: '',
    },
    {
      id: 'stu_02',
      orderIndex: 1,
      nis: '240502',
      nisn: '0154829102',
      name: 'Bagas Pratama Nugroho',
      gender: 'L',
      attendanceByMonth: {
        Juli: { sakit: 0, izin: 1, alpa: 0 },
        September: { sakit: 0, izin: 0, alpa: 1 },
      },
      p5Dimensions: ['Bergotong Royong', 'Kreatif'],
      positiveTags: ['Peduli Teman', 'Percaya Diri'],
      improvementTags: ['Ketelitian Membaca Soal', 'Manajemen Waktu Belajar'],
      homeroomNote: '',
    },
    {
      id: 'stu_03',
      orderIndex: 2,
      nis: '240503',
      nisn: '0154829103',
      name: 'Citra Ayu Lestari',
      gender: 'P',
      attendanceByMonth: {},
      p5Dimensions: ['Beriman, Bertakwa kepada Tuhan YME, dan Berakhlak Mulia', 'Mandiri'],
      positiveTags: ['Jujur & Amanah', 'Sopan Santun', 'Tanggung Jawab'],
      improvementTags: [],
      homeroomNote: '',
    },
    {
      id: 'stu_04',
      orderIndex: 3,
      nis: '240504',
      nisn: '0154829104',
      name: 'Dimas Aditya Saputra',
      gender: 'L',
      attendanceByMonth: {
        Agustus: { sakit: 2, izin: 0, alpa: 1 },
        Oktober: { sakit: 0, izin: 1, alpa: 2 },
      },
      p5Dimensions: ['Bergotong Royong'],
      positiveTags: ['Peduli Teman'],
      improvementTags: ['Ketuntasan Tugas Harian', 'Fokus Saat Diskusi Kelompok'],
      homeroomNote: '',
    },
    {
      id: 'stu_05',
      orderIndex: 4,
      nis: '240505',
      nisn: '0154829105',
      name: 'Elsa Nirmala Dewi',
      gender: 'P',
      attendanceByMonth: {
        September: { sakit: 1, izin: 0, alpa: 0 },
      },
      p5Dimensions: ['Kreatif', 'Bernalar Kritis'],
      positiveTags: ['Aktif Bertanya', 'Percaya Diri'],
      improvementTags: ['Ketelitian Membaca Soal'],
      homeroomNote: '',
    },
    {
      id: 'stu_06',
      orderIndex: 5,
      nis: '240506',
      nisn: '0154829106',
      name: 'Fajar Maulana Hakim',
      gender: 'L',
      attendanceByMonth: {
        Juli: { sakit: 0, izin: 0, alpa: 0 },
      },
      p5Dimensions: ['Mandiri', 'Bernalar Kritis'],
      positiveTags: ['Disiplin', 'Tanggung Jawab'],
      improvementTags: ['Keberanian Mengemukakan Pendapat'],
      homeroomNote: '',
    },
    {
      id: 'stu_07',
      orderIndex: 6,
      nis: '240507',
      nisn: '0154829107',
      name: 'Gita Kirana Maharani',
      gender: 'P',
      attendanceByMonth: {
        Oktober: { sakit: 1, izin: 1, alpa: 0 },
      },
      p5Dimensions: ['Berkebinekaan Global', 'Bergotong Royong'],
      positiveTags: ['Sopan Santun', 'Peduli Teman'],
      improvementTags: ['Kemandirian Mengerjakan Tugas'],
      homeroomNote: '',
    },
    {
      id: 'stu_08',
      orderIndex: 7,
      nis: '240508',
      nisn: '0154829108',
      name: 'Hafiz Ramadhan Putra',
      gender: 'L',
      attendanceByMonth: {
        September: { sakit: 1, izin: 0, alpa: 1 },
      },
      p5Dimensions: ['Kreatif'],
      positiveTags: ['Percaya Diri'],
      improvementTags: ['Ketuntasan Tugas Harian', 'Manajemen Waktu Belajar'],
      homeroomNote: '',
    },
  ];

  const subjects: Subject[] = [
    {
      id: 'sub_ppkn',
      orderIndex: 0,
      name: 'Pendidikan Pancasila',
      kktp: 75,
      nhColumns: buildNhColumns([
        'Memahami nilai-nilai Pancasila dalam kehidupan sehari-hari di lingkungan sekolah',
        'Mengidentifikasi norma dan aturan yang berlaku di masyarakat',
        'Menunjukkan sikap menghargai keberagaman budaya di lingkungan sekitar',
        'Menerapkan musyawarah untuk mengambil keputusan bersama',
      ]),
    },
    {
      id: 'sub_bindo',
      orderIndex: 1,
      name: 'Bahasa Indonesia',
      kktp: 75,
      nhColumns: buildNhColumns([
        'Mengidentifikasi ide pokok dan informasi penting dalam teks bacaan',
        'Menulis teks eksposisi sederhana dengan ejaan dan tanda baca yang tepat',
        'Menganalisis unsur intrinsik cerita fiksi anak',
        'Menyampaikan pendapat secara santun dalam diskusi kelas',
      ]),
    },
    {
      id: 'sub_mtk',
      orderIndex: 2,
      name: 'Matematika',
      kktp: 72,
      nhColumns: buildNhColumns([
        'Menentukan nilai tempat dan operasi hitung bilangan cacah sampai 100.000',
        'Menyelesaikan operasi penjumlahan dan pengurangan pecahan berpenyebut berbeda',
        'Menghitung keliling dan luas bangun datar gabungan',
        'Menafsirkan data dalam bentuk tabel dan diagram batang',
      ]),
    },
    {
      id: 'sub_ipas',
      orderIndex: 3,
      name: 'IPAS',
      kktp: 75,
      nhColumns: buildNhColumns([
        'Menjelaskan sifat-sifat cahaya dan bunyi melalui percobaan sederhana',
        'Menganalisis hubungan antarmakhluk hidup dalam ekosistem',
        'Mengidentifikasi sistem organ pernapasan manusia dan cara menjaganya',
        'Mendeskripsikan kondisi geografis serta keragaman sumber daya alam daerah',
      ]),
    },
    {
      id: 'sub_sbdp',
      orderIndex: 4,
      name: 'Seni Rupa',
      kktp: 75,
      nhColumns: buildNhColumns([
        'Mengenal unsur prinsip ritme dan simetri dalam karya seni rupa',
        'Membuat karya anyaman atau makrame sederhana dari bahan sekitar',
        'Mengekspresikan komposisi warna hangat dan dingin pada gambar dekoratif',
      ]),
    },
  ];

  const rawScoreTemplates: Record<
    string,
    Record<string, { nh: (number | null)[]; asts: number | null; asas: number | null }>
  > = {
    sub_ppkn: {
      stu_01: { nh: [90, 88, 92, 91, null, null, null, null], asts: 89, asas: 92 },
      stu_02: { nh: [78, 74, 80, 76, null, null, null, null], asts: 75, asas: 78 },
      stu_03: { nh: [92, 95, 90, 94, null, null, null, null], asts: 91, asas: 94 },
      stu_04: { nh: [68, 70, 65, 72, null, null, null, null], asts: 66, asas: 70 },
      stu_05: { nh: [85, 84, 88, 86, null, null, null, null], asts: 82, asas: 87 },
      stu_06: { nh: [82, 80, 84, 79, null, null, null, null], asts: 80, asas: 83 },
      stu_07: { nh: [76, 78, 74, 80, null, null, null, null], asts: 76, asas: 79 },
      stu_08: { nh: [70, 72, 68, 74, null, null, null, null], asts: 69, asas: 72 },
    },
    sub_bindo: {
      stu_01: { nh: [88, 90, 92, 89, null, null, null, null], asts: 88, asas: 91 },
      stu_02: { nh: [74, 76, 72, 78, null, null, null, null], asts: 73, asas: 75 },
      stu_03: { nh: [94, 92, 95, 93, null, null, null, null], asts: 92, asas: 95 },
      stu_04: { nh: [66, 68, 64, 70, null, null, null, null], asts: 65, asas: 68 },
      stu_05: { nh: [86, 88, 82, 85, null, null, null, null], asts: 84, asas: 86 },
      stu_06: { nh: [80, 78, 82, 81, null, null, null, null], asts: 79, asas: 82 },
      stu_07: { nh: [77, 75, 79, 76, null, null, null, null], asts: 75, asas: 78 },
      stu_08: { nh: [71, 69, 73, 70, null, null, null, null], asts: 68, asas: 71 },
    },
    sub_mtk: {
      stu_01: { nh: [86, 84, 88, 90, null, null, null, null], asts: 85, asas: 89 },
      stu_02: { nh: [70, 68, 74, 76, null, null, null, null], asts: 66, asas: 72 },
      stu_03: { nh: [91, 89, 93, 92, null, null, null, null], asts: 90, asas: 93 },
      stu_04: { nh: [60, 58, 64, 66, null, null, null, null], asts: 55, asas: 62 },
      stu_05: { nh: [82, 78, 84, 80, null, null, null, null], asts: 79, asas: 83 },
      stu_06: { nh: [85, 88, 82, 86, null, null, null, null], asts: 84, asas: 87 },
      stu_07: { nh: [72, 70, 75, 73, null, null, null, null], asts: 69, asas: 73 },
      stu_08: { nh: [65, 62, 68, 70, null, null, null, null], asts: 60, asas: 66 },
    },
    sub_ipas: {
      stu_01: { nh: [91, 89, 90, 93, null, null, null, null], asts: 90, asas: 92 },
      stu_02: { nh: [78, 76, 79, 75, null, null, null, null], asts: 74, asas: 77 },
      stu_03: { nh: [90, 92, 88, 91, null, null, null, null], asts: 89, asas: 93 },
      stu_04: { nh: [68, 66, 72, 70, null, null, null, null], asts: 67, asas: 71 },
      stu_05: { nh: [88, 86, 89, 85, null, null, null, null], asts: 85, asas: 88 },
      stu_06: { nh: [83, 81, 85, 84, null, null, null, null], asts: 82, asas: 85 },
      stu_07: { nh: [76, 74, 78, 77, null, null, null, null], asts: 75, asas: 76 },
      stu_08: { nh: [72, 70, 74, 71, null, null, null, null], asts: 69, asas: 73 },
    },
    sub_sbdp: {
      stu_01: { nh: [90, 92, 89, null, null, null, null, null], asts: 90, asas: 93 },
      stu_02: { nh: [84, 86, 82, null, null, null, null, null], asts: 83, asas: 85 },
      stu_03: { nh: [92, 94, 91, null, null, null, null, null], asts: 91, asas: 94 },
      stu_04: { nh: [76, 78, 75, null, null, null, null, null], asts: 76, asas: 78 },
      stu_05: { nh: [89, 91, 88, null, null, null, null, null], asts: 87, asas: 90 },
      stu_06: { nh: [80, 82, 79, null, null, null, null, null], asts: 80, asas: 82 },
      stu_07: { nh: [85, 87, 84, null, null, null, null, null], asts: 84, asas: 86 },
      stu_08: { nh: [78, 80, 76, null, null, null, null, null], asts: 77, asas: 79 },
    },
  };

  const scores: Record<string, SubjectScoreSheet> = {};
  for (const subj of subjects) {
    scores[subj.id] = {
      subjectId: subj.id,
      gradesByStudent: rawScoreTemplates[subj.id] ?? {},
      katrolFinal: DEFAULT_KATROL_FINAL(subj.kktp),
      katrolQuick: DEFAULT_KATROL_QUICK(subj.kktp),
    };
  }

  return {
    meta: {
      id: classId,
      name: 'Kelas V-A',
      phase: 'Fase C',
      schoolIdentity: {
        schoolName: 'SD Negeri 3 Purwosari',
        npsn: '20534118',
        address: 'Jl. Pendidikan No. 14, Kec. Purwosari',
        academicYear: '2026/2027',
        semester: '1',
        principalName: 'Drs. Hendra Wijaya, M.Pd.',
        principalNip: '196804121993031007',
      },
      classIdentity: {
        teacherName: 'Siti Aminah, S.Pd.SD',
        teacherNip: '198607152010012014',
        subjectTeacherName: 'Tim Guru Kelas V-A',
      },
      gradingConfig: {
        weightNH: 30,
        weightASTS: 30,
        weightASAS: 40,
        roundingMode: 'integer',
      },
      updatedAt: new Date().toISOString(),
    },
    students,
    subjects,
    scores,
  };
}
