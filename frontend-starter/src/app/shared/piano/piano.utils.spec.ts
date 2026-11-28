import { describe, expect, it } from 'vitest';
import {
  PIANO_KEYS,
  PerformanceRecorder,
  encodeWav,
  keyForCode,
  mixLength,
  noteFrequency,
  recordingLength,
} from './piano.utils';

describe('piano.utils', () => {
  it('propose 17 touches de Do4 à Mi5, dont 7 noires', () => {
    expect(PIANO_KEYS).toHaveLength(17);
    expect(PIANO_KEYS[0]).toMatchObject({ midi: 60, name: 'Do', black: false, label: 'Q' });
    expect(PIANO_KEYS.at(-1)).toMatchObject({ midi: 76, name: 'Mi' });
    expect(PIANO_KEYS.filter((k) => k.black)).toHaveLength(7);
  });

  it('associe une touche physique du clavier à une note', () => {
    expect(keyForCode('KeyA')?.midi).toBe(60);
    expect(keyForCode('KeyW')).toMatchObject({ midi: 61, black: true });
    expect(keyForCode('KeyX')).toBeUndefined();
  });

  it('calcule la fréquence des notes (La4 = 440 Hz)', () => {
    expect(noteFrequency(69)).toBe(440);
    expect(noteFrequency(81)).toBe(880);
    expect(noteFrequency(60)).toBeCloseTo(261.63, 2);
  });

  it('enregistre le début et la durée de chaque note', () => {
    const recorder = new PerformanceRecorder();
    recorder.start(10);
    recorder.noteOn(60, 10.5);
    recorder.noteOn(60, 10.6); // auto-repeat ignored
    recorder.noteOn(64, 11);
    recorder.noteOff(60, 11.5);
    recorder.noteOff(67, 11.6); // never pressed
    const notes = recorder.stop(12);
    expect(notes).toEqual([
      { midi: 60, start: 0.5, duration: 1 },
      { midi: 64, start: 1, duration: 1 },
    ]);
    expect(recordingLength(notes)).toBe(2.5);
    expect(recordingLength([])).toBe(0);
  });

  it('le mélange dure autant que le plus long des deux (toute la V1 est gardée)', () => {
    expect(mixLength(4, 30)).toBe(30);
    expect(mixLength(12, 3)).toBe(12);
    expect(mixLength(5)).toBe(5);
  });

  it('écrit un fichier WAV valide (en-tête + échantillons 16 bits)', async () => {
    const blob = encodeWav(new Float32Array([0, 1, -1, 2]), 22050);
    expect(blob.type).toBe('audio/wav');
    expect(blob.size).toBe(44 + 4 * 2);
    const view = new DataView(await blob.arrayBuffer());
    const text = (o: number) => String.fromCharCode(...[0, 1, 2, 3].map((i) => view.getUint8(o + i)));
    expect(text(0)).toBe('RIFF');
    expect(text(8)).toBe('WAVE');
    expect(view.getUint32(24, true)).toBe(22050);
    expect(view.getInt16(44 + 2, true)).toBe(32767);
    expect(view.getInt16(44 + 4, true)).toBe(-32767);
    expect(view.getInt16(44 + 6, true)).toBe(32767); // clamped
  });
});
