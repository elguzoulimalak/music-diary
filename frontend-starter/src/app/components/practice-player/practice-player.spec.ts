import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PracticePlayerComponent } from './practice-player';

describe('PracticePlayerComponent', () => {
  beforeEach(() => {
    // jsdom ne sait pas lire de l'audio : play/pause sont simulés.
    vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue(undefined);
    vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => undefined);
    TestBed.configureTestingModule({});
  });

  afterEach(() => vi.restoreAllMocks());

  function setup() {
    const fixture = TestBed.createComponent(PracticePlayerComponent);
    fixture.componentRef.setInput('src', 'blob:piste');
    fixture.componentRef.setInput('title', 'Blues en A');
    fixture.detectChanges();
    const audio = fixture.nativeElement.querySelector('audio') as HTMLAudioElement;
    return { fixture, component: fixture.componentInstance, audio };
  }

  it('applique la vitesse à l’audio en gardant la hauteur', () => {
    const { fixture, component, audio } = setup();
    component.setRate(0.75);
    fixture.detectChanges();
    expect(audio.playbackRate).toBe(0.75);
    expect(audio.preservesPitch).toBe(true);
    expect(fixture.nativeElement.textContent).toContain('75 %');

    component.setRate(3);
    expect(component.rate()).toBe(1.25);
  });

  it('range les outils de pratique dans un volet replié qui résume les réglages', () => {
    const { fixture, component } = setup();
    const el = fixture.nativeElement as HTMLElement;
    const practice = el.querySelector('details.practice') as HTMLDetailsElement;
    expect(practice.open).toBe(false);
    expect(practice.querySelector('summary')?.textContent?.trim()).toBe('Pratique');

    component.setRate(0.75);
    fixture.detectChanges();
    expect(practice.querySelector('summary')?.textContent).toContain('75 %');
  });

  it('mini-lecteur : lecture/pause, temps et déplacement synchronisés avec le vrai audio', () => {
    const { fixture, component, audio } = setup();
    const el = fixture.nativeElement as HTMLElement;
    const states: boolean[] = [];
    component.playingChange.subscribe((p) => states.push(p));

    Object.defineProperty(audio, 'duration', { value: 30, configurable: true });
    audio.dispatchEvent(new Event('loadedmetadata'));
    fixture.detectChanges();
    const times = [...el.querySelectorAll('.time')].map((t) => t.textContent?.trim());
    expect(times).toEqual(['0:00', '0:30']);

    // Play / pause follows the real element.
    Object.defineProperty(audio, 'paused', { value: true, configurable: true });
    (el.querySelector('.toggle') as HTMLButtonElement).click();
    expect(HTMLMediaElement.prototype.play).toHaveBeenCalled();
    audio.dispatchEvent(new Event('play'));
    fixture.detectChanges();
    expect(el.querySelector('.toggle')?.getAttribute('aria-label')).toBe('Pause');
    expect(el.querySelector('.eq')?.classList).not.toContain('paused');
    audio.dispatchEvent(new Event('pause'));
    fixture.detectChanges();
    expect(el.querySelector('.eq')?.classList).toContain('paused');
    expect(states).toEqual([true, false]);

    // The slider moves the audio.
    component.seekTo(12);
    fixture.detectChanges();
    expect(audio.currentTime).toBe(12);
    expect(el.querySelector('.time')?.textContent?.trim()).toBe('0:12');
  });

  it('n’affiche pas de durée inconnue', () => {
    const { fixture, audio } = setup();
    Object.defineProperty(audio, 'duration', { value: Infinity, configurable: true });
    audio.dispatchEvent(new Event('loadedmetadata'));
    fixture.detectChanges();
    const times = [...(fixture.nativeElement as HTMLElement).querySelectorAll('.time')].map((t) => t.textContent?.trim());
    expect(times[1]).toBe('--:--');
  });

  it('boucle A-B : revient à A quand la lecture atteint B', () => {
    const { component, audio } = setup();
    audio.currentTime = 10;
    component.markA();
    audio.currentTime = 20;
    component.markB();
    expect(component.loop()).toEqual({ a: 10, b: 20 });
    expect(component.loopEnabled()).toBe(true);

    audio.currentTime = 20.1;
    component.checkLoop();
    expect(audio.currentTime).toBe(10);

    component.toggleLoop();
    audio.currentTime = 25;
    component.checkLoop();
    expect(audio.currentTime).toBe(25);

    component.clearLoop();
    expect(component.loop()).toEqual({ a: null, b: null });
  });

  it('remet la boucle et la vitesse à zéro quand la piste change', () => {
    const { fixture, component, audio } = setup();
    component.setRate(0.5);
    audio.currentTime = 1;
    component.markA();
    fixture.componentRef.setInput('src', 'blob:autre');
    fixture.detectChanges();
    expect(component.rate()).toBe(1);
    expect(component.loop()).toEqual({ a: null, b: null });
  });

  it('prévient le parent à la fin et en cas d’erreur audio', () => {
    const { component, audio } = setup();
    const ended = vi.fn();
    const failed = vi.fn();
    component.ended.subscribe(ended);
    component.audioError.subscribe(failed);
    audio.dispatchEvent(new Event('ended'));
    audio.dispatchEvent(new Event('error'));
    expect(ended).toHaveBeenCalled();
    expect(failed).toHaveBeenCalled();
  });
});
