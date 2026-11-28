import { Component, OnDestroy, computed, inject, signal } from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { FormControl, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import {
  PROJECT_STATUSES,
  ProjectStatus,
  ProjectSummary,
  Version,
  statusLabel,
} from '../../shared/models/project.model';
import { ProjectService } from '../../shared/services/project.service';
import { TrackService } from '../../shared/services/track.service';
import { PracticePlayerComponent } from '../practice-player/practice-player';
import { coverFor } from '../../shared/ui/cover';

/**
 * « Mon carnet » : mes projets musicaux, filtrables par statut, et mes
 * dernières maquettes (la dernière version de chaque projet).
 */
@Component({
  selector: 'app-notebook-page',
  imports: [ReactiveFormsModule, RouterLink, PracticePlayerComponent],
  templateUrl: './notebook-page.html',
  styleUrl: './notebook-page.css',
})
export class NotebookPageComponent implements OnDestroy {
  private readonly service = inject(ProjectService);
  private readonly tracks = inject(TrackService);
  private readonly router = inject(Router);

  readonly statuses = PROJECT_STATUSES;
  readonly statusLabel = statusLabel;
  /** Album cover generated from the project id. */
  readonly cover = coverFor;

  readonly projects = signal<ProjectSummary[]>([]);
  readonly filter = signal<ProjectStatus | ''>('');
  readonly loading = signal(false);
  readonly error = signal('');

  /** Latest version of each project, most recent first (5 at most). */
  readonly recentVersions = computed(() =>
    this.projects()
      .filter((p) => p.latestVersion)
      .map((p) => ({ project: p, version: p.latestVersion as Version }))
      .sort((a, b) => b.version.createdAt.localeCompare(a.version.createdAt))
      .slice(0, 5),
  );

  readonly title = new FormControl('', { nonNullable: true, validators: [Validators.required, Validators.maxLength(100)] });
  readonly status = new FormControl<ProjectStatus>('idea', { nonNullable: true });
  readonly genre = new FormControl('', { nonNullable: true, validators: [Validators.maxLength(40)] });
  readonly creating = signal(false);
  readonly createError = signal('');
  /** « Nouveau projet » panel, opened from the page header. */
  readonly formOpen = signal(false);

  readonly audioUrl = signal('');
  readonly playingTitle = signal('');
  readonly playingId = signal<string | null>(null);
  readonly playError = signal('');
  /** true while the mini-player is playing (animates the indicator). */
  readonly isPlaying = signal(false);

  constructor() {
    this.load();
  }

  load(): void {
    this.loading.set(true);
    this.error.set('');
    this.service.list(this.filter()).subscribe({
      next: (page) => {
        this.loading.set(false);
        this.projects.set(page.items);
      },
      error: (err: HttpErrorResponse) => {
        this.loading.set(false);
        this.error.set(err.error?.message ?? 'Impossible de charger votre carnet.');
      },
    });
  }

  setFilter(status: ProjectStatus | ''): void {
    this.filter.set(status);
    this.load();
  }

  /** Creates the project, then opens it to add its first version. */
  create(): void {
    if (this.title.invalid || this.genre.invalid) {
      this.title.markAsTouched();
      return;
    }
    this.creating.set(true);
    this.createError.set('');
    const genre = this.genre.value.trim();
    this.service
      .create({ title: this.title.value.trim(), status: this.status.value, ...(genre ? { genre } : {}) })
      .subscribe({
        next: (project) => {
          this.creating.set(false);
          void this.router.navigate(['/projects', project.id]);
        },
        error: (err: HttpErrorResponse) => {
          this.creating.set(false);
          this.createError.set(err.error?.message ?? 'Impossible de créer le projet.');
        },
      });
  }

  /** Opens or closes the « Nouveau projet » panel and puts the cursor in the title. */
  toggleForm(): void {
    this.formOpen.update((open) => !open);
    if (this.formOpen()) setTimeout(() => document.getElementById('new-project-title')?.focus());
  }

  play(project: ProjectSummary, version: Version): void {
    this.playError.set('');
    this.tracks.audio(version.id).subscribe({
      next: (blob) => {
        this.revoke();
        this.audioUrl.set(URL.createObjectURL(blob));
        this.playingId.set(version.id);
        this.playingTitle.set(`${project.title} · V${version.versionNumber}`);
      },
      error: () => this.playError.set(`Impossible de lire « ${project.title} · V${version.versionNumber} ».`),
    });
  }

  /** Closes the mini-player. */
  stop(): void {
    this.revoke();
    this.audioUrl.set('');
    this.playingId.set(null);
    this.isPlaying.set(false);
  }

  /** « Pop · 3 versions · modifié le 28 nov. 2026 ». */
  details(project: ProjectSummary): string {
    const parts = [`${project.versionCount} version${project.versionCount > 1 ? 's' : ''}`];
    if (project.genre) parts.unshift(project.genre);
    parts.push(`modifié le ${this.formatDate(project.updatedAt)}`);
    return parts.join(' · ');
  }

  formatDate(value: string): string {
    return new Date(value).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', year: 'numeric' });
  }

  ngOnDestroy(): void {
    this.revoke();
  }

  private revoke(): void {
    if (this.audioUrl()) URL.revokeObjectURL(this.audioUrl());
  }
}
