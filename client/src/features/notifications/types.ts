// 1:1 with the backend's NotificationLiveUpdateMessage (modules/notification's
// push package) — the STOMP ping payload, deliberately lightweight (NTF-3).
export interface NotificationLiveUpdate {
  notificationId: number;
  unreadCount: number;
}

// 1:1 with NTF-4's NotificationActorSummary — the bounded (<=3) actor list
// resolved to a display name server-side (no client-side user lookup).
export interface NotificationActorSummary {
  id: string;
  fullName: string;
}

// 1:1 with NotificationResponse (modules/notification's notification-api),
// including NTF-4's actors/entityTitle enrichment. entityType/entityId stay
// untyped strings, same as the backend entity — this module has no
// cross-domain concept of what a "SESSION" or "USER" id looks like beyond
// the string it's given.
//
// Every member is a routing key the backend actually emits: the session.*
// keys from SessionEventsConsumer (NTF-2), the user.friend_request.* keys
// from UserEventsConsumer (U13), the post.* keys from PostEventsConsumer (NTF-9). Adding a member here forces a
// getNotificationText case for it (CLIENT-NOTIF-4's exhaustiveness guard).
export type NotificationType =
  | 'session.comment.created'
  | 'session.participant.joined'
  | 'session.participant.left'
  | 'session.status.started'
  | 'session.join_request.created'
  | 'session.join_request.approved'
  | 'session.join_request.rejected'
  | 'session.invitation.created'
  // SESSION-66 / CLIENT-SESSION-49: a friend shared a session with the user.
  | 'session.share.created'
  // SESSION-GROUP-1 / CLIENT-GROUP-SESSION-3: a group session was created (or generated) for the user, or one they were told about or
  // joined was cancelled. Both carry the session id and the actor and no group id.
  | 'session.group.created'
  | 'session.group.cancelled'
  // SESSION-111 / CLIENT-SESSION-84: a session was scheduled that matches one of the user's reminders (entityType SESSION, entityId the
  // session id). The text is a fixed sentence that names no one, so a row shows the same line whatever actor or title it carries.
  | 'session.reminder.matched'
  // SESSION-24 / CLIENT-SESSION-21: fired on every successful updateSession call, regardless of
  // which field changed — field-agnostic by design, hence the generic text below.
  | 'session.details.updated'
  // SESSION-GL-63 / CLIENT-GL-51: a result was changed in a session the user takes part in.
  | 'session.record.changed'
  // SESSION-72 / SESSION-88 / CLIENT-SESSION-54: a player asked you to confirm a ranked game (prepared, proposed, or again after an edit).
  | 'session.record.verification_requested'
  // SESSION-96 / CLIENT-NOTIF-8: someone liked a session you created, or a comment you wrote in a session's thread. Likes aggregate
  // on one row per session, so the text counts with `actorCount` (see notificationText).
  | 'session.like.created'
  | 'session.comment_like.created'
  // post-impl B7 + NTF-9 / CLIENT-NOTIF-8: activity on a post (entityType POST, entityId the post id, no title). `post.comment.created` goes
  // to the owner and to earlier commenters alike, so its sentence is neutral; likes count with `actorCount`.
  | 'post.like.created'
  | 'post.comment.created'
  | 'post.comment.replied'
  | 'post.comment_like.created'
  | 'user.friend_request.created'
  | 'user.friend_request.accepted'
  // group-impl B31 / CLIENT-GROUP-FUND-3: a step of a group fund task, or a Treasurer handover (entityType GROUP, entityId the group id,
  // entityTitle the group's name; one row per recipient, group and type, so a row names no task, person or amount).
  | 'group.fund.task.assigned'
  | 'group.fund.task.done'
  | 'group.fund.task.declined'
  | 'group.fund.task.verified'
  | 'group.fund.task.rejected'
  | 'group.fund.task.cancelled'
  | 'group.fund.task.reminded'
  | 'group.fund.task.transferred'
  | 'group.fund.treasurer.assigned'
  // group-impl B21 / CLIENT-GROUP-NOTIF-1: join requests and invitations (entityType GROUP, entityId the group id, entityTitle the group's name;
  // one row per recipient, group and type). `group.join_request.rejected` and `group.invitation.declined` may carry a `message` (the reviewer's
  // or the invitee's reason, B36).
  | 'group.join_request.created'
  | 'group.join_request.approved'
  | 'group.join_request.rejected'
  | 'group.invitation.created'
  | 'group.invitation.pending_approval'
  | 'group.invitation.accepted'
  | 'group.invitation.declined'
  | 'group.invitation.declined_by_owner';

export interface Notification {
  id: number;
  type: NotificationType;
  entityType: string;
  entityId: string;
  actorIds: string[];
  actorCount: number;
  isRead: boolean;
  createdAt: string;
  updatedAt: string;
  actors: NotificationActorSummary[];
  entityTitle: string | null;
  // NTF-8 / CLIENT-NOTIF-7: a short text some notifications carry (<= 500 characters, user content,
  // shown as written). Only three types show one: `session.join_request.rejected` (the host's reason for
  // declining), `group.join_request.rejected` (the group reviewer's, B36) and `group.invitation.declined` (the invitee's).
  // Null (or absent from an older server) means no text.
  message?: string | null;
}
