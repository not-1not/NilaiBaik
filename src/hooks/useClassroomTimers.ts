import { useCallback, useEffect, useRef, useState } from 'react';
import {
  computeElapsedStopwatchMs,
  computeRemainingCountdownMs,
} from '../utils/timerUtils';

export interface StopwatchLap {
  lapNumber: number;
  splitMs: number;
  totalMs: number;
}

export interface ClassroomTimersController {
  countdownLabel: string;
  setCountdownLabel: (label: string) => void;
  countdownDurationMs: number;
  countdownRemainingMs: number;
  countdownRunning: boolean;
  countdownMuted: boolean;
  setCountdownMuted: (muted: boolean) => void;
  startCountdown: () => void;
  pauseCountdown: () => void;
  resetCountdown: () => void;
  setCountdownPresetMinutes: (minutes: number, seconds?: number) => void;

  stopwatchAccumulatedMs: number;
  stopwatchStartEpoch: number | null;
  stopwatchElapsedMs: number;
  stopwatchRunning: boolean;
  stopwatchLaps: StopwatchLap[];
  startStopwatch: () => void;
  pauseStopwatch: () => void;
  resetStopwatch: () => void;
  recordStopwatchLap: () => void;
}

function playCompletionBeep() {
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext })
        .webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const notes = [880, 1046.5, 1318.5];
    notes.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.value = freq;
      const start = ctx.currentTime + idx * 0.16;
      gain.gain.setValueAtTime(0.001, start);
      gain.gain.exponentialRampToValueAtTime(0.18, start + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, start + 0.28);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(start);
      osc.stop(start + 0.3);
    });
    window.setTimeout(() => {
      void ctx.close().catch(() => {});
    }, 1200);
  } catch {
    // Ignore if audio context is unavailable
  }
}

export function useClassroomTimers(
  onNotify?: (type: 'success' | 'error' | 'info', message: string) => void
): ClassroomTimersController {
  const [countdownLabel, setCountdownLabel] = useState('Waktu Kegiatan Kelas');
  const [countdownDurationMs, setCountdownDurationMs] = useState(5 * 60 * 1000);
  const [countdownAccumulatedMs, setCountdownAccumulatedMs] = useState(0);
  const [countdownStartEpoch, setCountdownStartEpoch] = useState<number | null>(null);
  const [countdownMuted, setCountdownMuted] = useState(false);

  const [stopwatchAccumulatedMs, setStopwatchAccumulatedMs] = useState(0);
  const [stopwatchStartEpoch, setStopwatchStartEpoch] = useState<number | null>(null);
  const [stopwatchLaps, setStopwatchLaps] = useState<StopwatchLap[]>([]);

  const [nowEpoch, setNowEpoch] = useState<number>(() => Date.now());
  const firedFinishRef = useRef(false);

  // Only tick App-level clock once per 500ms while countdown is active (zero 20Hz root re-renders!)
  useEffect(() => {
    if (countdownStartEpoch === null) return;
    const id = window.setInterval(() => {
      setNowEpoch(Date.now());
    }, 500);
    return () => window.clearInterval(id);
  }, [countdownStartEpoch]);

  const countdownRemainingMs = computeRemainingCountdownMs(
    countdownDurationMs,
    countdownAccumulatedMs,
    countdownStartEpoch,
    nowEpoch
  );

  useEffect(() => {
    if (countdownStartEpoch !== null && countdownRemainingMs <= 0 && !firedFinishRef.current) {
      firedFinishRef.current = true;
      setCountdownStartEpoch(null);
      setCountdownAccumulatedMs(countdownDurationMs);
      if (!countdownMuted) {
        playCompletionBeep();
      }
      onNotify?.('info', `Timer "${countdownLabel}" selesai!`);
    }
  }, [
    countdownStartEpoch,
    countdownRemainingMs,
    countdownDurationMs,
    countdownMuted,
    countdownLabel,
    onNotify,
  ]);

  const startCountdown = useCallback(() => {
    const now = Date.now();
    setNowEpoch(now);
    const rem = computeRemainingCountdownMs(
      countdownDurationMs,
      countdownAccumulatedMs,
      countdownStartEpoch,
      now
    );
    if (rem <= 0) {
      setCountdownAccumulatedMs(0);
    }
    firedFinishRef.current = false;
    setCountdownStartEpoch(now);
  }, [countdownDurationMs, countdownAccumulatedMs, countdownStartEpoch]);

  const pauseCountdown = useCallback(() => {
    if (countdownStartEpoch === null) return;
    const now = Date.now();
    setNowEpoch(now);
    const delta = Math.max(0, now - countdownStartEpoch);
    setCountdownAccumulatedMs((prev) => Math.min(countdownDurationMs, prev + delta));
    setCountdownStartEpoch(null);
  }, [countdownStartEpoch, countdownDurationMs]);

  const resetCountdown = useCallback(() => {
    firedFinishRef.current = false;
    setCountdownStartEpoch(null);
    setCountdownAccumulatedMs(0);
    setNowEpoch(Date.now());
  }, []);

  const setCountdownPresetMinutes = useCallback((minutes: number, seconds = 0) => {
    const ms = Math.max(1000, (Math.max(0, minutes) * 60 + Math.max(0, seconds)) * 1000);
    firedFinishRef.current = false;
    setCountdownStartEpoch(null);
    setCountdownAccumulatedMs(0);
    setCountdownDurationMs(ms);
    setNowEpoch(Date.now());
  }, []);

  const stopwatchElapsedMs = computeElapsedStopwatchMs(
    stopwatchAccumulatedMs,
    stopwatchStartEpoch,
    nowEpoch
  );

  const startStopwatch = useCallback(() => {
    const now = Date.now();
    setNowEpoch(now);
    setStopwatchStartEpoch(now);
  }, []);

  const pauseStopwatch = useCallback(() => {
    if (stopwatchStartEpoch === null) return;
    const now = Date.now();
    setNowEpoch(now);
    const delta = Math.max(0, now - stopwatchStartEpoch);
    setStopwatchAccumulatedMs((prev) => prev + delta);
    setStopwatchStartEpoch(null);
  }, [stopwatchStartEpoch]);

  const resetStopwatch = useCallback(() => {
    setStopwatchStartEpoch(null);
    setStopwatchAccumulatedMs(0);
    setStopwatchLaps([]);
    setNowEpoch(Date.now());
  }, []);

  const recordStopwatchLap = useCallback(() => {
    const now = Date.now();
    setNowEpoch(now);
    const totalMs = computeElapsedStopwatchMs(
      stopwatchAccumulatedMs,
      stopwatchStartEpoch,
      now
    );
    setStopwatchLaps((prev) => {
      const prevTotal = prev.length > 0 ? prev[0].totalMs : 0;
      const splitMs = Math.max(0, totalMs - prevTotal);
      return [
        {
          lapNumber: prev.length + 1,
          splitMs,
          totalMs,
        },
        ...prev,
      ];
    });
  }, [stopwatchAccumulatedMs, stopwatchStartEpoch]);

  return {
    countdownLabel,
    setCountdownLabel,
    countdownDurationMs,
    countdownRemainingMs,
    countdownRunning: countdownStartEpoch !== null,
    countdownMuted,
    setCountdownMuted,
    startCountdown,
    pauseCountdown,
    resetCountdown,
    setCountdownPresetMinutes,
    stopwatchAccumulatedMs,
    stopwatchStartEpoch,
    stopwatchElapsedMs,
    stopwatchRunning: stopwatchStartEpoch !== null,
    stopwatchLaps,
    startStopwatch,
    pauseStopwatch,
    resetStopwatch,
    recordStopwatchLap,
  };
}
