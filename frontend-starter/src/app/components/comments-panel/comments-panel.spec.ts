import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { TrackComment } from '../../shared/models/comment.model';
import { CommentsPanelComponent } from './comments-panel';

@Component({
  imports: [CommentsPanelComponent],
  template: `<app-comments-panel [trackId]="trackId()" (countChange)="count = $event" />`,
})
class HostComponent {
  readonly trackId = signal('t1');
  count = -1;
}

const comment = (id: string, extra: Partial<TrackComment> = {}): TrackComment => ({
  id,
  text: 'Bravo',
  createdAt: '2026-11-28T10:00:00Z',
  author: { id: 'u2', name: 'Alice Martin' },
  canDelete: false,
  ...extra,
});

describe('CommentsPanelComponent', () => {
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    http = TestBed.inject(HttpTestingController);
  });
  afterEach(() => http.verify());

  function setup(items: TrackComment[]) {
    const fixture = TestBed.createComponent(HostComponent);
    fixture.detectChanges();
    http.expectOne('/api/tracks/t1/comments').flush({ items });
    fixture.detectChanges();
    return { fixture, el: fixture.nativeElement as HTMLElement };
  }

  it('affiche les commentaires avec auteur et initiales, et « Supprimer » seulement si autorisé', () => {
    const { fixture, el } = setup([comment('c1'), comment('c2', { canDelete: true, text: 'Le mien' })]);
    const rows = el.querySelectorAll('.list > li');
    expect(rows).toHaveLength(2);
    expect(rows[0].querySelector('.avatar')?.textContent).toBe('AM');
    expect(rows[0].querySelector('button')).toBeNull();
    expect(rows[1].querySelector('button')?.textContent).toContain('Supprimer');
    expect(fixture.componentInstance.count).toBe(2);
  });

  it('supprime un commentaire avec DELETE', () => {
    const { fixture, el } = setup([comment('c2', { canDelete: true })]);
    (el.querySelector('.list button') as HTMLButtonElement).click();
    const req = http.expectOne('/api/tracks/t1/comments/c2');
    expect(req.request.method).toBe('DELETE');
    req.flush(null, { status: 204, statusText: 'No Content' });
    fixture.detectChanges();
    expect(el.textContent).toContain('Pas encore de commentaire');
    expect(fixture.componentInstance.count).toBe(0);
  });

  it('n’envoie pas un commentaire vide', () => {
    const { el } = setup([]);
    expect((el.querySelector('button[type=submit]') as HTMLButtonElement).disabled).toBe(true);
  });

  it('explique que le morceau n’est plus partagé (404)', () => {
    const fixture = TestBed.createComponent(HostComponent);
    fixture.detectChanges();
    http.expectOne('/api/tracks/t1/comments').flush({ message: 'Piste inconnue' }, { status: 404, statusText: 'Not Found' });
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('[role="alert"]')?.textContent).toContain("n'est plus partagé avec vous");
  });

  it('recharge quand la piste change', () => {
    const { fixture } = setup([]);
    fixture.componentInstance.trackId.set('t2');
    fixture.detectChanges();
    http.expectOne('/api/tracks/t2/comments').flush({ items: [comment('c9')] });
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('Alice Martin');
  });
});
