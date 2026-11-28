import { Component, DestroyRef, HostListener, computed, inject, signal } from '@angular/core';
import { HttpErrorResponse, HttpEventType } from '@angular/common/http';
import { FormControl, ReactiveFormsModule, Validators } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { EXPORT_SAMPLE_RATE, PIANO_SOUND_FACTORY } from '../../shared/piano/piano-synth';
import {
  MAX_RECORDING_SECONDS,
  PIANO_KEYS,
  PerformanceRecorder,
  RecordedNote,
  encodeWav,
  keyForCode,
} from '../../shared/piano/piano.utils';
import { TrackVisibility } from '../../shared/models/track.model';
import { Version } from '../../shared/models/project.model';
import { TrackService } from '../../shared/services/track.service';
import { ProjectService } from '../../shared/services/project.service';

type RecordState = 'idle' | 'recording' | 'rendering' | 'ready';

/**
 * Piano page: play with the mouse or the computer keyboard, record,
 * listen again, then save the recording as a new track (WAV file).
 */
@Component({
  selector: 'app-piano-page',
  imports: [ReactiveFormsModule, RouterLink],
  templateUrl: './piano-page.html',
  styleUrl: './piano-page.css',
})
export class PianoPageComponent {
  private readonly sound = inject(PIANO_SOUND_FACTORY)();
  private readonly service = inject(TrackService);
  private readonly projects = inject(ProjectService);
  private readonly recorder = new PerformanceRecorder();

  /** Music Diary: when opened from a project (/piano?project=…), the recording becomes its next version. */
  readonly projectId = inject(ActivatedRoute).snapshot.queryParamMap.get('project');
  readonly projectTitle = signal('');

  /**
   * Mix: versions of the project, and the one played in the background while recording
   * ('' = piano seul). The final file adds this version and the piano together.
   */
  readonly versions = signal<Version[]>([]);
  readonly baseId = signal('');
  readonly backingState = signal<'none' | 'loading' | 'ready' | 'error'>('none');
  readonly backingDuration = signal(0);
  readonly baseVersion = computed(() => this.versions().find((v) => v.id === this.baseId()) ?? null);

  /** White keys, each with the black key just after it (if any), to draw the keyboard. */
  readonly whiteKeys = PIANO_KEYS.filter((k) => !k.black).map((white) => ({
    white,
    black: PIANO_KEYS.find((k) => k.black && k.midi === white.midi + 1),
  }));

  readonly pressed = signal<ReadonlySet<number>>(new Set());
  readonly state = signal<RecordState>('idle');
  readonly elapsed = signal(0);
  readonly noteCount = signal(0);
  readonly notes = signal<RecordedNote[]>([]);
  readonly previewUrl = signal('');
  readonly message = signal('');

  readonly title = new FormControl('Mon morceau au piano', {
    nonNullable: true,
    validators: [Validators.required, Validators.maxLength(100)],
  });
  readonly visibility = new FormControl<TrackVisibility>('private', { nonNullable: true });
  readonly saving = signal(false);
  readonly saveProgress = signal(0);
  readonly saveError = signal('');
  readonly savedTitle = signal('');
  /** True while the take is being listened to (the « Réécouter » button). */
  readonly previewPlaying = signal(false);

  readonly recording = computed(() => this.state() === 'recording');
  readonly elapsedLabel = computed(() => {
    const s = Math.floor(this.elapsed());
    return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
  });

  /** Current time in seconds; replaced in the tests. */
  clock = () => performance.now() / 1000;

  private wav: Blob | null = null;
  private timer: ReturnType<typeof setInterval> | null = null;

  constructor() {
    if (this.projectId) {
      this.title.setValue('Maquette au piano');
      this.projects.get(this.projectId).subscribe({
        next: (project) => {
          this.projectTitle.set(project.title);
          this.versions.set(project.versions ?? []);
          // By default the new take is recorded over the latest version.
          const latest = this.versions().at(-1);
          if (latest) this.chooseBase(latest.id);
        },
        error: () => this.projectTitle.set(''),
      });
    }
    inject(DestroyRef).onDestroy(() => {
      this.stopTimer();
      this.sound.close();
      this.revokePreview();
    });
  }

  // ---------- Playing ----------

  press(midi: number): void {
    if (this.pressed().has(midi)) return;
    this.pressed.update((set) => new Set(set).add(midi));
    this.sound.press(midi);
    if (this.recording()) {
      this.recorder.noteOn(midi, this.clock());
      this.noteCount.update((n) => n + 1);
    }
  }

  release(midi: number): void {
    if (!this.pressed().has(midi)) return;
    this.pressed.update((set) => {
      const next = new Set(set);
      next.delete(midi);
      return next;
    });
    this.sound.release(midi);
    if (this.recording()) this.recorder.noteOff(midi, this.clock());
  }

  /** Computer keyboard: the AZERTY row Q S D F G H J K L M plays the white keys, Z E T Y U O P the black ones. */
  @HostListener('window:keydown', ['$event'])
  onKeyDown(event: KeyboardEvent): void {
    const key = this.playableKey(event);
    if (!key) return;
    event.preventDefault();
    if (!event.repeat) this.press(key.midi);
  }

  @HostListener('window:keyup', ['$event'])
  onKeyUp(event: KeyboardEvent): void {
    const key = keyForCode(event.code);
    if (key) this.release(key.midi);
  }

  /** The window lost focus: release every key so that no note keeps sounding. */
  @HostListener('window:blur')
  releaseAll(): void {
    this.pressed().forEach((midi) => this.release(midi));
  }

  // ---------- Mix: background version ----------

  /** Chooses the version to play under the piano ('' = piano seul) and loads its audio. */
  chooseBase(id: string): void {
    this.baseId.set(id);
    this.discard();
    this.sound.clearBacking();
    this.backingDuration.set(0);
    const base = this.baseVersion();
    if (!base) {
      this.backingState.set('none');
      this.title.setValue('Maquette au piano');
      return;
    }
    this.title.setValue(`${base.title} + piano`);
    this.backingState.set('loading');
    // Same protected route as « Écouter » : the server checks that I may read this version.
    this.service.audio(base.id).subscribe({
      next: async (blob) => {
        try {
          const duration = await this.sound.loadBacking(await blob.arrayBuffer());
          if (this.baseId() !== base.id) return; // another version was chosen meanwhile
          this.backingDuration.set(duration);
          this.backingState.set('ready');
        } catch (error) {
          console.error('[piano] Version de fond illisible', error);
          this.backingState.set('error');
        }
      },
      error: () => this.backingState.set('error'),
    });
  }

  formatSeconds(seconds: number): string {
    const s = Math.round(seconds);
    return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
  }

  // ---------- Recording ----------

  startRecording(): void {
    if (this.backingState() === 'loading') return;
    this.releaseAll();
    this.discard();
    this.recorder.start(this.clock());
    this.noteCount.set(0);
    this.elapsed.set(0);
    this.state.set('recording');
    // The background version starts at the same time as the recording, so the notes line up with it.
    if (this.backingState() === 'ready') this.sound.startBacking();
    const startedAt = this.clock();
    this.timer = setInterval(() => {
      this.elapsed.set(this.clock() - startedAt);
      if (this.elapsed() >= MAX_RECORDING_SECONDS) void this.stopRecording();
    }, 250);
  }

  /** Stops, then turns the notes into a WAV file to listen to and save. */
  async stopRecording(): Promise<void> {
    if (!this.recording()) return;
    this.stopTimer();
    this.sound.stopBacking();
    const notes = this.recorder.stop(this.clock());
    this.releaseAll();
    if (!notes.length) {
      this.state.set('idle');
      this.message.set("Aucune note jouée : rien n'a été enregistré.");
      return;
    }
    this.notes.set(notes);
    this.state.set('rendering');
    try {
      const samples = await this.sound.render(notes);
      this.wav = encodeWav(samples, EXPORT_SAMPLE_RATE);
      this.previewUrl.set(URL.createObjectURL(this.wav));
      this.state.set('ready');
    } catch (error) {
      console.error('[piano] Rendu impossible', error);
      this.state.set('idle');
      this.message.set("Impossible de créer le fichier audio dans ce navigateur.");
    }
  }

  /** « Réécouter » / « Pause »: plays the rendered take from the start, or pauses it. */
  togglePreview(audio: HTMLAudioElement): void {
    if (!audio.paused) {
      audio.pause();
      return;
    }
    if (audio.ended) audio.currentTime = 0;
    void audio.play().catch(() => this.previewPlaying.set(false));
  }

  /** Throws the recording away. */
  discard(): void {
    this.revokePreview();
    this.previewPlaying.set(false);
    this.wav = null;
    this.notes.set([]);
    this.message.set('');
    this.saveError.set('');
    this.savedTitle.set('');
    if (this.state() !== 'recording') this.state.set('idle');
  }

  // ---------- Saving ----------

  /**
   * Uploads the WAV file: as the next version of the project when the page was
   * opened from a project, otherwise as a new track (existing POST /api/tracks).
   */
  save(): void {
    if (!this.wav || this.saving()) return;
    if (this.title.invalid) {
      this.title.markAsTouched();
      return;
    }
    const title = this.title.value.trim();
    const file = new File([this.wav], `piano-${Date.now()}.wav`, { type: 'audio/wav' });
    this.saving.set(true);
    this.saveProgress.set(0);
    this.saveError.set('');
    const request = this.projectId
      ? this.projects.addVersion(this.projectId, file, {
          title,
          visibility: this.visibility.value,
          baseVersionId: this.backingState() === 'ready' ? this.baseId() : undefined,
        })
      : this.service.upload(file, title, this.visibility.value);
    request.subscribe({
      next: (event) => {
        if (event.type === HttpEventType.UploadProgress && event.total) {
          this.saveProgress.set(Math.round((100 * event.loaded) / event.total));
        } else if (event.type === HttpEventType.Response) {
          this.saving.set(false);
          this.discard();
          this.savedTitle.set(event.body?.title ?? title);
        }
      },
      error: (err: HttpErrorResponse) => {
        this.saving.set(false);
        this.saveError.set(err.error?.message ?? "Échec de l'enregistrement du morceau.");
      },
    });
  }

  // ---------- Helpers ----------

  private playableKey(event: KeyboardEvent) {
    if (event.ctrlKey || event.metaKey || event.altKey) return undefined;
    const target = event.target as HTMLElement | null;
    if (target?.closest?.('input, textarea, select')) return undefined;
    return keyForCode(event.code);
  }

  private stopTimer(): void {
    if (this.timer !== null) clearInterval(this.timer);
    this.timer = null;
  }

  private revokePreview(): void {
    if (this.previewUrl()) URL.revokeObjectURL(this.previewUrl());
    this.previewUrl.set('');
  }
}
