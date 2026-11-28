import mongoose from "mongoose";

/*
 * Favori : `user` a mis un cœur sur `track` (piste publique ou partagée avec lui).
 * Le droit d'accès n'est pas copié ici : il est revérifié à chaque lecture,
 * donc un favori disparaît dès que la piste redevient privée ou n'est plus partagée.
 */
const schema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    track: { type: mongoose.Schema.Types.ObjectId, ref: "Track", required: true },
  },
  { timestamps: { createdAt: true, updatedAt: false } },
);

// Un seul favori par utilisateur et par piste ; la liste est lue par utilisateur.
schema.index({ user: 1, track: 1 }, { unique: true });
schema.index({ user: 1, createdAt: -1 });

export const Favorite = mongoose.model("Favorite", schema);
