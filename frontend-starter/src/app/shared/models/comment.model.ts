/** A comment left on a track or a project version (GET /api/tracks/:id/comments). */
export interface TrackComment {
  id: string;
  text: string;
  createdAt: string;
  author: { id: string; name: string };
  /** True for the comment's author and for the track owner. */
  canDelete: boolean;
}

/** Same limit as the server. */
export const MAX_COMMENT_LENGTH = 500;
