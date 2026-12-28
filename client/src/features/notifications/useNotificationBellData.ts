import { useState } from 'react';
import type { GroupTabKey } from '@/features/groups/components/GroupTabs';
import { useMarkAllNotificationsRead } from './useMarkAllNotificationsRead';
import { useClearReadNotifications } from './useClearReadNotifications';
import { useMarkNotificationRead } from './useMarkNotificationRead';
import { useNotifications } from './useNotifications';
import { useUnreadNotificationCount } from './useUnreadNotificationCount';
import type { Notification } from './types';

/**
 * `AppShell`'s data hook for the presentational `NotificationBell` — same
 * `use<Feature>Data()` shape as `useMatchesPageData`/`useHomeFeedData`, just
 * scoped to one shell component instead of a whole page, since `AppShell`
 * (not a page) is what owns the bell. Bundles every hook `NotificationBell`
 * needs into the flat prop shape it expects, so `AppShell` itself stays a
 * thin `{...bell}` spread rather than wiring 4 hooks inline.
 *
 * The list query (`useNotifications`) only runs while the popover is open —
 * the badge alone only ever needs `useUnreadNotificationCount`, kept live by
 * `useNotificationLiveSocket` writing straight into that query's cache.
 *
 * Clicking a row always marks it read and closes the popover. What else it
 * does depends on `entityType`:
 *  - `SESSION` — calls `onViewSession(entityId)`, deliberately **not** a
 *    navigation. `AppShell` renders its own shell-level `SessionDetailModal`
 *    (fed by `useSessionDetailModalData`, the same hook every page's own
 *    in-place "View details" modal already uses) and passes its own
 *    `setSelectedSessionId` as this callback, so the session detail opens as an
 *    overlay on whatever page the caller is currently on — no route change.
 *    (An earlier version navigated to `/matches?session={id}`; that forced a
 *    page switch the user didn't ask for, and had a real bug — `MatchesPage`
 *    reads its own `?session=` param once, at mount, so re-navigating to it
 *    while already on `/matches` silently did nothing.)
 *  - `USER` — a friend-request notification (U13 / CLIENT-NOTIF-5). Calls
 *    `onViewFriendRequests(entityId, kind)` with the counterparty's user id
 *    (the sender for `created`, the accepter for `accepted` — `entityId` is a
 *    user id for both) and `kind` = `'created' | 'accepted'`. `AppShell` wires
 *    this to `navigate('/friends', { state: { focusPersonId, focusReason } })` —
 *    that IS a route change (unlike the session case), because the Friends
 *    rail's incoming-requests section lives on that page and has no shell-level
 *    modal equivalent. The Friends page pre-selects that person; if they no
 *    longer resolve to anyone, a `'created'` focus opens an "unavailable"
 *    dialog (the pending request is gone), while an `'accepted'` focus just
 *    lands quietly — there is no *request* for that copy to describe, and "they
 *    unfriended you since" isn't a modal-worthy error.
 *  - `POST` — a post notification (post-impl B7 / NTF-9, CLIENT-NOTIF-9). Calls `onViewPost(entityId)` with the post id **as the
 *    string it came in as** (a Snowflake id, FEED-14: never `Number(...)`, it would lose its last digits). `AppShell` wires this to
 *    `navigate('/posts/<id>')`, the FEED-12 deep-link route that opens the post's comment dialog on Home; a post that is gone or no
 *    longer visible to the reader is handled by that route, not here.
 *  - `GROUP` — a group notification: the fund keys (group-impl B31, CLIENT-GROUP-FUND-3) and the join request and invitation keys (B21,
 *    CLIENT-GROUP-NOTIF-1). Calls `onViewGroup(groupId, tab)`; `AppShell` selects the group on the Groups page and opens that tab
 *    (`useOpenGroupFromNotification`). See `groupClick` for the destination of each key: the Fund tab for every `group.fund.*` key except
 *    `verified` and `cancelled` (the Fund tab's default filter hides settled and cancelled tasks, so landing there shows nothing and invites a
 *    second confirmation: those two only mark read), the Members tab for what an owner, admin or inviter acts on (join requests and
 *    invitations waiting or declined), the group's first tab for an accepted request or invitation, and no group (`groupId` null: the
 *    Groups page's "All" view) for an invitation addressed to the user and for a declined request (the requester is not a member). A fund row is on the group and merges tasks, so
 *    it cannot name one task (B32 / CLIENT-GROUP-FUND-5).
 *  - anything else — just marks read, no destination.
 */
/** Where a click on a `GROUP` row goes: a tab of that group, the Groups page's "All" view (`'all'`), or nowhere (the row is only marked read). */
export type GroupClickTarget = GroupTabKey | 'all' | null;

/**
 * The destination of a `GROUP` notification by type. A fund notification opens the Fund tab unless the task it reports is already settled or
 * cancelled (owner, 2026-12-13). The join and invitation keys (CLIENT-GROUP-NOTIF-1, owner 2026-12-17): the Members tab holds the join requests
 * and the sent and waiting invitations, the user's own invitations are on the "All" view, and a requester whose request was declined is not
 * a member, so the group is not theirs to open.
 */
export function groupClick(type: string): GroupClickTarget {
  switch (type) {
    case 'group.fund.task.verified':
    case 'group.fund.task.cancelled':
      return null;
    case 'group.join_request.created':
    case 'group.invitation.pending_approval':
    case 'group.invitation.declined':
    case 'group.invitation.declined_by_owner':
      return 'members';
    case 'group.join_request.approved':
    case 'group.invitation.accepted':
      return 'posts';
    case 'group.join_request.rejected':
    case 'group.invitation.created':
      return 'all';
    default:
      return type.startsWith('group.fund.') ? 'fund' : null;
  }
}

/** The four fields a click routes by: a notification row, or a tapped push (CLIENT-PWA-2), which carries exactly these. */
export type NotificationTarget = Pick<Notification, 'type' | 'entityType' | 'entityId'>;

/** What opening a target does, one callback per kind of destination (wired by `AppShell`). */
export interface NotificationRouteHandlers {
  onViewSession: (sessionId: number) => void;
  onViewFriendRequests: (personId: string, kind: 'created' | 'accepted') => void;
  onViewPost: (postId: string) => void;
  onViewGroup: (groupId: number | null, tab: GroupTabKey) => void;
}

/**
 * Opens what a notification is about, by `entityType` (the rules are in the comment above `useNotificationBellData`). Shared by the
 * bell's row click and by a tapped web push (`usePushOpen`), so the two can never route differently. Marking read is the caller's job.
 */
export function routeNotificationTarget(target: NotificationTarget, handlers: NotificationRouteHandlers): void {
  if (target.entityType === 'SESSION') {
    handlers.onViewSession(Number(target.entityId));
  } else if (target.entityType === 'POST') {
    handlers.onViewPost(target.entityId);
  } else if (target.entityType === 'GROUP') {
    const tab = groupClick(target.type);
    if (tab === 'all') {
      handlers.onViewGroup(null, 'posts');
    } else if (tab !== null) {
      handlers.onViewGroup(Number(target.entityId), tab);
    }
  } else if (target.entityType === 'USER') {
    handlers.onViewFriendRequests(
      target.entityId,
      target.type === 'user.friend_request.accepted' ? 'accepted' : 'created',
    );
  }
}

export function useNotificationBellData(
  onViewSession: (sessionId: number) => void,
  onViewFriendRequests: (personId: string, kind: 'created' | 'accepted') => void,
  onViewPost: (postId: string) => void,
  onViewGroup: (groupId: number | null, tab: GroupTabKey) => void,
) {
  const [isOpen, setIsOpen] = useState(false);

  const { data: unreadCount } = useUnreadNotificationCount();
  const notifications = useNotifications(isOpen);
  const markRead = useMarkNotificationRead();
  const markAllRead = useMarkAllNotificationsRead();
  const clearRead = useClearReadNotifications();

  const rows = notifications.data?.pages.flatMap((page) => page.content) ?? [];

  const onSelect = (notification: Notification) => {
    markRead.mutate(notification.id);
    setIsOpen(false);
    routeNotificationTarget(notification, { onViewSession, onViewFriendRequests, onViewPost, onViewGroup });
  };

  return {
    unreadCount,
    isOpen,
    onOpenChange: setIsOpen,
    notifications: rows,
    isLoading: notifications.isLoading,
    isError: notifications.isError,
    hasNextPage: notifications.hasNextPage ?? false,
    isFetchingNextPage: notifications.isFetchingNextPage,
    onLoadMore: () => notifications.fetchNextPage(),
    onSelect,
    hasUnreadLoaded: rows.some((n) => !n.isRead),
    onMarkAllRead: () => markAllRead.mutate(),
    isMarkingAllRead: markAllRead.isPending,
    hasReadLoaded: rows.some((n) => n.isRead),
    onClearRead: () => clearRead.mutate(),
    isClearingRead: clearRead.isPending,
  };
}
