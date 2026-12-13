export function formatCountdownMs(ms: number): {
  hours: string;
  minutes: string;
  seconds: string;
  formatted: string;
  totalSeconds: number;
} {
  const safeMs = Math.max(0, Math.ceil(ms / 1000) * 1000);
  const totalSeconds = Math.floor(safeMs / 1000);
  const h = Math.floor(totalSeconds / 3600);
  const m = Math.floor((totalSeconds % 3600) / 60);
  const s = totalSeconds % 60;

  const hours = String(h).padStart(2, '0');
  const minutes = String(m).padStart(2, '0');
  const seconds = String(s).padStart(2, '0');

  return {
    hours,
    minutes,
    seconds,
    formatted: h > 0 ? `${hours}:${minutes}:${seconds}` : `${minutes}:${seconds}`,
    totalSeconds,
  };
}

export function formatStopwatchMs(ms: number): {
  minutes: string;
  seconds: string;
  centiseconds: string;
  formatted: string;
} {
  const safeMs = Math.max(0, Math.floor(ms));
  const totalCentis = Math.floor(safeMs / 10);
  const centis = totalCentis % 100;
  const totalSeconds = Math.floor(totalCentis / 100);
  const secs = totalSeconds % 60;
  const mins = Math.floor(totalSeconds / 60);

  const minutes = String(mins).padStart(2, '0');
  const seconds = String(secs).padStart(2, '0');
  const centiseconds = String(centis).padStart(2, '0');

  return {
    minutes,
    seconds,
    centiseconds,
    formatted: `${minutes}:${seconds}.${centiseconds}`,
  };
}

export function computeRemainingCountdownMs(
  durationMs: number,
  accumulatedElapsedMs: number,
  runningSinceEpochMs: number | null,
  nowEpochMs: number
): number {
  const liveDelta =
    runningSinceEpochMs !== null ? Math.max(0, nowEpochMs - runningSinceEpochMs) : 0;
  return Math.max(0, durationMs - (accumulatedElapsedMs + liveDelta));
}

export function computeElapsedStopwatchMs(
  accumulatedMs: number,
  runningSinceEpochMs: number | null,
  nowEpochMs: number
): number {
  const liveDelta =
    runningSinceEpochMs !== null ? Math.max(0, nowEpochMs - runningSinceEpochMs) : 0;
  return accumulatedMs + liveDelta;
}
