import { inject, Injectable } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { Project, ProjectDetail, ProjectStatus, ProjectSummary } from '../models/project.model';
import { Track, TrackVisibility } from '../models/track.model';

/** HTTP calls of Music Diary: projects and their versions. */
@Injectable({ providedIn: 'root' })
export class ProjectService {
  private readonly http = inject(HttpClient);

  /** My projects (« Mon carnet »), optionally filtered by status. */
  list(status: ProjectStatus | '' = '') {
    const params = status ? new HttpParams().set('status', status) : undefined;
    return this.http.get<{ items: ProjectSummary[] }>('/api/projects', { params });
  }

  create(project: { title: string; status?: ProjectStatus; genre?: string }) {
    return this.http.post<Project>('/api/projects', project);
  }

  get(id: string) {
    return this.http.get<ProjectDetail>(`/api/projects/${id}`);
  }

  update(id: string, changes: Partial<Pick<Project, 'title' | 'status' | 'genre'>>) {
    return this.http.patch<Project>(`/api/projects/${id}`, changes);
  }

  /** Deletes the project; its versions stay as simple files. */
  remove(id: string) {
    return this.http.delete<void>(`/api/projects/${id}`);
  }

  /** Adds a version (multipart upload, like a track), with upload progress events. */
  addVersion(id: string, file: File, fields: { title?: string; note?: string; visibility?: TrackVisibility; baseVersionId?: string } = {}) {
    const body = new FormData();
    body.append('audio', file);
    if (fields.title) body.append('title', fields.title);
    if (fields.note) body.append('note', fields.note);
    body.append('visibility', fields.visibility ?? 'private');
    // Mix: the version played in the background while recording (checked by the server).
    if (fields.baseVersionId) body.append('baseVersionId', fields.baseVersionId);
    return this.http.post<Track>(`/api/projects/${id}/versions`, body, { reportProgress: true, observe: 'events' });
  }

  /** Changes the note of a version. */
  updateNote(trackId: string, note: string) {
    return this.http.patch<Track>(`/api/tracks/${trackId}`, { note });
  }
}
