import {
  Component,
  DestroyRef,
  ElementRef,
  computed,
  effect,
  inject,
  input,
  output,
  signal,
  viewChild,
} from '@angular/core';
import {
  Loop,
  RATE_MAX,
  RATE_MIN,
  RATE_PRESETS,
  RATE_STEP,
  clampRate,
  formatTime,
  isLoopReady,
  loopJumpTarget,
  percentOf,
  setLoopPoint,
} from '../../shared/practice/practice.utils';

/**
 * Mini-lecteur fixé en bas de l'écran (un seul <audio> par page, donc jamais
 * deux pistes en même temps) :
 * - lecture / pause, temps écoulé et durée, barre de progression déplaçable ;
 * - outils de pratique : vitesse de 50 % à 125 % sans changer la hauteur
 *   (preservesPitch) et boucle A-B pour répéter un passage.
 */
@Component({
  selector: 'app-practice-player',
  templateUrl: './practice-player.html',
  styleUrl: './practice-player.css',
})
export class PracticePlayerComponent {
  /** Blob URL and title of the track. */
  readonly src = input.required<string>();
  readonly title = input('');
  readonly ended = output<void>();
  readonly audioError = output<void>();
  /** true while the audio is playing: the page animates the indicator of the track. */
  readonly playingChange = output<boolean>();
  /** The « × » button: the page stops and hides the player. */
  readonly closed = output<void>();

  private readonly audioRef = viewChild<ElementRef<HTMLAudioElement>>('audio');

  readonly rate = signal(1);
  readonly loop = signal<Loop>({ a: null, b: null });
  readonly loopEnabled = signal(false);
  readonly currentTime = signal(0);
  readonly duration = signal(0);
  readonly playing = signal(false);

  readonly presets = RATE_PRESETS;
  readonly rateMin = RATE_MIN;
  readonly rateMax = RATE_MAX;
  readonly rateStep = RATE_STEP;
  readonly formatTime = formatTime;

  readonly loopReady = computed(() => isLoopReady(this.loop()));
  readonly progress = computed(() => percentOf(this.currentTime(), this.duration()));
  /** Positions (in %) of the A and B markers, each shown as soon as it is set. */
  readonly markerA = computed(() => (this.loop().a === null ? null : percentOf(this.loop().a!, this.duration())));
  readonly markerB = computed(() => (this.loop().b === null ? null : percentOf(this.loop().b!, this.duration())));
  readonly loopStyle = computed(() => {
    const { a, b } = this.loop();
    const d = this.duration();
    if (a === null || b === null || !d) return null;
    return { left: percentOf(a, d), width: percentOf(b, d) - percentOf(a, d) };
  });

  private frame: number | null = null;

  constructor() {
    // New track: reset the loop and the speed.
    effect(() => {
      this.src();
      this.loop.set({ a: null, b: null });
      this.loopEnabled.set(false);
      this.rate.set(1);
    });
    // The playback speed is applied to the <audio> element, keeping the pitch.
    effect(() => {
      const audio = this.audioRef()?.nativeElement;
      if (!audio) return;
      audio.preservesPitch = true;
      audio.playbackRate = this.rate();
    });
    inject(DestroyRef).onDestroy(() => this.stopFrame());
  }

  // ---------- Speed ----------

  setRate(rate: number): void {
    this.rate.set(clampRate(rate));
  }

  // ---------- A–B loop ----------

  markA(): void {
    this.loop.update((l) => setLoopPoint(l, 'a', this.time()));
  }

  markB(): void {
    this.loop.update((l) => setLoopPoint(l, 'b', this.time()));
    if (this.loopReady()) this.loopEnabled.set(true);
  }

  toggleLoop(): void {
    if (this.loopReady()) this.loopEnabled.update((v) => !v);
  }

  clearLoop(): void {
    this.loop.set({ a: null, b: null });
    this.loopEnabled.set(false);
  }

  /** Jumps back to A when needed; called on timeupdate and on each animation frame. */
  checkLoop(): void {
    const audio = this.audioRef()?.nativeElement;
    if (!audio) return;
    const target = loopJumpTarget(audio.currentTime, this.loop(), this.loopEnabled());
    if (target !== null) audio.currentTime = target;
    this.currentTime.set(audio.currentTime);
  }

  // ---------- <audio> events ----------

  onPlay(): void {
    this.playing.set(true);
    this.playingChange.emit(true);
    this.startFrame();
  }

  onPause(): void {
    this.playing.set(false);
    this.playingChange.emit(false);
    this.stopFrame();
  }

  /** Play / pause button. */
  toggle(): void {
    const audio = this.audioRef()?.nativeElement;
    if (!audio) return;
    if (audio.paused) void audio.play().catch(() => undefined);
    else audio.pause();
  }

  /** Progress slider (mouse, touch or arrow keys): jump to that second. */
  seekTo(seconds: number): void {
    const audio = this.audioRef()?.nativeElement;
    if (!audio || !this.duration()) return;
    audio.currentTime = Math.min(this.duration(), Math.max(0, seconds));
    this.currentTime.set(audio.currentTime);
  }

  close(): void {
    this.audioRef()?.nativeElement.pause();
    this.closed.emit();
  }

  onEnded(): void {
    this.onPause();
    this.ended.emit();
  }

  onLoaded(): void {
    const audio = this.audioRef()?.nativeElement;
    // Some streams have no known length (Infinity): the duration then stays hidden.
    if (audio) this.duration.set(Number.isFinite(audio.duration) ? audio.duration : 0);
  }

  /** Click on the progress bar: jump to that position. */
  seek(event: MouseEvent): void {
    const audio = this.audioRef()?.nativeElement;
    const bar = event.currentTarget as HTMLElement;
    if (!audio || !this.duration()) return;
    const rect = bar.getBoundingClientRect();
    const ratio = Math.min(1, Math.max(0, (event.clientX - rect.left) / rect.width));
    audio.currentTime = ratio * this.duration();
    this.currentTime.set(audio.currentTime);
  }

  private time(): number {
    return this.audioRef()?.nativeElement.currentTime ?? 0;
  }

  /** While playing, the loop is checked on each frame (more precise than timeupdate). */
  private startFrame(): void {
    if (typeof requestAnimationFrame === 'undefined' || this.frame !== null) return;
    const tick = () => {
      this.checkLoop();
      this.frame = requestAnimationFrame(tick);
    };
    this.frame = requestAnimationFrame(tick);
  }

  private stopFrame(): void {
    if (this.frame !== null) cancelAnimationFrame(this.frame);
    this.frame = null;
  }
}
