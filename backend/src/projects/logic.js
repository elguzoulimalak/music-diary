/*
 * Music Diary : fonctions pures des projets musicaux (sans MongoDB).
 * Elles valident les entrées et préparent les réponses, ce qui permet de les
 * tester directement.
 */

/** Statuts d'un projet : Idée, En cours, Terminé. */
export const PROJECT_STATUSES = ["idea", "in_progress", "done"];
export const MAX_TITLE_LENGTH = 100;
export const MAX_GENRE_LENGTH = 40;
export const MAX_NOTE_LENGTH = 280;

/** Statut valide, ou null. `undefined` ou "" donnent la valeur par défaut fournie. */
export function parseStatus(value, fallback = null) {
  if (value === undefined || value === null || value === "") return fallback;
  return PROJECT_STATUSES.includes(value) ? value : null;
}

/**
 * Valide les champs d'un projet.
 * - `partial: false` (création) : le titre est obligatoire ;
 * - `partial: true` (modification) : seuls les champs présents sont validés.
 * Retourne `{ value }` (champs à enregistrer) ou `{ error }`.
 */
export function parseProjectFields(body = {}, { partial = false } = {}) {
  const value = {};

  if (body.title !== undefined || !partial) {
    const title = typeof body.title === "string" ? body.title.trim() : "";
    if (!title) return { error: "Titre du projet requis" };
    if (title.length > MAX_TITLE_LENGTH) return { error: `Titre limité à ${MAX_TITLE_LENGTH} caractères` };
    value.title = title;
  }

  if (body.status !== undefined) {
    const status = parseStatus(body.status);
    if (!status) return { error: `Statut attendu : ${PROJECT_STATUSES.join(", ")}` };
    value.status = status;
  }

  if (body.genre !== undefined) {
    if (body.genre !== null && typeof body.genre !== "string") return { error: "Genre invalide" };
    const genre = (body.genre ?? "").trim();
    if (genre.length > MAX_GENRE_LENGTH) return { error: `Genre limité à ${MAX_GENRE_LENGTH} caractères` };
    value.genre = genre || null;
  }

  if (partial && Object.keys(value).length === 0) return { error: "Rien à modifier" };
  return { value };
}

/** Note d'une version : texte de 280 caractères au plus. Retourne `{ value }` ou `{ error }`. */
export function parseNote(value) {
  if (value === undefined || value === null) return { value: "" };
  if (typeof value !== "string") return { error: "Note invalide" };
  const note = value.trim();
  if (note.length > MAX_NOTE_LENGTH) return { error: `Note limitée à ${MAX_NOTE_LENGTH} caractères` };
  return { value: note };
}

/** Numéro de la prochaine version : V1 pour un projet vide, sinon le plus grand + 1. */
export function nextVersionNumber(versions = []) {
  return versions.reduce((max, v) => Math.max(max, v.versionNumber ?? 0), 0) + 1;
}

/** Version (piste d'un projet) prête pour le frontend, depuis un document `lean()`. */
export function publicVersion(track) {
  return {
    id: String(track._id),
    projectId: String(track.projectId),
    versionNumber: track.versionNumber,
    title: track.title,
    note: track.note ?? "",
    baseVersionId: track.baseVersionId ? String(track.baseVersionId) : null,
    originalName: track.originalName,
    mimeType: track.mimeType,
    size: track.size,
    visibility: track.visibility ?? "private",
    sharedWith: (track.sharedWith ?? []).map(String),
    createdAt: track.createdAt,
  };
}

/**
 * Résumé d'un projet pour « Mon carnet » : nombre de versions et dernière version.
 * `versions` contient les pistes de tous les projets ; on garde celles de ce projet.
 */
export function projectSummary(project, versions) {
  const own = versions
    .filter((v) => String(v.projectId) === String(project._id))
    .sort((a, b) => a.versionNumber - b.versionNumber);
  const latest = own.at(-1);
  return {
    id: String(project._id),
    title: project.title,
    status: project.status,
    genre: project.genre ?? null,
    createdAt: project.createdAt,
    updatedAt: project.updatedAt,
    versionCount: own.length,
    latestVersion: latest ? publicVersion(latest) : null,
  };
}
