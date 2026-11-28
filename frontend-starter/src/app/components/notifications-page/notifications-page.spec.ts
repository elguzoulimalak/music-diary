import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideRouter } from '@angular/router';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { AppNotification } from '../../shared/models/notification.model';
import { NotificationService } from '../../shared/services/notification.service';
import { NotificationsPageComponent } from './notifications-page';

const items: AppNotification[] = [
  { id: 'fr:1', type: 'friend_request', at: '2026-11-28T12:00:00Z', unread: true, user: { id: 'u3', name: 'Bob' }, track: null },
  { id: 'ac:1', type: 'track_shared', at: '2026-11-28T11:00:00Z', unread: true, user: { id: 'u2', name: 'Alice' }, track: { id: 't1', title: 'Refrain guitare', projectId: null } },
  { id: 'ac:2', type: 'track_commented', at: '2026-11-27T10:00:00Z', unread: false, user: { id: 'u2', name: 'Alice' }, track: { id: 'v2', title: 'V2', projectId: 'p1' } },
];

describe('NotificationsPageComponent', () => {
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([])] });
    http = TestBed.inject(HttpTestingController);
  });
  afterEach(() => http.verify());

  it('liste les trois types avec un lien vers la bonne page, puis marque tout comme lu', () => {
    const service = TestBed.inject(NotificationService);
    const fixture = TestBed.createComponent(NotificationsPageComponent);
    http.expectOne('/api/notifications').flush({ unread: 2, items });
    expect(service.unread()).toBe(2);
    http.expectOne('/api/notifications/read').flush(null, { status: 204, statusText: 'No Content' });
    expect(service.unread()).toBe(0);
    fixture.detectChanges();

    const rows = [...(fixture.nativeElement as HTMLElement).querySelectorAll('.notifications > li')];
    expect(rows.map((r) => r.querySelector('.line')?.textContent?.trim())).toEqual([
      'Bob vous invite à devenir son ami·e',
      'Alice vous a partagé « Refrain guitare »',
      'Alice a commenté « V2 »',
    ]);
    expect(rows.map((r) => r.querySelector('a')?.getAttribute('href'))).toEqual(['/friends', '/discover', '/projects/p1']);
    // The new ones stay highlighted during this visit.
    expect(rows.map((r) => r.classList.contains('unread'))).toEqual([true, true, false]);
  });

  it('ne marque rien quand tout est déjà lu, et affiche l’état vide', () => {
    const fixture = TestBed.createComponent(NotificationsPageComponent);
    http.expectOne('/api/notifications').flush({ unread: 0, items: [] });
    http.expectNone('/api/notifications/read');
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.empty-state')?.textContent).toContain('Rien de nouveau');
  });

  it('affiche une erreur avec « Réessayer »', () => {
    const fixture = TestBed.createComponent(NotificationsPageComponent);
    http.expectOne('/api/notifications').flush({ message: 'Panne' }, { status: 500, statusText: 'Erreur' });
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelector('[role="alert"]')?.textContent).toContain('Panne');
    (el.querySelector('button.ghost') as HTMLButtonElement).click();
    http.expectOne('/api/notifications').flush({ unread: 0, items: [] });
  });
});
