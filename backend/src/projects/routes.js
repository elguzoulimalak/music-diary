import mongoose from "mongoose";
import { Project } from "../models/Project.js";
import { Track } from "../models/Track.js";
import { recordActivity } from "../activity/record.js";
import { parseVisibility } from "../tracks/query.js";
import {
  nextVersionNumber,
  parseNote,
  parseProjectFields,
  parseStatus,
  projectSummary,
  publicVersion,
} from "./logic.js";

/** Champs d'une piste nécessaires pour afficher une version. */
const VERSION_FIELDS = "projectId versionNumber title note baseVersionId originalName mimeType size visibility sharedWith createdAt";

/**
 * Déclare les routes des projets musicaux (Music Diary).
 * `upload` (Multer) et `removeUploadedFile` viennent de app.js : l'ajout d'une
 * version réutilise exactement l'upload de fichiers du prototype.
 * Un projet n'est visible que par son propriétaire. Les règles d'écoute
 * (privée, publique, partagée) restent celles des pistes.
 */
export function registerProjectRoutes(app, auth, { upload, removeUploadedFile }) {
  /** Trouve un projet de l'utilisateur, ou null (identifiant mal formé, inconnu, ou à quelqu'un d'autre). */
  async function findOwnProject(id, userId) {
    if (!mongoose.isValidObjectId(id)) return null;
    return Project.findOne({ _id: id, ownerId: userId });
  }

  /** Mon carnet : mes projets (filtre optionnel `status`) avec leur dernière version. */
  app.get("/api/projects", auth, async (req, res, next) => {
    try {
      const status = parseStatus(req.query.status, "");
      if (status === null) {
        console.warn(`[projects] Filtre de statut refusé : ${req.query.status}`);
        return res.status(400).json({ message: "Statut attendu : idea, in_progress ou done" });
      }
      const filter = status ? { ownerId: req.auth.sub, status } : { ownerId: req.auth.sub };
      const projects = await Project.find(filter).sort({ updatedAt: -1 }).lean();
      const versions = projects.length
        ? await Track.find({ projectId: { $in: projects.map((p) => p._id) } }).select(VERSION_FIELDS).lean()
        : [];
      console.log(`[projects] ${projects.length} projet(s), ${versions.length} version(s) pour ${req.auth.sub}`);
      res.json({ items: projects.map((p) => projectSummary(p, versions)) });
    } catch (error) {
      console.error("[projects] Erreur de lecture du carnet", error);
      next(error);
    }
  });

  /** Crée un projet : `{ title, status?, genre? }`. */
  app.post("/api/projects", auth, async (req, res, next) => {
    try {
      const parsed = parseProjectFields(req.body);
      if (parsed.error) {
        console.warn(`[projects] Création refusée : ${parsed.error}`);
        return res.status(400).json({ message: parsed.error });
      }
      const project = await Project.create({ ownerId: req.auth.sub, ...parsed.value });
      console.log(`[projects] Projet créé : ${project.id}`);
      res.status(201).json(project.toPublic());
    } catch (error) {
      console.error("[projects] Erreur de création", error);
      next(error);
    }
  });

  /** Mon projet : le projet et l'historique de ses versions (V1 d'abord). */
  app.get("/api/projects/:id", auth, async (req, res, next) => {
    try {
      const project = await findOwnProject(req.params.id, req.auth.sub);
      if (!project) {
        console.warn(`[projects] Projet introuvable ou interdit : ${req.params.id}`);
        return res.status(404).json({ message: "Projet inconnu" });
      }
      const versions = await Track.find({ projectId: project._id })
        .sort({ versionNumber: 1 })
        .select(VERSION_FIELDS)
        .lean();
      res.json({ ...project.toPublic(), versions: versions.map(publicVersion) });
    } catch (error) {
      console.error("[projects] Erreur de lecture d'un projet", error);
      next(error);
    }
  });

  /** Modifie le titre, le statut ou le genre. */
  app.patch("/api/projects/:id", auth, async (req, res, next) => {
    try {
      const parsed = parseProjectFields(req.body, { partial: true });
      if (parsed.error) {
        console.warn(`[projects] Modification refusée : ${parsed.error}`);
        return res.status(400).json({ message: parsed.error });
      }
      if (!mongoose.isValidObjectId(req.params.id)) return res.status(404).json({ message: "Projet inconnu" });
      const project = await Project.findOneAndUpdate(
        { _id: req.params.id, ownerId: req.auth.sub },
        { $set: parsed.value },
        { new: true, runValidators: true },
      );
      if (!project) {
        console.warn(`[projects] Modification impossible : ${req.params.id}`);
        return res.status(404).json({ message: "Projet inconnu" });
      }
      console.log(`[projects] Projet ${project.id} modifié`);
      res.json(project.toPublic());
    } catch (error) {
      console.error("[projects] Erreur de modification", error);
      next(error);
    }
  });

  /**
   * Supprime le projet. Ses versions ne sont pas effacées : elles redeviennent
   * des pistes simples, toujours visibles dans « Mes fichiers ».
   */
  app.delete("/api/projects/:id", auth, async (req, res, next) => {
    try {
      if (!mongoose.isValidObjectId(req.params.id)) return res.status(404).json({ message: "Projet inconnu" });
      const project = await Project.findOneAndDelete({ _id: req.params.id, ownerId: req.auth.sub });
      if (!project) {
        console.warn(`[projects] Suppression impossible : ${req.params.id}`);
        return res.status(404).json({ message: "Projet inconnu" });
      }
      await Track.updateMany(
        { projectId: project._id, ownerId: req.auth.sub },
        { $set: { projectId: null, versionNumber: null } },
      );
      console.log(`[projects] Projet ${project.id} supprimé, versions détachées`);
      res.status(204).end();
    } catch (error) {
      console.error("[projects] Erreur de suppression", error);
      next(error);
    }
  });

  /**
   * Ajoute une version : multipart `audio` (fichier), `title?`, `note?`, `visibility?`
   * et `baseVersionId?` (mélange : la version jouée en fond pendant l'enregistrement).
   * Le numéro est calculé par le serveur (dernière version + 1) et le titre par
   * défaut est « V2 », « V3 »… La version est privée par défaut.
   */
  app.post("/api/projects/:id/versions", auth, upload.single("audio"), async (req, res, next) => {
    try {
      if (!req.file) {
        console.warn(`[projects] Version sans fichier par ${req.auth.sub}`);
        return res.status(400).json({ message: "Fichier audio requis" });
      }
      const visibility = parseVisibility(req.body.visibility, "private");
      const note = parseNote(req.body.note);
      const error = !visibility ? 'Visibilité attendue : "public" ou "private"' : note.error;
      if (error) {
        console.warn(`[projects] Version refusée : ${error}`);
        await removeUploadedFile(req.file);
        return res.status(400).json({ message: error });
      }

      const project = await findOwnProject(req.params.id, req.auth.sub);
      if (!project) {
        console.warn(`[projects] Version pour un projet inconnu : ${req.params.id}`);
        await removeUploadedFile(req.file);
        return res.status(404).json({ message: "Projet inconnu" });
      }

      // Mélange : la version de base doit être une version de CE projet, à
      // l'utilisateur connecté. Sinon on refuse, et le fichier reçu est supprimé.
      let baseVersionId = null;
      const base = req.body.baseVersionId;
      if (base) {
        const found = mongoose.isValidObjectId(base)
          ? await Track.findOne({ _id: base, projectId: project._id, ownerId: req.auth.sub }).select("_id")
          : null;
        if (!found) {
          console.warn(`[projects] Version de base refusée : ${base} pour le projet ${project.id}`);
          await removeUploadedFile(req.file);
          return res.status(400).json({ message: "Version de base inconnue dans ce projet" });
        }
        baseVersionId = found._id;
      }

      const existing = await Track.find({ projectId: project._id }).select("versionNumber").lean();
      const versionNumber = nextVersionNumber(existing);
      const title = (req.body.title ?? "").trim().slice(0, 100) || `V${versionNumber}`;
      const track = await Track.create({
        ownerId: req.auth.sub,
        title,
        originalName: req.file.originalname,
        storedName: req.file.filename,
        mimeType: req.file.mimetype,
        size: req.file.size,
        visibility,
        projectId: project._id,
        versionNumber,
        note: note.value,
        baseVersionId,
      });
      // Le projet remonte en tête du carnet.
      await Project.updateOne({ _id: project._id }, { $set: { updatedAt: new Date() } });

      console.log(`[projects] Version V${versionNumber} ajoutée au projet ${project.id} : ${track.id}`);
      if (visibility === "public") {
        await recordActivity({ actor: req.auth.sub, type: "track_published", track: track.id });
      }
      res.status(201).json(track.toPublic());
    } catch (error) {
      console.error("[projects] Erreur d'ajout de version", error);
      if (req.file) await removeUploadedFile(req.file);
      next(error);
    }
  });
}
