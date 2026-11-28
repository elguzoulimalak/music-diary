/*
 * Pure helpers of the piano (no DOM, no Web Audio): keys, recording and WAV export.
 */

/** One key of the on-screen piano. */
export interface PianoKey {
  /** MIDI number: 60 is the middle C (C4). */
  midi: number;
  /** Name shown on white keys, e.g. "Do". */
  name: string;
  black: boolean;
  /** Physical key of the computer keyboard (KeyboardEvent.code). */
  code: string;
  /** Letter printed on that key on a French AZERTY keyboard. */
  label: string;
}

const NAMES = ['Do', 'Do#', 'Ré', 'Ré#', 'Mi', 'Fa', 'Fa#', 'Sol', 'Sol#', 'La', 'La#', 'Si'];
// Two rows of the keyboard, like a piano: the lower row plays the white keys, the upper one the black keys.
const CODES = ['KeyA', 'KeyW', 'KeyS', 'KeyE', 'KeyD', 'KeyF', 'KeyT', 'KeyG', 'KeyY', 'KeyH', 'KeyU', 'KeyJ', 'KeyK', 'KeyO', 'KeyL', 'KeyP', 'Semicolon'];
const AZERTY = ['Q', 'Z', 'S', 'E', 'D', 'F', 'T', 'G', 'Y', 'H', 'U', 'J', 'K', 'O', 'L', 'P', 'M'];

/** 17 keys, from C4 (Do) to E5 (Mi). */
export const PIANO_KEYS: PianoKey[] = CODES.map((code, i) => {
  const midi = 60 + i;
  const name = NAMES[midi % 12];
  return { midi, name, black: name.endsWith('#'), code, label: AZERTY[i] };
});

/** Key played by a keyboard event, or undefined. */
export function keyForCode(code: string): PianoKey | undefined {
  return PIANO_KEYS.find((k) => k.code === code);
}

/** Frequency of a MIDI note: A4 (69) = 440 Hz, and each semitone multiplies by 2^(1/12). */
export function noteFrequency(midi: number): number {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

/** A note of the recording, in seconds from the start. */
export interface RecordedNote {
  midi: number;
  start: number;
  duration: number;
}

/** Longest recording: 5 minutes (a WAV of about 13 MB, under the 25 MB upload limit). */
export const MAX_RECORDING_SECONDS = 300;

/**
 * Records a performance: the time of each key press and release.
 * Times are given by the caller (in seconds), which makes it easy to test.
 */
export class PerformanceRecorder {
  private startedAt = 0;
  private readonly held = new Map<number, number>();
  private notes: RecordedNote[] = [];

  start(now: number): void {
    this.startedAt = now;
    this.held.clear();
    this.notes = [];
  }

  noteOn(midi: number, now: number): void {
    if (!this.held.has(midi)) this.held.set(midi, now - this.startedAt);
  }

  noteOff(midi: number, now: number): void {
    const start = this.held.get(midi);
    if (start === undefined) return;
    this.held.delete(midi);
    this.notes.push({ midi, start, duration: Math.max(0.05, now - this.startedAt - start) });
  }

  /** Ends the recording; notes still held are closed at that time. */
  stop(now: number): RecordedNote[] {
    for (const midi of [...this.held.keys()]) this.noteOff(midi, now);
    return [...this.notes].sort((a, b) => a.start - b.start);
  }
}

/** Length of a recording: end of its last note, plus the sound's release. */
export function recordingLength(notes: RecordedNote[], release = 0.5): number {
  if (!notes.length) return 0;
  return Math.max(...notes.map((n) => n.start + n.duration)) + release;
}

/**
 * Length of the final mix: the piano and the background version are added up,
 * so the file lasts as long as the longer of the two (the whole V1 is kept).
 */
export function mixLength(pianoSeconds: number, backingSeconds = 0): number {
  return Math.max(pianoSeconds, backingSeconds);
}

/**
 * Builds a WAV file (16-bit PCM, mono) from audio samples between -1 and 1.
 * Format: a 44-byte header ("RIFF", "WAVE", "fmt ", "data") followed by the samples.
 */
export function encodeWav(samples: Float32Array, sampleRate: number): Blob {
  const buffer = new ArrayBuffer(44 + samples.length * 2);
  const view = new DataView(buffer);
  const text = (offset: number, value: string) => {
    for (let i = 0; i < value.length; i++) view.setUint8(offset + i, value.charCodeAt(i));
  };
  text(0, 'RIFF');
  view.setUint32(4, 36 + samples.length * 2, true);
  text(8, 'WAVE');
  text(12, 'fmt ');
  view.setUint32(16, 16, true); // size of the "fmt " block
  view.setUint16(20, 1, true); // PCM
  view.setUint16(22, 1, true); // mono
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true); // bytes per second
  view.setUint16(32, 2, true); // bytes per sample
  view.setUint16(34, 16, true); // bits per sample
  text(36, 'data');
  view.setUint32(40, samples.length * 2, true);
  samples.forEach((s, i) => {
    const clamped = Math.max(-1, Math.min(1, s));
    view.setInt16(44 + i * 2, Math.round(clamped * 0x7fff), true);
  });
  return new Blob([buffer], { type: 'audio/wav' });
}
