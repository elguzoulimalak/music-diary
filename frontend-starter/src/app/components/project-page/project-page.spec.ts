import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ActivatedRoute, Router, convertToParamMap, provideRouter } from '@angular/router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ProjectDetail, Version } from '../../shared/models/project.model';
import { ProjectPageComponent, downloadName } from './project-page';

const v = (n: number, extra: Partial<Version> = {}): Version => ({
  id: `v${n}`,
  versionNumber: n,
  title: `V${n}`,
  note: '',
  originalName: `maquette${n}.wav`,
  mimeType: 'audio/wav',
  size: 1,
  visibility: 'private',
  sharedWith: [],
  createdAt: `2026-11-0${n}T00:00:00Z`,
  ...extra,
});
const sophia = (): ProjectDetail => ({
  id: 'p1',
  title: 'Nuit à Sophia',
  status: 'in_progress',
  genre: 'Pop',
  createdAt: '2026-11-01T00:00:00Z',
  updatedAt: '2026-11-03T00:00:00Z',
  versions: [v(1, { note: 'Mélodie fredonnée' }), v(2, { title: 'Maquette piano' })],
});

describe('ProjectPageComponent', () => {
  let http: HttpTestingController;

  beforeEach(() => {
    Object.defineProperty(URL, 'createObjectURL', { value: vi.fn(() => 'blob:v'), configurable: true });
    Object.defineProperty(URL, 'revokeObjectURL', { value: vi.fn(), configurable: true });
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([]),
        { provide: ActivatedRoute, useValue: { snapshot: { paramMap: convertToParamMap({ id: 'p1' }) } } },
      ],
    });
    http = TestBed.inject(HttpTestingController);
  });
  afterEach(() => {
    vi.restoreAllMocks();
    // The comments panel of the selected version loads its comments: answer them.
    flushComments();
    http.verify();
  });

  function flushComments(items: unknown[] = []) {
    http.match((r) => r.url.endsWith('/comments') && r.method === 'GET').forEach((r) => r.flush({ items }));
  }

  function setup() {
    const fixture = TestBed.createComponent(ProjectPageComponent);
    http.expectOne('/api/projects/p1').flush(sophia());
    fixture.detectChanges();
    return { fixture, component: fixture.componentInstance, el: fixture.nativeElement as HTMLElement };
  }

  it('affiche l’historique daté des versions comme des clips sur une piste', () => {
    const { el } = setup();
    expect(el.querySelector('h1')?.textContent).toBe('Nuit à Sophia');
    const items = el.querySelectorAll('.timeline > li');
    expect(items).toHaveLength(2);
    expect(items[0].querySelector('.num')?.textContent).toBe('V1');
    expect(items[0].textContent).toContain('1 novembre 2026');
    expect(items[0].querySelectorAll('.wave i').length).toBeGreaterThan(10);
    expect(items[1].textContent).toContain('Maquette piano');
    expect(items[1].textContent).toContain('Privée');
    expect(el.querySelector('#add-version h2')?.textContent).toContain('Ajouter la V3');
  });

  it('sélectionne la dernière version par défaut, puis une autre au clic, sans lancer la lecture', () => {
    const { fixture, el } = setup();
    const clips = el.querySelectorAll<HTMLButtonElement>('.timeline .clip');
    expect(clips[1].getAttribute('aria-pressed')).toBe('true');
    expect(el.querySelector('#detail-title')?.textContent).toBe('Maquette piano');

    clips[0].click();
    fixture.detectChanges();
    expect(clips[0].getAttribute('aria-pressed')).toBe('true');
    expect(clips[1].getAttribute('aria-pressed')).toBe('false');
    expect(el.querySelector('#detail-title')?.textContent).toBe('V1');
    expect(el.querySelector('.detail .note')?.textContent).toContain('« Mélodie fredonnée »');
    // Selecting is not playing: no audio request, no player.
    http.expectNone('/api/tracks/v1/audio');
    expect(el.querySelector('app-practice-player')).toBeNull();
  });

  it('ajoute la V3 avec sa note (upload multipart)', () => {
    const { fixture, component, el } = setup();
    const file = new File(['x'], 'percu.wav', { type: 'audio/wav' });
    component.onFile({ target: { files: [file] } } as unknown as Event);
    component.versionNote.setValue('Avec percussions');
    component.addVersion(el.querySelector('form') as HTMLFormElement);

    const req = http.expectOne('/api/projects/p1/versions');
    const body = req.request.body as FormData;
    expect(body.get('audio')).toBe(file);
    expect(body.get('note')).toBe('Avec percussions');
    expect(body.get('visibility')).toBe('private');
    req.flush(v(3, { note: 'Avec percussions' }));
    fixture.detectChanges();

    expect(el.querySelectorAll('.timeline > li')).toHaveLength(3);
    expect(el.querySelector('.message')?.textContent).toContain('V3 ajoutée');
  });

  it('indique qu’une version a été enregistrée par-dessus une autre (V1 + piano)', () => {
    const fixture = TestBed.createComponent(ProjectPageComponent);
    const detail = sophia();
    detail.versions[1] = { ...detail.versions[1], baseVersionId: 'v1' };
    http.expectOne('/api/projects/p1').flush(detail);
    fixture.detectChanges();
    const smalls = fixture.nativeElement.querySelectorAll('.timeline small');
    expect(smalls[0].textContent).not.toContain('+ piano');
    expect(smalls[1].querySelector('.mix')?.textContent).toBe('V1 + piano');
  });

  it('refuse un fichier qui n’est pas audio', () => {
    const { fixture, component, el } = setup();
    component.onFile({ target: { files: [new File(['x'], 'a.txt', { type: 'text/plain' })] } } as unknown as Event);
    component.addVersion(el.querySelector('form') as HTMLFormElement);
    http.expectNone('/api/projects/p1/versions');
    fixture.detectChanges();
    expect(el.textContent).toContain('Choisissez un fichier audio.');
  });

  it('montre les actions de la version sélectionnée dans le panneau de détail', () => {
    const { fixture, el } = setup();
    (el.querySelector('.timeline .clip') as HTMLButtonElement).click();
    fixture.detectChanges();
    const actions = [...el.querySelectorAll('.detail .actions > button')].map((b) => b.textContent?.trim());
    expect(actions).toEqual(['▶ Écouter', 'Télécharger', 'Publier', 'Partager avec un ami', 'Supprimer']);

    (el.querySelectorAll('.detail .actions > button')[2] as HTMLButtonElement).click();
    http.expectOne('/api/tracks/v1').flush({ ...v(1), visibility: 'public' });
    fixture.detectChanges();
    expect(el.querySelector('.detail .actions')?.textContent).toContain('Rendre privée');
  });

  it('replie le panneau « Ajouter une version » quand le projet a des versions, et l’ouvre d’un clic', () => {
    const { fixture, el } = setup();
    const panel = el.querySelector('#add-version') as HTMLElement;
    const toggle = el.querySelector('[aria-controls="add-version"]') as HTMLButtonElement;
    expect(panel.hidden).toBe(true);
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    toggle.click();
    fixture.detectChanges();
    expect(panel.hidden).toBe(false);
    expect(toggle.getAttribute('aria-expanded')).toBe('true');
  });

  it('publie une seule version : les autres restent privées', () => {
    const { fixture, component, el } = setup();
    component.toggleVisibility(component.versions()[1]);
    const req = http.expectOne('/api/tracks/v2');
    expect(req.request.body).toEqual({ visibility: 'public' });
    req.flush({ ...v(2), visibility: 'public' });
    fixture.detectChanges();
    const badges = [...el.querySelectorAll('.timeline .badge')].map((b) => b.textContent?.trim());
    expect(badges).toEqual(['Privée', 'Publique']);
    expect(el.querySelector('.message')?.textContent).toContain('Découvrir');
  });

  it('modifie la note d’une version', () => {
    const { fixture, component, el } = setup();
    component.editNote(component.versions()[1]);
    component.noteDraft.setValue('Refaire le refrain avec une guitare');
    component.saveNote(component.versions()[1]);
    const req = http.expectOne('/api/tracks/v2');
    expect(req.request.method).toBe('PATCH');
    expect(req.request.body).toEqual({ note: 'Refaire le refrain avec une guitare' });
    req.flush({});
    fixture.detectChanges();
    expect(el.querySelector('.detail .note')?.textContent).toContain('Refaire le refrain avec une guitare');
  });

  it('change le statut du projet', () => {
    const { component } = setup();
    component.changeStatus('done');
    const req = http.expectOne('/api/projects/p1');
    expect(req.request.body).toEqual({ status: 'done' });
    req.flush({ ...sophia(), status: 'done' });
    expect(component.project()?.status).toBe('done');
    expect(component.message()).toBe('Statut : Terminé.');
  });

  it('partage une version privée avec un ami pour avoir son avis', () => {
    const { fixture, el } = setup();
    (el.querySelector('.timeline .clip') as HTMLButtonElement).click();
    fixture.detectChanges();
    (el.querySelectorAll('.detail .actions > button')[3] as HTMLButtonElement).click();
    http.expectOne('/api/friends').flush({
      friends: [{ friendshipId: 'f1', user: { id: 'u2', name: 'Alice', email: 'a@b.fr' }, since: '' }],
      incoming: [],
      outgoing: [],
    });
    fixture.detectChanges();
    (el.querySelector('.share-row input') as HTMLInputElement).click();
    const req = http.expectOne('/api/tracks/v1/shares/u2');
    expect(req.request.method).toBe('PUT');
    req.flush({ ...v(1), sharedWith: ['u2'] });
    fixture.detectChanges();
    expect(el.querySelector('.timeline .badge')?.textContent).toContain('partagée (1)');
  });

  it('écoute et télécharge une version avec un nom clair', () => {
    const { fixture, component, el } = setup();
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined);
    component.download(component.versions()[1]);
    http.expectOne('/api/tracks/v2/audio').flush(new Blob(['x']));
    expect(click).toHaveBeenCalled();
    expect(downloadName('Nuit à Sophia', { versionNumber: 2, originalName: 'maquette2.wav' })).toBe('Nuit à Sophia - V2.wav');
    expect(downloadName('a/b', { versionNumber: 1, originalName: 'x' })).toBe('ab - V1');

    vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue(undefined);
    vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => undefined);
    (el.querySelectorAll('.timeline .clip-play')[0] as HTMLButtonElement).click();
    http.expectOne('/api/tracks/v1/audio').flush(new Blob(['x']));
    fixture.detectChanges();
    expect(el.querySelector('app-practice-player')?.textContent).toContain('Nuit à Sophia · V1');
    expect(el.querySelectorAll('.timeline > li')[0].classList).toContain('playing');
    // Playing V1 does not change the selection (V2 stays in the detail panel).
    expect(el.querySelector('#detail-title')?.textContent).toBe('Maquette piano');

    // Closing the mini-player stops playback.
    component.stop();
    fixture.detectChanges();
    expect(el.querySelector('app-practice-player')).toBeNull();
    expect(el.querySelector('.timeline > li.playing')).toBeNull();
  });

  it('affiche les commentaires des amis sous la version sélectionnée', () => {
    const { fixture, el } = setup();
    http.expectOne('/api/tracks/v2/comments').flush({
      items: [{ id: 'c1', text: 'Le refrain est super', createdAt: '2026-11-28T10:00:00Z', author: { id: 'u2', name: 'Alice' }, canDelete: true }],
    });
    fixture.detectChanges();
    const panel = el.querySelector('.detail app-comments-panel') as HTMLElement;
    expect(panel.textContent).toContain('Alice');
    expect(panel.textContent).toContain('Le refrain est super');
    expect(panel.querySelector('.count')?.textContent).toBe('1');

    // Selecting V1 loads the comments of V1.
    (el.querySelector('.timeline .clip') as HTMLButtonElement).click();
    fixture.detectChanges();
    http.expectOne('/api/tracks/v1/comments').flush({ items: [] });
    fixture.detectChanges();
    expect(el.querySelector('.detail app-comments-panel')?.textContent).toContain('Pas encore de commentaire');
  });

  it('supprime le projet après confirmation et revient au carnet', () => {
    const { component } = setup();
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    component.deleteProject();
    http.expectOne('/api/projects/p1').flush(null, { status: 204, statusText: 'No Content' });
    expect(navigate).toHaveBeenCalledWith(['/notebook']);
  });
});
