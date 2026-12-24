import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import { getResponse } from 'msw';
import { handlers } from './handlers/index.ts';
import { resetChatHandlersState } from './handlers/chat.ts';
import { resetFeedSession, seedPostsState } from './handlers/feed.ts';
import { resetFriendHandlersState, seedMyPlaceState } from './handlers/friends.ts';
import { resetGroupHandlersState, seedJoinRequestsState } from './handlers/groups.ts';
import { finishStatsReset } from './handlers/groupStatsResetState.ts';
import { resetLocationHandlersState } from './handlers/locations.ts';
import { resetNotificationHandlersState, seedNotificationsState } from './handlers/notifications.ts';
import type { NotificationType } from '../../src/features/notifications/types.ts';
import { resetPreferenceHandlersState } from './handlers/preferences.ts';
import { resetSessionHandlersState } from './handlers/sessions.ts';
import {
  resetSportHandlersState,
  seedSoftDeletedSportProfile,
  seedZeroSportProfilesState,
} from './handlers/sport.ts';
import { mockJoinRequest } from './fixtures.ts';
import { buildPaginatedFeed, buildPaginatedGroupFeed } from './paginatedFeedFixture.ts';
import { buildPaginatedNotifications } from './paginatedNotificationsFixture.ts';
import { resetOverrides, setOverride, type SessionOverrides } from './overrides.ts';
import { MOCK_SERVER_PORT } from './mockServerConfig.ts';
import { DEFAULT_SESSION_ID, sessionIdFromRequest } from './sessionStore.ts';

/**
 * MSW-1: standalone Node HTTP server replacing MSW's per-navigation browser
 * Service Worker (see client/docs/BACKLOG_MVP.md · MSW-1 for the full
 * investigation this replaces). Started once via Playwright's `webServer`
 * array, already listening before any test runs — there is no per-navigation
 * setup handshake left to race the app's own bootstrap fetch against.
 *
 * Reuses the exact same `handlers` array every browser-mode consumer used
 * (handlers/index.ts) via msw's own `getResponse(handlers, request)` — the
 * same matching/resolution engine `setupWorker`/`setupServer` use internally,
 * just driven directly against a real Node `Request` built from the incoming
 * HTTP request instead of a Service Worker's `fetch` event.
 *
 * Because one process now serves every Playwright test/worker concurrently
 * (`fullyParallel: true`), all stateful handlers (feed.ts, groups.ts,
 * sport.ts) key their data by an `x-e2e-session-id` header the test's
 * browser context attaches to every request (see test.ts) — see
 * sessionStore.ts for why.
 *
 * A real listening server also means `Set-Cookie` response headers are
 * genuinely honored by the browser's own cookie jar (unlike a Service-Worker-
 * synthesized response, or a Playwright `route.fulfill()`-mocked one — see
 * AUTH-8's summary/fixtures.ts's own hard-won note) — this is what makes a
 * real reload-persistence test possible for the first time.
 */

const BASE_URL = `http://localhost:${MOCK_SERVER_PORT}`;

// SPORT-4: real backend-served static assets (sport-impl's WebConfig,
// '/images/**' -> classpath:/images/) — GET /api/sports' iconUrl field
// points here. MSW's `handlers` array is JSON-only, so this mock server
// serves the real PNGs directly (copied from sport-impl's own resources,
// only the 2 active MVP sports need one today) rather than leaving every
// <img src={iconUrl}> broken in e2e/visual-regression, same "mirror the
// real contract exactly" reasoning the JSON handlers already follow.
const IMAGES_DIR = fileURLToPath(new URL('./assets/images', import.meta.url));
const CONTENT_TYPE_BY_EXT: Record<string, string> = { '.png': 'image/png' };

async function serveStaticImage(res: ServerResponse, pathname: string): Promise<boolean> {
  const relativePath = normalize(pathname.replace(/^\/images\//, ''));
  // Reject any path that escapes IMAGES_DIR (e.g. '../../etc/passwd') —
  // normalize() alone doesn't stop a leading '..' segment from surviving.
  if (relativePath.startsWith('..')) return false;
  const contentType = CONTENT_TYPE_BY_EXT[extname(relativePath)];
  if (contentType === undefined) return false;
  try {
    const body = await readFile(join(IMAGES_DIR, relativePath));
    res.writeHead(200, { 'Content-Type': contentType, 'Cache-Control': 'public, max-age=31536000' });
    res.end(body);
    return true;
  } catch {
    return false;
  }
}

interface RequestLogEntry {
  method: string;
  path: string;
  timestamp: string;
}

const requestLogs = new Map<string, RequestLogEntry[]>();

function logRequest(sessionId: string, method: string, path: string): void {
  const log = requestLogs.get(sessionId) ?? [];
  log.push({ method, path, timestamp: new Date().toISOString() });
  requestLogs.set(sessionId, log);
}

function resetSession(sessionId: string): void {
  resetFeedSession(sessionId);
  resetGroupHandlersState(sessionId);
  resetSportHandlersState(sessionId);
  resetFriendHandlersState(sessionId);
  resetChatHandlersState(sessionId);
  resetLocationHandlersState(sessionId);
  resetSessionHandlersState(sessionId);
  resetNotificationHandlersState(sessionId);
  resetPreferenceHandlersState(sessionId);
  resetOverrides(sessionId);
  requestLogs.delete(sessionId);
}

async function readBody(req: IncomingMessage): Promise<Buffer | undefined> {
  const method = (req.method ?? 'GET').toUpperCase();
  if (method === 'GET' || method === 'HEAD') return undefined;
  const chunks: Buffer[] = [];
  for await (const chunk of req) {
    chunks.push(chunk as Buffer);
  }
  return chunks.length > 0 ? Buffer.concat(chunks) : undefined;
}

async function toFetchRequest(req: IncomingMessage): Promise<Request> {
  const headers = new Headers();
  for (const [key, value] of Object.entries(req.headers)) {
    if (value === undefined) continue;
    if (Array.isArray(value)) {
      for (const single of value) headers.append(key, single);
    } else {
      headers.append(key, value);
    }
  }
  const body = await readBody(req);
  return new Request(`${BASE_URL}${req.url ?? '/'}`, {
    method: req.method ?? 'GET',
    headers,
    body,
  });
}

/**
 * `Headers.forEach`/iteration combines multiple `Set-Cookie` entries into one
 * comma-joined string, which is invalid for cookies specifically (commas are
 * legal inside a single cookie's `Expires` attribute) — `getSetCookie()` is
 * the dedicated escape hatch for writing them back out as separate headers.
 */
function writeFetchResponse(response: Response, res: ServerResponse, body: Buffer): void {
  const headers: Record<string, string | string[]> = {};
  response.headers.forEach((value, key) => {
    if (key.toLowerCase() === 'set-cookie') return;
    headers[key] = value;
  });
  const setCookies = response.headers.getSetCookie();
  if (setCookies.length > 0) headers['set-cookie'] = setCookies;
  res.writeHead(response.status, headers);
  res.end(body);
}

function sendJson(res: ServerResponse, status: number, data: unknown): void {
  const body = JSON.stringify(data);
  res.writeHead(status, { 'Content-Type': 'application/json' });
  res.end(body);
}

const OVERRIDE_NAMES: ReadonlySet<keyof SessionOverrides> = new Set([
  'feedError',
  'feedEmpty',
  'broadcastsError',
  'groupsError',
  'refreshExpired',
  'sportProfilesEmpty',
  'createPostFailOnce',
  'notificationsEmpty',
  'sessionsEmpty',
  'groupSessionsEmpty',
  'groupMembersVolume',
  'historyVolume',
  'discoverVolume',
  'emailUnverified',
  'inRegion',
  'resultsOngoing',
  'resultsRecords',
  'resultsRanked',
  'sessionAnnouncement',
]);

/**
 * Admin API — everything under `/__mock/*`. Replaces the old
 * `page.addInitScript` + dynamic-import + `worker.use()` mechanism: test-side
 * code (fixtures.ts, specs) now makes a plain HTTP call here via Playwright's
 * `request` fixture instead of injecting browser JS.
 */
async function handleAdminRoute(
  req: IncomingMessage,
  res: ServerResponse,
  pathname: string,
): Promise<void> {
  if (pathname === '/__mock/health' && req.method === 'GET') {
    sendJson(res, 200, { status: 'ok' });
    return;
  }

  const sessionMatch = pathname.match(/^\/__mock\/sessions\/([^/]+)\/(.+)$/);
  if (!sessionMatch) {
    sendJson(res, 404, { error: 'Unknown admin route' });
    return;
  }
  const [, rawSessionId, action] = sessionMatch;
  const sessionId = decodeURIComponent(rawSessionId);

  if (action === 'reset' && req.method === 'POST') {
    resetSession(sessionId);
    sendJson(res, 200, { reset: true });
    return;
  }

  if (action === 'requests' && req.method === 'GET') {
    sendJson(res, 200, requestLogs.get(sessionId) ?? []);
    return;
  }

  if (action === 'seed-my-place' && req.method === 'POST') {
    seedMyPlaceState(sessionId);
    sendJson(res, 200, { seeded: true });
    return;
  }

  if (action === 'seed-paginated-feed' && req.method === 'POST') {
    seedPostsState(sessionId, buildPaginatedFeed());
    sendJson(res, 200, { seeded: true });
    return;
  }

  if (action === 'seed-paginated-group-feed' && req.method === 'POST') {
    seedPostsState(sessionId, buildPaginatedGroupFeed());
    sendJson(res, 200, { seeded: true });
    return;
  }

  if (action === 'seed-join-requests' && req.method === 'POST') {
    seedJoinRequestsState(sessionId, [mockJoinRequest]);
    sendJson(res, 200, { seeded: true });
    return;
  }

  // CLIENT-SESSION-82: the group leaderboard recount ends (the mock keeps it PENDING until the test says so)
  if (action === 'finish-stats-reset' && req.method === 'POST') {
    finishStatsReset(sessionId);
    sendJson(res, 200, { finished: true });
    return;
  }

  if (action === 'seed-paginated-notifications' && req.method === 'POST') {
    seedNotificationsState(sessionId, buildPaginatedNotifications());
    sendJson(res, 200, { seeded: true });
    return;
  }

  // SPORT-10: give the caller a soft-deleted Pickleball profile so the add-sport
  // picker offers the read-only "Reactivate" flow for it.
  if (action === 'seed-soft-deleted-sport-profile' && req.method === 'POST') {
    seedSoftDeletedSportProfile(sessionId);
    sendJson(res, 200, { seeded: true });
    return;
  }

  // CLIENT-NOTIF-5: one unread friend-request notification pointing at a user id
  // that is in none of the friend/request lists (and 404s from GET
  // /api/users/{id}) — clicking it should open the "request unavailable" dialog
  // rather than pre-selecting anyone.
  if (action === 'seed-unavailable-friend-request-notification' && req.method === 'POST') {
    seedNotificationsState(sessionId, [
      {
        id: 9001,
        type: 'user.friend_request.created',
        entityType: 'USER',
        entityId: 'ghost-requester',
        actorIds: ['ghost-requester'],
        actorCount: 1,
        isRead: false,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
        actors: [{ id: 'ghost-requester', fullName: 'Sam Rivera' }],
        entityTitle: null,
      },
    ]);
    sendJson(res, 200, { seeded: true });
    return;
  }

  // FRIEND-2: a stale `accepted` notification pointing at nobody (they
  // unfriended since). Clicking it routes to /friends but shows no dialog.
  if (action === 'seed-stale-accepted-friend-notification' && req.method === 'POST') {
    seedNotificationsState(sessionId, [
      {
        id: 9002,
        type: 'user.friend_request.accepted',
        entityType: 'USER',
        entityId: 'ghost-requester',
        actorIds: ['ghost-requester'],
        actorCount: 1,
        isRead: false,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
        actors: [{ id: 'ghost-requester', fullName: 'Sam Rivera' }],
        entityTitle: null,
      },
    ]);
    sendJson(res, 200, { seeded: true });
    return;
  }

  // CLIENT-NOTIF-7: a declined join request with the host's reason and one without any (NTF-8), so
  // the reason line and its absence both render.
  if (action === 'seed-rejected-join-request-notifications' && req.method === 'POST') {
    seedNotificationsState(sessionId, [
      {
        id: 9101,
        type: 'session.join_request.rejected',
        entityType: 'SESSION',
        entityId: '1',
        actorIds: [],
        actorCount: 1,
        isRead: false,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
        actors: [],
        entityTitle: 'Sunday pickup run',
        message: 'The session is full, try the next one',
      },
      {
        id: 9102,
        type: 'session.join_request.rejected',
        entityType: 'SESSION',
        entityId: '1',
        actorIds: [],
        actorCount: 1,
        isRead: false,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
        actors: [],
        entityTitle: 'Tuesday night hoops',
        message: null,
      },
    ]);
    sendJson(res, 200, { seeded: true });
    return;
  }

  // CLIENT-NOTIF-9: one unread like notification on a post (entityType POST, no title), pointing at post 1980, the post that only
  // the paginated feed fixture holds (post-deep-link.spec.ts), so opening it proves the route does not need the feed.
  if (action === 'seed-post-like-notification' && req.method === 'POST') {
    seedNotificationsState(sessionId, [
      {
        id: 9201,
        type: 'post.like.created',
        entityType: 'POST',
        entityId: '1980',
        actorIds: ['actor-1'],
        actorCount: 1,
        isRead: false,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
        actors: [{ id: 'actor-1', fullName: 'Alice Nguyen' }],
        entityTitle: null,
      },
    ]);
    sendJson(res, 200, { seeded: true });
    return;
  }

  // CLIENT-GROUP-FUND-3: two unread group fund notifications on `mockGroup` (id 1, "Friday Night Football", fund on, Treasurer Alex Chen).
  if (action === 'seed-group-fund-notifications' && req.method === 'POST') {
    const now = new Date().toISOString();
    seedNotificationsState(
      sessionId,
      (['group.fund.task.assigned', 'group.fund.task.verified'] as const).map((type, index) => ({
        id: 9301 + index,
        type,
        entityType: 'GROUP',
        entityId: '1',
        actorIds: ['actor-1'],
        actorCount: 1,
        isRead: false,
        createdAt: now,
        updatedAt: now,
        actors: [{ id: 'actor-1', fullName: 'Alex Chen' }],
        entityTitle: 'Friday Night Football',
      })),
    );
    sendJson(res, 200, { seeded: true });
    return;
  }

  // CLIENT-GROUP-NOTIF-1: the eight join request and invitation types on `mockGroup` (id 1), one unread row each; the two reasons (B36) are on
  // `group.join_request.rejected` and `group.invitation.declined`.
  if (action === 'seed-group-membership-notifications' && req.method === 'POST') {
    const now = new Date().toISOString();
    const rows: Array<[NotificationType, string | null]> = [
      ['group.join_request.created', null],
      ['group.join_request.approved', null],
      ['group.join_request.rejected', 'The group is full right now'],
      ['group.invitation.created', null],
      ['group.invitation.pending_approval', null],
      ['group.invitation.accepted', null],
      ['group.invitation.declined', 'Schedule does not work for me'],
      ['group.invitation.declined_by_owner', null],
    ];
    seedNotificationsState(
      sessionId,
      rows.map(([type, message], index) => ({
        id: 9401 + index,
        type,
        entityType: 'GROUP',
        entityId: '1',
        actorIds: ['actor-1'],
        actorCount: 1,
        isRead: false,
        createdAt: now,
        updatedAt: now,
        actors: [{ id: 'actor-1', fullName: 'Alex Chen' }],
        entityTitle: 'Friday Night Football',
        message,
      })),
    );
    sendJson(res, 200, { seeded: true });
    return;
  }

  const overrideMatch = action.match(/^override\/(.+)$/);
  if (overrideMatch && req.method === 'POST') {
    const name = overrideMatch[1];
    if (!OVERRIDE_NAMES.has(name as keyof SessionOverrides)) {
      sendJson(res, 404, { error: `Unknown override: ${name}` });
      return;
    }
    setOverride(sessionId, name as keyof SessionOverrides);
    // GRP-8 bug fix: `sportProfilesEmpty` also needs the *real* session state
    // cleared, not just the faked GET response — see seedZeroSportProfilesState's
    // own doc comment for why (a POST /sports/profiles right after this used to
    // 400 against the still-full default fixture underneath).
    if (name === 'sportProfilesEmpty') {
      seedZeroSportProfilesState(sessionId);
    }
    sendJson(res, 200, { override: name, applied: true });
    return;
  }

  sendJson(res, 404, { error: 'Unknown admin route' });
}

const server = createServer(async (req, res) => {
  try {
    const url = new URL(req.url ?? '/', BASE_URL);

    // AUTH-16: the Keycloak-hosted register page (a different origin: the e2e container on :8082) reads the
    // public reference lists from the browser, as it will from the real API (whose CORS list allows the
    // Keycloak origin). Only /api/reference/*, only localhost origins.
    const origin = req.headers.origin;
    if (url.pathname.startsWith('/api/reference/') && typeof origin === 'string' && /^http:\/\/localhost:\d+$/.test(origin)) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Vary', 'Origin');
      if (req.method === 'OPTIONS') {
        res.writeHead(204, {
          'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
          'Access-Control-Allow-Headers': 'Content-Type, Accept',
        });
        res.end();
        return;
      }
    }

    if (url.pathname.startsWith('/__mock/')) {
      await handleAdminRoute(req, res, url.pathname);
      return;
    }

    if (url.pathname.startsWith('/images/')) {
      if (await serveStaticImage(res, url.pathname)) return;
      sendJson(res, 404, { error: `No mock image at ${url.pathname}` });
      return;
    }

    const request = await toFetchRequest(req);
    const sessionId = sessionIdFromRequest(request);
    logRequest(sessionId, request.method, url.pathname);

    const response = await getResponse(handlers, request, { baseUrl: BASE_URL });
    if (!response) {
      sendJson(res, 404, {
        success: false,
        message: `No mock handler for ${request.method} ${url.pathname}`,
        data: null,
      });
      return;
    }

    const body = Buffer.from(await response.arrayBuffer());
    writeFetchResponse(response, res, body);
  } catch (error) {
    // A crashed handler shouldn't take the whole server down mid-suite —
    // surface it as a 500 so the failing test's assertion points here,
    // rather than every subsequent request hanging against a dead process.
    console.error('[mock-server] request handling error:', error);
    sendJson(res, 500, { success: false, message: 'Mock server error', data: null });
  }
});

server.listen(MOCK_SERVER_PORT, () => {
  console.log(`[mock-server] listening on ${BASE_URL} (default session: ${DEFAULT_SESSION_ID})`);
});
