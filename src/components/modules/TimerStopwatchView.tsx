import { useEffect, useRef, useState } from 'react';
import {
  Flag,
  Maximize2,
  Minimize2,
  Pause,
  Play,
  RotateCcw,
  Timer,
  Volume2,
  VolumeX,
  Watch,
} from 'lucide-react';
import type { ClassroomTimersController } from '../../hooks/useClassroomTimers';
import {
  tryEnterNativeFullscreen,
  tryExitNativeFullscreen,
} from '../../utils/fullscreen';
import {
  computeElapsedStopwatchMs,
  formatCountdownMs,
  formatStopwatchMs,
} from '../../utils/timerUtils';

interface TimerStopwatchViewProps {
  timers: ClassroomTimersController;
}

const COUNTDOWN_PRESETS = [1, 3, 5, 10, 15, 30, 45, 60];

export function TimerStopwatchView({ timers }: TimerStopwatchViewProps) {
  const [customMinutes, setCustomMinutes] = useState(5);
  const [customSeconds, setCustomSeconds] = useState(0);
  const [fullscreenTarget, setFullscreenTarget] = useState<
    'closed' | 'timer' | 'stopwatch' | 'both'
  >('closed');
  const [stopwatchNow, setStopwatchNow] = useState(() => Date.now());
  const enteredNativeFsRef = useRef(false);

  useEffect(() => {
    if (!timers.stopwatchRunning) return;
    setStopwatchNow(Date.now());
    const id = window.setInterval(() => {
      setStopwatchNow(Date.now());
    }, 80);
    return () => window.clearInterval(id);
  }, [timers.stopwatchRunning]);

  const closeFullscreen = () => {
    setFullscreenTarget('closed');
    if (enteredNativeFsRef.current) {
      enteredNativeFsRef.current = false;
      tryExitNativeFullscreen();
    }
  };

  const openFullscreen = async (target: 'timer' | 'stopwatch' | 'both') => {
    setFullscreenTarget(target);
    const entered = await tryEnterNativeFullscreen();
    enteredNativeFsRef.current = entered;
  };

  useEffect(() => {
    if (fullscreenTarget === 'closed') return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        closeFullscreen();
      }
    };
    const onFullscreenChange = () => {
      if (!document.fullscreenElement && enteredNativeFsRef.current) {
        enteredNativeFsRef.current = false;
        setFullscreenTarget('closed');
      }
    };
    window.addEventListener('keydown', onKeyDown);
    document.addEventListener('fullscreenchange', onFullscreenChange);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      document.removeEventListener('fullscreenchange', onFullscreenChange);
    };
  }, [fullscreenTarget]);

  const liveStopwatchMs = computeElapsedStopwatchMs(
    timers.stopwatchAccumulatedMs,
    timers.stopwatchStartEpoch,
    stopwatchNow
  );

  const countdownFormatted = formatCountdownMs(timers.countdownRemainingMs);
  const stopwatchFormatted = formatStopwatchMs(liveStopwatchMs);

  const progressPct =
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

  const applyCustomDuration = () => {
    timers.setCountdownPresetMinutes(customMinutes, customSeconds);
  };

  return (
    <div className="space-y-6">
      {/* Module Top Action Strip */}
      <div className="bg-white dark:bg-[#111A2E] rounded-2xl border border-slate-200/85 dark:border-slate-800 px-5 py-3.5 shadow-xs flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-sm sm:text-base font-bold text-slate-900 dark:text-slate-100">
            Timer &amp; Stopwatch Kelas
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Tampilkan waktu aktivitas kelas secara fokus ke layar proyektor siswa.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void openFullscreen('both')}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#0F172A] dark:bg-blue-600 text-white text-xs sm:text-sm font-semibold hover:bg-slate-800 dark:hover:bg-blue-500 whitespace-nowrap shrink-0"
        >
          <Maximize2 className="w-4 h-4" />
          Layar Penuh
        </button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Panel 1: Countdown Timer */}
        <section className="bg-white dark:bg-[#111A2E] rounded-2xl border border-slate-200/85 dark:border-slate-800 p-6 shadow-xs space-y-5">
          <div className="flex items-center justify-between gap-2 pb-3 border-b border-slate-100 dark:border-slate-800">
            <div>
              <h2 className="text-base font-bold text-slate-900 dark:text-slate-100 inline-flex items-center gap-2">
                <Timer className="w-4 h-4 text-blue-700 dark:text-blue-400" />
                Timer Hitung Mundur
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Untuk batas waktu kuis, ulangan, presentasi, atau diskusi kelompok.
              </p>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => timers.setCountdownMuted(!timers.countdownMuted)}
                aria-label={timers.countdownMuted ? 'Aktifkan suara alarm' : 'Bisukan suara alarm'}
                className="p-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-700"
                title={timers.countdownMuted ? 'Alarm dibisukan' : 'Alarm suara aktif'}
              >
                {timers.countdownMuted ? (
                  <VolumeX className="w-4 h-4 text-slate-400" />
                ) : (
                  <Volume2 className="w-4 h-4 text-blue-700 dark:text-blue-400" />
                )}
              </button>
              <button
                type="button"
                onClick={() => void openFullscreen('timer')}
                aria-label="Mode layar penuh timer"
                className="inline-flex items-center gap-1 px-2.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 whitespace-nowrap shrink-0"
              >
                <Maximize2 className="w-3.5 h-3.5" />
                Layar Penuh
              </button>
            </div>
          </div>

          <div>
            <label
              htmlFor="countdown-activity-label"
              className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1"
            >
              Nama Kegiatan
            </label>
            <input
              id="countdown-activity-label"
              type="text"
              value={timers.countdownLabel}
              onChange={(e) => timers.setCountdownLabel(e.target.value)}
              placeholder="Contoh: Ulangan Harian Matematika"
              className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 dark:placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>

          {/* Digital Display */}
          <div
            className={`rounded-2xl p-6 text-center space-y-3 transition-colors ${
              isFinished
                ? 'bg-red-950 text-white'
                : isLowTime
                ? 'bg-amber-950 text-white'
                : 'bg-[#0F172A] dark:bg-[#0B1120] border border-transparent dark:border-slate-800 text-white'
            }`}
          >
            <div className="text-xs font-medium text-slate-300 truncate">
              {timers.countdownLabel || 'Timer Kelas'}
            </div>
            <div
              data-testid="countdown-readout"
              className="font-mono text-5xl sm:text-6xl font-bold tracking-tight tabular-nums"
            >
              {countdownFormatted.formatted}
            </div>
            <div className="w-full h-2 rounded-full bg-slate-800 overflow-hidden">
              <div
                className={`h-full transition-all duration-200 ${
                  isFinished
                    ? 'bg-red-500'
                    : isLowTime
                    ? 'bg-amber-400'
                    : 'bg-blue-500'
                }`}
                style={{ width: `${progressPct}%` }}
              />
            </div>
            <div className="text-[11px] text-slate-400 tabular-nums">
              {isFinished
                ? 'Waktu Habis!'
                : timers.countdownRunning
                ? 'Sedang berjalan'
                : 'Siap / Dijeda'}
            </div>
          </div>

          {/* Primary Controls */}
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={
                timers.countdownRunning ? timers.pauseCountdown : timers.startCountdown
              }
              className="flex-1 inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-blue-700 dark:bg-blue-600 text-white text-sm font-semibold hover:bg-blue-800 dark:hover:bg-blue-500 whitespace-nowrap shrink-0"
            >
              {timers.countdownRunning ? (
                <>
                  <Pause className="w-4 h-4" />
                  Jeda Timer
                </>
              ) : (
                <>
                  <Play className="w-4 h-4" />
                  Mulai Timer
                </>
              )}
            </button>
            <button
              type="button"
              onClick={timers.resetCountdown}
              className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 whitespace-nowrap shrink-0"
            >
              <RotateCcw className="w-4 h-4" />
              Reset
            </button>
          </div>

          {/* Quick Presets */}
          <div className="space-y-2 pt-2 border-t border-slate-100 dark:border-slate-800">
            <div className="text-xs font-semibold text-slate-600 dark:text-slate-300">
              Preset Cepat Durasi
            </div>
            <div className="flex flex-wrap gap-2">
              {COUNTDOWN_PRESETS.map((mins) => (
                <button
                  key={mins}
                  type="button"
                  onClick={() => {
                    setCustomMinutes(mins);
                    setCustomSeconds(0);
                    timers.setCountdownPresetMinutes(mins, 0);
                  }}
                  className="px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-[#F8FAFC] dark:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-blue-50 dark:hover:bg-blue-950/50 hover:border-blue-300 dark:hover:border-blue-600 hover:text-blue-800 dark:hover:text-blue-300 whitespace-nowrap shrink-0"
                >
                  {mins} Menit
                </button>
              ))}
            </div>
          </div>

          {/* Custom Duration Input */}
          <div className="grid grid-cols-3 gap-2.5 items-end bg-[#F8FAFC] dark:bg-[#17223B] p-3.5 rounded-xl border border-slate-200/80 dark:border-slate-800">
            <div>
              <label
                htmlFor="timer-custom-min"
                className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1"
              >
                Menit
              </label>
              <input
                id="timer-custom-min"
                type="number"
                min={0}
                max={180}
                value={customMinutes}
                onChange={(e) => {
                  const parsed = parseInt(e.target.value || '0', 10);
                  setCustomMinutes(Number.isFinite(parsed) ? Math.max(0, Math.min(180, parsed)) : 0);
                }}
                className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 px-3 py-1.5 text-sm font-mono tabular-nums focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>
            <div>
              <label
                htmlFor="timer-custom-sec"
                className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1"
              >
                Detik
              </label>
              <input
                id="timer-custom-sec"
                type="number"
                min={0}
                max={59}
                value={customSeconds}
                onChange={(e) => {
                  const parsed = parseInt(e.target.value || '0', 10);
                  setCustomSeconds(Number.isFinite(parsed) ? Math.max(0, Math.min(59, parsed)) : 0);
                }}
                className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 px-3 py-1.5 text-sm font-mono tabular-nums focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>
            <button
              type="button"
              onClick={applyCustomDuration}
              className="px-3.5 py-2 rounded-xl bg-[#0F172A] dark:bg-slate-700 text-white text-xs font-semibold hover:bg-slate-800 dark:hover:bg-slate-600 whitespace-nowrap shrink-0"
            >
              Atur Durasi
            </button>
          </div>
        </section>

        {/* Panel 2: Stopwatch */}
        <section className="bg-white dark:bg-[#111A2E] rounded-2xl border border-slate-200/85 dark:border-slate-800 p-6 shadow-xs space-y-5 flex flex-col">
          <div className="flex items-center justify-between gap-2 pb-3 border-b border-slate-100 dark:border-slate-800">
            <div>
              <h2 className="text-base font-bold text-slate-900 dark:text-slate-100 inline-flex items-center gap-2">
                <Watch className="w-4 h-4 text-blue-700 dark:text-blue-400" />
                Stopwatch &amp; Catatan Putaran
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Mengukur kecepatan membaca, praktik PJOK, atau durasi aktivitas siswa dengan pencatat putaran (lap).
              </p>
            </div>
            <button
              type="button"
              onClick={() => void openFullscreen('stopwatch')}
              aria-label="Mode layar penuh stopwatch"
              className="inline-flex items-center gap-1 px-2.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 whitespace-nowrap shrink-0"
            >
              <Maximize2 className="w-3.5 h-3.5" />
              Layar Penuh
            </button>
          </div>

          {/* Digital Stopwatch Display */}
          <div className="rounded-2xl p-6 bg-[#0F172A] dark:bg-[#0B1120] border border-transparent dark:border-slate-800 text-white text-center space-y-2">
            <div className="text-xs font-medium text-slate-400">
              Waktu Berjalan (Menit : Detik . Perseratus)
            </div>
            <div
              data-testid="stopwatch-readout"
              className="font-mono text-5xl sm:text-6xl font-bold tracking-tight tabular-nums"
            >
              {stopwatchFormatted.formatted}
            </div>
            <div className="text-[11px] text-slate-400 tabular-nums">
              {timers.stopwatchLaps.length} putaran tercatat
            </div>
          </div>

          {/* Stopwatch Controls */}
          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={
                timers.stopwatchRunning ? timers.pauseStopwatch : timers.startStopwatch
              }
              className="flex-1 inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-blue-700 dark:bg-blue-600 text-white text-sm font-semibold hover:bg-blue-800 dark:hover:bg-blue-500 whitespace-nowrap shrink-0"
            >
              {timers.stopwatchRunning ? (
                <>
                  <Pause className="w-4 h-4" />
                  Jeda Stopwatch
                </>
              ) : (
                <>
                  <Play className="w-4 h-4" />
                  Mulai Stopwatch
                </>
              )}
            </button>
            <button
              type="button"
              onClick={timers.recordStopwatchLap}
              disabled={!timers.stopwatchRunning && liveStopwatchMs === 0}
              className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl border border-blue-300 dark:border-blue-800/70 bg-blue-50 dark:bg-blue-950/50 text-sm font-semibold text-blue-800 dark:text-blue-300 hover:bg-blue-100 dark:hover:bg-blue-950/80 disabled:opacity-50 whitespace-nowrap shrink-0"
            >
              <Flag className="w-4 h-4" />
              Catat Putaran
            </button>
            <button
              type="button"
              onClick={timers.resetStopwatch}
              className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 whitespace-nowrap shrink-0"
            >
              <RotateCcw className="w-4 h-4" />
              Reset
            </button>
          </div>

          {/* Lap Table */}
          <div className="flex-1 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden flex flex-col">
            <div className="px-4 py-2.5 bg-[#F8FAFC] dark:bg-[#17223B] border-b border-slate-200 dark:border-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200 flex items-center justify-between">
              <span>Riwayat Putaran (Lap)</span>
              <span className="tabular-nums text-slate-500 dark:text-slate-400">
                {timers.stopwatchLaps.length} data
              </span>
            </div>
            {timers.stopwatchLaps.length === 0 ? (
              <div className="p-8 text-center text-xs text-slate-500 dark:text-slate-400 flex-1 flex items-center justify-center">
                Tekan <strong className="mx-1">Mulai Stopwatch</strong> lalu{' '}
                <strong className="mx-1">Catat Putaran</strong> untuk mencatat selisih waktu.
              </div>
            ) : (
              <div className="max-h-64 overflow-y-auto">
                <table className="w-full text-xs text-left">
                  <thead className="bg-[#F8FAFC] dark:bg-[#17223B] border-b border-slate-100 dark:border-slate-800 text-slate-500 dark:text-slate-400">
                    <tr>
                      <th className="px-4 py-2">Putaran</th>
                      <th className="px-4 py-2 text-right">Selisih Putaran</th>
                      <th className="px-4 py-2 text-right">Total Waktu</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                    {timers.stopwatchLaps.map((lap) => (
                      <tr key={lap.lapNumber}>
                        <td className="px-4 py-2 font-semibold text-slate-800 dark:text-slate-200 tabular-nums">
                          Putaran {lap.lapNumber}
                        </td>
                        <td className="px-4 py-2 text-right font-mono text-blue-700 dark:text-blue-400 tabular-nums">
                          +{formatStopwatchMs(lap.splitMs).formatted}
                        </td>
                        <td className="px-4 py-2 text-right font-mono font-bold text-slate-900 dark:text-slate-100 tabular-nums">
                          {formatStopwatchMs(lap.totalMs).formatted}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </section>
      </div>

      {/* Focus / Classroom Fullscreen Overlay (Timer, Stopwatch, or Both) */}
      {fullscreenTarget !== 'closed' && (
        <div
          className={`fixed inset-0 z-50 text-white flex flex-col p-4 sm:p-6 transition-colors ${
            fullscreenTarget === 'timer' && isFinished
              ? 'bg-red-950'
              : fullscreenTarget === 'timer' && isLowTime
              ? 'bg-amber-950'
              : 'bg-[#0F172A]'
          }`}
          role="dialog"
          aria-modal="true"
          aria-label="Mode layar penuh timer dan stopwatch"
        >
          {/* Fullscreen Top Controls */}
          <div className="flex flex-wrap items-center justify-between gap-3 shrink-0">
            <div className="inline-flex flex-wrap items-center gap-1 p-1 rounded-xl bg-slate-900 border border-slate-800">
              <button
                type="button"
                onClick={() => setFullscreenTarget('timer')}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                  fullscreenTarget === 'timer'
                    ? 'bg-blue-600 text-white'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                Timer
              </button>
              <button
                type="button"
                onClick={() => setFullscreenTarget('stopwatch')}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                  fullscreenTarget === 'stopwatch'
                    ? 'bg-blue-600 text-white'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                Stopwatch
              </button>
              <button
                type="button"
                onClick={() => setFullscreenTarget('both')}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                  fullscreenTarget === 'both'
                    ? 'bg-blue-600 text-white'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                Timer &amp; Stopwatch
              </button>
            </div>

            <button
              type="button"
              onClick={closeFullscreen}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl border border-slate-700 bg-slate-900 text-xs font-semibold text-slate-200 hover:bg-slate-800 whitespace-nowrap shrink-0"
            >
              <Minimize2 className="w-4 h-4" />
              Keluar Layar Penuh
            </button>
          </div>

          {/* Fullscreen Content */}
          <div className="flex-1 flex items-center justify-center overflow-y-auto py-4">
            {fullscreenTarget === 'timer' && (
              <div className="text-center space-y-6 max-w-3xl w-full">
                <div className="text-lg sm:text-2xl font-semibold text-blue-300">
                  {timers.countdownLabel || 'Timer Kegiatan Kelas'}
                </div>
                <div className="font-mono text-7xl sm:text-9xl lg:text-[10rem] font-bold tracking-tight tabular-nums leading-none">
                  {countdownFormatted.formatted}
                </div>
                <div className="w-full h-3 rounded-full bg-slate-800 overflow-hidden">
                  <div
                    className={`h-full transition-all duration-200 ${
                      isFinished ? 'bg-red-500' : isLowTime ? 'bg-amber-400' : 'bg-blue-500'
                    }`}
                    style={{ width: `${progressPct}%` }}
                  />
                </div>
                <div className="flex items-center justify-center gap-3 pt-4">
                  <button
                    type="button"
                    onClick={
                      timers.countdownRunning ? timers.pauseCountdown : timers.startCountdown
                    }
                    className="inline-flex items-center gap-2 px-6 py-3 rounded-xl bg-blue-600 text-white text-base font-semibold hover:bg-blue-500 whitespace-nowrap"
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
                    className="inline-flex items-center gap-2 px-5 py-3 rounded-xl border border-slate-700 bg-slate-900 text-base font-semibold text-slate-200 hover:bg-slate-800 whitespace-nowrap"
                  >
                    <RotateCcw className="w-5 h-5" /> Reset
                  </button>
                </div>
              </div>
            )}

            {fullscreenTarget === 'stopwatch' && (
              <div className="text-center space-y-6 max-w-3xl w-full">
                <div className="text-lg sm:text-2xl font-semibold text-blue-300">
                  Stopwatch Kelas
                </div>
                <div className="font-mono text-7xl sm:text-9xl lg:text-[9.5rem] font-bold tracking-tight tabular-nums leading-none">
                  {stopwatchFormatted.formatted}
                </div>
                <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
                  <button
                    type="button"
                    onClick={
                      timers.stopwatchRunning ? timers.pauseStopwatch : timers.startStopwatch
                    }
                    className="inline-flex items-center gap-2 px-6 py-3 rounded-xl bg-blue-600 text-white text-base font-semibold hover:bg-blue-500 whitespace-nowrap"
                  >
                    {timers.stopwatchRunning ? (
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
                    onClick={timers.recordStopwatchLap}
                    disabled={!timers.stopwatchRunning && liveStopwatchMs === 0}
                    className="inline-flex items-center gap-2 px-5 py-3 rounded-xl border border-blue-500/40 bg-blue-950/60 text-base font-semibold text-blue-200 hover:bg-blue-900/60 disabled:opacity-50 whitespace-nowrap"
                  >
                    <Flag className="w-5 h-5" /> Putaran
                  </button>
                  <button
                    type="button"
                    onClick={timers.resetStopwatch}
                    className="inline-flex items-center gap-2 px-5 py-3 rounded-xl border border-slate-700 bg-slate-900 text-base font-semibold text-slate-200 hover:bg-slate-800 whitespace-nowrap"
                  >
                    <RotateCcw className="w-5 h-5" /> Reset
                  </button>
                </div>
                {timers.stopwatchLaps.length > 0 && (
                  <div className="max-w-lg mx-auto mt-4 rounded-xl border border-slate-800 bg-slate-900/70 divide-y divide-slate-800 max-h-44 overflow-y-auto text-sm">
                    {timers.stopwatchLaps.slice(0, 6).map((lap) => (
                      <div
                        key={lap.lapNumber}
                        className="px-4 py-2 flex items-center justify-between tabular-nums"
                      >
                        <span className="text-slate-300 font-semibold">
                          Putaran {lap.lapNumber}
                        </span>
                        <span className="font-mono text-blue-300">
                          +{formatStopwatchMs(lap.splitMs).formatted}
                        </span>
                        <span className="font-mono font-bold text-white">
                          {formatStopwatchMs(lap.totalMs).formatted}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {fullscreenTarget === 'both' && (
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 max-w-6xl w-full">
                {/* Countdown Card */}
                <div className="rounded-2xl border border-slate-800 bg-slate-900/90 p-6 sm:p-8 flex flex-col items-center justify-between text-center space-y-6">
                  <div className="text-base sm:text-lg font-semibold text-blue-300 truncate max-w-full">
                    {timers.countdownLabel || 'Timer Hitung Mundur'}
                  </div>
                  <div className="font-mono text-6xl sm:text-7xl xl:text-8xl font-bold tracking-tight tabular-nums">
                    {countdownFormatted.formatted}
                  </div>
                  <div className="w-full h-2.5 rounded-full bg-slate-800 overflow-hidden">
                    <div
                      className={`h-full transition-all duration-200 ${
                        isFinished ? 'bg-red-500' : isLowTime ? 'bg-amber-400' : 'bg-blue-500'
                      }`}
                      style={{ width: `${progressPct}%` }}
                    />
                  </div>
                  <div className="flex items-center justify-center gap-2.5">
                    <button
                      type="button"
                      onClick={
                        timers.countdownRunning
                          ? timers.pauseCountdown
                          : timers.startCountdown
                      }
                      className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-blue-600 text-white text-sm font-semibold hover:bg-blue-500 whitespace-nowrap"
                    >
                      {timers.countdownRunning ? (
                        <>
                          <Pause className="w-4 h-4" /> Jeda
                        </>
                      ) : (
                        <>
                          <Play className="w-4 h-4" /> Mulai
                        </>
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={timers.resetCountdown}
                      className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border border-slate-700 bg-slate-800 text-sm font-semibold text-slate-200 hover:bg-slate-700 whitespace-nowrap"
                    >
                      <RotateCcw className="w-4 h-4" /> Reset
                    </button>
                  </div>
                </div>

                {/* Stopwatch Card */}
                <div className="rounded-2xl border border-slate-800 bg-slate-900/90 p-6 sm:p-8 flex flex-col items-center justify-between text-center space-y-6">
                  <div className="text-base sm:text-lg font-semibold text-blue-300">
                    Stopwatch Kelas ({timers.stopwatchLaps.length} putaran)
                  </div>
                  <div className="font-mono text-6xl sm:text-7xl xl:text-8xl font-bold tracking-tight tabular-nums">
                    {stopwatchFormatted.formatted}
                  </div>
                  <div className="w-full h-2.5 rounded-full bg-slate-800/50" />
                  <div className="flex flex-wrap items-center justify-center gap-2.5">
                    <button
                      type="button"
                      onClick={
                        timers.stopwatchRunning
                          ? timers.pauseStopwatch
                          : timers.startStopwatch
                      }
                      className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-blue-600 text-white text-sm font-semibold hover:bg-blue-500 whitespace-nowrap"
                    >
                      {timers.stopwatchRunning ? (
                        <>
                          <Pause className="w-4 h-4" /> Jeda
                        </>
                      ) : (
                        <>
                          <Play className="w-4 h-4" /> Mulai
                        </>
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={timers.recordStopwatchLap}
                      disabled={!timers.stopwatchRunning && liveStopwatchMs === 0}
                      className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border border-blue-500/40 bg-blue-950/60 text-sm font-semibold text-blue-200 hover:bg-blue-900/60 disabled:opacity-50 whitespace-nowrap"
                    >
                      <Flag className="w-4 h-4" /> Putaran
                    </button>
                    <button
                      type="button"
                      onClick={timers.resetStopwatch}
                      className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border border-slate-700 bg-slate-800 text-sm font-semibold text-slate-200 hover:bg-slate-700 whitespace-nowrap"
                    >
                      <RotateCcw className="w-4 h-4" /> Reset
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
