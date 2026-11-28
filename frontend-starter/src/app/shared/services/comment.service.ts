import { inject, Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { map } from 'rxjs';
import { TrackComment } from '../models/comment.model';

/** HTTP operations for comments on a track (owner, or friends it is shared with). */
@Injectable({ providedIn: 'root' })
export class CommentService {
  private readonly http = inject(HttpClient);

  list(trackId: string) {
    return this.http.get<{ items: TrackComment[] }>(`/api/tracks/${trackId}/comments`).pipe(map((r) => r.items));
  }

  add(trackId: string, text: string) {
    return this.http.post<TrackComment>(`/api/tracks/${trackId}/comments`, { text: text.trim() });
  }

  remove(trackId: string, commentId: string) {
    return this.http.delete<void>(`/api/tracks/${trackId}/comments/${commentId}`);
  }
}
