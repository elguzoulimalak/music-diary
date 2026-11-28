import { describe, expect, it } from 'vitest';
import {
  clampRate,
  formatTime,
  isLoopReady,
  loopJumpTarget,
  percentOf,
  setLoopPoint,
} from './practice.utils';

describe('practice.utils', () => {
  it('clampRate borne la vitesse entre 50 % et 125 % par pas de 5 %', () => {
    expect(clampRate(0.1)).toBe(0.5);
    expect(clampRate(2)).toBe(1.25);
    expect(clampRate(0.77)).toBe(0.75);
    expect(clampRate(Number.NaN)).toBe(1);
  });

  it('setLoopPoint remet A et B dans l’ordre', () => {
    let loop = setLoopPoint({ a: null, b: null }, 'a', 30);
    expect(isLoopReady(loop)).toBe(false);
    loop = setLoopPoint(loop, 'b', 10);
    expect(loop).toEqual({ a: 10, b: 30 });
    expect(isLoopReady(loop)).toBe(true);
    expect(isLoopReady({ a: 10, b: 10.1 })).toBe(false);
  });

  it('loopJumpTarget renvoie à A quand on atteint B ou qu’on sort avant A', () => {
    const loop = { a: 10, b: 20 };
    expect(loopJumpTarget(15, loop, true)).toBeNull();
    expect(loopJumpTarget(20, loop, true)).toBe(10);
    expect(loopJumpTarget(3, loop, true)).toBe(10);
    expect(loopJumpTarget(25, loop, false)).toBeNull();
    expect(loopJumpTarget(25, { a: 10, b: null }, true)).toBeNull();
  });

  it('formatTime et percentOf', () => {
    expect(formatTime(75)).toBe('1:15');
    expect(formatTime(null)).toBe('–:––');
    expect(percentOf(30, 120)).toBe(25);
    expect(percentOf(5, 0)).toBe(0);
  });
});
