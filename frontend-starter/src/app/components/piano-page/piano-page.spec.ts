import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PIANO_SOUND_FACTORY, PianoSound } from '../../shared/piano/piano-synth';
import { PianoPageComponent } from './piano-page';

/** Fake piano sound: records calls, no Web Audio (jsdom has none). */
function fakeSound() {
  return {
    press: vi.fn(),
    release: vi.fn(),
    render: vi.fn(async () => new Float32Array([0, 0.5, -0.5])),
    loadBacking: vi.fn(async () => 30),
    clearBacking: vi.fn(),
    startBacking: vi.fn(),
    stopBacking: vi.fn(),
    close: vi.fn(),
  };
}

describe('PianoPageComponent', () => {
  let sound: ReturnType<typeof fakeSound>;
  let http: HttpTestingController;
  let now: number;

  beforeEach(() => {
    sound = fakeSound();
    now = 0;
    Object.defineProperty(URL, 'createObjectURL', { value: vi.fn(() => 'blob:piano'), configurable: true });
    Object.defineProperty(URL, 'revokeObjectURL', { value: vi.fn(), configurable: true });
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([]),
        { provide: PIANO_SOUND_FACTORY, useValue: () => sound as PianoSound },
      ],
    });
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  function setup() {
    const fixture = TestBed.createComponent(PianoPageComponent);
    fixture.componentInstance.clock = () => now;
    fixture.detectChanges();
    return { fixture, component: fixture.componentInstance, el: fixture.nativeElement as HTMLElement };
  }

  const key = (code: string, type: 'keydown' | 'keyup' = 'keydown', init: KeyboardEventInit = {}) =>
    window.dispatchEvent(new KeyboardEvent(type, { code, ...init }));

  it('affiche 17 touches et joue une note au clic', () => {
    const { fixture, component, el } = setup();
    expect(el.querySelectorAll('.key')).toHaveLength(17);
    expect(el.querySelectorAll('.key.black')).toHaveLength(7);

    const doKey = el.querySelector('[aria-label="Do"]') as HTMLButtonElement;
    doKey.dispatchEvent(new Event('pointerdown'));
    fixture.detectChanges();
    expect(sound.press).toHaveBeenCalledWith(60);
    expect(doKey.classList).toContain('down');

    doKey.dispatchEvent(new Event('pointerup'));
    expect(sound.release).toHaveBeenCalledWith(60);
    expect(component.pressed().size).toBe(0);
  });

  it('joue avec le clavier de l’ordinateur, sauf dans un champ de saisie', () => {
    const { component } = setup();
    key('KeyA');
    key('KeyA', 'keydown', { repeat: true });
    expect(sound.press).toHaveBeenCalledTimes(1);
    expect(sound.press).toHaveBeenCalledWith(60);
    key('KeyA', 'keyup');
    expect(sound.release).toHaveBeenCalledWith(60);

    key('KeyX');
    key('KeyA', 'keydown', { ctrlKey: true });
    expect(sound.press).toHaveBeenCalledTimes(1);

    const input = document.createElement('input');
    document.body.appendChild(input);
    input.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyS', bubbles: true }));
    expect(sound.press).toHaveBeenCalledTimes(1);
    input.remove();
    expect(component.pressed().size).toBe(0);
  });

  it('enregistre, crée un WAV et permet de le réécouter', async () => {
    const { fixture, component, el } = setup();
    (el.querySelector('.record') as HTMLButtonElement).click();
    fixture.detectChanges();
    expect(el.textContent).toContain('Enregistrement…');

    now = 1;
    component.press(60);
    now = 1.5;
    component.release(60);
    now = 2;
    component.press(64);
    now = 3;
    fixture.detectChanges();
    expect(el.textContent).toContain('2 note(s)');

    await component.stopRecording();
    fixture.detectChanges();
    expect(sound.render).toHaveBeenCalledWith([
      { midi: 60, start: 1, duration: 0.5 },
      { midi: 64, start: 2, duration: 1 },
    ]);
    expect(sound.release).toHaveBeenCalledWith(64);
    expect(component.state()).toBe('ready');
    expect(el.querySelector('audio')?.getAttribute('src')).toBe('blob:piano');
  });

  it('garde Enregistrer, Arrêter, Réécouter et Sauvegarder près du clavier, activés selon l’état', async () => {
    const { fixture, component, el } = setup();
    const enabled = () =>
      [...el.querySelectorAll<HTMLButtonElement>('.transport button')].map((b) => `${b.textContent?.trim()}:${!b.disabled}`);
    expect(enabled()).toEqual(['Enregistrer:true', '■ Arrêter:false', '▶ Réécouter:false', 'Sauvegarder:false']);
    expect(el.querySelector('.rec-light.on')).toBeNull();

    (el.querySelector('.record') as HTMLButtonElement).click();
    fixture.detectChanges();
    expect(enabled()).toEqual(['Enregistrer:false', '■ Arrêter:true', '▶ Réécouter:false', 'Sauvegarder:false']);
    expect(el.querySelector('.rec-light.on')).not.toBeNull();
    expect(el.querySelector('.rec-status .time')?.textContent).toBe('0:00');

    component.press(60);
    now = 1;
    await component.stopRecording();
    fixture.detectChanges();
    expect(enabled()).toEqual(['Nouvelle prise:true', '■ Arrêter:false', '▶ Réécouter:true', 'Sauvegarder:true']);

    // Réécouter plays the take; the button becomes « Pause ».
    const play = vi.spyOn(HTMLMediaElement.prototype, 'play').mockImplementation(function (this: HTMLMediaElement) {
      this.dispatchEvent(new Event('play'));
      return Promise.resolve();
    });
    (el.querySelector('.replay') as HTMLButtonElement).click();
    fixture.detectChanges();
    expect(play).toHaveBeenCalled();
    expect(el.querySelector('.replay')?.getAttribute('aria-pressed')).toBe('true');
    expect(el.querySelector('.replay')?.textContent).toContain('Pause');

    // « Sauvegarder » submits the save form.
    (el.querySelector('.save-btn') as HTMLButtonElement).click();
    http.expectOne('/api/tracks').flush({ id: 't1', title: 'Mon morceau au piano' });
    fixture.detectChanges();
    expect(el.querySelector('.success')?.textContent).toContain('Mon morceau au piano');
  });

  it('n’enregistre rien si aucune note n’est jouée', async () => {
    const { fixture, component, el } = setup();
    component.startRecording();
    await component.stopRecording();
    fixture.detectChanges();
    expect(sound.render).not.toHaveBeenCalled();
    expect(component.state()).toBe('idle');
    expect(el.textContent).toContain('Aucune note jouée');
  });

  it('ajoute le morceau à mes pistes avec POST /api/tracks (fichier WAV)', async () => {
    const { fixture, component, el } = setup();
    component.startRecording();
    component.press(67);
    now = 1;
    await component.stopRecording();
    component.title.setValue('Ma mélodie');
    component.visibility.setValue('public');
    component.save();

    const req = http.expectOne('/api/tracks');
    expect(req.request.method).toBe('POST');
    const body = req.request.body as FormData;
    const file = body.get('audio') as File;
    expect(file.type).toBe('audio/wav');
    expect(file.name).toMatch(/^piano-\d+\.wav$/);
    expect(body.get('title')).toBe('Ma mélodie');
    expect(body.get('visibility')).toBe('public');

    req.flush({ id: 't1', title: 'Ma mélodie' });
    fixture.detectChanges();
    expect(component.state()).toBe('idle');
    expect(el.querySelector('.success')?.textContent).toContain('Ma mélodie');
  });

  it('affiche l’erreur du serveur et garde l’enregistrement', async () => {
    const { fixture, component, el } = setup();
    component.startRecording();
    component.press(60);
    now = 1;
    await component.stopRecording();
    component.save();
    http.expectOne('/api/tracks').flush({ message: 'Fichier trop volumineux' }, { status: 413, statusText: 'Too Large' });
    fixture.detectChanges();
    expect(el.querySelector('[role="alert"]')?.textContent).toContain('Fichier trop volumineux');
    expect(component.state()).toBe('ready');
  });

  it('refuse un titre vide et coupe le son en quittant la page', async () => {
    const { fixture, component } = setup();
    component.startRecording();
    component.press(60);
    now = 1;
    await component.stopRecording();
    component.title.setValue('');
    component.save();
    http.expectNone('/api/tracks');
    fixture.destroy();
    expect(sound.close).toHaveBeenCalled();
  });

  /** Piano opened from a project (/piano?project=p1). */
  function setupInProject() {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([]),
        { provide: PIANO_SOUND_FACTORY, useValue: () => sound as PianoSound },
        { provide: ActivatedRoute, useValue: { snapshot: { queryParamMap: convertToParamMap({ project: 'p1' }) } } },
      ],
    });
    http = TestBed.inject(HttpTestingController);
    const fixture = TestBed.createComponent(PianoPageComponent);
    fixture.componentInstance.clock = () => now;
    return { fixture, component: fixture.componentInstance, el: fixture.nativeElement as HTMLElement };
  }

  const v1 = { id: 'v1', versionNumber: 1, title: 'Mélodie', note: '', createdAt: '2026-11-01' };

  it('dans un projet vide, ajoute l’enregistrement (piano seul) comme nouvelle version', async () => {
    const { fixture, component } = setupInProject();
    http.expectOne('/api/projects/p1').flush({ id: 'p1', title: 'Nuit à Sophia', versions: [] });
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('prochaine version de Nuit à Sophia');
    expect(fixture.nativeElement.querySelector('.base')).toBeNull();

    component.startRecording();
    component.press(60);
    now = 1;
    await component.stopRecording();
    expect(sound.startBacking).not.toHaveBeenCalled();
    component.save();
    const req = http.expectOne('/api/projects/p1/versions');
    const body = req.request.body as FormData;
    expect(body.get('title')).toBe('Maquette au piano');
    expect(body.has('baseVersionId')).toBe(false);
    req.flush({ id: 't3', title: 'Maquette au piano', versionNumber: 3 });
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.success a')?.getAttribute('href')).toBe('/projects/p1');
  });

  it('mélange : la dernière version joue en fond et le fichier final la contient', async () => {
    const { fixture, component, el } = setupInProject();
    http.expectOne('/api/projects/p1').flush({ id: 'p1', title: 'Nuit à Sophia', versions: [v1] });
    // The latest version (V1) is loaded through the protected audio route.
    http.expectOne('/api/tracks/v1/audio').flush(new Blob(['RIFF']));
    await vi.waitFor(() => expect(component.backingState()).toBe('ready'));
    fixture.detectChanges();
    expect(sound.loadBacking).toHaveBeenCalledWith(expect.any(ArrayBuffer));
    expect(el.querySelector('.mix')?.textContent).toContain('mélangera la V1 et votre piano');
    expect(component.title.value).toBe('Mélodie + piano');

    component.startRecording();
    expect(sound.startBacking).toHaveBeenCalled();
    component.press(64);
    now = 2;
    await component.stopRecording();
    expect(sound.stopBacking).toHaveBeenCalled();
    expect(sound.render).toHaveBeenCalled();

    component.save();
    const req = http.expectOne('/api/projects/p1/versions');
    expect((req.request.body as FormData).get('baseVersionId')).toBe('v1');
    req.flush({ id: 'v2', title: 'Mélodie + piano', versionNumber: 2, baseVersionId: 'v1' });
  });

  it('mélange : « piano seul » retire la version de fond', async () => {
    const { fixture, component } = setupInProject();
    http.expectOne('/api/projects/p1').flush({ id: 'p1', title: 'Nuit à Sophia', versions: [v1] });
    http.expectOne('/api/tracks/v1/audio').flush(new Blob(['RIFF']));
    await vi.waitFor(() => expect(component.backingState()).toBe('ready'));

    component.chooseBase('');
    fixture.detectChanges();
    expect(sound.clearBacking).toHaveBeenCalled();
    expect(component.backingState()).toBe('none');
    expect(component.title.value).toBe('Maquette au piano');
    component.startRecording();
    expect(sound.startBacking).not.toHaveBeenCalled();
    component.press(60);
    now = 1;
    await component.stopRecording();
    component.save();
    expect((http.expectOne('/api/projects/p1/versions').request.body as FormData).has('baseVersionId')).toBe(false);
  });

  it('mélange : une version illisible affiche une erreur et n’est pas utilisée', async () => {
    const { fixture, component, el } = setupInProject();
    http.expectOne('/api/projects/p1').flush({ id: 'p1', title: 'Nuit à Sophia', versions: [v1] });
    http.expectOne('/api/tracks/v1/audio').flush(new Blob(), { status: 404, statusText: 'Not Found' });
    fixture.detectChanges();
    expect(component.backingState()).toBe('error');
    expect(el.querySelector('[role="alert"]')?.textContent).toContain('Impossible de lire cette version');
  });
});
