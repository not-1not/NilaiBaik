import React, { useEffect, useMemo, useState } from 'react';
import {
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Clock,
  Pause,
  Play,
  Plus,
  Timer,
  Trash2,
  X,
} from 'lucide-react';
import type { ClassroomTimersController } from '../../hooks/useClassroomTimers';
import type {
  AcademicReminder,
  AcademicReminderCategory,
  ClassBundle,
} from '../../types/nilai';
import { formatCountdownMs } from '../../utils/timerUtils';

interface CalendarClockPopupProps {
  open: boolean;
  onClose: () => void;
  activeClass: ClassBundle;
  timers: ClassroomTimersController;
  onOpenTimerPage: () => void;
  onUpdateReminders: (reminders: AcademicReminder[]) => void;
  onNotify: (type: 'success' | 'error' | 'info', message: string) => void;
}

const MONTH_NAMES = [
  'Januari',
  'Februari',
  'Maret',
  'April',
  'Mei',
  'Juni',
  'Juli',
  'Agustus',
  'September',
  'Oktober',
  'November',
  'Desember',
];

const DAY_HEADERS = ['Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab', 'Min'];
const CATEGORIES: AcademicReminderCategory[] = [
  'ASTS',
  'ASAS',
  'Remedial',
  'Rapor',
  'Lainnya',
];

function toIsoDate(year: number, monthIndex: number, day: number): string {
  const m = String(monthIndex + 1).padStart(2, '0');
  const d = String(day).padStart(2, '0');
  return `${year}-${m}-${d}`;
}

function getTodayIso(): string {
  const d = new Date();
  return toIsoDate(d.getFullYear(), d.getMonth(), d.getDate());
}

function formatIndonesianFullDate(isoDate: string): string {
  const [y, m, d] = isoDate.split('-').map((n) => parseInt(n, 10));
  if (!y || !m || !d) return isoDate;
  const date = new Date(y, m - 1, d);
  return new Intl.DateTimeFormat('id-ID', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).format(date);
}

export function CalendarClockPopup({
  open,
  onClose,
  activeClass,
  timers,
  onOpenTimerPage,
  onUpdateReminders,
  onNotify,
}: CalendarClockPopupProps) {
  const [now, setNow] = useState(() => new Date());
  const [viewYear, setViewYear] = useState(() => new Date().getFullYear());
  const [viewMonth, setViewMonth] = useState(() => new Date().getMonth());
  const [selectedDateIso, setSelectedDateIso] = useState(() => getTodayIso());

  const [newTitle, setNewTitle] = useState('');
  const [newCategory, setNewCategory] = useState<AcademicReminderCategory>('ASTS');

  useEffect(() => {
    if (!open) return;
    const today = new Date();
    setNow(today);
    setViewYear(today.getFullYear());
    setViewMonth(today.getMonth());
    setSelectedDateIso(getTodayIso());

    const timerId = window.setInterval(() => {
      setNow(new Date());
    }, 1000);
    return () => window.clearInterval(timerId);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  const reminders = activeClass.meta.reminders ?? [];

  const remindersByDate = useMemo(() => {
    const map = new Map<string, AcademicReminder[]>();
    for (const r of reminders) {
      const list = map.get(r.date) ?? [];
      list.push(r);
      map.set(r.date, list);
    }
    return map;
  }, [reminders]);

  const calendarCells = useMemo(() => {
    const firstOfMonth = new Date(viewYear, viewMonth, 1);
    const startWeekday = (firstOfMonth.getDay() + 6) % 7; // Monday = 0
    const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();
    const prevMonthLastDay = new Date(viewYear, viewMonth, 0).getDate();

    const cells: {
      iso: string;
      dayNumber: number;
      inCurrentMonth: boolean;
      isWeekend: boolean;
    }[] = [];

    for (let i = startWeekday - 1; i >= 0; i--) {
      const day = prevMonthLastDay - i;
      const d = new Date(viewYear, viewMonth - 1, day);
      const weekday = (d.getDay() + 6) % 7;
      cells.push({
        iso: toIsoDate(d.getFullYear(), d.getMonth(), d.getDate()),
        dayNumber: day,
        inCurrentMonth: false,
        isWeekend: weekday >= 5,
      });
    }

    for (let day = 1; day <= daysInMonth; day++) {
      const d = new Date(viewYear, viewMonth, day);
      const weekday = (d.getDay() + 6) % 7;
      cells.push({
        iso: toIsoDate(viewYear, viewMonth, day),
        dayNumber: day,
        inCurrentMonth: true,
        isWeekend: weekday >= 5,
      });
    }

    let nextDay = 1;
    while (cells.length < 42) {
      const d = new Date(viewYear, viewMonth + 1, nextDay);
      const weekday = (d.getDay() + 6) % 7;
      cells.push({
        iso: toIsoDate(d.getFullYear(), d.getMonth(), d.getDate()),
        dayNumber: nextDay,
        inCurrentMonth: false,
        isWeekend: weekday >= 5,
      });
      nextDay++;
    }

    return cells;
  }, [viewYear, viewMonth]);

  if (!open) return null;

  const todayIso = getTodayIso();
  const selectedReminders = remindersByDate.get(selectedDateIso) ?? [];
  const countdownFormatted = formatCountdownMs(timers.countdownRemainingMs).formatted;
  const formattedClock = now.toLocaleTimeString('id-ID', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  });

  const goPrevMonth = () => {
    if (viewMonth === 0) {
      setViewYear((y) => y - 1);
      setViewMonth(11);
    } else {
      setViewMonth((m) => m - 1);
    }
  };

  const goNextMonth = () => {
    if (viewMonth === 11) {
      setViewYear((y) => y + 1);
      setViewMonth(0);
    } else {
      setViewMonth((m) => m + 1);
    }
  };

  const goToday = () => {
    const t = new Date();
    setViewYear(t.getFullYear());
    setViewMonth(t.getMonth());
    setSelectedDateIso(getTodayIso());
  };

  const handleAddAgenda = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newTitle.trim();
    if (!trimmed) return;
    const nextItem: AcademicReminder = {
      id: `rem_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      title: trimmed,
      date: selectedDateIso,
      category: newCategory,
      completed: false,
    };
    onUpdateReminders([...reminders, nextItem]);
    setNewTitle('');
    onNotify('success', `Agenda "${trimmed}" ditambahkan pada ${selectedDateIso}.`);
  };

  const toggleReminder = (id: string) => {
    onUpdateReminders(
      reminders.map((r) => (r.id === id ? { ...r, completed: !r.completed } : r))
    );
  };

  const deleteReminder = (id: string) => {
    onUpdateReminders(reminders.filter((r) => r.id !== id));
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 bg-slate-950/60 backdrop-blur-[2px] no-print"
      role="dialog"
      aria-modal="true"
      aria-labelledby="calendar-clock-popup-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-4xl bg-white dark:bg-[#111A2E] rounded-2xl border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden flex flex-col max-h-[92vh]">
        {/* Header with live clock and Timer quick action */}
        <div className="px-5 py-4 bg-[#0F172A] border-b border-slate-800 text-white flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-blue-600/20 border border-blue-400/30 flex items-center justify-center shrink-0">
              <Clock className="w-5 h-5 text-blue-300" />
            </div>
            <div className="min-w-0">
              <div
                id="calendar-clock-popup-title"
                className="font-mono text-xl sm:text-2xl font-bold tracking-tight tabular-nums"
              >
                {formattedClock}
              </div>
              <div className="text-xs text-slate-300 truncate">
                {formatIndonesianFullDate(todayIso)}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenTimerPage();
              }}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap"
            >
              <Timer className="w-4 h-4" />
              Buka Timer &amp; Stopwatch
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Tutup kalender bulanan"
              className="p-2 rounded-xl text-slate-300 hover:text-white hover:bg-slate-800 transition-colors"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Body: Left Interactive Monthly Grid + Right Day Details & Timer */}
        <div className="grid grid-cols-1 lg:grid-cols-12 overflow-y-auto flex-1">
          {/* Interactive Monthly Calendar */}
          <div className="lg:col-span-7 p-5 border-b lg:border-b-0 lg:border-r border-slate-200 dark:border-slate-800 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-base sm:text-lg font-bold text-slate-900 dark:text-slate-100 inline-flex items-center gap-2">
                <CalendarDays className="w-4 h-4 text-blue-700 dark:text-blue-400" />
                {MONTH_NAMES[viewMonth]} {viewYear}
              </h2>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={goPrevMonth}
                  aria-label="Bulan sebelumnya"
                  className="p-2 rounded-xl border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={goToday}
                  className="px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap transition-colors"
                >
                  Hari Ini
                </button>
                <button
                  type="button"
                  onClick={goNextMonth}
                  aria-label="Bulan berikutnya"
                  className="p-2 rounded-xl border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="grid grid-cols-7 gap-1 text-center">
              {DAY_HEADERS.map((d, idx) => (
                <div
                  key={d}
                  className={`py-1.5 text-xs font-semibold ${
                    idx >= 5 ? 'text-rose-600 dark:text-rose-400' : 'text-slate-500 dark:text-slate-400'
                  }`}
                >
                  {d}
                </div>
              ))}

              {calendarCells.map((cell) => {
                const isToday = cell.iso === todayIso;
                const isSelected = cell.iso === selectedDateIso;
                const cellEvents = remindersByDate.get(cell.iso) ?? [];

                return (
                  <button
                    key={cell.iso}
                    type="button"
                    onClick={() => {
                      setSelectedDateIso(cell.iso);
                      const [cy, cm] = cell.iso.split('-').map((n) => parseInt(n, 10));
                      if (cy && cm) {
                        setViewYear(cy);
                        setViewMonth(cm - 1);
                      }
                    }}
                    className={`relative h-11 sm:h-12 rounded-xl flex flex-col items-center justify-center text-sm font-semibold tabular-nums transition-colors ${
                      isToday
                        ? 'bg-blue-700 dark:bg-blue-600 text-white hover:bg-blue-800 dark:hover:bg-blue-500'
                        : isSelected
                        ? 'bg-blue-50 dark:bg-blue-950/60 text-blue-900 dark:text-blue-200 ring-2 ring-blue-600 dark:ring-blue-500'
                        : cell.inCurrentMonth
                        ? cell.isWeekend
                          ? 'text-rose-700 dark:text-rose-400 hover:bg-slate-100 dark:hover:bg-slate-800'
                          : 'text-slate-800 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
                        : 'text-slate-300 dark:text-slate-600 hover:bg-slate-50 dark:hover:bg-slate-800/50'
                    }`}
                  >
                    <span>{cell.dayNumber}</span>
                    {cellEvents.length > 0 && (
                      <span
                        className={`mt-0.5 h-1.5 w-4 rounded-full ${
                          isToday ? 'bg-blue-200' : 'bg-blue-600 dark:bg-blue-400'
                        }`}
                        title={`${cellEvents.length} agenda`}
                      />
                    )}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Selected Date Agenda + Quick Timer Widget */}
          <div className="lg:col-span-5 p-5 bg-[#F8FAFC] dark:bg-[#17223B] flex flex-col justify-between gap-5">
            <div className="space-y-4">
              <div>
                <div className="text-xs font-semibold text-blue-700 dark:text-blue-400">
                  Tanggal Dipilih · {activeClass.meta.name}
                </div>
                <h3 className="text-sm sm:text-base font-bold text-slate-900 dark:text-slate-100 mt-0.5">
                  {formatIndonesianFullDate(selectedDateIso)}
                </h3>
              </div>

              {/* Agenda list for selected day */}
              <div className="space-y-2">
                {selectedReminders.length === 0 ? (
                  <div className="p-3.5 rounded-xl border border-dashed border-slate-300 dark:border-slate-700 bg-white dark:bg-[#111A2E] text-xs text-slate-500 dark:text-slate-400 text-center">
                    Belum ada agenda atau pengingat pada tanggal ini.
                  </div>
                ) : (
                  <ul className="space-y-2 max-h-40 overflow-y-auto">
                    {selectedReminders.map((rem) => (
                      <li
                        key={rem.id}
                        className="p-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#111A2E] flex items-center justify-between gap-2"
                      >
                        <label className="flex items-center gap-2 min-w-0 cursor-pointer flex-1">
                          <input
                            type="checkbox"
                            checked={Boolean(rem.completed)}
                            onChange={() => toggleReminder(rem.id)}
                            className="w-4 h-4 rounded border-slate-300 dark:border-slate-600 text-blue-700 shrink-0"
                          />
                          <div className="min-w-0">
                            <div
                              className={`text-xs font-bold truncate ${
                                rem.completed
                                  ? 'line-through text-slate-400 dark:text-slate-500'
                                  : 'text-slate-900 dark:text-slate-100'
                              }`}
                            >
                              {rem.title}
                            </div>
                            <div className="text-[11px] text-slate-500 dark:text-slate-400">
                              {rem.category}
                            </div>
                          </div>
                        </label>
                        <button
                          type="button"
                          onClick={() => deleteReminder(rem.id)}
                          aria-label={`Hapus ${rem.title}`}
                          className="p-1.5 rounded-xl text-slate-400 hover:text-red-600 dark:hover:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/50 shrink-0"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              {/* Quick Add Agenda Form */}
              <form onSubmit={handleAddAgenda} className="space-y-2 pt-1">
                <label
                  htmlFor="calendar-agenda-title"
                  className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
                >
                  Tambah Agenda di Tanggal Ini
                </label>
                <div className="flex gap-2">
                  <input
                    id="calendar-agenda-title"
                    type="text"
                    value={newTitle}
                    onChange={(e) => setNewTitle(e.target.value)}
                    placeholder="Judul agenda (misal: Kuis IPA)"
                    className="flex-1 min-w-0 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-1.5 text-xs text-slate-900 dark:text-slate-100 dark:placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                  <select
                    aria-label="Kategori agenda"
                    value={newCategory}
                    onChange={(e) =>
                      setNewCategory(e.target.value as AcademicReminderCategory)
                    }
                    className="rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-1.5 text-xs text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
                  >
                    {CATEGORIES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>
                <button
                  type="submit"
                  disabled={!newTitle.trim()}
                  className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold text-slate-800 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-50 whitespace-nowrap transition-colors"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Simpan Agenda
                </button>
              </form>
            </div>

            {/* Integrated Timer Card + Action Button */}
            <div className="rounded-2xl bg-[#0F172A] dark:border dark:border-slate-800 text-white p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="text-[11px] font-medium text-slate-400 truncate">
                    {timers.countdownLabel}
                  </div>
                  <div className="font-mono text-2xl font-bold tabular-nums">
                    {countdownFormatted}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={
                    timers.countdownRunning
                      ? timers.pauseCountdown
                      : timers.startCountdown
                  }
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-white whitespace-nowrap shrink-0 transition-colors"
                >
                  {timers.countdownRunning ? (
                    <>
                      <Pause className="w-3.5 h-3.5" /> Jeda
                    </>
                  ) : (
                    <>
                      <Play className="w-3.5 h-3.5" /> Mulai
                    </>
                  )}
                </button>
              </div>
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenTimerPage();
                }}
                className="w-full inline-flex items-center justify-center gap-2 px-3 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-xs font-semibold text-white transition-colors"
              >
                <Timer className="w-3.5 h-3.5" />
                Buka Halaman Timer &amp; Stopwatch
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
