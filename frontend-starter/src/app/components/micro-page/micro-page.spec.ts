import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MIC_RECORDER_FACTORY, MicRecorder } from '../../shared/micro/mic-recorder';
import { MicroPageComponent } from './micro-page';

/** Fake microphone: no real recording in the tests. */
function fakeMic() {
  return {
    start: vi.fn<() => Promise<void>>(() => Promise.resolve()),
    stop: vi.fn<() => Promise<Blob>>(() => Promise.resolve(new Blob(['wav'], { type: 'audio/wav' }))),
    level: vi.fn<() => number>(() => 0.5),
    close: vi.fn<() => void>(),
  } satisfies MicRecorder;
}

const projects = {
  items: [
    { id: 'p1', title: 'Nuit à Sophia', status: 'in_progress', genre: 'Pop', createdAt: '', updatedAt: '', versionCount: 2, latestVersion: null },
    { id: 'p2', title: 'Idée vide', status: 'idea', genre: null, createdAt: '', updatedAt: '', versionCount: 0, latestVersion: null },
  ],
};

describe('MicroPageComponent', () => {
  let http: HttpTestingController;
  let mic: ReturnType<typeof fakeMic>;

  function setup(query: Record<string, string> = {}) {
    mic = fakeMic();
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([]),
        { provide: MIC_RECORDER_FACTORY, useValue: () => mic },
        { provide: ActivatedRoute, useValue: { snapshot: { queryParamMap: convertToParamMap(query) } } },
      ],
    });
    http = TestBed.inject(HttpTestingController);
    const fixture = TestBed.createComponent(MicroPageComponent);
    http.expectOne('/api/projects').flush(projects);
    fixture.detectChanges();
    return { fixture, component: fixture.componentInstance, el: fixture.nativeElement as HTMLElement };
  }

  beforeEach(() => {
    Object.defineProperty(URL, 'createObjectURL', { value: vi.fn(() => 'blob:memo'), configurable: true });
    Object.defineProperty(URL, 'revokeObjectURL', { value: vi.fn(), configurable: true });
  });
  afterEach(() => {
    vi.restoreAllMocks();
    http.verify();
  });

  const transport = (el: HTMLElement) =>
    [...el.querySelectorAll<HTMLButtonElement>('.transport button')].map((b) => `${b.textContent?.trim()}:${!b.disabled}`);

  it('enregistre, arrête, puis propose la réécoute ; les boutons suivent l’état', async () => {
    const { fixture, component, el } = setup();
    expect(transport(el)).toEqual(['Enregistrer:true', '■ Arrêter:false', '▶ Réécouter:false', 'Sauvegarder:false']);

    await component.start();
    fixture.detectChanges();
    expect(mic.start).toHaveBeenCalled();
    expect(el.querySelector('.rec-light.on')).not.toBeNull();
    expect(el.textContent).toContain('Enregistrement…');
    expect(transport(el)).toEqual(['Enregistrer:false', '■ Arrêter:true', '▶ Réécouter:false', 'Sauvegarder:false']);

    await component.stop();
    fixture.detectChanges();
    expect(mic.stop).toHaveBeenCalled();
    expect(component.state()).toBe('ready');
    expect(el.querySelector('audio')?.getAttribute('src')).toBe('blob:memo');
    expect(transport(el)).toEqual(['Nouvelle prise:true', '■ Arrêter:false', '▶ Réécouter:true', 'Sauvegarder:true']);
  });

  it('explique le refus d’accès au micro et reste prêt à réessayer', async () => {
    const { fixture, component, el } = setup();
    mic.start.mockRejectedValueOnce(Object.assign(new Error('denied'), { name: 'NotAllowedError' }));
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    await component.start();
    fixture.detectChanges();
    expect(component.state()).toBe('idle');
    expect(el.querySelector('[role="alert"]')?.textContent).toContain('Accès au micro refusé');
    expect((el.querySelector('.record') as HTMLButtonElement).disabled).toBe(false);
  });

  it('ajoute le mémo comme V1 d’un projet vide (POST /api/projects/:id/versions, WAV)', async () => {
    const { fixture, component, el } = setup();
    await component.start();
    await component.stop();
    fixture.detectChanges();
    component.destination.setValue('p2');
    fixture.detectChanges();
    expect(el.querySelector('.save .wide')?.textContent).toContain('Note de la V1');
    component.note.setValue('Refrain fredonné');
    (el.querySelector('.save-btn') as HTMLButtonElement).click();

    const req = http.expectOne('/api/projects/p2/versions');
    const body = req.request.body as FormData;
    expect((body.get('audio') as File).type).toBe('audio/wav');
    expect(body.get('title')).toBe('Mémo vocal');
    expect(body.get('note')).toBe('Refrain fredonné');
    req.flush({ id: 'v1', title: 'Mémo vocal', projectId: 'p2', versionNumber: 1 });
    fixture.detectChanges();
    expect(el.querySelector('.success')?.textContent).toContain('ajoutée au projet');
    expect(el.querySelector('.success a')?.getAttribute('href')).toBe('/projects/p2');
  });

  it('sans projet choisi, ajoute le mémo à Mes fichiers (POST /api/tracks)', async () => {
    const { fixture, component, el } = setup();
    await component.start();
    await component.stop();
    fixture.detectChanges();
    expect(component.destination.value).toBe('');
    component.save();
    const req = http.expectOne('/api/tracks');
    expect(req.request.method).toBe('POST');
    req.flush({ id: 't1', title: 'Mémo vocal' });
    fixture.detectChanges();
    expect(el.querySelector('.success')?.textContent).toContain('ajoutée à vos fichiers');
  });

  it('ouvert depuis un projet, le choisit par défaut, et libère le micro en quittant', () => {
    const { fixture, component, el } = setup({ project: 'p1' });
    expect(component.destination.value).toBe('p1');
    expect(el.querySelector('.back')?.textContent).toContain('Nuit à Sophia');
    expect(component.nextVersion('p1')).toBe(3);
    fixture.destroy();
    expect(mic.close).toHaveBeenCalled();
  });
});
