import type { AcademicReminder, Semester } from '../types/nilai';

export function getLocalIsoDate(date: Date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function buildDefaultAcademicMilestones(
  academicYear: string,
  semester: Semester
): AcademicReminder[] {
  const yearMatch = academicYear.match(/(\d{4})\s*\/\s*(\d{4})/);
  const startYear = yearMatch ? Number(yearMatch[1]) : new Date().getFullYear();
  const endYear = yearMatch ? Number(yearMatch[2]) : startYear + 1;

  if (semester === '1') {
    return [
      {
        id: 'rem_asts_1',
        title: 'Pelaksanaan ASTS & Cetak Slip Nilai Tengah Semester',
        date: `${startYear}-10-06`,
        category: 'ASTS',
        notes: 'Rekap nilai NH1–NH4 dan bagikan slip ASTS ke orang tua murid.',
        completed: false,
      },
      {
        id: 'rem_asas_1',
        title: 'Asesmen Sumatif Akhir Semester (ASAS) Ganjil',
        date: `${startYear}-12-01`,
        category: 'ASAS',
        notes: 'Pastikan seluruh nilai NH dan ASAS masuk sebelum minggu pengolahan.',
        completed: false,
      },
      {
        id: 'rem_remedial_1',
        title: 'Pekan Remedial, Pengayaan & Katrol Nilai',
        date: `${startYear}-12-10`,
        category: 'Remedial',
        notes: 'Evaluasi siswa di bawah KKTP dan finalisasi deskripsi e-Rapor.',
        completed: false,
      },
      {
        id: 'rem_rapor_1',
        title: 'Pembagian Rapor Semester 1 (Ganjil)',
        date: `${startYear}-12-19`,
        category: 'Rapor',
        notes: 'Cetak PDF rapor dan backup Google Sheets semester.',
        completed: false,
      },
    ];
  }

  return [
    {
      id: 'rem_asts_2',
      title: 'Pelaksanaan ASTS & Cetak Slip Nilai Genap',
      date: `${endYear}-03-16`,
      category: 'ASTS',
      notes: 'Rekap nilai harian paruh semester 2 dan cek kehadiran siswa.',
      completed: false,
    },
    {
      id: 'rem_asas_2',
      title: 'Asesmen Sumatif Akhir Tahun (ASAS / PAT)',
      date: `${endYear}-06-01`,
      category: 'ASAS',
      notes: 'Finalisasi seluruh nilai harian, ASTS, dan ASAS.',
      completed: false,
    },
    {
      id: 'rem_remedial_2',
      title: 'Pekan Remedial & Validasi Kenaikan Kelas',
      date: `${endYear}-06-11`,
      category: 'Remedial',
      notes: 'Lengkapi catatan wali kelas, ekstrakurikuler, dan prestasi siswa.',
      completed: false,
    },
    {
      id: 'rem_rapor_2',
      title: 'Pembagian Rapor Semester 2 & Kenaikan Kelas',
      date: `${endYear}-06-20`,
      category: 'Rapor',
      notes: 'Cetak rapor resmi dan siapkan salinan rombel tahun ajaran baru.',
      completed: false,
    },
  ];
}

function toIcsDate(dateStr: string): string {
  return dateStr.replace(/-/g, '');
}

function nextDayIcsDate(dateStr: string): string {
  const parts = dateStr.split('-').map(Number);
  if (parts.length !== 3 || parts.some(Number.isNaN)) {
    return toIcsDate(dateStr);
  }
  const dt = new Date(Date.UTC(parts[0], parts[1] - 1, parts[2] + 1));
  const y = dt.getUTCFullYear();
  const m = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const d = String(dt.getUTCDate()).padStart(2, '0');
  return `${y}${m}${d}`;
}

function escapeIcsText(text: string): string {
  return text
    .replace(/\\/g, '\\\\')
    .replace(/\n/g, '\\n')
    .replace(/,/g, '\\,')
    .replace(/;/g, '\\;');
}

export function generateIcsCalendar(
  reminders: AcademicReminder[],
  schoolName: string,
  className: string
): string {
  const stamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d+Z$/, 'Z');
  const lines: string[] = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//NILAIBAIK//Jadwal Akademik Sekolah//ID',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
  ];

  for (const rem of reminders) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(rem.date)) continue;
    const start = toIcsDate(rem.date);
    const end = nextDayIcsDate(rem.date);
    const summary = `[${rem.category}] ${rem.title} (${className})`;
    const description = [rem.notes || '', `Sekolah: ${schoolName}`, `Kelas: ${className}`]
      .filter(Boolean)
      .join('\n');

    lines.push(
      'BEGIN:VEVENT',
      `UID:${rem.id}@nilaibaik.local`,
      `DTSTAMP:${stamp}`,
      `DTSTART;VALUE=DATE:${start}`,
      `DTEND;VALUE=DATE:${end}`,
      `SUMMARY:${escapeIcsText(summary)}`,
      `DESCRIPTION:${escapeIcsText(description)}`,
      'END:VEVENT'
    );
  }

  lines.push('END:VCALENDAR');
  return lines.join('\r\n');
}

export function buildGoogleCalendarTemplateUrl(
  reminder: AcademicReminder,
  schoolName: string,
  className: string
): string {
  const start = toIcsDate(reminder.date);
  const end = nextDayIcsDate(reminder.date);
  const params = new URLSearchParams({
    action: 'TEMPLATE',
    text: `[${reminder.category}] ${reminder.title} — ${className}`,
    dates: `${start}/${end}`,
    details: `${reminder.notes ? reminder.notes + '\n\n' : ''}Kelas: ${className}\nSekolah: ${schoolName}`,
  });
  return `https://calendar.google.com/calendar/render?${params.toString()}`;
}
