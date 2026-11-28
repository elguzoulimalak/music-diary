import { InjectionToken } from '@angular/core';
import { RecordedNote, mixLength, noteFrequency, recordingLength } from './piano.utils';

/** Sample rate of exported files: enough for a synthesized piano, and files stay small. */
export const EXPORT_SAMPLE_RATE = 22050;

/** Volume of the background version in the mix (the piano stays clearly audible on top). */
export const BACKING_GAIN = 0.8;

/** Sound of the piano, played live and rendered to a file. */
export interface PianoSound {
  press(midi: number): void;
  release(midi: number): void;
  /** Mix: decodes an audio file (a previous version) to play under the piano. Returns its duration in seconds. */
  loadBacking(data: ArrayBuffer): Promise<number>;
  /** Back to « piano seul ». */
  clearBacking(): void;
  /** Starts / stops the background version, at the same time as the recording. */
  startBacking(): void;
  stopBacking(): void;
  /** Renders the recording to audio samples (mono, EXPORT_SAMPLE_RATE), mixed with the background version if any. */
  render(notes: RecordedNote[]): Promise<Float32Array>;
  close(): void;
}

/**
 * One piano note: two oscillators (the note and a quieter octave above) through a
 * volume envelope: fast attack, slow decay like a struck string, short release.
 */
function startVoice(ctx: BaseAudioContext, midi: number, at: number) {
  const freq = noteFrequency(midi);
  const gain = ctx.createGain();
  gain.gain.setValueAtTime(0, at);
  gain.gain.linearRampToValueAtTime(0.3, at + 0.005);
  gain.gain.exponentialRampToValueAtTime(0.04, at + 1.8);
  gain.connect(ctx.destination);

  const oscillators = [
    { type: 'triangle' as OscillatorType, freq, level: 1 },
    { type: 'sine' as OscillatorType, freq: freq * 2, level: 0.25 },
  ].map(({ type, freq: f, level }) => {
    const osc = ctx.createOscillator();
    const mix = ctx.createGain();
    osc.type = type;
    osc.frequency.value = f;
    mix.gain.value = level;
    osc.connect(mix).connect(gain);
    osc.start(at);
    return osc;
  });

  return {
    stop(when: number) {
      gain.gain.cancelScheduledValues(when);
      gain.gain.setTargetAtTime(0, when, 0.08);
      oscillators.forEach((osc) => osc.stop(when + 0.5));
    },
  };
}

/** Plays an audio buffer (a previous version) at a lower volume, from `at`. */
function playBuffer(ctx: BaseAudioContext, buffer: AudioBuffer, at: number): AudioBufferSourceNode {
  const source = ctx.createBufferSource();
  const gain = ctx.createGain();
  source.buffer = buffer;
  gain.gain.value = BACKING_GAIN;
  source.connect(gain).connect(ctx.destination);
  source.start(at);
  return source;
}

/** Web Audio implementation of the piano sound. */
export class WebAudioPiano implements PianoSound {
  private ctx: AudioContext | null = null;
  private readonly voices = new Map<number, ReturnType<typeof startVoice>>();
  private backing: AudioBuffer | null = null;
  private backingSource: AudioBufferSourceNode | null = null;

  press(midi: number): void {
    const ctx = this.context();
    this.voices.get(midi)?.stop(ctx.currentTime);
    this.voices.set(midi, startVoice(ctx, midi, ctx.currentTime));
  }

  release(midi: number): void {
    const voice = this.voices.get(midi);
    if (!voice || !this.ctx) return;
    voice.stop(this.ctx.currentTime);
    this.voices.delete(midi);
  }

  async loadBacking(data: ArrayBuffer): Promise<number> {
    this.backing = await this.context().decodeAudioData(data);
    return this.backing.duration;
  }

  clearBacking(): void {
    this.stopBacking();
    this.backing = null;
  }

  startBacking(): void {
    if (!this.backing) return;
    this.stopBacking();
    this.backingSource = playBuffer(this.context(), this.backing, 0);
  }

  stopBacking(): void {
    this.backingSource?.stop();
    this.backingSource = null;
  }

  /**
   * Plays the same notes in an OfflineAudioContext, which computes the sound faster
   * than real time. The background version starts at 0, like during the recording:
   * the two are simply added up (that is what « mixer » means).
   */
  async render(notes: RecordedNote[]): Promise<Float32Array> {
    const seconds = mixLength(recordingLength(notes), this.backing?.duration ?? 0);
    const offline = new OfflineAudioContext(1, Math.max(1, Math.ceil(seconds * EXPORT_SAMPLE_RATE)), EXPORT_SAMPLE_RATE);
    if (this.backing) playBuffer(offline, this.backing, 0);
    for (const note of notes) startVoice(offline, note.midi, note.start).stop(note.start + note.duration);
    const buffer = await offline.startRendering();
    return buffer.getChannelData(0);
  }

  close(): void {
    this.stopBacking();
    this.backing = null;
    this.voices.clear();
    void this.ctx?.close();
    this.ctx = null;
  }

  private context(): AudioContext {
    this.ctx ??= new AudioContext();
    if (this.ctx.state === 'suspended') void this.ctx.resume();
    return this.ctx;
  }
}

/** Creates the piano sound; tests replace it with a fake (jsdom has no Web Audio). */
export const PIANO_SOUND_FACTORY = new InjectionToken<() => PianoSound>('PIANO_SOUND_FACTORY', {
  providedIn: 'root',
  factory: () => () => new WebAudioPiano(),
});
