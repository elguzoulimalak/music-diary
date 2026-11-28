import mongoose from "mongoose";
import { Favorite } from "../models/Favorite.js";
import { Track } from "../models/Track.js";
import { readableTrackFilter } from "../tracks/query.js";
import { MAX_FAVORITES, splitFavorites } from "./logic.js";

/** Déclare les routes des favoris (❤ sur les pistes publiques ou partagées avec moi). */
export function registerFavoriteRoutes(app, auth) {
  /** Mes favoris encore accessibles, du plus récent au plus ancien. */
  app.get("/api/favorites", auth, async (req, res, next) => {
    try {
      const me = req.auth.sub;
      const favorites = await Favorite.find({ user: me })
        .sort({ createdAt: -1 })
        .limit(MAX_FAVORITES)
        .populate({
          path: "track",
          select: "-storedName",
          populate: [
            { path: "ownerId", select: "name" },
            { path: "projectId", select: "title" },
          ],
        })
        .lean();
      const { items, lostIds } = splitFavorites(favorites, me);
      if (lostIds.length) {
        // Accès perdu (piste supprimée, redevenue privée ou plus partagée) : le favori disparaît.
        await Favorite.deleteMany({ _id: { $in: lostIds }, user: me });
        console.log(`[favorites] ${lostIds.length} favori(s) sans accès supprimé(s) pour ${me}`);
      }
      console.log(`[favorites] ${items.length} favori(s) envoyé(s) à ${me}`);
      res.json({ items });
    } catch (error) {
      console.error("[favorites] Erreur de lecture", error);
      next(error);
    }
  });

  /** Ajoute une piste à mes favoris (idempotent). */
  app.put("/api/tracks/:id/favorite", auth, async (req, res, next) => {
    try {
      const me = req.auth.sub;
      const { id } = req.params;
      if (!mongoose.isValidObjectId(id)) return res.status(404).json({ message: "Piste inconnue" });
      const track = await Track.findOne(readableTrackFilter(id, me)).select("ownerId").lean();
      if (!track) {
        console.warn(`[favorites] Favori refusé : piste ${id} inconnue ou inaccessible pour ${me}`);
        return res.status(404).json({ message: "Piste inconnue" });
      }
      if (String(track.ownerId) === String(me)) {
        console.warn(`[favorites] Favori refusé : ${me} est le propriétaire de ${id}`);
        return res.status(400).json({ message: "Vos propres morceaux sont déjà dans votre carnet" });
      }
      await Favorite.updateOne({ user: me, track: id }, { $setOnInsert: { user: me, track: id } }, { upsert: true });
      console.log(`[favorites] Piste ${id} ajoutée aux favoris de ${me}`);
      res.json({ trackId: id, favorite: true });
    } catch (error) {
      console.error("[favorites] Erreur d'ajout", error);
      next(error);
    }
  });

  /** Retire une piste de mes favoris (possible même si l'accès a été perdu). */
  app.delete("/api/tracks/:id/favorite", auth, async (req, res, next) => {
    try {
      const me = req.auth.sub;
      const { id } = req.params;
      if (!mongoose.isValidObjectId(id)) return res.status(404).json({ message: "Piste inconnue" });
      await Favorite.deleteOne({ user: me, track: id });
      console.log(`[favorites] Piste ${id} retirée des favoris de ${me}`);
      res.status(204).end();
    } catch (error) {
      console.error("[favorites] Erreur de retrait", error);
      next(error);
    }
  });
}
