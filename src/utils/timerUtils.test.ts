import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeElapsedStopwatchMs,
  computeRemainingCountdownMs,
  formatCountdownMs,
  formatStopwatchMs,
} from './timerUtils';

test('formatCountdownMs formats sub-hour and multi-hour durations cleanly', () => {
  assert.equal(formatCountdownMs(0).formatted, '00:00');
  assert.equal(formatCountdownMs(65_000).formatted, '01:05');
  assert.equal(formatCountdownMs(3_661_000).formatted, '01:01:01');
});

test('formatStopwatchMs formats centiseconds accurately', () => {
  assert.equal(formatStopwatchMs(0).formatted, '00:00.00');
  assert.equal(formatStopwatchMs(12_340).formatted, '00:12.34');
  assert.equal(formatStopwatchMs(125_990).formatted, '02:05.99');
});

test('drift-free countdown and stopwatch math computes exact elapsed time', () => {
  const remaining = computeRemainingCountdownMs(300_000, 50_000, 1_000_000, 1_010_000);
  assert.equal(remaining, 240_000);

  const clamped = computeRemainingCountdownMs(60_000, 55_000, 1_000_000, 1_020_000);
  assert.equal(clamped, 0);

  const stopwatchElapsed = computeElapsedStopwatchMs(12_000, 2_000_000, 2_005_500);
  assert.equal(stopwatchElapsed, 17_500);
});
