import { InjectionToken } from '@angular/core';
import { EXPORT_SAMPLE_RATE } from '../piano/piano-synth';
import { encodeWav } from '../piano/piano.utils';

/**
 * Voice memo recorder. Interface so that the tests can replace the real
 * microphone (getUserMedia + MediaRecorder) with a fake one.
 */
export interface MicRecorder {
  /** Asks for the microphone, then starts recording. Rejects with a DOMException if refused. */
  start(): Promise<void>;
  /** Stops and returns the recording as a WAV file (mono, 22 050 Hz). */
  stop(): Promise<Blob>;
  /** Input level between 0 and 1, for the level meter. */
  level(): number;
  /** Stops everything and releases the microphone (leaving the page). */
  close(): void;
}

/** Is recording possible in this browser? (needs HTTPS or localhost) */
export function micSupported(): boolean {
  return typeof navigator !== 'undefined' && !!navigator.mediaDevices?.getUserMedia && typeof MediaRecorder !== 'undefined';
}

/** Message shown to the musician for each microphone error. */
export function micErrorMessage(error: unknown): string {
  const name = (error as { name?: string })?.name;
  if (name === 'NotAllowedError' || name === 'SecurityError') {
    return "Accès au micro refusé. Autorisez le micro dans les réglages du navigateur (icône à gauche de l'adresse), puis réessayez.";
  }
  if (name === 'NotFoundError' || name === 'OverconstrainedError') return 'Aucun micro détecté sur cet appareil.';
  if (name === 'NotReadableError') return 'Le micro est déjà utilisé par une autre application.';
  return "Impossible d'utiliser le micro dans ce navigateur.";
}

/**
 * Real recorder. The browser records in its own format (WebM/Opus in Chrome,
 * MP4 in Safari), which the server does not accept for all of them: the
 * recording is decoded and converted to WAV, like the piano.
 */
export class BrowserMicRecorder implements MicRecorder {
  private stream: MediaStream | null = null;
  private recorder: MediaRecorder | null = null;
  private chunks: Blob[] = [];
  private context: AudioContext | null = null;
  private analyser: AnalyserNode | null = null;
  private readonly data = new Uint8Array(256);

  async start(): Promise<void> {
    this.stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    this.chunks = [];
    this.recorder = new MediaRecorder(this.stream);
    this.recorder.ondataavailable = (e) => {
      if (e.data.size) this.chunks.push(e.data);
    };
    this.recorder.start();
    // Level meter: an AnalyserNode reads the microphone volume.
    this.context = new AudioContext();
    this.analyser = this.context.createAnalyser();
    this.analyser.fftSize = 256;
    this.context.createMediaStreamSource(this.stream).connect(this.analyser);
  }

  stop(): Promise<Blob> {
    const recorder = this.recorder;
    if (!recorder) return Promise.reject(new Error('Pas d’enregistrement en cours'));
    return new Promise<Blob>((resolve, reject) => {
      recorder.onstop = async () => {
        this.releaseMic();
        try {
          const recorded = new Blob(this.chunks, { type: recorder.mimeType });
          resolve(await toWav(recorded));
        } catch (error) {
          reject(error);
        }
      };
      recorder.stop();
    });
  }

  level(): number {
    if (!this.analyser) return 0;
    this.analyser.getByteTimeDomainData(this.data);
    let peak = 0;
    for (const v of this.data) peak = Math.max(peak, Math.abs(v - 128) / 128);
    return peak;
  }

  close(): void {
    if (this.recorder?.state === 'recording') {
      this.recorder.onstop = null;
      this.recorder.stop();
    }
    this.releaseMic();
  }

  private releaseMic(): void {
    this.stream?.getTracks().forEach((t) => t.stop());
    this.stream = null;
    void this.context?.close();
    this.context = null;
    this.analyser = null;
  }
}

/** Decodes any recorded audio and converts it to WAV (mono, 22 050 Hz) with an OfflineAudioContext. */
export async function toWav(recorded: Blob): Promise<Blob> {
  const decoder = new AudioContext();
  try {
    const decoded = await decoder.decodeAudioData(await recorded.arrayBuffer());
    const length = Math.max(1, Math.ceil(decoded.duration * EXPORT_SAMPLE_RATE));
    const offline = new OfflineAudioContext(1, length, EXPORT_SAMPLE_RATE);
    const source = offline.createBufferSource();
    source.buffer = decoded;
    source.connect(offline.destination); // stereo is mixed down to mono
    source.start();
    const rendered = await offline.startRendering();
    return encodeWav(rendered.getChannelData(0), EXPORT_SAMPLE_RATE);
  } finally {
    void decoder.close();
  }
}

export const MIC_RECORDER_FACTORY = new InjectionToken<() => MicRecorder>('MIC_RECORDER_FACTORY', {
  providedIn: 'root',
  factory: () => () => new BrowserMicRecorder(),
});
