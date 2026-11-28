/*
 * Fonctions pures des notifications, testables sans MongoDB.
 * Une notification n'est pas stockée : elle est calculée à partir des
 * invitations en attente et du journal d'activité (partages avec moi,
 * commentaires sur mes pistes). Seule la date de lecture est enregistrée.
 */
import { isStillVisible } from "../activity/logic.js";

export const MAX_NOTIFICATIONS = 20;

/** Notification « X vous invite », depuis une invitation en attente. */
export function fromFriendRequest(request) {
  return {
    id: `fr:${String(request._id)}`,
    type: "friend_request",
    at: request.createdAt,
    user: { id: String(request.requester?._id ?? request.requester), name: request.requester?.name ?? "Utilisateur inconnu" },
    track: null,
  };
}

/** Notification « X vous a partagé » ou « X a commenté », depuis le journal d'activité. */
export function fromActivity(activity) {
  return {
    id: `ac:${String(activity._id)}`,
    type: activity.type,
    at: activity.createdAt,
    user: { id: String(activity.actor?._id ?? activity.actor), name: activity.actor?.name ?? "Utilisateur inconnu" },
    track: {
      id: String(activity.track._id),
      title: activity.track.title,
      projectId: activity.track.projectId ? String(activity.track.projectId) : null,
    },
  };
}

/** Une notification est non lue si elle est arrivée après la dernière ouverture. */
export function isUnread(at, seenAt) {
  if (!seenAt) return true;
  return new Date(at).getTime() > new Date(seenAt).getTime();
}

/**
 * Construit la liste : invitations en attente et événements encore valables
 * (piste existante, toujours partagée, commentaire non supprimé), des plus
 * récents aux plus anciens, avec `unread` et le nombre de non lues.
 */
export function buildNotifications(requests, activities, me, seenAt, limit = MAX_NOTIFICATIONS) {
  const items = [
    ...requests.map(fromFriendRequest),
    ...activities.filter((a) => isStillVisible(a, me)).map(fromActivity),
  ]
    .sort((a, b) => new Date(b.at).getTime() - new Date(a.at).getTime())
    .slice(0, limit)
    .map((n) => ({ ...n, unread: isUnread(n.at, seenAt) }));
  return { unread: items.filter((n) => n.unread).length, items };
}
