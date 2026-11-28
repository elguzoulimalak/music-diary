import { Component, inject, signal } from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { RouterLink } from '@angular/router';
import { AppNotification } from '../../shared/models/notification.model';
import { NotificationService } from '../../shared/services/notification.service';

/**
 * Notifications page: invitations received, tracks shared with me and
 * comments on my tracks. Opening it marks everything as read (the badge of
 * the navigation goes back to zero); the new ones stay highlighted on this visit.
 */
@Component({
  selector: 'app-notifications-page',
  imports: [RouterLink],
  templateUrl: './notifications-page.html',
  styleUrl: './notifications-page.css',
})
export class NotificationsPageComponent {
  private readonly service = inject(NotificationService);

  readonly items = signal<AppNotification[] | null>(null);
  readonly error = signal('');

  constructor() {
    this.load();
  }

  load(): void {
    this.items.set(null);
    this.error.set('');
    this.service.list().subscribe({
      next: (res) => {
        this.items.set(res.items);
        if (res.unread > 0) this.service.markRead().subscribe({ error: () => undefined });
      },
      error: (err: HttpErrorResponse) => {
        this.items.set([]);
        if (err.status === 401) return;
        this.error.set(err.error?.message ?? 'Impossible de charger vos notifications.');
      },
    });
  }

  icon(n: AppNotification): string {
    return n.type === 'friend_request' ? '👋' : n.type === 'track_shared' ? '🔗' : '💬';
  }

  text(n: AppNotification): string {
    if (n.type === 'friend_request') return 'vous invite à devenir son ami·e';
    if (n.type === 'track_shared') return `vous a partagé « ${n.track?.title} »`;
    return `a commenté « ${n.track?.title} »`;
  }

  /** Where the notification leads: the invitation, the shared track, or my version and its comments. */
  link(n: AppNotification): { path: string[]; label: string } {
    if (n.type === 'friend_request') return { path: ['/friends'], label: "Voir l'invitation" };
    if (n.type === 'track_shared') return { path: ['/discover'], label: 'Écouter dans Découvrir' };
    return n.track?.projectId
      ? { path: ['/projects', n.track.projectId], label: 'Lire le commentaire' }
      : { path: ['/tracks'], label: 'Voir dans Mes fichiers' };
  }

  formatDate(iso: string): string {
    return new Date(iso).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
  }
}
