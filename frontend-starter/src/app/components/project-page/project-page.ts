import { Component, OnDestroy, computed, inject, signal } from '@angular/core';
import { HttpErrorResponse, HttpEventType } from '@angular/common/http';
import { FormControl, ReactiveFormsModule, Validators } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { FriendUser } from '../../shared/models/friend.model';
import { PROJECT_STATUSES, ProjectDetail, ProjectStatus, Version, statusLabel } from '../../shared/models/project.model';
import { TrackVisibility } from '../../shared/models/track.model';
import { FriendService } from '../../shared/services/friend.service';
import { ProjectService } from '../../shared/services/project.service';
import { TrackService } from '../../shared/services/track.service';
import { coverFor, waveform } from '../../shared/ui/cover';
import { PracticePlayerComponent } from '../practice-player/practice-player';
import { CommentsPanelComponent } from '../comments-panel/comments-panel';

const ALLOWED_TYPES = ['audio/mpeg', 'audio/wav', 'audio/x-wav', 'audio/ogg', 'audio/mp4', 'audio/x-m4a'];
const MAX_SIZE = 25 * 1024 * 1024;

/**
 * « Mon projet » : l'historique daté des versions d'un morceau (V1, V2, V3…).
 * Chaque version s'écoute, se télécharge, porte une note, et peut être rendue
 * publique ou partagée avec un ami, indépendamment des autres.
 */
@Component({
  selector: 'app-project-page',
  imports: [ReactiveFormsModule, RouterLink, PracticePlayerComponent, CommentsPanelComponent],
  templateUrl: './project-page.html',
  styleUrl: './project-page.css',
})
export class ProjectPageComponent implements OnDestroy {
  private readonly service = inject(ProjectService);
  private readonly tracks = inject(TrackService);
  private readonly friendService = inject(FriendService);
  private readonly router = inject(Router);
  readonly id = inject(ActivatedRoute).snapshot.paramMap.get('id') ?? '';

  readonly statuses = PROJECT_STATUSES;
  readonly statusLabel = statusLabel;

  readonly project = signal<ProjectDetail | null>(null);
  readonly loading = signal(true);
  readonly error = signal('');
  readonly message = signal('');
  /** Id of the version being changed (visibility, note, deletion). */
  readonly busyId = signal<string | null>(null);

  readonly versions = computed(() => this.project()?.versions ?? []);
  readonly nextNumber = computed(() => Math.max(0, ...this.versions().map((v) => v.versionNumber)) + 1);

  // ---- New version ----
  readonly file = signal<File | null>(null);
  readonly fileError = signal('');
  readonly versionTitle = new FormControl('', { nonNullable: true, validators: [Validators.maxLength(100)] });
  readonly versionNote = new FormControl('', { nonNullable: true, validators: [Validators.maxLength(280)] });
  readonly versionVisibility = new FormControl<TrackVisibility>('private', { nonNullable: true });
  readonly uploading = signal(false);
  readonly uploadProgress = signal(0);
  readonly uploadError = signal('');
  /** « Ajouter une version » panel: closed by default, open while the project is empty. */
  private readonly addChoice = signal<boolean | null>(null);
  readonly addOpen = computed(() => this.addChoice() ?? this.versions().length === 0);

  // ---- Notes ----
  readonly editingNoteId = signal<string | null>(null);
  readonly noteDraft = new FormControl('', { nonNullable: true, validators: [Validators.maxLength(280)] });

  // ---- Listening ----
  readonly audioUrl = signal('');
  readonly playingId = signal<string | null>(null);
  readonly playingTitle = signal('');
  /** true while the mini-player is playing (animates the indicator on the clip). */
  readonly isPlaying = signal(false);

  // ---- Selected version (selecting is not playing) ----
  private readonly selectedChoice = signal<string | null>(null);
  /** The chosen version, or the latest one by default. */
  readonly selected = computed(
    () => this.versions().find((v) => v.id === this.selectedChoice()) ?? this.versions().at(-1) ?? null,
  );
  readonly cover = coverFor;
  readonly waveform = waveform;

  // ---- Sharing with friends ----
  readonly shareOpenId = signal<string | null>(null);
  readonly friends = signal<FriendUser[] | null>(null);
  readonly friendsError = signal('');

  constructor() {
    this.load();
  }

  load(): void {
    this.loading.set(true);
    this.service.get(this.id).subscribe({
      next: (project) => {
        this.loading.set(false);
        this.project.set(project);
      },
      error: (err: HttpErrorResponse) => {
        this.loading.set(false);
        this.error.set(err.status === 404 ? 'Ce projet n’existe pas ou ne vous appartient pas.' : 'Impossible de charger le projet.');
      },
    });
  }

  /** « V1 + piano » for a version recorded over another one, else ''. */
  mixLabel(version: Version): string {
    if (!version.baseVersionId) return '';
    const base = this.versions().find((v) => v.id === version.baseVersionId);
    return base ? `V${base.versionNumber} + piano` : 'version supprimée + piano';
  }

  label(version: Version): string {
    return `${this.project()?.title ?? ''} · V${version.versionNumber}`;
  }

  // ---------- Project ----------

  changeStatus(status: string): void {
    this.service.update(this.id, { status: status as ProjectStatus }).subscribe({
      next: (updated) => {
        this.project.update((p) => (p ? { ...p, status: updated.status } : p));
        this.message.set(`Statut : ${statusLabel(updated.status)}.`);
      },
      error: () => this.message.set('Le statut n’a pas pu être modifié.'),
    });
  }

  toggleAdd(): void {
    this.addChoice.set(!this.addOpen());
  }

  deleteProject(): void {
    const p = this.project();
    if (!p || !confirm(`Supprimer le projet « ${p.title} » ? Ses versions resteront dans « Mes fichiers ».`)) return;
    this.service.remove(this.id).subscribe({
      next: () => void this.router.navigate(['/notebook']),
      error: () => this.message.set('Le projet n’a pas pu être supprimé.'),
    });
  }

  // ---------- New version ----------

  onFile(event: Event): void {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0] ?? null;
    this.fileError.set('');
    if (file && !ALLOWED_TYPES.includes(file.type)) {
      this.fileError.set('Formats acceptés : MP3, WAV, OGG, M4A.');
      this.file.set(null);
      return;
    }
    if (file && file.size > MAX_SIZE) {
      this.fileError.set('Fichier trop volumineux (25 Mo maximum).');
      this.file.set(null);
      return;
    }
    this.file.set(file);
  }

  addVersion(form: HTMLFormElement): void {
    const file = this.file();
    if (!file) {
      this.fileError.set('Choisissez un fichier audio.');
      return;
    }
    if (this.versionTitle.invalid || this.versionNote.invalid || this.uploading()) return;
    this.uploading.set(true);
    this.uploadProgress.set(0);
    this.uploadError.set('');
    this.service
      .addVersion(this.id, file, {
        title: this.versionTitle.value.trim(),
        note: this.versionNote.value.trim(),
        visibility: this.versionVisibility.value,
      })
      .subscribe({
        next: (event) => {
          if (event.type === HttpEventType.UploadProgress && event.total) {
            this.uploadProgress.set(Math.round((100 * event.loaded) / event.total));
          } else if (event.type === HttpEventType.Response && event.body) {
            const version = event.body as Version;
            this.uploading.set(false);
            this.project.update((p) => (p ? { ...p, versions: [...p.versions, version] } : p));
            this.message.set(`V${version.versionNumber} ajoutée à l’historique.`);
            this.addChoice.set(false);
            this.selectedChoice.set(version.id);
            this.file.set(null);
            this.versionTitle.reset();
            this.versionNote.reset();
            this.versionVisibility.reset();
            form.reset();
          }
        },
        error: (err: HttpErrorResponse) => {
          this.uploading.set(false);
          this.uploadError.set(err.error?.message ?? "Échec de l'envoi de la version.");
        },
      });
  }

  // ---------- Versions ----------

  private replace(updated: Partial<Version> & { id: string }): void {
    this.project.update((p) =>
      p ? { ...p, versions: p.versions.map((v) => (v.id === updated.id ? { ...v, ...updated } : v)) } : p,
    );
  }

  toggleVisibility(version: Version): void {
    const visibility: TrackVisibility = version.visibility === 'public' ? 'private' : 'public';
    this.busyId.set(version.id);
    this.tracks.setVisibility(version.id, visibility).subscribe({
      next: () => {
        this.busyId.set(null);
        this.replace({ id: version.id, visibility });
        this.message.set(
          visibility === 'public'
            ? `${this.label(version)} est publiée : elle apparaît dans Découvrir.`
            : `${this.label(version)} est de nouveau privée.`,
        );
      },
      error: () => {
        this.busyId.set(null);
        this.message.set('La visibilité n’a pas pu être modifiée.');
      },
    });
  }

  editNote(version: Version): void {
    this.editingNoteId.set(version.id);
    this.noteDraft.setValue(version.note ?? '');
  }

  saveNote(version: Version): void {
    if (this.noteDraft.invalid) return;
    const note = this.noteDraft.value.trim();
    this.busyId.set(version.id);
    this.service.updateNote(version.id, note).subscribe({
      next: () => {
        this.busyId.set(null);
        this.editingNoteId.set(null);
        this.replace({ id: version.id, note });
      },
      error: (err: HttpErrorResponse) => {
        this.busyId.set(null);
        this.message.set(err.error?.message ?? 'La note n’a pas pu être enregistrée.');
      },
    });
  }

  deleteVersion(version: Version): void {
    if (!confirm(`Supprimer ${this.label(version)} ? Le fichier audio sera effacé.`)) return;
    this.busyId.set(version.id);
    this.tracks.delete(version.id).subscribe({
      next: () => {
        this.busyId.set(null);
        this.project.update((p) => (p ? { ...p, versions: p.versions.filter((v) => v.id !== version.id) } : p));
        if (this.playingId() === version.id) this.stop();
      },
      error: () => {
        this.busyId.set(null);
        this.message.set('La version n’a pas pu être supprimée.');
      },
    });
  }

  select(version: Version): void {
    this.selectedChoice.set(version.id);
    if (this.editingNoteId() !== version.id) this.editingNoteId.set(null);
  }

  play(version: Version): void {
    this.tracks.audio(version.id).subscribe({
      next: (blob) => {
        this.stop();
        this.audioUrl.set(URL.createObjectURL(blob));
        this.playingId.set(version.id);
        this.playingTitle.set(this.label(version));
      },
      error: () => this.message.set(`Impossible de lire ${this.label(version)}.`),
    });
  }

  /** Downloads the audio file, named « Nuit à Sophia - V2.wav ». */
  download(version: Version): void {
    this.tracks.audio(version.id).subscribe({
      next: (blob) => {
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.download = downloadName(this.project()?.title ?? 'morceau', version);
        link.click();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
      },
      error: () => this.message.set(`Impossible de télécharger ${this.label(version)}.`),
    });
  }

  // ---------- Sharing ----------

  toggleShare(version: Version): void {
    this.shareOpenId.set(this.shareOpenId() === version.id ? null : version.id);
    if (this.friends() === null) {
      this.friendService.overview().subscribe({
        next: (overview) => this.friends.set(overview.friends.map((f) => f.user)),
        error: () => this.friendsError.set('Impossible de charger vos amis.'),
      });
    }
  }

  isSharedWith(version: Version, friend: FriendUser): boolean {
    return (version.sharedWith ?? []).includes(friend.id);
  }

  shareWith(version: Version, friend: FriendUser): void {
    const shared = this.isSharedWith(version, friend);
    const request = shared ? this.tracks.unshare(version.id, friend.id) : this.tracks.share(version.id, friend.id);
    this.busyId.set(version.id);
    request.subscribe({
      next: (updated) => {
        this.busyId.set(null);
        this.replace({ id: version.id, sharedWith: updated.sharedWith ?? [] });
        this.message.set(
          shared
            ? `${this.label(version)} n'est plus partagée avec ${friend.name}.`
            : `${this.label(version)} est partagée avec ${friend.name}.`,
        );
      },
      error: () => {
        this.busyId.set(null);
        this.message.set('Le partage n’a pas pu être modifié.');
      },
    });
  }

  formatDate(value: string): string {
    return new Date(value).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' });
  }

  ngOnDestroy(): void {
    this.stop();
  }

  /** Stops and hides the mini-player. */
  stop(): void {
    if (this.audioUrl()) URL.revokeObjectURL(this.audioUrl());
    this.audioUrl.set('');
    this.playingId.set(null);
    this.isPlaying.set(false);
  }
}

/** « Nuit à Sophia - V2.wav » : project title, version number and the extension of the original file. */
export function downloadName(projectTitle: string, version: Pick<Version, 'versionNumber' | 'originalName'>): string {
  const ext = /\.[a-z0-9]{2,4}$/i.exec(version.originalName)?.[0] ?? '';
  const safe = projectTitle.replace(/[\\/:*?"<>|]/g, '').trim() || 'morceau';
  return `${safe} - V${version.versionNumber}${ext}`;
}
