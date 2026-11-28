import { Component, OnDestroy, computed, inject, signal } from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { Observable } from 'rxjs';
import { ActivityItem } from '../../shared/models/activity.model';
import { FriendService } from '../../shared/services/friend.service';
import { FavoriteService } from '../../shared/services/favorite.service';
import { TrackFilters } from '../../shared/models/track-filters.model';
import { TrackFiltersComponent } from '../track-filters/track-filters';
import { Track } from '../../shared/models/track.model';
import { AuthService } from '../../shared/services/auth.service';
import { TrackService } from '../../shared/services/track.service';
import { versionLabel } from '../../shared/models/project.model';
import { PracticePlayerComponent } from '../practice-player/practice-player';
import { CommentsPanelComponent } from '../comments-panel/comments-panel';

const PAGE_SIZE = 10;
const ACTIVITY_SIZE = 8;

/** Which list is shown: public tracks, tracks friends shared with me, or my favorites. */
export type DiscoverTab = 'public' | 'shared' | 'favorites';

/**
 * TP4 : page « Découvrir ». Liste les pistes publiques de tous les
 * utilisateurs, des plus récentes aux plus anciennes, avec une recherche
 * par titre et la lecture audio.
 * TP4 étape 2 : onglet « Partagées avec moi » pour les pistes privées
 * que des amis ont partagées.
 * TP4 étape 3 : bloc « Activité de mes amis ».
 */
@Component({
  imports: [ReactiveFormsModule, RouterLink, TrackFiltersComponent, PracticePlayerComponent, CommentsPanelComponent],
  templateUrl: './discover-page.html',
  styleUrl: './discover-page.css',
})
export class DiscoverPageComponent implements OnDestroy {
  private readonly service = inject(TrackService);
  private readonly auth = inject(AuthService);
  private readonly friendService = inject(FriendService);
  private readonly favorites = inject(FavoriteService);

  readonly tab = signal<DiscoverTab>('public');
  readonly tracks = signal<Track[]>([]);
  readonly page = signal(1);
  readonly pages = signal(1);
  readonly total = signal(0);
  readonly loading = signal(false);
  readonly error = signal('');
  readonly search = new FormControl('', { nonNullable: true });
  readonly activeSearch = signal('');
  /** Advanced search filters (format, sort, owner). */
  readonly filters = signal<TrackFilters>({});
  /** True when a search or a filter narrows the list (for the empty message). */
  readonly hasCriteria = computed(() => {
    const f = this.filters();
    return !!(this.activeSearch() || f.format || f.owner);
  });

  readonly activity = signal<ActivityItem[]>([]);
  readonly activityLoading = signal(false);
  readonly activityError = signal('');

  readonly audioUrl = signal('');
  readonly playingId = signal<string | null>(null);
  /** False while the mini-player is paused: the equaliser on the row stops. */
  readonly isPlaying = signal(false);
  /** « Nuit à Sophia · V3 » for a project version, else the title. */
  readonly versionLabel = versionLabel;
  readonly playingTitle = signal('');
  readonly loadingAudioId = signal<string | null>(null);
  readonly playError = signal('');
  /** Track whose comments are open under its row (one at a time). */
  readonly commentsOpenId = signal<string | null>(null);
  /** Ids of my favorites, to fill the ❤ buttons. */
  readonly favoriteIds = signal<ReadonlySet<string>>(new Set());
  readonly favoriteBusyId = signal<string | null>(null);
  readonly favoriteError = signal('');

  constructor() {
    this.load();
    this.loadActivity();
    this.loadFavoriteIds();
  }

  /** Reads my favorites once, to know which ❤ are filled. */
  private loadFavoriteIds(): void {
    this.favorites.list().subscribe({
      next: (items) => this.favoriteIds.set(new Set(items.map((t) => t.id))),
      error: () => undefined, // the hearts simply stay empty
    });
  }

  isFavorite(track: Track): boolean {
    return this.favoriteIds().has(track.id);
  }

  /** ❤ / ♡ : adds or removes the track from my favorites. */
  toggleFavorite(track: Track): void {
    if (this.favoriteBusyId()) return;
    const wasFavorite = this.isFavorite(track);
    this.favoriteBusyId.set(track.id);
    this.favoriteError.set('');
    const request: Observable<unknown> = wasFavorite ? this.favorites.remove(track.id) : this.favorites.add(track.id);
    request.subscribe({
      next: () => {
        this.favoriteBusyId.set(null);
        this.favoriteIds.update((ids) => {
          const next = new Set(ids);
          if (wasFavorite) next.delete(track.id);
          else next.add(track.id);
          return next;
        });
        // In « Mes favoris », a removed favorite leaves the list.
        if (wasFavorite && this.tab() === 'favorites') {
          this.tracks.update((list) => list.filter((t) => t.id !== track.id));
          this.total.update((n) => Math.max(0, n - 1));
        }
      },
      error: (err: HttpErrorResponse) => {
        this.favoriteBusyId.set(null);
        if (err.status === 401) return;
        this.favoriteError.set(
          err.status === 404
            ? `« ${track.title} » n'est plus disponible : elle a été supprimée, rendue privée ou n'est plus partagée.`
            : (err.error?.message ?? 'Impossible de modifier vos favoris.'),
        );
      },
    });
  }

  /** Loads the friends activity feed (independent from the track list). */
  loadActivity(): void {
    this.activityLoading.set(true);
    this.activityError.set('');
    this.friendService.activity(ACTIVITY_SIZE).subscribe({
      next: (feed) => {
        this.activity.set(feed.items);
        this.activityLoading.set(false);
      },
      error: (err: HttpErrorResponse) => {
        this.activityLoading.set(false);
        if (err.status === 401) return;
        this.activityError.set(err.error?.message ?? "Impossible de charger l'activité de vos amis.");
      },
    });
  }

  /** Short sentence describing an activity event. */
  toggleComments(trackId: string): void {
    this.commentsOpenId.update((id) => (id === trackId ? null : trackId));
  }

  describe(item: ActivityItem): string {
    if (item.type === 'track_commented') return 'a commenté';
    return item.type === 'track_shared' ? 'vous a partagé' : 'a publié';
  }

  load(): void {
    this.loading.set(true);
    this.error.set('');
    if (this.tab() === 'favorites') {
      this.favorites.list().subscribe({
        next: (items) => {
          this.tracks.set(items);
          this.favoriteIds.set(new Set(items.map((t) => t.id)));
          this.pages.set(1);
          this.total.set(items.length);
          this.loading.set(false);
        },
        error: (err: HttpErrorResponse) => {
          this.error.set(err.error?.message ?? 'Impossible de charger vos favoris.');
          this.loading.set(false);
        },
      });
      return;
    }
    const request =
      this.tab() === 'shared'
        ? this.service.listShared(this.page(), PAGE_SIZE, this.activeSearch(), this.filters())
        : this.service.listPublic(this.page(), PAGE_SIZE, this.activeSearch(), this.filters());
    request.subscribe({
      next: (response) => {
        this.tracks.set(response.items);
        this.pages.set(response.pages);
        this.total.set(response.total);
        this.loading.set(false);
      },
      error: (err: HttpErrorResponse) => {
        this.error.set(err.error?.message ?? 'Impossible de charger les pistes.');
        this.loading.set(false);
      },
    });
  }

  /** Switches between public tracks and tracks shared with me. */
  selectTab(tab: DiscoverTab): void {
    if (this.tab() === tab) return;
    this.tab.set(tab);
    this.page.set(1);
    this.load();
  }

  /** Called by the advanced filters panel. */
  onFilters(filters: TrackFilters): void {
    this.filters.set(filters);
    this.page.set(1);
    this.load();
  }

  applySearch(): void {
    this.activeSearch.set(this.search.value.trim());
    this.page.set(1);
    this.load();
  }

  clearSearch(): void {
    this.search.setValue('');
    this.applySearch();
  }

  go(page: number): void {
    this.page.set(page);
    this.load();
  }

  /** True when the track belongs to the logged-in user. */
  isMine(track: Track): boolean {
    const me = this.auth.currentUser();
    return !!me && me.id === track.ownerId;
  }

  /** Plays a track; only its id and title are needed (list item or activity event). */
  /** Appelé par le lecteur quand le navigateur ne peut pas décoder le fichier. */
  onAudioError(): void {
    this.playError.set(`Le navigateur ne peut pas lire « ${this.playingTitle()} » (format non pris en charge ou fichier corrompu).`);
    this.playingId.set(null);
  }

  play(track: Pick<Track, 'id' | 'title'>): void {
    if (this.loadingAudioId()) return;
    this.playError.set('');
    this.loadingAudioId.set(track.id);
    this.service.audio(track.id).subscribe({
      next: (blob) => {
        this.loadingAudioId.set(null);
        const previousUrl = this.audioUrl();
        if (previousUrl) URL.revokeObjectURL(previousUrl);
        this.audioUrl.set(URL.createObjectURL(blob));
        this.playingId.set(track.id);
        this.playingTitle.set(track.title);
      },
      error: (err: HttpErrorResponse) => {
        this.loadingAudioId.set(null);
        if (err.status === 401) return; // géré par l'intercepteur
        this.playError.set(
          err.status === 404
            ? `« ${track.title} » n'est plus disponible : elle a été supprimée, rendue privée ou n'est plus partagée.`
            : `Impossible de charger « ${track.title} ». Réessayez.`,
        );
      },
    });
  }

  /** Closes the mini-player (× button): stops playback and frees the audio. */
  stop(): void {
    const url = this.audioUrl();
    if (url) URL.revokeObjectURL(url);
    this.audioUrl.set('');
    this.playingId.set(null);
    this.isPlaying.set(false);
  }

  formatDate(iso: string): string {
    return new Date(iso).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', year: 'numeric' });
  }

  ngOnDestroy(): void {
    const url = this.audioUrl();
    if (url) URL.revokeObjectURL(url);
  }
}
