import mongoose from "mongoose";

/*
 * Ce schéma conserve les métadonnées d'une piste. Le fichier audio lui-même
 * reste sur le disque ; storedName contient le nom technique utilisé côté
 * serveur et n'est jamais exposé par toPublic().
 */
const schema = new mongoose.Schema(
  {
    ownerId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },
    title: { type: String, required: true, trim: true },
    originalName: { type: String, required: true },
    storedName: { type: String, required: true, select: false },
    mimeType: { type: String, required: true },
    size: { type: Number, required: true, min: 0 },
    // TP4 : une piste est privée par défaut. Une piste publique peut être
    // recherchée, listée et écoutée par tous les utilisateurs connectés.
    visibility: {
      type: String,
      enum: ["private", "public"],
      default: "private",
      index: true,
    },
    // TP4 étape 2 : amis avec qui une piste privée est partagée.
    // Arrêter un partage retire simplement l'ami de ce tableau ($pull).
    sharedWith: {
      type: [{ type: mongoose.Schema.Types.ObjectId, ref: "User" }],
      default: [],
      index: true,
    },
    // Music Diary : une piste peut être une version d'un projet musical.
    // Sans projet, ces champs restent vides et la piste fonctionne comme avant.
    projectId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Project",
      default: null,
      index: true,
    },
    versionNumber: { type: Number, min: 1, default: null },
    // Note courte du musicien, ex. « Refaire le refrain avec une guitare ».
    note: { type: String, trim: true, maxlength: 280, default: "" },
    // Mélange : version sur laquelle cette version a été enregistrée
    // (ex. la V2 = la V1 + du piano). null si elle est partie de zéro.
    baseVersionId: { type: mongoose.Schema.Types.ObjectId, ref: "Track", default: null },
  },
  { timestamps: true },
);

// Cet index accélère la liste des pistes d'un utilisateur triées par date.
schema.index({ ownerId: 1, createdAt: -1 });
// Cet index sert la liste des pistes publiques triées des plus récentes aux plus anciennes.
schema.index({ visibility: 1, createdAt: -1 });

/**
 * Convertit un document Mongoose en objet sûr pour le frontend.
 * L'identifiant MongoDB devient la propriété simple `id` attendue par Angular.
 */
schema.methods.toPublic = function () {
  console.debug(`[track-model] Préparation de la piste publique ${this.id}`);
  return {
    id: this.id,
    ownerId: String(this.ownerId),
    title: this.title,
    originalName: this.originalName,
    mimeType: this.mimeType,
    size: this.size,
    visibility: this.visibility ?? "private",
    sharedWith: (this.sharedWith ?? []).map(String),
    projectId: this.projectId ? String(this.projectId) : null,
    versionNumber: this.versionNumber ?? null,
    note: this.note ?? "",
    baseVersionId: this.baseVersionId ? String(this.baseVersionId) : null,
    createdAt: this.createdAt,
  };
};

export const Track = mongoose.model("Track", schema);
