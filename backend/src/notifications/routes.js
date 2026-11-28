import { Activity } from "../models/Activity.js";
import { Friendship } from "../models/Friendship.js";
import { User } from "../models/User.js";
import { MAX_NOTIFICATIONS, buildNotifications } from "./logic.js";

/** Déclare les routes des notifications (badge de la navigation). */
export function registerNotificationRoutes(app, auth) {
  /**
   * Mes notifications : invitations reçues, pistes partagées avec moi et
   * commentaires sur mes pistes, avec le nombre de non lues.
   */
  app.get("/api/notifications", auth, async (req, res, next) => {
    try {
      const me = req.auth.sub;
      const [user, requests, activities] = await Promise.all([
        User.findById(me).select("notificationsSeenAt").lean(),
        Friendship.find({ recipient: me, status: "pending" })
          .sort({ createdAt: -1 })
          .limit(MAX_NOTIFICATIONS)
          .populate("requester", "name")
          .lean(),
        Activity.find({ target: me, type: { $in: ["track_shared", "track_commented"] } })
          .sort({ createdAt: -1 })
          .limit(MAX_NOTIFICATIONS * 2)
          .populate("actor", "name")
          .populate("track", "title visibility sharedWith ownerId projectId")
          .populate("comment", "_id")
          .lean(),
      ]);
      if (!user) {
        console.warn(`[notifications] Utilisateur inconnu : ${me}`);
        return res.status(404).json({ message: "Utilisateur inconnu" });
      }
      const result = buildNotifications(requests, activities, me, user.notificationsSeenAt);
      console.log(`[notifications] ${result.items.length} notification(s), ${result.unread} non lue(s) pour ${me}`);
      res.json(result);
    } catch (error) {
      console.error("[notifications] Erreur de lecture", error);
      next(error);
    }
  });

  /** Marque toutes mes notifications comme lues (à l'ouverture de la page). */
  app.post("/api/notifications/read", auth, async (req, res, next) => {
    try {
      const user = await User.findByIdAndUpdate(req.auth.sub, { $set: { notificationsSeenAt: new Date() } });
      if (!user) {
        console.warn(`[notifications] Lecture impossible : utilisateur ${req.auth.sub} inconnu`);
        return res.status(404).json({ message: "Utilisateur inconnu" });
      }
      console.log(`[notifications] Notifications lues par ${req.auth.sub}`);
      res.status(204).end();
    } catch (error) {
      console.error("[notifications] Erreur de marquage", error);
      next(error);
    }
  });
}
