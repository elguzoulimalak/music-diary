/*
 * Fonctions pures des commentaires, testables sans MongoDB.
 */

export const MAX_COMMENT_LENGTH = 500;
export const MAX_COMMENTS = 100;

/** Valide le texte : obligatoire, 500 caractères au plus. Renvoie { text } ou { error }. */
export function parseCommentText(value) {
  if (typeof value !== "string" || !value.trim()) return { error: "Le commentaire est vide" };
  const text = value.trim();
  if (text.length > MAX_COMMENT_LENGTH) {
    return { error: `Le commentaire dépasse ${MAX_COMMENT_LENGTH} caractères` };
  }
  return { text };
}

/** Peut-on supprimer ce commentaire ? Son auteur, ou le propriétaire de la piste. */
export function canDeleteComment(comment, track, me) {
  const authorId = String(comment.author?._id ?? comment.author);
  return authorId === String(me) || String(track.ownerId) === String(me);
}

/** Forme envoyée au frontend, avec `canDelete` calculé pour l'utilisateur connecté. */
export function toPublicComment(comment, track, me) {
  return {
    id: String(comment._id),
    text: comment.text,
    createdAt: comment.createdAt,
    author: {
      id: String(comment.author?._id ?? comment.author),
      name: comment.author?.name ?? "Utilisateur inconnu",
    },
    canDelete: canDeleteComment(comment, track, me),
  };
}
