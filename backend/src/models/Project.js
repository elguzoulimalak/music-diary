import mongoose from "mongoose";

/*
 * Music Diary : un projet musical regroupe les versions successives d'un
 * morceau (V1, V2, V3…). Chaque version est une piste (Track) qui pointe vers
 * son projet avec `projectId` et porte un numéro `versionNumber`.
 * - status : "idea" (Idée), "in_progress" (En cours) ou "done" (Terminé) ;
 * - genre : texte libre et facultatif (ex. « Pop », « Rap »).
 * Le projet lui-même est toujours privé : seule une version peut être publiée.
 */
const schema = new mongoose.Schema(
  {
    ownerId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },
    title: { type: String, required: true, trim: true, maxlength: 100 },
    status: {
      type: String,
      enum: ["idea", "in_progress", "done"],
      default: "idea",
    },
    genre: { type: String, trim: true, maxlength: 40, default: null },
  },
  { timestamps: true },
);

// Liste « Mon carnet » : les projets d'un utilisateur, les plus récents d'abord.
schema.index({ ownerId: 1, updatedAt: -1 });

/** Objet envoyé au frontend : `_id` devient `id`. */
schema.methods.toPublic = function () {
  return {
    id: this.id,
    title: this.title,
    status: this.status,
    genre: this.genre ?? null,
    createdAt: this.createdAt,
    updatedAt: this.updatedAt,
  };
};

export const Project = mongoose.model("Project", schema);
