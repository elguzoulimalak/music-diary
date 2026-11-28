import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { FavoriteService } from './favorite.service';

describe('FavoriteService', () => {
  let service: FavoriteService;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    service = TestBed.inject(FavoriteService);
    http = TestBed.inject(HttpTestingController);
  });
  afterEach(() => http.verify());

  it('list() lit GET /api/favorites, add() fait PUT et remove() DELETE sur /favorite', () => {
    let count = -1;
    service.list().subscribe((items) => (count = items.length));
    http.expectOne('/api/favorites').flush({ items: [{ id: 't1' }] });
    expect(count).toBe(1);
    service.add('t1').subscribe();
    expect(http.expectOne('/api/tracks/t1/favorite').request.method).toBe('PUT');
    service.remove('t1').subscribe();
    expect(http.expectOne('/api/tracks/t1/favorite').request.method).toBe('DELETE');
  });
});
