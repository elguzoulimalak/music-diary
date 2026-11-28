import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { Router, provideRouter } from '@angular/router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ProjectSummary } from '../../shared/models/project.model';
import { NotebookPageComponent } from './notebook-page';

const version = (n: number, createdAt: string) => ({
  id: `v${n}`,
  versionNumber: n,
  title: `V${n}`,
  note: '',
  originalName: 'a.wav',
  mimeType: 'audio/wav',
  size: 1,
  visibility: 'private' as const,
  createdAt,
});
const sophia: ProjectSummary = {
  id: 'p1',
  title: 'Nuit à Sophia',
  status: 'in_progress',
  genre: 'Pop',
  createdAt: '2026-11-01T00:00:00Z',
  updatedAt: '2026-11-28T00:00:00Z',
  versionCount: 3,
  latestVersion: version(3, '2026-11-28T00:00:00Z'),
};
const idea: ProjectSummary = {
  ...sophia,
  id: 'p2',
  title: 'Riff du matin',
  status: 'idea',
  genre: null,
  versionCount: 1,
  latestVersion: version(1, '2026-11-20T00:00:00Z'),
};

describe('NotebookPageComponent', () => {
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([])],
    });
    http = TestBed.inject(HttpTestingController);
  });
  afterEach(() => http.verify());

  function setup(items: ProjectSummary[] = [sophia, idea]) {
    const fixture = TestBed.createComponent(NotebookPageComponent);
    http.expectOne('/api/projects').flush({ items });
    fixture.detectChanges();
    return { fixture, component: fixture.componentInstance, el: fixture.nativeElement as HTMLElement };
  }

  it('affiche mes projets avec leur statut et leurs dernières maquettes', () => {
    const { el } = setup();
    const cards = el.querySelectorAll('.project');
    expect(cards).toHaveLength(2);
    expect(cards[0].textContent).toContain('Nuit à Sophia');
    expect(cards[0].textContent).toContain('En cours');
    expect(cards[0].textContent).toContain('Pop · 3 versions');
    expect(cards[0].getAttribute('href')).toBe('/projects/p1');
    const recent = [...el.querySelectorAll('.recent b')].map((b) => b.textContent);
    expect(recent).toEqual(['Nuit à Sophia · V3', 'Riff du matin · V1']);
  });

  it('ouvre le panneau « Nouveau projet » depuis le bouton de l’en-tête', () => {
    const { fixture, el } = setup();
    const toggle = el.querySelector('[aria-controls="new-project"]') as HTMLButtonElement;
    const panel = el.querySelector('#new-project') as HTMLElement;
    expect(panel.hidden).toBe(true);
    toggle.click();
    fixture.detectChanges();
    expect(panel.hidden).toBe(false);
    expect(toggle.getAttribute('aria-expanded')).toBe('true');
  });

  it('filtre par statut', () => {
    const { fixture, el } = setup();
    const done = [...el.querySelectorAll<HTMLButtonElement>('.chip')].find((b) => b.textContent === 'Terminé')!;
    done.click();
    http.expectOne('/api/projects?status=done').flush({ items: [] });
    fixture.detectChanges();
    expect(el.querySelector('.empty-state')?.textContent).toContain('Aucun projet « Terminé »');
    expect(done.classList).toContain('active');
  });

  it('crée un projet puis l’ouvre', () => {
    const { component } = setup([]);
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    component.title.setValue('Nuit à Sophia');
    component.genre.setValue(' Pop ');
    component.create();
    const req = http.expectOne('/api/projects');
    expect(req.request.method).toBe('POST');
    expect(req.request.body).toEqual({ title: 'Nuit à Sophia', status: 'idea', genre: 'Pop' });
    req.flush({ id: 'p9', title: 'Nuit à Sophia', status: 'idea', genre: 'Pop' });
    expect(navigate).toHaveBeenCalledWith(['/projects', 'p9']);
  });

  it('refuse un projet sans titre et invite à commencer quand le carnet est vide', () => {
    const { fixture, component, el } = setup([]);
    expect(el.querySelector('.empty-state')?.textContent).toContain('Votre carnet est vide');
    component.create();
    http.expectNone('/api/projects');
    fixture.detectChanges();
    expect(el.textContent).toContain('Donnez un titre au projet.');
  });
});
