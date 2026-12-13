import React, { useMemo, useState } from 'react';
import {
  CalendarClock,
  CalendarPlus,
  Download,
  ExternalLink,
  Plus,
  Sparkles,
  Trash2,
} from 'lucide-react';
import type {
  AcademicReminder,
  AcademicReminderCategory,
  ClassMetadata,
} from '../../types/nilai';
import {
  buildDefaultAcademicMilestones,
  buildGoogleCalendarTemplateUrl,
  generateIcsCalendar,
} from '../../utils/calendarExport';

interface AcademicCalendarCardProps {
  meta: ClassMetadata;
  onChangeReminders: (reminders: AcademicReminder[]) => void;
  onNotify: (type: 'success' | 'error' | 'info', message: string) => void;
}

const CATEGORIES: AcademicReminderCategory[] = [
  'ASTS',
  'ASAS',
  'Remedial',
  'Rapor',
  'Lainnya',
];

export function AcademicCalendarCard({
  meta,
  onChangeReminders,
  onNotify,
}: AcademicCalendarCardProps) {
  const reminders = meta.reminders ?? [];
  const [title, setTitle] = useState('');
  const [date, setDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [category, setCategory] = useState<AcademicReminderCategory>('ASTS');
  const [notes, setNotes] = useState('');

  const sortedReminders = useMemo(
    () => [...reminders].sort((a, b) => a.date.localeCompare(b.date)),
    [reminders]
  );

  const handleLoadDefaults = () => {
    const defaults = buildDefaultAcademicMilestones(
      meta.schoolIdentity.academicYear,
      meta.schoolIdentity.semester
    );
    const existingIds = new Set(reminders.map((r) => r.id));
    const toAdd = defaults.filter((d) => !existingIds.has(d.id));
    if (toAdd.length === 0) {
      onNotify('info', 'Jadwal default semester sudah tersedia di daftar.');
      return;
    }
    onChangeReminders([...reminders, ...toAdd]);
    onNotify('success', `${toAdd.length} jadwal penting semester ditambahkan.`);
  };

  const handleAddReminder = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanTitle = title.trim();
    if (!cleanTitle || !date) return;
    const item: AcademicReminder = {
      id: `rem_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      title: cleanTitle,
      date,
      category,
      notes: notes.trim() || undefined,
      completed: false,
    };
    onChangeReminders([...reminders, item]);
    setTitle('');
    setNotes('');
    onNotify('success', `Pengingat "${cleanTitle}" ditambahkan.`);
  };

  const toggleCompleted = (id: string) => {
    onChangeReminders(
      reminders.map((r) => (r.id === id ? { ...r, completed: !r.completed } : r))
    );
  };

  const removeReminder = (id: string) => {
    onChangeReminders(reminders.filter((r) => r.id !== id));
  };

  const handleDownloadIcs = () => {
    if (sortedReminders.length === 0) {
      onNotify('info', 'Tambahkan minimal 1 jadwal terlebih dahulu.');
      return;
    }
    const ics = generateIcsCalendar(
      sortedReminders,
      meta.schoolIdentity.schoolName,
      meta.name
    );
    const blob = new Blob([ics], { type: 'text/calendar;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `Jadwal_Akademik_${meta.name.replace(/\s+/g, '_')}.ics`;
    a.click();
    URL.revokeObjectURL(url);
    onNotify('success', 'File kalender (.ics) berhasil diunduh.');
  };

  return (
    <section className="bg-white dark:bg-[#111A2E] rounded-2xl border border-slate-200/85 dark:border-slate-800 p-6 shadow-xs space-y-5">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 pb-4 border-b border-slate-100 dark:border-slate-800">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-xl bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-400 flex items-center justify-center shrink-0">
            <CalendarClock className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
              Jadwal Pengingat Guru &amp; Kalender Akademik ({meta.name})
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Catat tenggat ASTS, ASAS, pekan remedial, dan pembagian rapor, lalu ekspor ke Google Calendar atau file .ics.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={handleLoadDefaults}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-semibold hover:bg-slate-50 dark:hover:bg-slate-700 whitespace-nowrap shrink-0"
          >
            <Sparkles className="w-3.5 h-3.5 text-blue-700 dark:text-blue-400" />
            Muat Jadwal Default Semester
          </button>
          <button
            type="button"
            onClick={handleDownloadIcs}
            disabled={sortedReminders.length === 0}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#0F172A] dark:bg-blue-600 text-white text-xs font-semibold hover:bg-slate-800 dark:hover:bg-blue-500 disabled:opacity-50 whitespace-nowrap shrink-0"
          >
            <Download className="w-3.5 h-3.5" />
            Unduh Kalender (.ics)
          </button>
        </div>
      </div>

      {/* Add Form */}
      <form
        onSubmit={handleAddReminder}
        className="grid grid-cols-1 md:grid-cols-12 gap-3 bg-[#F8FAFC] dark:bg-[#17223B] border border-slate-200/80 dark:border-slate-800 rounded-xl p-4"
      >
        <div className="md:col-span-4">
          <label
            htmlFor="cal-title"
            className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1"
          >
            Judul Agenda / Tenggat
          </label>
          <input
            id="cal-title"
            type="text"
            required
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Misal: Pengumpulan Nilai ASTS"
            className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 dark:placeholder:text-slate-500 px-3 py-2 text-xs sm:text-sm focus:outline-none focus:ring-2 focus:ring-blue-600"
          />
        </div>
        <div className="md:col-span-2">
          <label
            htmlFor="cal-date"
            className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1"
          >
            Tanggal
          </label>
          <input
            id="cal-date"
            type="date"
            required
            value={date}
            onChange={(e) => setDate(e.target.value)}
            className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 px-2.5 py-2 text-xs sm:text-sm font-mono focus:outline-none focus:ring-2 focus:ring-blue-600"
          />
        </div>
        <div className="md:col-span-2">
          <label
            htmlFor="cal-category"
            className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1"
          >
            Kategori
          </label>
          <select
            id="cal-category"
            value={category}
            onChange={(e) => setCategory(e.target.value as AcademicReminderCategory)}
            className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 px-2.5 py-2 text-xs sm:text-sm focus:outline-none focus:ring-2 focus:ring-blue-600"
          >
            {CATEGORIES.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        </div>
        <div className="md:col-span-2">
          <label
            htmlFor="cal-notes"
            className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1"
          >
            Catatan (Opsional)
          </label>
          <input
            id="cal-notes"
            type="text"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Keterangan singkat..."
            className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 dark:placeholder:text-slate-500 px-3 py-2 text-xs sm:text-sm focus:outline-none focus:ring-2 focus:ring-blue-600"
          />
        </div>
        <div className="md:col-span-2 flex items-end">
          <button
            type="submit"
            className="w-full inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl bg-blue-700 dark:bg-blue-600 text-white text-xs sm:text-sm font-semibold hover:bg-blue-800 dark:hover:bg-blue-500 whitespace-nowrap shrink-0"
          >
            <Plus className="w-4 h-4" />
            Tambah
          </button>
        </div>
      </form>

      {/* Reminders List */}
      {sortedReminders.length === 0 ? (
        <div className="py-8 px-4 text-center text-xs text-slate-500 dark:text-slate-400 bg-[#F8FAFC] dark:bg-[#17223B] border border-dashed border-slate-200 dark:border-slate-700 rounded-xl">
          Belum ada agenda akademik. Klik <strong>Muat Jadwal Default Semester</strong> untuk mengisi jadwal otomatis sesuai tahun ajaran.
        </div>
      ) : (
        <div className="border border-slate-200 dark:border-slate-800 rounded-xl divide-y divide-slate-100 dark:divide-slate-800/80">
          {sortedReminders.map((rem) => (
            <div
              key={rem.id}
              className={`px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 transition-colors ${
                rem.completed ? 'bg-slate-50/70 dark:bg-slate-900/40 opacity-70' : 'hover:bg-slate-50/60 dark:hover:bg-slate-800/50'
              }`}
            >
              <div className="flex items-start gap-3 min-w-0">
                <input
                  type="checkbox"
                  checked={Boolean(rem.completed)}
                  onChange={() => toggleCompleted(rem.id)}
                  aria-label={`Tandai selesai ${rem.title}`}
                  className="mt-1 w-4 h-4 rounded border-slate-300 dark:border-slate-600 text-blue-700 shrink-0"
                />
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <span className="font-mono font-bold text-slate-700 dark:text-slate-300 tabular-nums">
                      {rem.date}
                    </span>
                    <span className="text-slate-300 dark:text-slate-600">·</span>
                    <span className="font-semibold text-blue-800 dark:text-blue-400">{rem.category}</span>
                    <span className="text-slate-300 dark:text-slate-600">·</span>
                    <span
                      className={`text-sm font-bold ${
                        rem.completed
                          ? 'line-through text-slate-500 dark:text-slate-500'
                          : 'text-slate-900 dark:text-slate-100'
                      }`}
                    >
                      {rem.title}
                    </span>
                  </div>
                  {rem.notes && (
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">{rem.notes}</p>
                  )}
                </div>
              </div>

              <div className="flex items-center gap-2 shrink-0 pl-7 sm:pl-0">
                <a
                  href={buildGoogleCalendarTemplateUrl(
                    rem,
                    meta.schoolIdentity.schoolName,
                    meta.name
                  )}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 whitespace-nowrap shrink-0"
                >
                  <CalendarPlus className="w-3.5 h-3.5 text-blue-700 dark:text-blue-400" />
                  Google Calendar
                  <ExternalLink className="w-3 h-3 text-slate-400" />
                </a>
                <button
                  type="button"
                  onClick={() => removeReminder(rem.id)}
                  aria-label={`Hapus pengingat ${rem.title}`}
                  className="p-1.5 rounded-xl text-slate-400 hover:text-red-600 dark:hover:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/50"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
