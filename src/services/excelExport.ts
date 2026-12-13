import type { ClassBundle } from '../types/nilai';
import {
  computeClassRanks,
  computeSubjectResultsForClass,
  formatScoreDisplay,
  generateERaporDescription,
} from '../utils/calculations';

export async function exportMultiSheetLegerXlsx(bundle: ClassBundle): Promise<void> {
  const XLSX = await import('xlsx');
  const { students, subjects, scores, meta } = bundle;
  const rounding = meta.gradingConfig.roundingMode;
  const computedBySubject = subjects.map((subj) => ({
    subject: subj,
    results: computeSubjectResultsForClass(students, subj, scores[subj.id], meta.gradingConfig),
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

  const legerHeader = [
    'No',
    'NIS',
    'NISN',
    'Nama Siswa',
    'L/P',
    ...subjects.map((s) => `${s.name} (KKTP ${s.kktp})`),
    'Jumlah Nilai',
    'Rata-rata',
    'Peringkat',
  ];

  const legerAoA: (string | number)[][] = [
    [`LEGER NILAI KELAS ${meta.name.toUpperCase()} - ${meta.schoolIdentity.schoolName.toUpperCase()}`],
    [
      `Tahun Pelajaran: ${meta.schoolIdentity.academicYear}`,
      `Semester: ${meta.schoolIdentity.semester === '1' ? '1 (Ganjil)' : '2 (Genap)'}`,
      `Fase: ${meta.phase}`,
      `Wali Kelas: ${meta.classIdentity.teacherName}`,
    ],
    [],
    legerHeader,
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

  const detailAoA: (string | number)[][] = [
    [
      'Mata Pelajaran',
      'KKTP',
      'No',
      'NIS',
      'Nama Siswa',
      'NH1',
      'NH2',
      'NH3',
      'NH4',
      'NH5',
      'NH6',
      'NH7',
      'NH8',
      'Rata-rata NH',
      'ASTS',
      'ASAS',
      'Nilai Awal',
      'Nilai Akhir (Katrol)',
      'Selisih Katrol',
      'Predikat',
      'Ketuntasan',
      'Deskripsi e-Rapor',
    ],
  ];

  for (const item of computedBySubject) {
    const subj = item.subject;
    const sheet = scores[subj.id];
    students.forEach((stu, idx) => {
      const res = item.results[stu.id];
      const entry = sheet?.gradesByStudent?.[stu.id];
      const desc = generateERaporDescription(stu.name, subj, entry, sheet?.katrolQuick);
      detailAoA.push([
        subj.name,
        subj.kktp,
        idx + 1,
        stu.nis,
        stu.name,
        ...[0, 1, 2, 3, 4, 5, 6, 7].map((i) => {
          if (!subj.nhColumns[i]?.enabled) return '-';
          const v = entry?.nh[i] ?? null;
          return v !== null ? v : '';
        }),
        res?.effectiveNhAvg !== null && res?.effectiveNhAvg !== undefined
          ? Number(formatScoreDisplay(res.effectiveNhAvg, rounding))
          : '-',
        res?.effectiveAsts ?? '-',
        res?.effectiveAsas ?? '-',
        res?.rawFinal !== null && res?.rawFinal !== undefined
          ? Number(formatScoreDisplay(res.rawFinal, rounding))
          : '-',
        res?.finalScore !== null && res?.finalScore !== undefined
          ? Number(formatScoreDisplay(res.finalScore, rounding))
          : '-',
        res?.delta ?? 0,
        res?.predikat ?? '-',
        res?.tuntas === null ? 'Belum Lengkap' : res.tuntas ? 'Tuntas' : 'Remedial',
        desc.text,
      ]);
    });
  }

  const configAoA: (string | number)[][] = [
    ['IDENTITAS SEKOLAH & KELAS'],
    ['Nama Sekolah', meta.schoolIdentity.schoolName],
    ['NPSN', meta.schoolIdentity.npsn],
    ['Alamat Sekolah', meta.schoolIdentity.address],
    ['Tahun Pelajaran', meta.schoolIdentity.academicYear],
    ['Semester', meta.schoolIdentity.semester === '1' ? '1 (Ganjil)' : '2 (Genap)'],
    ['Kepala Sekolah', meta.schoolIdentity.principalName],
    ['NIP Kepala Sekolah', meta.schoolIdentity.principalNip],
    ['Nama Kelas', meta.name],
    ['Fase Kurikulum', meta.phase],
    ['Wali Kelas', meta.classIdentity.teacherName],
    ['NIP Wali Kelas', meta.classIdentity.teacherNip],
    ['Guru Mata Pelajaran', meta.classIdentity.subjectTeacherName],
    [],
    ['PENGATURAN BOBOT & PEMBULATAN'],
    ['Bobot Rata-rata Nilai Harian (NH)', `${meta.gradingConfig.weightNH}%`],
    ['Bobot ASTS', `${meta.gradingConfig.weightASTS}%`],
    ['Bobot ASAS', `${meta.gradingConfig.weightASAS}%`],
    [
      'Opsi Pembulatan',
      meta.gradingConfig.roundingMode === 'integer'
        ? 'Bilangan Bulat'
        : '2 Angka Desimal',
    ],
    [],
    ['DAFTAR MATA PELAJARAN & KKTP'],
    ['No', 'Mata Pelajaran', 'KKTP', 'Jumlah NH Aktif', 'Katrol Akhir Aktif', 'Katrol Cepat Aktif'],
    ...subjects.map((s, idx) => {
      const sheet = scores[s.id];
      return [
        idx + 1,
        s.name,
        s.kktp,
        s.nhColumns.filter((c) => c.enabled).length,
        sheet?.katrolFinal.enabled ? `Ya (${sheet.katrolFinal.method})` : 'Tidak',
        sheet?.katrolQuick.enabled
          ? `Ya (${sheet.katrolQuick.targetColumn} - ${sheet.katrolQuick.method})`
          : 'Tidak',
      ];
    }),
  ];

  const wb = XLSX.utils.book_new();
  const wsLeger = XLSX.utils.aoa_to_sheet(legerAoA);
  const wsDetail = XLSX.utils.aoa_to_sheet(detailAoA);
  const wsConfig = XLSX.utils.aoa_to_sheet(configAoA);
  XLSX.utils.book_append_sheet(wb, wsLeger, 'Leger Kelas');
  XLSX.utils.book_append_sheet(wb, wsDetail, 'Detail Per Mapel');
  XLSX.utils.book_append_sheet(wb, wsConfig, 'Pengaturan Bobot');
  const safeName = meta.name.replace(/[^a-zA-Z0-9_-]/g, '_');
  XLSX.writeFile(wb, `NILAIBAIK_Leger_${safeName}_Sem${meta.schoolIdentity.semester}.xlsx`);
}

export async function exportStudentsExcel(bundle: ClassBundle): Promise<void> {
  const XLSX = await import('xlsx');
  const rows: (string | number)[][] = [
    ['No', 'NIS', 'NISN', 'Nama Lengkap', 'L/P'],
    ...bundle.students.map((s, i) => [i + 1, s.nis, s.nisn, s.name, s.gender]),
  ];
  const wb = XLSX.utils.book_new();
  const ws = XLSX.utils.aoa_to_sheet(rows);
  XLSX.utils.book_append_sheet(wb, ws, 'Data Siswa');
  const safeName = bundle.meta.name.replace(/[^a-zA-Z0-9_-]/g, '_');
  XLSX.writeFile(wb, `NILAIBAIK_Siswa_${safeName}.xlsx`);
}
