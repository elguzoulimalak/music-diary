import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { NotificationService } from './notification.service';

describe('NotificationService', () => {
  let service: NotificationService;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    service = TestBed.inject(NotificationService);
    http = TestBed.inject(HttpTestingController);
  });
  afterEach(() => http.verify());

  it('refresh() met à jour le badge, markRead() le remet à zéro', () => {
    service.refresh();
    http.expectOne('/api/notifications').flush({ unread: 3, items: [] });
    expect(service.unread()).toBe(3);
    service.markRead().subscribe();
    const req = http.expectOne('/api/notifications/read');
    expect(req.request.method).toBe('POST');
    req.flush(null, { status: 204, statusText: 'No Content' });
    expect(service.unread()).toBe(0);
  });

  it('refresh() ignore une erreur (le badge garde sa valeur)', () => {
    service.unread.set(2);
    service.refresh();
    http.expectOne('/api/notifications').flush({}, { status: 500, statusText: 'Erreur' });
    expect(service.unread()).toBe(2);
  });
});
