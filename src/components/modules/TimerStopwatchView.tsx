import { useEffect, useState } from 'react';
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
  const [focusMode, setFocusMode] = useState(false);
  const [stopwatchNow, setStopwatchNow] = useState(() => Date.now());

  useEffect(() => {
    if (!timers.stopwatchRunning) return;
    setStopwatchNow(Date.now());
    const id = window.setInterval(() => {
      setStopwatchNow(Date.now());
    }, 80);
    return () => window.clearInterval(id);
  }, [timers.stopwatchRunning]);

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
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Panel 1: Countdown Timer */}
        <section className="bg-white rounded-xl border border-slate-200 p-6 shadow-xs space-y-5">
          <div className="flex items-center justify-between gap-2 pb-3 border-b border-slate-100">
            <div>
              <h2 className="text-base font-bold text-slate-900 inline-flex items-center gap-2">
                <Timer className="w-4 h-4 text-blue-700" />
                Timer Hitung Mundur
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Untuk batas waktu kuis, ulangan, presentasi, atau diskusi kelompok.
              </p>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => timers.setCountdownMuted(!timers.countdownMuted)}
                aria-label={timers.countdownMuted ? 'Aktifkan suara alarm' : 'Bisukan suara alarm'}
                className="p-2 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50"
                title={timers.countdownMuted ? 'Alarm dibisukan' : 'Alarm suara aktif'}
              >
                {timers.countdownMuted ? (
                  <VolumeX className="w-4 h-4 text-slate-400" />
                ) : (
                  <Volume2 className="w-4 h-4 text-blue-700" />
                )}
              </button>
              <button
                type="button"
                onClick={() => setFocusMode(true)}
                aria-label="Mode layar penuh timer"
                className="inline-flex items-center gap-1 px-2.5 py-2 rounded-lg border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50 whitespace-nowrap"
              >
                <Maximize2 className="w-3.5 h-3.5" />
                Fokus
              </button>
            </div>
          </div>

          <div>
            <label
              htmlFor="countdown-activity-label"
              className="block text-xs font-semibold text-slate-600 mb-1"
            >
              Nama Kegiatan
            </label>
            <input
              id="countdown-activity-label"
              type="text"
              value={timers.countdownLabel}
              onChange={(e) => timers.setCountdownLabel(e.target.value)}
              placeholder="Contoh: Ulangan Harian Matematika"
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900"
            />
          </div>

          {/* Digital Display */}
          <div
            className={`rounded-xl p-6 text-center space-y-3 transition-colors ${
              isFinished
                ? 'bg-red-950 text-white'
                : isLowTime
                ? 'bg-amber-950 text-white'
                : 'bg-[#0F172A] text-white'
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
              className="flex-1 inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-blue-700 text-white text-sm font-semibold hover:bg-blue-800 whitespace-nowrap"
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
              className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-lg border border-slate-300 bg-white text-sm font-semibold text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0"
            >
              <RotateCcw className="w-4 h-4" />
              Reset
            </button>
          </div>

          {/* Quick Presets */}
          <div className="space-y-2 pt-2 border-t border-slate-100">
            <div className="text-xs font-semibold text-slate-600">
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
                  className="px-3 py-1.5 rounded-lg border border-slate-200 bg-slate-50 text-xs font-semibold text-slate-700 hover:bg-blue-50 hover:border-blue-300 hover:text-blue-800 whitespace-nowrap"
                >
                  {mins} Menit
                </button>
              ))}
            </div>
          </div>

          {/* Custom Duration Input */}
          <div className="grid grid-cols-3 gap-2.5 items-end bg-slate-50 p-3.5 rounded-xl border border-slate-200">
            <div>
              <label
                htmlFor="timer-custom-min"
                className="block text-xs font-semibold text-slate-700 mb-1"
              >
                Menit
              </label>
              <input
                id="timer-custom-min"
                type="number"
                min={0}
                max={180}
                value={customMinutes}
                onChange={(e) =>
                  setCustomMinutes(Math.max(0, Math.min(180, parseInt(e.target.value || '0', 10))))
                }
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm font-mono tabular-nums"
              />
            </div>
            <div>
              <label
                htmlFor="timer-custom-sec"
                className="block text-xs font-semibold text-slate-700 mb-1"
              >
                Detik
              </label>
              <input
                id="timer-custom-sec"
                type="number"
                min={0}
                max={59}
                value={customSeconds}
                onChange={(e) =>
                  setCustomSeconds(Math.max(0, Math.min(59, parseInt(e.target.value || '0', 10))))
                }
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm font-mono tabular-nums"
              />
            </div>
            <button
              type="button"
              onClick={applyCustomDuration}
              className="px-3.5 py-2 rounded-lg bg-[#0F172A] text-white text-xs font-semibold hover:bg-slate-800 whitespace-nowrap"
            >
              Atur Durasi
            </button>
          </div>
        </section>

        {/* Panel 2: Stopwatch */}
        <section className="bg-white rounded-xl border border-slate-200 p-6 shadow-xs space-y-5 flex flex-col">
          <div className="pb-3 border-b border-slate-100">
            <h2 className="text-base font-bold text-slate-900 inline-flex items-center gap-2">
              <Watch className="w-4 h-4 text-blue-700" />
              Stopwatch &amp; Catatan Putaran
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Mengukur kecepatan membaca, praktik PJOK, atau durasi aktivitas siswa dengan pencatat putaran (lap).
            </p>
          </div>

          {/* Digital Stopwatch Display */}
          <div className="rounded-xl p-6 bg-slate-900 text-white text-center space-y-2">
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
              className="flex-1 inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-blue-700 text-white text-sm font-semibold hover:bg-blue-800 whitespace-nowrap"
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
              disabled={!timers.stopwatchRunning && timers.stopwatchElapsedMs === 0}
              className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-lg border border-blue-300 bg-blue-50 text-sm font-semibold text-blue-800 hover:bg-blue-100 disabled:opacity-50 whitespace-nowrap shrink-0"
            >
              <Flag className="w-4 h-4" />
              Catat Putaran
            </button>
            <button
              type="button"
              onClick={timers.resetStopwatch}
              className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-lg border border-slate-300 bg-white text-sm font-semibold text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0"
            >
              <RotateCcw className="w-4 h-4" />
              Reset
            </button>
          </div>

          {/* Lap Table */}
          <div className="flex-1 border border-slate-200 rounded-xl overflow-hidden flex flex-col">
            <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-700 flex items-center justify-between">
              <span>Riwayat Putaran (Lap)</span>
              <span className="tabular-nums text-slate-500">
                {timers.stopwatchLaps.length} data
              </span>
            </div>
            {timers.stopwatchLaps.length === 0 ? (
              <div className="p-8 text-center text-xs text-slate-500 flex-1 flex items-center justify-center">
                Tekan <strong className="mx-1">Mulai Stopwatch</strong> lalu{' '}
                <strong className="mx-1">Catat Putaran</strong> untuk mencatat selisih waktu.
              </div>
            ) : (
              <div className="max-h-64 overflow-y-auto">
                <table className="w-full text-xs text-left">
                  <thead className="bg-slate-50/70 border-b border-slate-100 text-slate-500">
                    <tr>
                      <th className="px-4 py-2">Putaran</th>
                      <th className="px-4 py-2 text-right">Selisih Putaran</th>
                      <th className="px-4 py-2 text-right">Total Waktu</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {timers.stopwatchLaps.map((lap) => (
                      <tr key={lap.lapNumber}>
                        <td className="px-4 py-2 font-semibold text-slate-800 tabular-nums">
                          Putaran {lap.lapNumber}
                        </td>
                        <td className="px-4 py-2 text-right font-mono text-blue-700 tabular-nums">
                          +{formatStopwatchMs(lap.splitMs).formatted}
                        </td>
                        <td className="px-4 py-2 text-right font-mono font-bold text-slate-900 tabular-nums">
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

      {/* Focus / Classroom Projector Overlay */}
      {focusMode && (
        <div
          className="fixed inset-0 z-50 bg-[#0F172A] text-white flex flex-col items-center justify-center p-6"
          role="dialog"
          aria-modal="true"
          aria-label="Mode fokus timer kelas"
        >
          <button
            type="button"
            onClick={() => setFocusMode(false)}
            className="absolute top-6 right-6 inline-flex items-center gap-1.5 px-4 py-2 rounded-lg border border-slate-700 bg-slate-900 text-xs font-semibold text-slate-200 hover:bg-slate-800"
          >
            <Minimize2 className="w-4 h-4" />
            Tutup Mode Fokus
          </button>

          <div className="text-center space-y-6 max-w-2xl w-full">
            <div className="text-lg sm:text-xl font-semibold text-blue-300">
              {timers.countdownLabel || 'Timer Kegiatan Kelas'}
            </div>
            <div className="font-mono text-7xl sm:text-9xl font-bold tracking-tight tabular-nums">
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
                className="inline-flex items-center gap-2 px-6 py-3 rounded-xl bg-blue-600 text-white text-base font-semibold hover:bg-blue-500"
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
                className="inline-flex items-center gap-2 px-5 py-3 rounded-xl border border-slate-700 bg-slate-900 text-base font-semibold text-slate-200 hover:bg-slate-800"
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
