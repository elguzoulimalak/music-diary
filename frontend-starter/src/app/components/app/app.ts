import { Component, computed, inject, signal } from '@angular/core';
import { NavigationEnd, Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { AuthService } from '../../shared/services/auth.service';
import { NotificationService } from '../../shared/services/notification.service';

/** One entry of the main navigation; `icon` is the path of a 24×24 line icon. */
interface NavLink {
  path: string;
  label: string;
  icon: string;
}

@Component({
  selector: 'app-root',
  imports: [RouterLink, RouterLinkActive, RouterOutlet],
  templateUrl: './app.html',
  styleUrl: './app.css',
})
export class AppComponent {
  readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  /** Badge of the « Notifications » link (number of unread notifications). */
  readonly notifications = inject(NotificationService);

  readonly links: NavLink[] = [
    { path: '/notebook', label: 'Mon carnet', icon: 'M5 4h11a3 3 0 0 1 3 3v13H8a3 3 0 0 1-3-3V4zm0 13a3 3 0 0 1 3-3h11M9 8h6' },
    { path: '/discover', label: 'Découvrir', icon: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zm3.5 5.5-2 5-5 2 2-5 5-2z' },
    { path: '/piano', label: 'Piano', icon: 'M3 5h18v14H3zM8 5v8M12 5v8M16 5v8M8 13v6M12 13v6M16 13v6' },
    { path: '/micro', label: 'Micro', icon: 'M12 3a3 3 0 0 0-3 3v6a3 3 0 0 0 6 0V6a3 3 0 0 0-3-3zM5 11a7 7 0 0 0 14 0M12 18v3M8 21h8' },
    { path: '/tracks', label: 'Mes fichiers', icon: 'M9 18V6l11-2v12M9 18a3 3 0 1 1-6 0 3 3 0 0 1 6 0zm11-2a3 3 0 1 1-6 0 3 3 0 0 1 6 0z' },
    { path: '/notifications', label: 'Notifications', icon: 'M6 16V11a6 6 0 0 1 12 0v5l2 2H4l2-2zM10 20a2 2 0 0 0 4 0' },
    { path: '/friends', label: 'Amis', icon: 'M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8zm-7 10a7 7 0 0 1 14 0M17 3.5a4 4 0 0 1 0 7.5M22 21a7 7 0 0 0-4-6.3' },
  ];

  /** Phone menu, opened by the « Menu » button. */
  readonly menuOpen = signal(false);

  readonly initials = computed(() =>
    (this.auth.currentUser()?.name ?? '')
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((word) => word[0].toUpperCase())
      .join(''),
  );

  constructor() {
    // Après un rechargement, seul le token est relu depuis localStorage :
    // on recharge le profil pour que currentUser soit de nouveau disponible.
    // Un token expiré renvoie 401, que l'intercepteur traite (déconnexion + /login).
    if (this.auth.isAuthenticated() && !this.auth.currentUser()) {
      this.auth.profile().subscribe({ error: () => undefined });
    }
    if (this.auth.isAuthenticated()) this.notifications.refresh();
    // Close the phone menu after each navigation.
    this.router.events.subscribe((event) => {
      if (event instanceof NavigationEnd) {
        this.menuOpen.set(false);
        // The badge is refreshed after each page change (new invitation, share or comment).
        if (this.auth.isAuthenticated()) this.notifications.refresh();
      }
    });
  }

  logout(): void {
    this.menuOpen.set(false);
    this.auth.logout();
    void this.router.navigateByUrl('/login');
  }
}
