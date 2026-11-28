import mongoose from "mongoose";
import { Comment } from "../models/Comment.js";
import { Track } from "../models/Track.js";
import { User } from "../models/User.js";
import { readableTrackFilter } from "../tracks/query.js";
import { recordActivity } from "../activity/record.js";
import { MAX_COMMENTS, canDeleteComment, parseCommentText, toPublicComment } from "./logic.js";

/**
 * Renvoie la piste si l'utilisateur peut la lire (propriétaire, publique ou
 * partagée avec lui), sinon null. C'est la même règle que pour écouter l'audio.
 */
async function findReadableTrack(id, me) {
  if (!mongoose.isValidObjectId(id)) return null;
  return Track.findOne(readableTrackFilter(id, me)).select("ownerId title").lean();
}

/** Déclare les routes des commentaires sur une piste. */
export function registerCommentRoutes(app, auth) {
  /** Commentaires d'une piste, du plus ancien au plus récent. */
  app.get("/api/tracks/:id/comments", auth, async (req, res, next) => {
    try {
      const me = req.auth.sub;
      const track = await findReadableTrack(req.params.id, me);
      if (!track) {
        console.warn(`[comments] Lecture refusée ou piste inconnue : ${req.params.id} pour ${me}`);
        return res.status(404).json({ message: "Piste inconnue" });
      }
      const comments = await Comment.find({ track: track._id })
        .sort({ createdAt: 1 })
        .limit(MAX_COMMENTS)
        .populate("author", "name")
        .lean();
      console.log(`[comments] ${comments.length} commentaire(s) envoyé(s) pour ${track._id}`);
      res.json({ items: comments.map((c) => toPublicComment(c, track, me)) });
    } catch (error) {
      console.error("[comments] Erreur de lecture", error);
      next(error);
    }
  });

  /** Ajoute un commentaire. Corps : { "text": "…" } (1 à 500 caractères). */
  app.post("/api/tracks/:id/comments", auth, async (req, res, next) => {
    try {
      const me = req.auth.sub;
      const parsed = parseCommentText(req.body?.text);
      if (parsed.error) {
        console.warn(`[comments] Commentaire refusé : ${parsed.error}`);
        return res.status(400).json({ message: parsed.error });
      }
      const track = await findReadableTrack(req.params.id, me);
      if (!track) {
        console.warn(`[comments] Écriture refusée ou piste inconnue : ${req.params.id} pour ${me}`);
        return res.status(404).json({ message: "Piste inconnue" });
      }
      const comment = await Comment.create({ track: track._id, author: me, text: parsed.text });
      const author = await User.findById(me).select("name").lean();
      console.log(`[comments] Commentaire ${comment.id} ajouté sur ${track._id} par ${me}`);
      // Le propriétaire voit « X a commenté votre piste » dans son fil.
      if (String(track.ownerId) !== String(me)) {
        await recordActivity({
          actor: me,
          type: "track_commented",
          track: track._id,
          target: track.ownerId,
          comment: comment._id,
        });
      }
      res.status(201).json(
        toPublicComment({ ...comment.toObject(), author: { _id: me, name: author?.name } }, track, me),
      );
    } catch (error) {
      console.error("[comments] Erreur d'ajout", error);
      next(error);
    }
  });

  /** Supprime un commentaire : son auteur, ou le propriétaire de la piste. */
  app.delete("/api/tracks/:id/comments/:commentId", auth, async (req, res, next) => {
    try {
      const me = req.auth.sub;
      const { id, commentId } = req.params;
      if (!mongoose.isValidObjectId(id) || !mongoose.isValidObjectId(commentId)) {
        return res.status(404).json({ message: "Commentaire inconnu" });
      }
      const [comment, track] = await Promise.all([
        Comment.findOne({ _id: commentId, track: id }).lean(),
        Track.findById(id).select("ownerId").lean(),
      ]);
      if (!comment || !track) {
        console.warn(`[comments] Suppression impossible : ${commentId} introuvable sur ${id}`);
        return res.status(404).json({ message: "Commentaire inconnu" });
      }
      if (!canDeleteComment(comment, track, me)) {
        console.warn(`[comments] Suppression refusée : ${me} n'est ni l'auteur ni le propriétaire`);
        return res.status(403).json({ message: "Vous ne pouvez supprimer que vos commentaires ou ceux reçus sur vos pistes" });
      }
      await Comment.deleteOne({ _id: commentId });
      console.log(`[comments] Commentaire ${commentId} supprimé par ${me}`);
      res.status(204).end();
    } catch (error) {
      console.error("[comments] Erreur de suppression", error);
      next(error);
    }
  });
}
