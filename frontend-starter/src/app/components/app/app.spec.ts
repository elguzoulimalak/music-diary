import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideRouter } from '@angular/router';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { AppComponent } from './app';

describe('AppComponent', () => {
  let http: HttpTestingController;

  beforeEach(() => {
    localStorage.clear();
    TestBed.configureTestingModule({
      providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()],
    });
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    // The badge of the navigation asks for the notifications.
    http.match('/api/notifications').forEach((r) => r.flush({ unread: 0, items: [] }));
    http.verify();
  });

  it('après un rechargement avec token, affiche la navigation connectée et recharge le profil', () => {
    localStorage.setItem('gpc_token', 'faux-token');
    const fixture = TestBed.createComponent(AppComponent);
    fixture.detectChanges();

    expect(fixture.nativeElement.textContent).toContain('Déconnexion');
    http.expectOne('/api/users/me').flush({ id: '1', name: 'Demo', email: 'demo@example.com', createdAt: '2026-01-01' });
  });

  it('barre latérale : les 7 rubriques, Profil et Déconnexion près du nom, menu compact sur mobile', () => {
    localStorage.setItem('gpc_token', 'faux-token');
    const fixture = TestBed.createComponent(AppComponent);
    fixture.detectChanges();
    http.expectOne('/api/users/me').flush({ id: '1', name: 'Malak El', email: 'm@example.com', createdAt: '2026-01-01' });
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;

    const links = [...el.querySelectorAll('nav a')].map((a) => a.textContent?.trim());
    expect(links).toEqual(['Mon carnet', 'Découvrir', 'Piano', 'Micro', 'Mes fichiers', 'Notifications', 'Amis']);
    expect(el.querySelector('.account')?.textContent).toContain('Malak El');
    expect(el.querySelector('.avatar')?.textContent).toBe('ME');

    const menu = el.querySelector('.menu-btn') as HTMLButtonElement;
    expect(menu.getAttribute('aria-expanded')).toBe('false');
    menu.click();
    fixture.detectChanges();
    expect(menu.getAttribute('aria-expanded')).toBe('true');
    expect(el.querySelector('.sidebar')?.classList).toContain('open');
  });

  it('affiche le nombre de notifications non lues sur le lien et un point sur le bouton Menu', () => {
    localStorage.setItem('gpc_token', 'faux-token');
    const fixture = TestBed.createComponent(AppComponent);
    fixture.detectChanges();
    http.expectOne('/api/users/me').flush({ id: '1', name: 'Malak', email: 'm@example.com', createdAt: '2026-01-01' });
    http.expectOne('/api/notifications').flush({ unread: 3, items: [] });
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    const link = [...el.querySelectorAll('nav a')].find((a) => a.textContent?.includes('Notifications'))!;
    expect(link.querySelector('.count-badge')?.textContent).toContain('3');
    expect(link.textContent).toContain('non lue(s)');
    expect(el.querySelector('.menu-btn .menu-dot')).not.toBeNull();
  });

  it('sans token, affiche Connexion et ne demande pas le profil', () => {
    const fixture = TestBed.createComponent(AppComponent);
    fixture.detectChanges();

    expect(fixture.nativeElement.textContent).toContain('Connexion');
    http.expectNone('/api/users/me');
  });
});
