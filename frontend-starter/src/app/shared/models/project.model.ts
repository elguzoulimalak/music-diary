import { Track } from './track.model';

/** Status of a musical project. */
export type ProjectStatus = 'idea' | 'in_progress' | 'done';

export const PROJECT_STATUSES: { value: ProjectStatus; label: string }[] = [
  { value: 'idea', label: 'Idée' },
  { value: 'in_progress', label: 'En cours' },
  { value: 'done', label: 'Terminé' },
];

export function statusLabel(status: ProjectStatus): string {
  return PROJECT_STATUSES.find((s) => s.value === status)?.label ?? status;
}

/** A version of a project: an audio track with a number (V1, V2…) and a note. */
export type Version = Track & { versionNumber: number; note: string };

/** Project as returned after a creation or a change. */
export interface Project {
  id: string;
  title: string;
  status: ProjectStatus;
  genre: string | null;
  createdAt: string;
  updatedAt: string;
}

/** Project in « Mon carnet »: with its number of versions and its latest version. */
export interface ProjectSummary extends Project {
  versionCount: number;
  latestVersion: Version | null;
}

/** Project page: the project and the history of its versions (V1 first). */
export interface ProjectDetail extends Project {
  versions: Version[];
}

/** « Nuit à Sophia · V3 », or just the title for a simple file. */
export function versionLabel(track: Pick<Track, 'title' | 'versionNumber' | 'projectTitle'>): string {
  if (!track.versionNumber) return track.title;
  return track.projectTitle ? `${track.projectTitle} · V${track.versionNumber}` : `V${track.versionNumber}`;
}
