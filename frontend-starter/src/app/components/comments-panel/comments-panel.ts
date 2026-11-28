import { Component, effect, inject, input, output, signal, untracked } from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { FormControl, ReactiveFormsModule, Validators } from '@angular/forms';
import { MAX_COMMENT_LENGTH, TrackComment } from '../../shared/models/comment.model';
import { CommentService } from '../../shared/services/comment.service';

/**
 * Comments of one track: the list, a form to add one, and « Supprimer »
 * on the comments the server allows (canDelete). Used on the project page
 * (the owner reads what friends think) and in Découvrir (a friend comments
 * a track shared with them).
 */
@Component({
  selector: 'app-comments-panel',
  imports: [ReactiveFormsModule],
  templateUrl: './comments-panel.html',
  styleUrl: './comments-panel.css',
})
export class CommentsPanelComponent {
  private readonly service = inject(CommentService);

  readonly trackId = input.required<string>();
  /** Placeholder of the text field, e.g. « Votre avis sur cette version… ». */
  readonly placeholder = input('Votre avis sur ce morceau…');
  /** Emits the number of comments after each load, add or delete. */
  readonly countChange = output<number>();

  readonly max = MAX_COMMENT_LENGTH;
  readonly comments = signal<TrackComment[] | null>(null);
  readonly error = signal('');
  readonly sending = signal(false);
  readonly busyId = signal<string | null>(null);
  readonly text = new FormControl('', {
    nonNullable: true,
    validators: [Validators.required, Validators.maxLength(MAX_COMMENT_LENGTH)],
  });

  constructor() {
    // Reload when the panel is pointed at another track (e.g. another version is selected).
    effect(() => {
      const id = this.trackId();
      untracked(() => this.load(id));
    });
  }

  load(id = this.trackId()): void {
    this.comments.set(null);
    this.error.set('');
    this.service.list(id).subscribe({
      next: (items) => this.setComments(items),
      error: (err: HttpErrorResponse) => {
        this.comments.set([]);
        if (err.status === 401) return;
        this.error.set(
          err.status === 404
            ? "Vous n'avez plus accès à ce morceau : il n'est plus partagé avec vous."
            : 'Impossible de charger les commentaires.',
        );
      },
    });
  }

  send(): void {
    const value = this.text.value.trim();
    if (!value || this.text.invalid || this.sending()) {
      this.text.markAsTouched();
      return;
    }
    this.sending.set(true);
    this.error.set('');
    this.service.add(this.trackId(), value).subscribe({
      next: (comment) => {
        this.sending.set(false);
        this.text.reset();
        this.setComments([...(this.comments() ?? []), comment]);
      },
      error: (err: HttpErrorResponse) => {
        this.sending.set(false);
        if (err.status === 401) return;
        this.error.set(
          err.status === 404
            ? "Vous n'avez plus accès à ce morceau : il n'est plus partagé avec vous."
            : (err.error?.message ?? "Le commentaire n'a pas pu être envoyé."),
        );
      },
    });
  }

  remove(comment: TrackComment): void {
    if (this.busyId()) return;
    this.busyId.set(comment.id);
    this.service.remove(this.trackId(), comment.id).subscribe({
      next: () => {
        this.busyId.set(null);
        this.setComments((this.comments() ?? []).filter((c) => c.id !== comment.id));
      },
      error: (err: HttpErrorResponse) => {
        this.busyId.set(null);
        if (err.status === 401) return;
        this.error.set(err.error?.message ?? 'Suppression impossible.');
      },
    });
  }

  initials(name: string): string {
    return name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]!.toUpperCase()).join('') || '?';
  }

  formatDate(iso: string): string {
    return new Date(iso).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
  }

  private setComments(items: TrackComment[]): void {
    this.comments.set(items);
    this.countChange.emit(items.length);
  }
}
