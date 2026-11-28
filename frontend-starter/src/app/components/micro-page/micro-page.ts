import { Component, DestroyRef, computed, inject, signal } from '@angular/core';
import { HttpErrorResponse, HttpEventType } from '@angular/common/http';
import { FormControl, ReactiveFormsModule, Validators } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { MIC_RECORDER_FACTORY, micErrorMessage } from '../../shared/micro/mic-recorder';
import { MAX_RECORDING_SECONDS } from '../../shared/piano/piano.utils';
import { ProjectSummary } from '../../shared/models/project.model';
import { TrackVisibility } from '../../shared/models/track.model';
import { ProjectService } from '../../shared/services/project.service';
import { TrackService } from '../../shared/services/track.service';

type MicState = 'idle' | 'asking' | 'recording' | 'converting' | 'ready';

/**
 * « Micro » page: record a voice memo (an idea hummed into the microphone),
 * listen to it, then save it as a version of a project (often its V1) or as a
 * simple file. The recording is converted to WAV in the browser, so the
 * existing upload routes are reused unchanged.
 */
@Component({
  selector: 'app-micro-page',
  imports: [ReactiveFormsModule, RouterLink],
  templateUrl: './micro-page.html',
  styleUrl: './micro-page.css',
})
export class MicroPageComponent {
  private readonly mic = inject(MIC_RECORDER_FACTORY)();
  private readonly projects = inject(ProjectService);
  private readonly tracks = inject(TrackService);

  /** Opened from a project (/micro?project=…): that project is chosen by default. */
  readonly fromProject = inject(ActivatedRoute).snapshot.queryParamMap.get('project');

  readonly state = signal<MicState>('idle');
  readonly elapsed = signal(0);
  /** Microphone level (0 to 1), shown as moving bars while recording. */
  readonly level = signal(0);
  readonly error = signal('');
  readonly previewUrl = signal('');
  readonly previewPlaying = signal(false);

  readonly myProjects = signal<ProjectSummary[]>([]);
  /** '' = « Mes fichiers » (simple file), otherwise a project id. */
  readonly destination = new FormControl(this.fromProject ?? '', { nonNullable: true });
  readonly title = new FormControl('Mémo vocal', { nonNullable: true, validators: [Validators.required, Validators.maxLength(100)] });
  readonly note = new FormControl('', { nonNullable: true, validators: [Validators.maxLength(280)] });
  readonly visibility = new FormControl<TrackVisibility>('private', { nonNullable: true });
  readonly saving = signal(false);
  readonly saveProgress = signal(0);
  readonly saveError = signal('');
  /** After saving: where to see the new version or file. */
  readonly saved = signal<{ title: string; projectId: string | null } | null>(null);

  readonly recording = computed(() => this.state() === 'recording');
  readonly elapsedLabel = computed(() => {
    const s = Math.floor(this.elapsed());
    return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
  });
  /** Ten bars of the level meter, lit according to the level. */
  readonly meter = computed(() => Array.from({ length: 10 }, (_, i) => this.level() * 10 > i));
  readonly maxMinutes = MAX_RECORDING_SECONDS / 60;

  /** Current time in seconds; replaced in the tests. */
  clock = () => performance.now() / 1000;

  private wav: Blob | null = null;
  private timer: ReturnType<typeof setInterval> | null = null;

  constructor() {
    this.projects.list().subscribe({
      next: (res) => this.myProjects.set(res.items),
      error: () => this.myProjects.set([]),
    });
    inject(DestroyRef).onDestroy(() => {
      this.stopTimer();
      this.mic.close();
      this.revokePreview();
    });
  }

  projectTitle(id: string): string {
    return this.myProjects().find((p) => p.id === id)?.title ?? 'votre projet';
  }

  /** Next version number of the chosen project (« V1 » for an empty project). */
  nextVersion(id: string): number {
    return (this.myProjects().find((p) => p.id === id)?.versionCount ?? 0) + 1;
  }

  async start(): Promise<void> {
    if (this.state() === 'asking' || this.recording()) return;
    this.discard();
    this.error.set('');
    this.state.set('asking');
    try {
      await this.mic.start();
    } catch (error) {
      console.warn('[micro] Micro indisponible', error);
      this.state.set('idle');
      this.error.set(micErrorMessage(error));
      return;
    }
    this.state.set('recording');
    this.elapsed.set(0);
    const startedAt = this.clock();
    this.timer = setInterval(() => {
      this.elapsed.set(this.clock() - startedAt);
      this.level.set(this.mic.level());
      if (this.elapsed() >= MAX_RECORDING_SECONDS) void this.stop();
    }, 100);
  }

  async stop(): Promise<void> {
    if (!this.recording()) return;
    this.stopTimer();
    this.level.set(0);
    this.state.set('converting');
    try {
      this.wav = await this.mic.stop();
      this.previewUrl.set(URL.createObjectURL(this.wav));
      this.state.set('ready');
    } catch (error) {
      console.error('[micro] Conversion impossible', error);
      this.state.set('idle');
      this.error.set("L'enregistrement n'a pas pu être converti. Réessayez.");
    }
  }

  togglePreview(audio: HTMLAudioElement): void {
    if (!audio.paused) {
      audio.pause();
      return;
    }
    if (audio.ended) audio.currentTime = 0;
    void audio.play().catch(() => this.previewPlaying.set(false));
  }

  /** Throws the memo away. */
  discard(): void {
    this.revokePreview();
    this.previewPlaying.set(false);
    this.wav = null;
    this.saveError.set('');
    this.saved.set(null);
    if (this.state() === 'ready') this.state.set('idle');
  }

  /** Uploads the WAV: next version of the chosen project, or a new file in « Mes fichiers ». */
  save(): void {
    if (!this.wav || this.saving()) return;
    if (this.title.invalid || this.note.invalid) {
      this.title.markAsTouched();
      return;
    }
    const projectId = this.destination.value || null;
    const title = this.title.value.trim();
    const file = new File([this.wav], `memo-${Date.now()}.wav`, { type: 'audio/wav' });
    this.saving.set(true);
    this.saveProgress.set(0);
    this.saveError.set('');
    const request = projectId
      ? this.projects.addVersion(projectId, file, { title, note: this.note.value.trim(), visibility: this.visibility.value })
      : this.tracks.upload(file, title, this.visibility.value);
    request.subscribe({
      next: (event) => {
        if (event.type === HttpEventType.UploadProgress && event.total) {
          this.saveProgress.set(Math.round((100 * event.loaded) / event.total));
        } else if (event.type === HttpEventType.Response) {
          this.saving.set(false);
          this.discard();
          this.note.reset();
          this.saved.set({ title: event.body?.title ?? title, projectId });
        }
      },
      error: (err: HttpErrorResponse) => {
        this.saving.set(false);
        this.saveError.set(err.error?.message ?? "Échec de l'enregistrement du mémo.");
      },
    });
  }

  private stopTimer(): void {
    if (this.timer !== null) clearInterval(this.timer);
    this.timer = null;
  }

  private revokePreview(): void {
    const url = this.previewUrl();
    if (url) URL.revokeObjectURL(url);
    this.previewUrl.set('');
  }
}
