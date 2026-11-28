/** Visibility of a track: private (default) or public (searchable by everyone). */
export type TrackVisibility = 'private' | 'public';

/** Audio track metadata returned by the API. */
export interface Track {
  id: string;
  ownerId?: string;
  /** Only present in the public listing (GET /api/tracks/public). */
  ownerName?: string;
  title: string;
  originalName: string;
  mimeType: string;
  size: number;
  visibility: TrackVisibility;
  /** Ids of the friends this track is shared with (only sent to the owner). */
  sharedWith?: string[];
  /** Music Diary: project this track is a version of (null for a simple file). */
  projectId?: string | null;
  /** Music Diary: 1 for V1, 2 for V2… */
  versionNumber?: number | null;
  /** Music Diary: short note of the musician (only sent to the owner). */
  note?: string;
  /** Mix: id of the version this one was recorded over (V2 = V1 + piano). */
  baseVersionId?: string | null;
  /** Music Diary: title of the project, in Discover. */
  projectTitle?: string | null;
  createdAt: string;
}
