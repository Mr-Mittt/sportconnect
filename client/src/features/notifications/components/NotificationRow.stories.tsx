import type { Meta, StoryObj } from '@storybook/react-vite';
import type { Notification, NotificationType } from '../types';
import { NotificationRow } from './NotificationRow';

const baseNotification: Notification = {
  id: 1,
  type: 'session.comment.created',
  entityType: 'SESSION',
  entityId: '42',
  actorIds: ['actor-1'],
  actorCount: 1,
  isRead: false,
  createdAt: '2026-08-18T09:00:00Z',
  updatedAt: '2026-08-18T09:00:00Z',
  actors: [{ id: 'actor-1', fullName: 'Alice Nguyen' }],
  entityTitle: 'Friday Pickup Game',
};

const meta = {
  title: 'Notifications/NotificationRow',
  component: NotificationRow,
  args: {
    notification: baseNotification,
    onSelect: () => {},
  },
} satisfies Meta<typeof NotificationRow>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Unread: Story = {};

export const Read: Story = {
  args: { notification: { ...baseNotification, isRead: true } },
};

export const MultipleActors: Story = {
  args: {
    notification: {
      ...baseNotification,
      actors: [
        { id: 'a1', fullName: 'Alice Nguyen' },
        { id: 'a2', fullName: 'Bao Tran' },
        { id: 'a3', fullName: 'Chi Le' },
      ],
    },
  },
};

export const NoEntityTitle: Story = {
  args: { notification: { ...baseNotification, entityTitle: null } },
};

export const ApprovalOutcome: Story = {
  args: { notification: { ...baseNotification, type: 'session.join_request.approved' } },
};

/**
 * The only type that names no person at all — a scheduled job makes the
 * transition, so the backend sends `actorId = null` and the row leads with the
 * bold entity title instead of an actor (CLIENT-NOTIF-3).
 */
export const SessionStarted: Story = {
  args: {
    notification: { ...baseNotification, type: 'session.status.started', actorIds: [], actors: [] },
  },
};

/**
 * Friend-request notifications (U13 / CLIENT-NOTIF-5) — `entityType: 'USER'`,
 * no entity title, so the text names only the other person. Clicking one routes
 * to `/friends` (the one notification type that navigates).
 */
export const FriendRequestReceived: Story = {
  args: {
    notification: {
      ...baseNotification,
      type: 'user.friend_request.created',
      entityType: 'USER',
      entityTitle: null,
    },
  },
};

export const FriendRequestAccepted: Story = {
  args: {
    notification: {
      ...baseNotification,
      type: 'user.friend_request.accepted',
      entityType: 'USER',
      entityTitle: null,
    },
  },
};

/**
 * Post notifications (post-impl B7 + NTF-9, CLIENT-NOTIF-8): `entityType: 'POST'`, no title. Likes count with `actorCount`, so five
 * likes by people the row names three of read 'Alice Nguyen and 4 others liked your post'.
 */
const postBase: Notification = { ...baseNotification, entityType: 'POST', entityId: '5551234567890', entityTitle: null };

export const PostLikedByOne: Story = {
  args: { notification: { ...postBase, type: 'post.like.created' } },
};

export const PostLikedByMany: Story = {
  args: {
    notification: {
      ...postBase,
      type: 'post.like.created',
      actorCount: 5,
      actors: [
        { id: 'a1', fullName: 'Alice Nguyen' },
        { id: 'a2', fullName: 'Bao Tran' },
        { id: 'a3', fullName: 'Chi Le' },
      ],
    },
  },
};

export const PostCommentLiked: Story = {
  args: { notification: { ...postBase, type: 'post.comment_like.created' } },
};

export const PostCommented: Story = {
  args: { notification: { ...postBase, type: 'post.comment.created' } },
};

export const PostReplied: Story = {
  args: { notification: { ...postBase, type: 'post.comment.replied' } },
};

/** SESSION-96: a like on a session (names the session) and on a comment in its thread. */
export const SessionLiked: Story = {
  args: { notification: { ...baseNotification, type: 'session.like.created' } },
};

export const SessionCommentLiked: Story = {
  args: { notification: { ...baseNotification, type: 'session.comment_like.created' } },
};

/**
 * The degraded state for a routing key the client has no case for. Rendering
 * this deliberately stays generic, but it should be reviewable rather than only
 * unit-tested — this is what every unmapped backend event looks like to a user.
 */
export const UnknownType: Story = {
  // Cast for the same reason the fallback tests need one (CLIENT-NOTIF-4): `type` is a union of
  // what the backend emits at this build, and the whole point of this story is a value outside it.
  args: { notification: { ...baseNotification, type: 'not.a.real.routing.key' as NotificationType } },
};

const rejected: Notification = {
  ...baseNotification,
  type: 'session.join_request.rejected',
  actors: [],
  actorIds: [],
};

/** CLIENT-NOTIF-7: a declined request with the host's reason under the text. */
export const RejectedWithReason: Story = {
  args: { notification: { ...rejected, message: 'The session is full, try the next one' } },
};

/** The reason is clamped to two lines; the full text is the row's hover title. */
export const RejectedWithLongReason: Story = {
  args: { notification: { ...rejected, message: 'Sorry, this one is for the regular group only. '.repeat(8).trim() } },
};

/** A decline with no reason shows no extra line. */
export const RejectedWithoutReason: Story = {
  args: { notification: { ...rejected, message: null } },
};

// CLIENT-GROUP-FUND-3: a group fund row is the group's name plus a fixed sentence, no person and no amount.
export const GroupFundTaskWaiting: Story = {
  args: {
    notification: { ...baseNotification, type: 'group.fund.task.assigned', entityType: 'GROUP', entityId: '77', entityTitle: 'Court Kings' },
  },
};

export const GroupFundTreasurerAssigned: Story = {
  args: {
    notification: { ...baseNotification, type: 'group.fund.treasurer.assigned', entityType: 'GROUP', entityId: '77', entityTitle: 'Court Kings' },
  },
};

export const GroupFundNoGroupName: Story = {
  args: {
    notification: { ...baseNotification, type: 'group.fund.task.verified', entityType: 'GROUP', entityId: '77', entityTitle: null },
  },
};

// CLIENT-GROUP-NOTIF-1 (group-impl B21): the join request and invitation rows. The group's name is bold; the person too when the row names one.
const groupRow = (type: NotificationType, extra: Partial<Notification> = {}): Notification => ({
  ...baseNotification,
  type,
  entityType: 'GROUP',
  entityId: '77',
  entityTitle: 'Court Kings',
  ...extra,
});

export const GroupJoinRequestCreated: Story = { args: { notification: groupRow('group.join_request.created') } };

/** Several people asked to join the same group: one row, "and N others". */
export const GroupJoinRequestCreatedMany: Story = {
  args: {
    notification: groupRow('group.join_request.created', {
      actorCount: 3,
      actors: [
        { id: 'a1', fullName: 'Alice Nguyen' },
        { id: 'a2', fullName: 'Bao Tran' },
        { id: 'a3', fullName: 'Chi Le' },
      ],
    }),
  },
};

export const GroupJoinRequestApproved: Story = { args: { notification: groupRow('group.join_request.approved') } };

export const GroupJoinRequestRejected: Story = { args: { notification: groupRow('group.join_request.rejected') } };

/** A reviewer's optional reason (B36) shows under the text, like a session host's. */
export const GroupJoinRequestRejectedWithReason: Story = {
  args: { notification: groupRow('group.join_request.rejected', { message: 'The group is full right now' }) },
};

export const GroupInvitationCreated: Story = { args: { notification: groupRow('group.invitation.created') } };

export const GroupInvitationPendingApproval: Story = { args: { notification: groupRow('group.invitation.pending_approval') } };

export const GroupInvitationAccepted: Story = { args: { notification: groupRow('group.invitation.accepted') } };

export const GroupInvitationDeclined: Story = { args: { notification: groupRow('group.invitation.declined') } };

/** The invitee's reason rides on the notification. */
export const GroupInvitationDeclinedWithReason: Story = {
  args: { notification: groupRow('group.invitation.declined', { message: 'Schedule does not work for me' }) },
};

export const GroupInvitationDeclinedByOwner: Story = {
  args: { notification: groupRow('group.invitation.declined_by_owner', { actors: [] }) },
};

/** The group is gone: no title, so "A group" in plain text. */
export const GroupJoinRequestNoGroupName: Story = {
  args: { notification: groupRow('group.join_request.approved', { entityTitle: null }) },
};
