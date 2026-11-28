import { inject, Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { map } from 'rxjs';
import { Track } from '../models/track.model';

/** A favorite: a track of someone else (public or shared with me), with the date of the ❤. */
export type FavoriteTrack = Track & { favoritedAt: string };

/** HTTP operations for favorites (❤ on public tracks or tracks shared with me). */
@Injectable({ providedIn: 'root' })
export class FavoriteService {
  private readonly http = inject(HttpClient);

  /** My favorites that are still accessible, most recent first. */
  list() {
    return this.http.get<{ items: FavoriteTrack[] }>('/api/favorites').pipe(map((r) => r.items));
  }

  add(trackId: string) {
    return this.http.put<{ trackId: string; favorite: true }>(`/api/tracks/${trackId}/favorite`, {});
  }

  remove(trackId: string) {
    return this.http.delete<void>(`/api/tracks/${trackId}/favorite`);
  }
}
