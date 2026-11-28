import { describe, expect, it } from 'vitest';
import { coverFor, hashString, waveform } from './cover';

describe('coverFor', () => {
  it('donne toujours la même pochette pour le même projet', () => {
    expect(coverFor('p1')).toEqual(coverFor('p1'));
    expect(hashString('p1')).toBe(hashString('p1'));
  });

  it('varie les couleurs et reste dans des valeurs CSS valides', () => {
    const ids = ['64f1a2b3c4d5e6f708091a2b', '64f1a2b3c4d5e6f708091a2c', 'p2', 'p3'];
    const hues = new Set(ids.map((id) => coverFor(id).style['--h1']));
    expect(hues.size).toBeGreaterThan(1);
    for (const id of ids) {
      const { style, pattern } = coverFor(id);
      expect(Number(style['--h1'])).toBeGreaterThanOrEqual(0);
      expect(Number(style['--h1'])).toBeLessThan(360);
      expect(['rings', 'stripes', 'grid', 'waves']).toContain(pattern);
    }
  });
});

describe('waveform', () => {
  it('donne des barres stables entre 20 et 100 %', () => {
    const bars = waveform('v1', 28);
    expect(bars).toHaveLength(28);
    expect(waveform('v1', 28)).toEqual(bars);
    expect(Math.min(...bars)).toBeGreaterThanOrEqual(20);
    expect(Math.max(...bars)).toBeLessThanOrEqual(100);
    expect(waveform('v2', 28)).not.toEqual(bars);
  });
});
