/** Kind of notification: an invitation, a track shared with me, a comment on one of my tracks. */
export type NotificationType = 'friend_request' | 'track_shared' | 'track_commented';

/** One notification of GET /api/notifications. */
export interface AppNotification {
  id: string;
  type: NotificationType;
  at: string;
  unread: boolean;
  user: { id: string; name: string };
  track: { id: string; title: string; projectId: string | null } | null;
}

/** Response of GET /api/notifications. */
export interface NotificationList {
  unread: number;
  items: AppNotification[];
}
