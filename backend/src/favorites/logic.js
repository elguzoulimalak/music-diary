/*
 * Fonctions pures des favoris, testables sans MongoDB.
 */

export const MAX_FAVORITES = 200;

/**
 * Un favori est encore valable si la piste existe, n'est pas à moi
 * et m'est toujours accessible : publique, ou partagée avec moi.
 */
export function isFavoriteAccessible(track, me) {
  if (!track || typeof track !== "object") return false;
  const ownerId = String(track.ownerId?._id ?? track.ownerId);
  if (ownerId === String(me)) return false;
  return track.visibility === "public" || (track.sharedWith ?? []).map(String).includes(String(me));
}

/** Même forme que les listes /tracks/public et /tracks/shared, avec la date du favori. */
export function toFavoriteItem(favorite) {
  const track = favorite.track;
  return {
    id: String(track._id),
    ownerId: String(track.ownerId?._id ?? track.ownerId),
    ownerName: track.ownerId?.name ?? "Utilisateur inconnu",
    title: track.title,
    originalName: track.originalName,
    mimeType: track.mimeType,
    size: track.size,
    visibility: track.visibility ?? "private",
    projectTitle: track.projectId?.title ?? null,
    versionNumber: track.versionNumber ?? null,
    createdAt: track.createdAt,
    favoritedAt: favorite.createdAt,
  };
}

/**
 * Sépare les favoris encore valables de ceux dont l'accès est perdu
 * (ceux-ci sont supprimés par la route).
 */
export function splitFavorites(favorites, me) {
  const kept = [];
  const lost = [];
  for (const f of favorites) (isFavoriteAccessible(f.track, me) ? kept : lost).push(f);
  return { items: kept.map(toFavoriteItem), lostIds: lost.map((f) => f._id) };
}
