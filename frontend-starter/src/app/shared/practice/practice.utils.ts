/*
 * Pure helpers of the practice player (no DOM): easy to test.
 */

export const RATE_MIN = 0.5;
export const RATE_MAX = 1.25;
export const RATE_STEP = 0.05;
export const RATE_PRESETS = [0.5, 0.75, 0.9, 1];

/** Keeps the playback rate between 50 % and 125 %, rounded to 5 %. */
export function clampRate(rate: number): number {
  if (!Number.isFinite(rate)) return 1;
  const rounded = Math.round(rate / RATE_STEP) * RATE_STEP;
  return Math.min(RATE_MAX, Math.max(RATE_MIN, Number(rounded.toFixed(2))));
}

/** A–B loop, in seconds. Either bound can be missing while the user sets it. */
export interface Loop {
  a: number | null;
  b: number | null;
}

/** True when both bounds are set and B is after A (at least 0.2 s). */
export function isLoopReady(loop: Loop): boolean {
  return loop.a !== null && loop.b !== null && loop.b - loop.a >= 0.2;
}

/** Sets A or B; if the user marks them in the wrong order, they are swapped. */
export function setLoopPoint(loop: Loop, point: 'a' | 'b', time: number): Loop {
  const next = { ...loop, [point]: Math.max(0, time) };
  if (next.a !== null && next.b !== null && next.a > next.b) return { a: next.b, b: next.a };
  return next;
}

/** Where playback must jump to, or null to keep playing. */
export function loopJumpTarget(time: number, loop: Loop, enabled: boolean): number | null {
  if (!enabled || !isLoopReady(loop)) return null;
  return time >= (loop.b as number) || time < (loop.a as number) - 0.5 ? (loop.a as number) : null;
}

/** "75 s" → "1:15". */
export function formatTime(seconds: number | null): string {
  if (seconds === null || !Number.isFinite(seconds) || seconds < 0) return '–:––';
  const total = Math.floor(seconds);
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`;
}

/** Position as a percentage of the duration, between 0 and 100. */
export function percentOf(time: number, duration: number): number {
  if (!duration || !Number.isFinite(duration)) return 0;
  return Math.min(100, Math.max(0, (time / duration) * 100));
}
