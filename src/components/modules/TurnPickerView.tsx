import { useEffect, useState } from 'react';
import {
  ArrowRight,
  Pause,
  Play,
  RotateCcw,
  Shuffle,
  Timer,
  Users,
} from 'lucide-react';
import type { ClassroomTimersController } from '../../hooks/useClassroomTimers';
import type { AppModuleId, ClassBundle, Student } from '../../types/nilai';
import { formatCountdownMs } from '../../utils/timerUtils';

interface TurnPickerViewProps {
  activeClass: ClassBundle;
  timers: ClassroomTimersController;
  onNavigate: (module: AppModuleId) => void;
  onNotify: (type: 'success' | 'error' | 'info', message: string) => void;
}

export function TurnPickerView({
  activeClass,
  timers,
  onNavigate,
  onNotify,
}: TurnPickerViewProps) {
  const [turnQueue, setTurnQueue] = useState<Student[]>(() => [...activeClass.students]);
  const [currentTurnIndex, setCurrentTurnIndex] = useState<number>(0);

  useEffect(() => {
    setTurnQueue([...activeClass.students]);
    setCurrentTurnIndex(0);
  }, [activeClass.meta.id, activeClass.students]);

  const shuffleTurnOrder = () => {
    const list = [...activeClass.students];
    for (let i = list.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [list[i], list[j]] = [list[j], list[i]];
    }
    setTurnQueue(list);
    setCurrentTurnIndex(0);
    onNotify('success', 'Urutan giliran siswa berhasil diacak.');
  };

  const handleNextStudent = () => {
    if (turnQueue.length === 0) return;
    setCurrentTurnIndex((prev) => (prev + 1 < turnQueue.length ? prev + 1 : 0));
  };

  const countdownView = formatCountdownMs(timers.countdownRemainingMs);

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
      {/* Main Turn Shuffler */}
      <section className="lg:col-span-7 bg-white rounded-xl border border-slate-200 p-6 shadow-xs space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-slate-900">
              Pengundi Giliran Presentasi &amp; Tanya Jawab
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Undi urutan tampil siswa secara adil atau pilih langsung dari antrean kelas.
            </p>
          </div>
          <button
            type="button"
            onClick={shuffleTurnOrder}
            disabled={activeClass.students.length === 0}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-blue-700 text-white text-xs sm:text-sm font-semibold hover:bg-blue-800 disabled:opacity-50 whitespace-nowrap shrink-0"
          >
            <Shuffle className="w-4 h-4" />
            Acak Giliran
          </button>
        </div>

        {turnQueue.length === 0 ? (
          <div className="py-12 text-center space-y-2">
            <Users className="w-10 h-10 text-slate-300 mx-auto" />
            <p className="text-sm font-semibold text-slate-700">
              Belum ada siswa di kelas ini.
            </p>
          </div>
        ) : (
          <div className="space-y-5">
            {/* Active Presenter Card */}
            <div className="p-6 rounded-xl bg-slate-50 border border-slate-200 text-center space-y-3">
              <div className="text-xs font-semibold text-blue-800 tabular-nums">
                Giliran Saat Ini · Urutan {currentTurnIndex + 1} dari {turnQueue.length}
              </div>
              <div className="text-2xl sm:text-3xl font-bold text-slate-900">
                {turnQueue[currentTurnIndex]?.name}
              </div>
              <div className="text-xs text-slate-500 tabular-nums">
                NIS {turnQueue[currentTurnIndex]?.nis || '-'} ·{' '}
                {turnQueue[currentTurnIndex]?.gender === 'L' ? 'Laki-laki' : 'Perempuan'}
              </div>
              <div className="pt-2 flex flex-wrap items-center justify-center gap-2">
                <button
                  type="button"
                  onClick={handleNextStudent}
                  className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-lg bg-blue-700 text-white text-xs sm:text-sm font-semibold hover:bg-blue-800 whitespace-nowrap shrink-0"
                >
                  Siswa Berikutnya
                  <ArrowRight className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => setCurrentTurnIndex(0)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-lg border border-slate-300 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-100 whitespace-nowrap shrink-0"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  Ulang Urutan
                </button>
              </div>
            </div>

            {/* Turn Queue List */}
            <div>
              <div className="text-xs font-semibold text-slate-600 mb-2">
                Daftar Urutan Giliran (klik nama untuk memilih langsung)
              </div>
              <ol className="divide-y divide-slate-100 max-h-80 overflow-y-auto border border-slate-200 rounded-xl">
                {turnQueue.map((stu, idx) => {
                  const isCurrent = idx === currentTurnIndex;
                  const isDone = idx < currentTurnIndex;
                  return (
                    <li key={stu.id}>
                      <button
                        type="button"
                        onClick={() => setCurrentTurnIndex(idx)}
                        className={`w-full px-4 py-2.5 text-sm flex items-center justify-between text-left transition-colors ${
                          isCurrent
                            ? 'bg-blue-50 font-bold text-blue-900'
                            : isDone
                            ? 'text-slate-400 line-through hover:bg-slate-50'
                            : 'text-slate-800 hover:bg-slate-50'
                        }`}
                      >
                        <span className="truncate">
                          <span className="font-mono text-xs mr-2 tabular-nums">
                            {idx + 1}.
                          </span>
                          {stu.name}
                        </span>
                        <span className="text-xs text-slate-400 shrink-0 ml-2">
                          {isCurrent ? 'Sedang Tampil' : isDone ? 'Selesai' : stu.gender}
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ol>
            </div>
          </div>
        )}
      </section>

      {/* Quick Linked Presentation Countdown Card */}
      <section className="lg:col-span-5 bg-white rounded-xl border border-slate-200 p-6 shadow-xs space-y-4 self-start">
        <div className="flex items-center justify-between gap-2 pb-3 border-b border-slate-100">
          <div>
            <h3 className="text-sm font-bold text-slate-900 inline-flex items-center gap-2">
              <Timer className="w-4 h-4 text-blue-700" />
              Timer Giliran Tampil
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Terhubung langsung dengan modul Timer &amp; Stopwatch.
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('timer')}
            className="text-xs font-semibold text-blue-700 hover:text-blue-800 whitespace-nowrap shrink-0"
          >
            Buka Layar Penuh
          </button>
        </div>

        <div className="py-5 px-4 rounded-xl bg-[#0F172A] text-white text-center space-y-2">
          <div className="text-xs text-slate-400 truncate">
            {timers.countdownLabel}
          </div>
          <div className="font-mono text-4xl font-bold tracking-tight tabular-nums">
            {countdownView.formatted}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {[1, 2, 3, 5].map((min) => (
            <button
              key={min}
              type="button"
              onClick={() => {
                timers.setCountdownLabel(`Giliran Presentasi (${min} Menit)`);
                timers.setCountdownPresetMinutes(min);
              }}
              className="px-3 py-1.5 rounded-lg border border-slate-200 bg-slate-50 text-xs font-semibold text-slate-700 hover:bg-slate-100 whitespace-nowrap"
            >
              {min} Menit
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2 pt-1">
          <button
            type="button"
            onClick={
              timers.countdownRunning ? timers.pauseCountdown : timers.startCountdown
            }
            className="flex-1 inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-lg bg-blue-700 text-white text-xs sm:text-sm font-semibold hover:bg-blue-800 whitespace-nowrap"
          >
            {timers.countdownRunning ? (
              <>
                <Pause className="w-4 h-4" /> Jeda Timer
              </>
            ) : (
              <>
                <Play className="w-4 h-4" /> Mulai Timer
              </>
            )}
          </button>
          <button
            type="button"
            onClick={timers.resetCountdown}
            className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 rounded-lg border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-50 whitespace-nowrap"
          >
            <RotateCcw className="w-4 h-4" /> Reset
          </button>
        </div>
      </section>
    </div>
  );
}
