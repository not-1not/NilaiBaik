import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowRight,
  Maximize2,
  Minimize2,
  Pause,
  Play,
  RotateCcw,
  Shuffle,
  Timer,
  Users,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import type { ClassroomTimersController } from '../../hooks/useClassroomTimers';
import type { AppModuleId, ClassBundle, Student } from '../../types/nilai';
import {
  tryEnterNativeFullscreen,
  tryExitNativeFullscreen,
} from '../../utils/fullscreen';
import { formatCountdownMs } from '../../utils/timerUtils';

interface TurnPickerViewProps {
  activeClass: ClassBundle;
  timers: ClassroomTimersController;
  onNavigate?: (module: AppModuleId) => void;
  onNotify: (type: 'success' | 'error' | 'info', message: string) => void;
}

export function TurnPickerView({
  activeClass,
  timers,
  onNotify,
}: TurnPickerViewProps) {
  const [turnQueue, setTurnQueue] = useState<Student[]>(() => [...activeClass.students]);
  const [currentTurnIndex, setCurrentTurnIndex] = useState<number>(0);

  // Turn Picker near-fullscreen popup / fullscreen state
  const [turnOverlayMode, setTurnOverlayMode] = useState<
    'closed' | 'popup' | 'fullscreen'
  >('closed');
  const [isShufflingAnim, setIsShufflingAnim] = useState(false);
  const [shufflePreviewName, setShufflePreviewName] = useState<string>('');

  // Timer Giliran Tampil manual minutes & timer-only fullscreen state
  const [manualMinutesInput, setManualMinutesInput] = useState<string>('2');
  const [timerFullscreenOpen, setTimerFullscreenOpen] = useState(false);

  const enteredNativeFsRef = useRef(false);
  const shuffleTimerRef = useRef<number | null>(null);
  const prevClassIdRef = useRef<string>(activeClass.meta.id);
  const prevRosterSigRef = useRef<string>(
    activeClass.students.map((s) => s.id).join(',')
  );

  useEffect(() => {
    const rosterSig = activeClass.students.map((s) => s.id).join(',');
    const classChanged = prevClassIdRef.current !== activeClass.meta.id;
    const rosterChanged = prevRosterSigRef.current !== rosterSig;

    if (classChanged || rosterChanged) {
      prevClassIdRef.current = activeClass.meta.id;
      prevRosterSigRef.current = rosterSig;
      setTurnQueue([...activeClass.students]);
      setCurrentTurnIndex(0);
      return;
    }

    const byId = new Map(activeClass.students.map((s) => [s.id, s]));
    setTurnQueue((prev) => prev.map((entry) => byId.get(entry.id) ?? entry));
  }, [activeClass.meta.id, activeClass.students]);

  useEffect(() => {
    return () => {
      if (shuffleTimerRef.current) {
        window.clearInterval(shuffleTimerRef.current);
      }
    };
  }, []);

  const closeAllOverlays = () => {
    setTurnOverlayMode('closed');
    setTimerFullscreenOpen(false);
    if (enteredNativeFsRef.current) {
      enteredNativeFsRef.current = false;
      tryExitNativeFullscreen();
    }
  };

  const openTurnFullscreen = async () => {
    setTimerFullscreenOpen(false);
    setTurnOverlayMode('fullscreen');
    const entered = await tryEnterNativeFullscreen();
    enteredNativeFsRef.current = entered;
  };

  const openTimerOnlyFullscreen = async () => {
    setTurnOverlayMode('closed');
    setTimerFullscreenOpen(true);
    const entered = await tryEnterNativeFullscreen();
    enteredNativeFsRef.current = entered;
  };

  const switchTurnToPopup = () => {
    setTurnOverlayMode('popup');
    if (enteredNativeFsRef.current) {
      enteredNativeFsRef.current = false;
      tryExitNativeFullscreen();
    }
  };

  useEffect(() => {
    if (turnOverlayMode === 'closed' && !timerFullscreenOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        closeAllOverlays();
      }
    };
    const onFullscreenChange = () => {
      if (!document.fullscreenElement && enteredNativeFsRef.current) {
        enteredNativeFsRef.current = false;
        setTurnOverlayMode('closed');
        setTimerFullscreenOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    document.addEventListener('fullscreenchange', onFullscreenChange);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      document.removeEventListener('fullscreenchange', onFullscreenChange);
    };
  }, [turnOverlayMode, timerFullscreenOpen]);

  const shuffleTurnOrder = (openPopupOnDraw = true) => {
    if (activeClass.students.length === 0) return;
    const list = [...activeClass.students];
    for (let i = list.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [list[i], list[j]] = [list[j], list[i]];
    }
    setTurnQueue(list);
    setCurrentTurnIndex(0);

    if (openPopupOnDraw && turnOverlayMode === 'closed') {
      setTurnOverlayMode('popup');
    }

    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

    if (!prefersReducedMotion && list.length > 1) {
      if (shuffleTimerRef.current) {
        window.clearInterval(shuffleTimerRef.current);
      }
      setIsShufflingAnim(true);
      let step = 0;
      shuffleTimerRef.current = window.setInterval(() => {
        step++;
        const pick = list[Math.floor(Math.random() * list.length)];
        setShufflePreviewName(pick.name);
        if (step >= 7) {
          if (shuffleTimerRef.current) {
            window.clearInterval(shuffleTimerRef.current);
            shuffleTimerRef.current = null;
          }
          setIsShufflingAnim(false);
          setShufflePreviewName('');
        }
      }, 65);
    }

    onNotify('success', 'Urutan giliran siswa berhasil diacak.');
  };

  const handleNextStudent = () => {
    if (turnQueue.length === 0) return;
    setCurrentTurnIndex((prev) => (prev + 1 < turnQueue.length ? prev + 1 : 0));
  };

  const handleApplyManualMinutes = (e: React.FormEvent) => {
    e.preventDefault();
    const parsed = parseInt(manualMinutesInput, 10);
    const safeMin = Number.isFinite(parsed) ? Math.max(1, Math.min(180, parsed)) : 1;
    setManualMinutesInput(String(safeMin));
    timers.setCountdownLabel(`Giliran Presentasi (${safeMin} Menit)`);
    timers.setCountdownPresetMinutes(safeMin, 0);
    onNotify('info', `Timer giliran diatur ke ${safeMin} menit.`);
  };

  const countdownView = formatCountdownMs(timers.countdownRemainingMs);
  const currentStudent = turnQueue[currentTurnIndex] ?? null;
  const nextStudent =
    turnQueue.length > 1
      ? turnQueue[(currentTurnIndex + 1) % turnQueue.length]
      : null;

  const countdownProgressPct =
    timers.countdownDurationMs > 0
      ? Math.max(
          0,
          Math.min(100, (timers.countdownRemainingMs / timers.countdownDurationMs) * 100)
        )
      : 0;
  const isLowTime =
    timers.countdownRunning &&
    timers.countdownRemainingMs > 0 &&
    timers.countdownRemainingMs <= 10_000;
  const isFinished = timers.countdownRemainingMs === 0;

  const isTurnFullscreen = turnOverlayMode === 'fullscreen';

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
      {/* Main Turn Shuffler */}
      <section className="lg:col-span-7 bg-white dark:bg-[#111A2E] rounded-2xl border border-slate-200/85 dark:border-slate-800 p-6 shadow-xs space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
              Pengundi Giliran Presentasi &amp; Tanya Jawab
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Undi urutan tampil siswa secara adil atau pilih langsung dari antrean kelas.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => void openTurnFullscreen()}
              disabled={turnQueue.length === 0}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs sm:text-sm font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 disabled:opacity-50 whitespace-nowrap shrink-0"
              title="Tampilkan pengundian giliran dalam mode layar penuh"
            >
              <Maximize2 className="w-4 h-4 text-blue-700 dark:text-blue-400" />
              Layar Penuh
            </button>
            <button
              type="button"
              onClick={() => shuffleTurnOrder(true)}
              disabled={activeClass.students.length === 0}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-blue-700 dark:bg-blue-600 text-white text-xs sm:text-sm font-semibold hover:bg-blue-800 dark:hover:bg-blue-500 disabled:opacity-50 whitespace-nowrap shrink-0"
            >
              <Shuffle className="w-4 h-4" />
              Acak Giliran
            </button>
          </div>
        </div>

        {turnQueue.length === 0 ? (
          <div className="py-12 text-center space-y-2">
            <Users className="w-10 h-10 text-slate-300 dark:text-slate-600 mx-auto" />
            <p className="text-sm font-semibold text-slate-700 dark:text-slate-300">
              Belum ada siswa di kelas ini.
            </p>
          </div>
        ) : (
          <div className="space-y-5">
            {/* Active Presenter Card */}
            <div className="p-6 rounded-2xl bg-[#F8FAFC] dark:bg-[#17223B] border border-slate-200/80 dark:border-slate-800 text-center space-y-3">
              <div className="text-xs font-semibold text-blue-800 dark:text-blue-400 tabular-nums">
                Giliran Saat Ini · Urutan {currentTurnIndex + 1} dari {turnQueue.length}
              </div>
              <div className="text-2xl sm:text-3xl font-bold text-slate-900 dark:text-slate-100">
                {currentStudent?.name}
              </div>
              <div className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                NIS {currentStudent?.nis || '-'} ·{' '}
                {currentStudent?.gender === 'L' ? 'Laki-laki' : 'Perempuan'}
              </div>
              <div className="pt-2 flex flex-wrap items-center justify-center gap-2">
                <button
                  type="button"
                  onClick={handleNextStudent}
                  className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-xl bg-blue-700 dark:bg-blue-600 text-white text-xs sm:text-sm font-semibold hover:bg-blue-800 dark:hover:bg-blue-500 whitespace-nowrap shrink-0"
                >
                  Siswa Berikutnya
                  <ArrowRight className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => setCurrentTurnIndex(0)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 whitespace-nowrap shrink-0"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  Ulang Urutan
                </button>
                <button
                  type="button"
                  onClick={() => setTurnOverlayMode('popup')}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl border border-blue-200 dark:border-blue-800/70 bg-blue-50 dark:bg-blue-950/50 text-xs font-semibold text-blue-800 dark:text-blue-300 hover:bg-blue-100 dark:hover:bg-blue-950/80 whitespace-nowrap shrink-0"
                >
                  <ZoomIn className="w-3.5 h-3.5" />
                  Pop-up Layar Besar
                </button>
              </div>
            </div>

            {/* Turn Queue List */}
            <div>
              <div className="text-xs font-semibold text-slate-600 dark:text-slate-300 mb-2">
                Daftar Urutan Giliran (klik nama untuk memilih langsung)
              </div>
              <ol className="divide-y divide-slate-100 dark:divide-slate-800/80 max-h-80 overflow-y-auto border border-slate-200 dark:border-slate-800 rounded-xl">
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
                            ? 'bg-blue-50 dark:bg-blue-950/60 font-bold text-blue-900 dark:text-blue-200'
                            : isDone
                            ? 'text-slate-400 dark:text-slate-500 line-through hover:bg-slate-50 dark:hover:bg-slate-800/50'
                            : 'text-slate-800 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800/50'
                        }`}
                      >
                        <span className="truncate">
                          <span className="font-mono text-xs mr-2 tabular-nums">
                            {idx + 1}.
                          </span>
                          {stu.name}
                        </span>
                        <span className="text-xs text-slate-400 dark:text-slate-500 shrink-0 ml-2">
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

      {/* Quick Inline Presentation Countdown Card (stays on TurnPickerView) */}
      <section className="lg:col-span-5 bg-white dark:bg-[#111A2E] rounded-2xl border border-slate-200/85 dark:border-slate-800 p-6 shadow-xs space-y-4 self-start">
        <div className="flex items-center justify-between gap-2 pb-3 border-b border-slate-100 dark:border-slate-800">
          <div>
            <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100 inline-flex items-center gap-2">
              <Timer className="w-4 h-4 text-blue-700 dark:text-blue-400" />
              Timer Giliran Tampil
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Atur waktu tampil siswa langsung di halaman ini.
            </p>
          </div>
          <button
            type="button"
            onClick={() => void openTimerOnlyFullscreen()}
            aria-label="Perbesar timer layar penuh"
            title="Tampilkan timer saja dalam layar penuh"
            className="p-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-[#F8FAFC] dark:bg-slate-800 text-blue-700 dark:text-blue-400 hover:bg-blue-50 dark:hover:bg-slate-700 hover:border-blue-300 dark:hover:border-blue-600 transition-colors shrink-0"
          >
            <ZoomIn className="w-4 h-4" />
          </button>
        </div>

        <div
          className={`py-5 px-4 rounded-2xl text-white text-center space-y-2 transition-colors ${
            isFinished ? 'bg-red-950' : isLowTime ? 'bg-amber-950' : 'bg-[#0F172A] dark:bg-[#0B1120] border border-transparent dark:border-slate-800'
          }`}
        >
          <div className="text-xs text-slate-300 truncate">
            {timers.countdownLabel}
          </div>
          <div className="font-mono text-4xl sm:text-5xl font-bold tracking-tight tabular-nums">
            {countdownView.formatted}
          </div>
          <div className="w-full h-1.5 rounded-full bg-slate-800 overflow-hidden mt-2">
            <div
              className={`h-full transition-all duration-200 ${
                isFinished ? 'bg-red-500' : isLowTime ? 'bg-amber-400' : 'bg-blue-500'
              }`}
              style={{ width: `${countdownProgressPct}%` }}
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {[1, 2, 3, 5].map((min) => (
            <button
              key={min}
              type="button"
              onClick={() => {
                setManualMinutesInput(String(min));
                timers.setCountdownLabel(`Giliran Presentasi (${min} Menit)`);
                timers.setCountdownPresetMinutes(min);
              }}
              className="px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-[#F8FAFC] dark:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-blue-50 dark:hover:bg-blue-950/50 hover:border-blue-300 dark:hover:border-blue-600 hover:text-blue-800 dark:hover:text-blue-300 whitespace-nowrap shrink-0"
            >
              {min} Menit
            </button>
          ))}
        </div>

        {/* Manual Minutes Input */}
        <form
          onSubmit={handleApplyManualMinutes}
          className="flex items-end gap-2 bg-[#F8FAFC] dark:bg-[#17223B] p-3 rounded-xl border border-slate-200/80 dark:border-slate-800"
        >
          <div className="flex-1 min-w-0">
            <label
              htmlFor="turn-manual-minutes"
              className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1"
            >
              Input Menit Manual
            </label>
            <input
              id="turn-manual-minutes"
              type="text"
              inputMode="numeric"
              value={manualMinutesInput}
              onChange={(e) => {
                setManualMinutesInput(e.target.value.replace(/[^0-9]/g, ''));
              }}
              placeholder="1–180"
              className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-1.5 text-sm font-mono tabular-nums text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>
          <button
            type="submit"
            className="px-3.5 py-2 rounded-xl bg-[#0F172A] dark:bg-slate-700 text-white text-xs font-semibold hover:bg-slate-800 dark:hover:bg-slate-600 whitespace-nowrap shrink-0"
          >
            Atur Menit
          </button>
        </form>

        <div className="flex items-center gap-2 pt-1">
          <button
            type="button"
            onClick={
              timers.countdownRunning ? timers.pauseCountdown : timers.startCountdown
            }
            className="flex-1 inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl bg-blue-700 dark:bg-blue-600 text-white text-xs sm:text-sm font-semibold hover:bg-blue-800 dark:hover:bg-blue-500 whitespace-nowrap shrink-0"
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
            className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 whitespace-nowrap shrink-0"
          >
            <RotateCcw className="w-4 h-4" /> Reset
          </button>
        </div>
      </section>

      {/* Near-Fullscreen Pop-up / Fullscreen Projection for Turn Picker */}
      {turnOverlayMode !== 'closed' && currentStudent && (
        <div
          className={
            isTurnFullscreen
              ? 'fixed inset-0 z-50 bg-[#0F172A] text-white flex flex-col overflow-hidden'
              : 'fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-sm p-2 sm:p-5 flex items-center justify-center'
          }
          role="dialog"
          aria-modal="true"
          aria-label="Tampilan besar pengundi giliran siswa"
          onClick={(e) => {
            if (!isTurnFullscreen && e.target === e.currentTarget) {
              closeAllOverlays();
            }
          }}
        >
          <div
            className={
              isTurnFullscreen
                ? 'w-full h-full flex flex-col overflow-hidden bg-[#0F172A] text-white'
                : 'w-full h-full max-w-[1440px] bg-[#0F172A] text-white rounded-2xl border border-slate-700 shadow-2xl flex flex-col overflow-hidden'
            }
          >
            {/* Header */}
            <div className="px-5 sm:px-8 py-4 border-b border-slate-800 flex flex-wrap items-center justify-between gap-3 shrink-0">
              <div className="min-w-0">
                <div className="text-xs sm:text-sm font-semibold text-blue-300">
                  Pengundi Giliran · {activeClass.meta.name}
                </div>
                <div className="text-xs text-slate-400 tabular-nums">
                  Urutan ke-{currentTurnIndex + 1} dari {turnQueue.length} siswa
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => shuffleTurnOrder(false)}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap shrink-0"
                >
                  <Shuffle className="w-4 h-4" />
                  Acak Ulang
                </button>
                {isTurnFullscreen ? (
                  <button
                    type="button"
                    onClick={switchTurnToPopup}
                    className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl border border-slate-700 bg-slate-800 hover:bg-slate-700 text-slate-100 text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap shrink-0"
                  >
                    <Minimize2 className="w-4 h-4" />
                    Keluar Layar Penuh
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => void openTurnFullscreen()}
                    className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl border border-slate-700 bg-slate-800 hover:bg-slate-700 text-slate-100 text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap shrink-0"
                  >
                    <Maximize2 className="w-4 h-4" />
                    Layar Penuh
                  </button>
                )}
                <button
                  type="button"
                  onClick={closeAllOverlays}
                  aria-label="Tutup popup giliran"
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-700 bg-slate-900 hover:bg-red-950/60 hover:border-red-700 text-slate-200 text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap shrink-0"
                >
                  <X className="w-4 h-4" />
                  Tutup
                </button>
              </div>
            </div>

            {/* Center Stage */}
            <div className="flex-1 flex flex-col items-center justify-center p-6 sm:p-10 text-center space-y-6 overflow-y-auto">
              <div className="space-y-3 max-w-4xl w-full">
                <div className="text-base sm:text-xl font-semibold text-blue-300 tabular-nums">
                  {isShufflingAnim
                    ? 'Mengundi Giliran Siswa...'
                    : `Giliran Tampil · Urutan ${currentTurnIndex + 1} dari ${turnQueue.length}`}
                </div>

                <div className="py-6 sm:py-10 px-6 rounded-2xl bg-slate-900/90 border border-slate-700/80 shadow-inner">
                  <div className="text-4xl sm:text-6xl lg:text-7xl font-extrabold tracking-tight leading-tight text-white break-words">
                    {isShufflingAnim ? shufflePreviewName : currentStudent.name}
                  </div>
                  {!isShufflingAnim && (
                    <div className="mt-4 text-base sm:text-2xl font-medium text-slate-300 tabular-nums">
                      NIS {currentStudent.nis || '-'} ·{' '}
                      {currentStudent.gender === 'L' ? 'Laki-laki' : 'Perempuan'}
                    </div>
                  )}
                </div>
              </div>

              {/* Next Student Preview & Controls */}
              <div className="flex flex-wrap items-center justify-center gap-3">
                <button
                  type="button"
                  onClick={handleNextStudent}
                  className="inline-flex items-center gap-2 px-7 py-3.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-base sm:text-lg font-bold transition-colors whitespace-nowrap shrink-0"
                >
                  Siswa Berikutnya
                  <ArrowRight className="w-5 h-5" />
                </button>
                <button
                  type="button"
                  onClick={() => setCurrentTurnIndex(0)}
                  className="inline-flex items-center gap-2 px-5 py-3.5 rounded-xl border border-slate-700 bg-slate-800 hover:bg-slate-700 text-slate-100 text-base font-semibold transition-colors whitespace-nowrap shrink-0"
                >
                  <RotateCcw className="w-5 h-5" />
                  Ulang Urutan
                </button>
              </div>

              {nextStudent && (
                <div className="pt-2 text-sm sm:text-lg text-slate-300">
                  <span className="text-slate-400">Giliran berikutnya: </span>
                  <span className="font-bold text-white">{nextStudent.name}</span>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Timer-Only Fullscreen Overlay (for Timer Giliran Tampil Zoom button) */}
      {timerFullscreenOpen && (
        <div
          className={`fixed inset-0 z-50 text-white flex flex-col items-center justify-center p-6 transition-colors ${
            isFinished ? 'bg-red-950' : isLowTime ? 'bg-amber-950' : 'bg-[#0F172A]'
          }`}
          role="dialog"
          aria-modal="true"
          aria-label="Timer layar penuh"
        >
          <button
            type="button"
            onClick={closeAllOverlays}
            aria-label="Tutup tampilan timer layar penuh"
            title="Keluar dari layar penuh"
            className="absolute top-5 right-5 p-3 rounded-xl border border-slate-700 bg-slate-900/90 text-slate-200 hover:bg-slate-800 transition-colors"
          >
            <ZoomOut className="w-5 h-5" />
          </button>

          <div className="text-center space-y-6 max-w-4xl w-full">
            <div className="font-mono text-7xl sm:text-9xl lg:text-[11rem] font-bold tracking-tight tabular-nums leading-none">
              {countdownView.formatted}
            </div>
            <div className="w-full max-w-2xl mx-auto h-3 rounded-full bg-slate-800 overflow-hidden">
              <div
                className={`h-full transition-all duration-200 ${
                  isFinished ? 'bg-red-500' : isLowTime ? 'bg-amber-400' : 'bg-blue-500'
                }`}
                style={{ width: `${countdownProgressPct}%` }}
              />
            </div>
            <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
              <button
                type="button"
                onClick={
                  timers.countdownRunning ? timers.pauseCountdown : timers.startCountdown
                }
                className="inline-flex items-center gap-2 px-6 py-3 rounded-xl bg-blue-600 text-white text-base font-semibold hover:bg-blue-500 whitespace-nowrap shrink-0"
              >
                {timers.countdownRunning ? (
                  <>
                    <Pause className="w-5 h-5" /> Jeda
                  </>
                ) : (
                  <>
                    <Play className="w-5 h-5" /> Mulai
                  </>
                )}
              </button>
              <button
                type="button"
                onClick={timers.resetCountdown}
                className="inline-flex items-center gap-2 px-5 py-3 rounded-xl border border-slate-700 bg-slate-900 text-base font-semibold text-slate-200 hover:bg-slate-800 whitespace-nowrap shrink-0"
              >
                <RotateCcw className="w-5 h-5" /> Reset
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
