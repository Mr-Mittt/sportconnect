import { http, HttpResponse, type HttpHandler } from 'msw';
import type { ApiResponse } from '../../../src/shared/types/api.ts';
import type { Notification } from '../../../src/features/notifications/types.ts';
import { mockFriend, mockSession } from '../fixtures.ts';
import { getOverrides } from '../overrides.ts';
import { createSessionStore, sessionIdFromRequest } from '../sessionStore.ts';

function apiResponse<T>(data: T, message = 'Success'): ApiResponse<T> {
  return { success: true, message, data, timestamp: new Date().toISOString() };
}

function apiError(message: string, errorCode?: string): ApiResponse<null> {
  return { success: false, message, data: null, timestamp: new Date().toISOString(), errorCode };
}

function requireAuth(request: Request): Response | null {
  if (!request.headers.get('Authorization')) {
    return HttpResponse.json(apiError('Unauthorized'), { status: 401 });
  }
  return null;
}

const PAGE_SIZE = 10;

function pagedResponse(all: Notification[], page: number) {
  const start = page * PAGE_SIZE;
  const content = all.slice(start, start + PAGE_SIZE);
  const totalPages = Math.max(1, Math.ceil(all.length / PAGE_SIZE));
  return {
    content,
    totalPages,
    totalElements: all.length,
    number: page,
    size: PAGE_SIZE,
    first: page === 0,
    last: page >= totalPages - 1,
    numberOfElements: content.length,
    empty: content.length === 0,
  };
}

// CLIENT-NOTIF-1: two unread (one aggregated to 2 distinct actors), one
// already-read — exercises getNotificationText's "and N others" branch, the
// mark-as-read flow, and a row that starts out dimmed. entityId matches
// mockSession.id (1) so clicking a row's `/matches?session=1` deep link
// resolves against the same session fixture MatchesPage.test.tsx already uses.
//
// CLIENT-NOTIF-3 added ids 4 and 5, and CLIENT-NOTIF-5 added ids 6 and 7, so
// every notification type the backend actually emits appears here — the fixture
// is meant to mirror the real contract, and a type missing from it is how
// CLIENT-NOTIF-3's bug stayed invisible. Ids 4-7 are all seeded `isRead: true`
// deliberately: the unread count stays 2, so notification-bell.spec.ts's badge
// and mark-all-read assertions keep testing what they were written to test
// rather than being rewritten to accommodate new fixture rows. Ids 6/7 carry
// `entityType: 'USER'` and `entityId` = the actor's own id (matching U13's
// UserEventProcessor), which is what drives the "/friends" navigation.
function defaultNotificationsState(): Notification[] {
  return [
    {
      id: 1,
      type: 'session.comment.created',
      entityType: 'SESSION',
      entityId: String(mockSession.id),
      actorIds: [mockFriend.id, 'hana-kim'],
      actorCount: 2,
      isRead: false,
      createdAt: '2026-08-18T08:00:00Z',
      updatedAt: '2026-08-18T08:00:00Z',
      actors: [
        { id: mockFriend.id, fullName: mockFriend.fullName },
        { id: 'hana-kim', fullName: 'Hana Kim' },
      ],
      entityTitle: mockSession.title,
    },
    {
      id: 2,
      type: 'session.join_request.created',
      entityType: 'SESSION',
      entityId: String(mockSession.id),
      actorIds: [mockFriend.id],
      actorCount: 1,
      isRead: false,
      createdAt: '2026-08-17T08:00:00Z',
      updatedAt: '2026-08-17T08:00:00Z',
      actors: [{ id: mockFriend.id, fullName: mockFriend.fullName }],
      entityTitle: mockSession.title,
    },
    {
      id: 3,
      type: 'session.join_request.approved',
      entityType: 'SESSION',
      entityId: String(mockSession.id),
      actorIds: [],
      actorCount: 1,
      isRead: true,
      createdAt: '2026-08-16T08:00:00Z',
      updatedAt: '2026-08-16T08:00:00Z',
      actors: [],
      entityTitle: mockSession.title,
    },
    {
      id: 4,
      type: 'session.participant.left',
      entityType: 'SESSION',
      entityId: String(mockSession.id),
      actorIds: [mockFriend.id],
      actorCount: 1,
      isRead: true,
      createdAt: '2026-08-15T08:00:00Z',
      updatedAt: '2026-08-15T08:00:00Z',
      actors: [{ id: mockFriend.id, fullName: mockFriend.fullName }],
      entityTitle: mockSession.title,
    },
    {
      id: 5,
      type: 'session.status.started',
      entityType: 'SESSION',
      entityId: String(mockSession.id),
      // No actor — SESSION-18's scheduled job made the transition, so the
      // backend records the event with actorId = null and NTF-4 resolves an
      // empty actor list. Mirrors that exactly rather than inventing an actor.
      actorIds: [],
      actorCount: 1,
      isRead: true,
      createdAt: '2026-08-14T08:00:00Z',
      updatedAt: '2026-08-14T08:00:00Z',
      actors: [],
      entityTitle: mockSession.title,
    },
    {
      // `hana-kim` has a real pending *incoming* request in `handlers/friends.ts`'s
      // default state, so clicking this row pre-selects her with the Accept/Decline
      // panel — the happy path for CLIENT-NOTIF-5's focus navigation.
      id: 6,
      type: 'user.friend_request.created',
      entityType: 'USER',
      entityId: 'hana-kim',
      actorIds: ['hana-kim'],
      actorCount: 1,
      isRead: true,
      createdAt: '2026-08-13T08:00:00Z',
      updatedAt: '2026-08-13T08:00:00Z',
      actors: [{ id: 'hana-kim', fullName: 'Hana Kim' }],
      entityTitle: null,
    },
    {
      // `mockFriend` (priya-shah) is an established friend in `handlers/friends.ts`,
      // so this row pre-selects her friend profile.
      id: 7,
      type: 'user.friend_request.accepted',
      entityType: 'USER',
      entityId: mockFriend.id,
      actorIds: [mockFriend.id],
      actorCount: 1,
      isRead: true,
      createdAt: '2026-08-12T08:00:00Z',
      updatedAt: '2026-08-12T08:00:00Z',
      actors: [{ id: mockFriend.id, fullName: mockFriend.fullName }],
      entityTitle: null,
    },
  ];
}

// MSW-1: session-keyed, same reasoning as feed.ts's feedSessions.
const notificationSessions = createSessionStore(defaultNotificationsState);

export const notificationHandlers: HttpHandler[] = [
  http.get('/api/notifications', ({ request }) => {
    const unauthorized = requireAuth(request);
    if (unauthorized) return unauthorized;
    const url = new URL(request.url);
    const page = Number(url.searchParams.get('page') ?? '0');
    const sessionId = sessionIdFromRequest(request);
    const all = getOverrides(sessionId).notificationsEmpty ? [] : notificationSessions.get(sessionId);
    return HttpResponse.json(apiResponse(pagedResponse(all, page), 'Notifications retrieved successfully'));
  }),

  http.get('/api/notifications/unread-count', ({ request }) => {
    const unauthorized = requireAuth(request);
    if (unauthorized) return unauthorized;
    const sessionId = sessionIdFromRequest(request);
    if (getOverrides(sessionId).notificationsEmpty) {
      return HttpResponse.json(apiResponse(0, 'Unread count retrieved successfully'));
    }
    const all = notificationSessions.get(sessionId);
    const count = all.filter((n) => !n.isRead).length;
    return HttpResponse.json(apiResponse(count, 'Unread count retrieved successfully'));
  }),

  http.put('/api/notifications/:notificationId/read', ({ request, params }) => {
    const unauthorized = requireAuth(request);
    if (unauthorized) return unauthorized;
    const notificationId = Number(params.notificationId);
    const sessionId = sessionIdFromRequest(request);
    const all = notificationSessions.get(sessionId);
    const notification = all.find((n) => n.id === notificationId);
    if (!notification) {
      return HttpResponse.json(apiError('Notification not found', 'NOTIFICATION_NOT_FOUND'), { status: 404 });
    }
    notification.isRead = true;
    return HttpResponse.json(apiResponse(null, 'Notification marked read'));
  }),

  // NTF-10 / CLIENT-PWA-2: the web-push subscription API. `public-key` answers a fixed key (base64url of the bytes 1, 2, 3, 4); the PUT
  // refuses an endpoint on a host the real server does not trust with 400 PUSH_ENDPOINT_NOT_ALLOWED (a spec asks for it with a `blocked`
  // host); the DELETE is idempotent, as on the server.
  http.get('/api/notifications/push/public-key', ({ request }) => {
    const unauthorized = requireAuth(request);
    if (unauthorized) return unauthorized;
    return HttpResponse.json(apiResponse({ publicKey: 'AQIDBA' }, 'Public key retrieved successfully'));
  }),

  http.put('/api/notifications/push-subscriptions', async ({ request }) => {
    const unauthorized = requireAuth(request);
    if (unauthorized) return unauthorized;
    const body = (await request.json()) as { endpoint?: string };
    if (body.endpoint?.includes('blocked')) {
      return HttpResponse.json(apiError('Endpoint not allowed', 'PUSH_ENDPOINT_NOT_ALLOWED'), { status: 400 });
    }
    return HttpResponse.json(apiResponse(null, 'Subscription saved'));
  }),

  http.delete('/api/notifications/push-subscriptions', ({ request }) => {
    const unauthorized = requireAuth(request);
    if (unauthorized) return unauthorized;
    return HttpResponse.json(apiResponse(null, 'Subscription removed'));
  }),

  // NTF-8 / CLIENT-NOTIF-7: hard-deletes every read notification of the caller and answers with how
  // many it removed (0 when none is read). Unread rows stay. Registered after the `/:notificationId/read`
  // PUT on purpose: it is a different method, so the two never compete for `/notifications/read`.
  http.delete('/api/notifications/read', ({ request }) => {
    const unauthorized = requireAuth(request);
    if (unauthorized) return unauthorized;
    const sessionId = sessionIdFromRequest(request);
    const all = notificationSessions.get(sessionId);
    const unread = all.filter((n) => !n.isRead);
    const removed = all.length - unread.length;
    all.length = 0;
    all.push(...unread);
    return HttpResponse.json(apiResponse(removed, 'Read notifications deleted'));
  }),
];

/**
 * Test-only seed — lets a spec replace one session's notification list
 * wholesale (CLIENT-NOTIF-2's paginated fixture), same
 * `seedPostsState`/`seedJoinRequestsState` shape. Mutates the array in place
 * (rather than re-assigning) since `notificationSessions` stores
 * `Notification[]` directly, not a wrapper object — the PUT /read handler
 * above already relies on `.get()` returning a live reference the same way.
 */
export function seedNotificationsState(sessionId: string, notifications: Notification[]): void {
  const state = notificationSessions.get(sessionId);
  state.length = 0;
  state.push(...notifications);
}

/** Test-only reset — used by the mock server's `/__mock/sessions/:id/reset`. */
export function resetNotificationHandlersState(sessionId: string): void {
  notificationSessions.reset(sessionId);
}
