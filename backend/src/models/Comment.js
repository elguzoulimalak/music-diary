import mongoose from "mongoose";

/*
 * Commentaire laissé sur une piste (ou une version de projet).
 * Qui peut le lire ou en écrire : le propriétaire de la piste, et toute
 * personne qui a encore accès à la piste (piste publique ou partagée avec elle).
 * Le droit est recalculé à chaque requête : si le partage est retiré,
 * l'ami ne voit plus les commentaires et ne peut plus en écrire.
 */
const schema = new mongoose.Schema(
  {
    track: { type: mongoose.Schema.Types.ObjectId, ref: "Track", required: true },
    author: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    text: { type: String, required: true, trim: true, maxlength: 500 },
  },
  { timestamps: { createdAt: true, updatedAt: false } },
);

// Les commentaires d'une piste sont lus du plus ancien au plus récent.
schema.index({ track: 1, createdAt: 1 });

export const Comment = mongoose.model("Comment", schema);
