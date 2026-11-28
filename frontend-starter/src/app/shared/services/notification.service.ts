import { inject, Injectable, signal } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { tap } from 'rxjs';
import { NotificationList } from '../models/notification.model';

/**
 * Notifications: the number of unread ones (badge of the navigation) is kept
 * in a signal shared by the whole app; opening the Notifications page marks
 * them all as read.
 */
@Injectable({ providedIn: 'root' })
export class NotificationService {
  private readonly http = inject(HttpClient);

  /** Number shown on the badge. */
  readonly unread = signal(0);

  list() {
    return this.http.get<NotificationList>('/api/notifications').pipe(tap((res) => this.unread.set(res.unread)));
  }

  /** Updates the badge only (called after each navigation). */
  refresh(): void {
    this.list().subscribe({ error: () => undefined });
  }

  markRead() {
    return this.http.post<void>('/api/notifications/read', {}).pipe(tap(() => this.unread.set(0)));
  }
}
