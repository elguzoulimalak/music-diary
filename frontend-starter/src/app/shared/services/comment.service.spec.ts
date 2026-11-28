import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { CommentService } from './comment.service';

describe('CommentService', () => {
  let service: CommentService;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    service = TestBed.inject(CommentService);
    http = TestBed.inject(HttpTestingController);
  });
  afterEach(() => http.verify());

  it('list() lit GET /api/tracks/:id/comments et renvoie les éléments', () => {
    let count = -1;
    service.list('t1').subscribe((items) => (count = items.length));
    http.expectOne('/api/tracks/t1/comments').flush({ items: [{ id: 'c1' }] });
    expect(count).toBe(1);
  });

  it('add() envoie le texte nettoyé en POST, remove() appelle DELETE', () => {
    service.add('t1', '  Bravo ').subscribe();
    const req = http.expectOne('/api/tracks/t1/comments');
    expect(req.request.method).toBe('POST');
    expect(req.request.body).toEqual({ text: 'Bravo' });
    req.flush({});
    service.remove('t1', 'c1').subscribe();
    expect(http.expectOne('/api/tracks/t1/comments/c1').request.method).toBe('DELETE');
  });
});
