import i18next from 'i18next';
import type { Notification } from './types';

export interface NotificationTextSegment {
  text: string;
  /** Bold only the actor name(s) and the entity title — never a fallback like "Someone"/"your session". */
  bold: boolean;
}

/**
 * Maps a notification's raw `type` (the backend's routing-key string, e.g.
 * `session.comment.created`) plus its NTF-4 enrichment (`actors`,
 * `entityTitle`) to a list of display segments — bold only on the actor
 * name(s) and the entity title, plain everywhere else (per the mockup:
 * "text-bold on actor fullname and entityTitle only"). `NotificationRow`
 * renders each segment; `bold` never applies to a fallback phrase ("Someone",
 * "your session") since neither is real data.
 *
 * Known types come from two backend consumers: the `session.*` keys from
 * `SessionEventsConsumer` (NTF-2) and the `user.friend_request.*` keys from
 * `UserEventsConsumer` (U13). Anything else falls back to a generic sentence
 * rather than crashing or rendering blank, so the dropdown degrades gracefully
 * the moment a new producer ships. That graceful degradation is deliberate but
 * it is *not* free: it hid `session.status.started` and `session.participant.left`
 * rendering as "You have a new notification" from the day each shipped, which
 * is what CLIENT-NOTIF-3 fixed. The default branch therefore also warns in dev
 * — silent degradation is exactly how this recurs. When a new routing key is
 * added backend-side (post-impl B7, group-impl B21 are still queued to add
 * some), its case belongs here in the same change.
 *
 * "and N others" is derived from `actors.length` (the bounded, deduped list
 * of *distinct* actors), never `actorCount` (total matched events — the
 * backend's own doc: "may exceed actorIds.size()" when the same actor
 * repeats). A single actor triggering repeat events must not read as
 * "Alice and 2 others" when there's only ever been Alice.
 *
 * CLIENT-I18N-5: every fragment below is now `enums:notifications.*` — a plain function, not a
 * component, so it reads the i18next singleton directly rather than via `useTranslation()` (same
 * pattern as `shared/lib/relativeTime.ts`, this file's sole caller `NotificationRow` still has no
 * `useTranslation()` subscription of its own, same as it already didn't for `relativeTime`).
 */
export function getNotificationText(notification: Notification): NotificationTextSegment[] {
  const actor = actorSegment(notification);
  const entity = entitySegment(notification);

  switch (notification.type) {
    case 'session.comment.created':
      return [actor, plain(i18next.t('enums:notifications.sessionCommentCreated')), entity];
    case 'session.participant.joined':
      return [actor, plain(i18next.t('enums:notifications.sessionParticipantJoined')), entity];
    case 'session.participant.left':
      return [actor, plain(i18next.t('enums:notifications.sessionParticipantLeft')), entity];
    // SESSION-18 passes `actorId = null` (a scheduled job made this transition,
    // not a user), so `actors` is always empty here. Deliberately does not use
    // `actor` — actorSegment would render the bold-suppressed 'Someone' and read
    // as if a person started the session.
    case 'session.status.started':
      return [entity, plain(i18next.t('enums:notifications.sessionStatusStarted'))];
    case 'session.join_request.created':
      return [actor, plain(i18next.t('enums:notifications.sessionJoinRequestCreated')), entity];
    case 'session.join_request.approved':
      return [
        plain(i18next.t('enums:notifications.sessionJoinRequestApprovedPrefix')),
        entity,
        plain(i18next.t('enums:notifications.sessionJoinRequestApprovedSuffix')),
      ];
    case 'session.join_request.rejected':
      return [
        plain(i18next.t('enums:notifications.sessionJoinRequestRejectedPrefix')),
        entity,
        plain(i18next.t('enums:notifications.sessionJoinRequestRejectedSuffix')),
      ];
    case 'session.invitation.created':
      return [actor, plain(i18next.t('enums:notifications.sessionInvitationCreated')), entity];
    // CLIENT-GROUP-SESSION-3: '{name} created {session}' / '{name} cancelled {session}' (no group name: the notification carries no group id).
    case 'session.group.created':
      return [actor, plain(i18next.t('enums:notifications.sessionGroupCreated')), entity];
    case 'session.group.cancelled':
      return [actor, plain(i18next.t('enums:notifications.sessionGroupCancelled')), entity];
    // SESSION-111 / CLIENT-SESSION-84 (owner, 2026-12-24): one fixed sentence, no bold part, no actor and no title (so no fallback either).
    case 'session.reminder.matched':
      return [plain(i18next.t('enums:notifications.sessionReminderMatched'))];
    // SESSION-66 / CLIENT-SESSION-49: '{name} shared {session} with you'; a share is not an invitation, so it never says invited.
    case 'session.share.created':
      return [
        actor,
        plain(i18next.t('enums:notifications.sessionShareCreatedPrefix')),
        entity,
        plain(i18next.t('enums:notifications.sessionShareCreatedSuffix')),
      ];
    // SESSION-96 / CLIENT-NOTIF-8: a like on a session you created, or on your comment in its thread. A like row aggregates the likes of
    // one session, so these count with `actorCount` ('Alice and 4 others liked ...').
    case 'session.like.created':
      return [likeActor(notification), plain(i18next.t('enums:notifications.sessionLikeCreated')), entity];
    case 'session.comment_like.created':
      return [likeActor(notification), plain(i18next.t('enums:notifications.sessionCommentLikeCreated')), entity];
    // post-impl B7 + NTF-9 / CLIENT-NOTIF-8: entityType is POST and a post has no title, so there is no entity segment.
    case 'post.like.created':
      return [likeActor(notification), plain(i18next.t('enums:notifications.postLikeCreated'))];
    case 'post.comment_like.created':
      return [likeActor(notification), plain(i18next.t('enums:notifications.postCommentLikeCreated'))];
    // The owner and every earlier commenter get `post.comment.created`, and a reply reaches its parent's author and the owner, so
    // neither sentence says whose post or comment it is.
    case 'post.comment.created':
      return [actor, plain(i18next.t('enums:notifications.postCommentCreated'))];
    case 'post.comment.replied':
      return [actor, plain(i18next.t('enums:notifications.postCommentReplied'))];
    // SESSION-24: deliberately field-agnostic — fires on any successful updateSession call.
    case 'session.record.changed':
      return [actor, plain(i18next.t('enums:notifications.sessionRecordChanged')), entity];
    // The server sends one event for a first ask and for a re-ask after an edit, so the wording is the same for both.
    case 'session.record.verification_requested':
      return [actor, plain(i18next.t('enums:notifications.sessionRecordVerificationRequested')), entity];
    case 'session.details.updated':
      return [actor, plain(i18next.t('enums:notifications.sessionDetailsUpdated')), entity];
    // U13 / CLIENT-NOTIF-5 — `entityType` is USER, not SESSION, so there is no
    // `entity` segment here: the text names only the other person. Both events
    // always carry a real actor (a self-request is rejected upstream), so
    // `actor` never degrades to the bold-suppressed 'Someone' in practice.
    case 'user.friend_request.created':
      return [actor, plain(i18next.t('enums:notifications.friendRequestCreated'))];
    case 'user.friend_request.accepted':
      return [actor, plain(i18next.t('enums:notifications.friendRequestAccepted'))];
    // CLIENT-GROUP-FUND-3: '{group} - a short sentence'. A fund row is on the group and merges the tasks of one type, so it names no
    // person, task or amount (owner, 2026-12-12); it opens the group's Fund tab.
    case 'group.fund.task.assigned':
    case 'group.fund.task.done':
    case 'group.fund.task.declined':
    case 'group.fund.task.rejected':
      return [groupSegment(notification), plain(i18next.t('enums:notifications.groupFundTaskWaiting'))];
    case 'group.fund.task.verified':
      return [groupSegment(notification), plain(i18next.t('enums:notifications.groupFundTaskVerified'))];
    case 'group.fund.task.cancelled':
      return [groupSegment(notification), plain(i18next.t('enums:notifications.groupFundTaskCancelled'))];
    case 'group.fund.task.reminded':
      return [groupSegment(notification), plain(i18next.t('enums:notifications.groupFundTaskReminded'))];
    case 'group.fund.task.transferred':
      return [groupSegment(notification), plain(i18next.t('enums:notifications.groupFundTaskTransferred'))];
    case 'group.fund.treasurer.assigned':
      return [groupSegment(notification), plain(i18next.t('enums:notifications.groupFundTreasurerAssigned'))];
    // CLIENT-GROUP-NOTIF-1 (group-impl B21): the join and invitation flow. The group's name comes from `entityTitle` (bold), the person from `actors`.
    case 'group.join_request.created':
      return [actor, plain(i18next.t('enums:notifications.groupJoinRequestCreated')), groupSegment(notification)];
    case 'group.join_request.approved':
      return [
        plain(i18next.t('enums:notifications.groupJoinRequestApprovedPrefix')),
        groupSegment(notification),
        plain(i18next.t('enums:notifications.groupJoinRequestApprovedSuffix')),
      ];
    case 'group.join_request.rejected':
      return [
        plain(i18next.t('enums:notifications.groupJoinRequestRejectedPrefix')),
        groupSegment(notification),
        plain(i18next.t('enums:notifications.groupJoinRequestRejectedSuffix')),
      ];
    case 'group.invitation.created':
      return [actor, plain(i18next.t('enums:notifications.groupInvitationCreated')), groupSegment(notification)];
    case 'group.invitation.pending_approval':
      return [
        actor,
        plain(i18next.t('enums:notifications.groupInvitationPendingApprovalPrefix')),
        groupSegment(notification),
        plain(i18next.t('enums:notifications.groupInvitationPendingApprovalSuffix')),
      ];
    case 'group.invitation.accepted':
      return [actor, plain(i18next.t('enums:notifications.groupInvitationAccepted')), groupSegment(notification)];
    case 'group.invitation.declined':
      return [actor, plain(i18next.t('enums:notifications.groupInvitationDeclined')), groupSegment(notification)];
    case 'group.invitation.declined_by_owner':
      return [
        plain(i18next.t('enums:notifications.groupInvitationDeclinedByOwnerPrefix')),
        groupSegment(notification),
        plain(i18next.t('enums:notifications.groupInvitationDeclinedByOwnerSuffix')),
      ];
    default: {
      // CLIENT-NOTIF-4 — compile-time exhaustiveness. Every `NotificationType`
      // handled above narrows `notification.type` to `never` here; add a member
      // to the union without a case and this assignment stops compiling, naming
      // the missing type in the error. This is the half of the guard that fails
      // the build rather than merely logging.
      const unhandled: never = notification.type;
      void unhandled;
      // ...and this is the half that can't be typed away. The union mirrors what
      // the backend emits *at this build*; a client deployed older than the
      // backend will still receive types it has never heard of, so the runtime
      // fallback below is correct behavior, not a safety net for the check above.
      //
      // The rendered text stays deliberately generic (see above), but a type
      // reaching this branch almost always means a backend routing key shipped
      // without its client case — the exact way `session.status.started` and
      // `session.participant.left` each went unnoticed until CLIENT-NOTIF-3.
      // Dev-only: never warn in production, where an unmapped type is a
      // degraded row, not something the user can act on.
      if (import.meta.env.DEV) {
        console.warn(
          `[notifications] no text mapping for type "${notification.type}" — rendering the generic fallback. ` +
            'A backend routing key has probably shipped without its case in getNotificationText.',
        );
      }
      return [plain(i18next.t('enums:notifications.fallback'))];
    }
  }
}

/** Convenience for tests/consumers that just need the plain concatenated sentence. */
export function notificationTextToString(segments: NotificationTextSegment[]): string {
  return segments.map((segment) => segment.text).join('');
}

function plain(text: string): NotificationTextSegment {
  return { text, bold: false };
}

/**
 * The actor of a like notification. Like rows keep one row per target for good, so the number of people comes from `actorCount` (each like
 * adds one, each unlike takes one off), not from the bounded `actors` list (at most 3 names). A count below the names shown (some
 * of those people took their like back) never reads as fewer than one person.
 */
function likeActor(notification: Notification): NotificationTextSegment {
  if (notification.actors.length === 0) {
    return plain(i18next.t('enums:notifications.someone'));
  }
  const primary = notification.actors[0]!.fullName;
  const othersCount = Math.max(notification.actorCount - 1, 0);
  const text =
    othersCount > 0
      ? i18next.t(othersCount > 1 ? 'enums:notifications.actorAndOthers' : 'enums:notifications.actorAndOneOther', {
          name: primary,
          count: othersCount,
        })
      : primary;
  return { text, bold: true };
}

function actorSegment(notification: Notification): NotificationTextSegment {
  if (notification.actors.length === 0) {
    return plain(i18next.t('enums:notifications.someone'));
  }
  const primary = notification.actors[0]!.fullName;
  const othersCount = notification.actors.length - 1;
  const text =
    othersCount > 0
      ? i18next.t(
          othersCount > 1 ? 'enums:notifications.actorAndOthers' : 'enums:notifications.actorAndOneOther',
          { name: primary, count: othersCount },
        )
      : primary;
  return { text, bold: true };
}

function entitySegment(notification: Notification): NotificationTextSegment {
  if (!notification.entityTitle) {
    return plain(i18next.t('enums:notifications.yourSession'));
  }
  return { text: `"${notification.entityTitle}"`, bold: true };
}

/** The group of a `GROUP` row: its name in bold, or a neutral word when the server sent no title. */
function groupSegment(notification: Notification): NotificationTextSegment {
  if (!notification.entityTitle) {
    return plain(i18next.t('enums:notifications.aGroup'));
  }
  return { text: notification.entityTitle, bold: true };
}
