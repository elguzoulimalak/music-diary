import { TestBed } from '@angular/core/testing';
import { HttpEventType, provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { versionLabel, statusLabel } from '../models/project.model';
import { ProjectService } from './project.service';

describe('ProjectService', () => {
  let service: ProjectService;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    service = TestBed.inject(ProjectService);
    http = TestBed.inject(HttpTestingController);
  });
  afterEach(() => http.verify());

  it('liste les projets, avec un filtre de statut optionnel', () => {
    service.list().subscribe();
    expect(http.expectOne('/api/projects').request.params.keys()).toEqual([]);
    service.list('done').subscribe();
    expect(http.expectOne('/api/projects?status=done').request.method).toBe('GET');
  });

  it('crée, modifie et supprime un projet', () => {
    service.create({ title: 'Nuit à Sophia', genre: 'Pop' }).subscribe();
    expect(http.expectOne('/api/projects').request.body).toEqual({ title: 'Nuit à Sophia', genre: 'Pop' });
    service.update('p1', { status: 'done' }).subscribe();
    const patch = http.expectOne('/api/projects/p1');
    expect(patch.request.method).toBe('PATCH');
    expect(patch.request.body).toEqual({ status: 'done' });
    service.remove('p1').subscribe();
    expect(http.expectOne('/api/projects/p1').request.method).toBe('DELETE');
  });

  it('envoie une version en multipart et la note avec PATCH', () => {
    const file = new File(['x'], 'v2.wav', { type: 'audio/wav' });
    const events: HttpEventType[] = [];
    service.addVersion('p1', file, { note: 'Avec piano' }).subscribe((e) => events.push(e.type));
    const req = http.expectOne('/api/projects/p1/versions');
    const body = req.request.body as FormData;
    expect(body.get('audio')).toBe(file);
    expect(body.get('note')).toBe('Avec piano');
    expect(body.get('visibility')).toBe('private');
    expect(body.has('title')).toBe(false);
    req.flush({ id: 't2' });
    expect(events).toContain(HttpEventType.Response);

    service.updateNote('t2', 'Refaire le refrain').subscribe();
    expect(http.expectOne('/api/tracks/t2').request.body).toEqual({ note: 'Refaire le refrain' });
  });

  it('affiche les statuts et les versions en clair', () => {
    expect(statusLabel('in_progress')).toBe('En cours');
    expect(versionLabel({ title: 'Mix', versionNumber: 3, projectTitle: 'Nuit à Sophia' })).toBe('Nuit à Sophia · V3');
    expect(versionLabel({ title: 'Solo', versionNumber: null })).toBe('Solo');
  });
});
