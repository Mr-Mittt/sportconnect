import { http, HttpResponse, type HttpHandler } from 'msw';
import type { ApiResponse } from '../../../src/shared/types/api.ts';
import type {
  LeaderboardEntry,
  LeaderboardKind,
  LeaderboardRefreshResponse,
  LeaderboardResponse,
} from '../../../src/shared/types/leaderboard.ts';
import { mockGroup, mockOwnedGroup, mockUser } from '../fixtures.ts';
import { sessionIdFromRequest } from '../sessionStore.ts';
import { stateForRead } from './groupStatsResetState.ts';

/*
 * CLIENT-SESSION-42 (SESSION-54): the leaderboards, answering like the real read API (cursor paging, `sort`-ordered `values`, `me`).
 *  - the group board of `mockGroup` (the test user is a member; statistics on): 24 single players (a page of 20 + 4, ties 1, 1, 3), the test
 *    user at rank 22 (so on page 2, pinned under the first page), and 4 pairs;
 *  - the group board of `mockOwnedGroup` (the test user owns it; the group's statistics switch is off): the last board built, 3 players, still
 *    readable; its Build now answers 200 the first time, then 429 `SESSION_RANKING_COOLDOWN`;
 *  - any other group: 403 `SESSION_GROUP_MEMBER_REQUIRED`;
 *  - region 101 and country 1 (Badminton, sportId 1): one board each, 3 players; any other place: never built (empty, null `rankedAt`).
 */

const BADMINTON_ID = 1;
const SORT = [
  { key: 'wins', dir: 'DESC' as const },
  { key: 'games', dir: 'DESC' as const },
  { key: 'winRate', dir: 'DESC' as const },
];
const GROUP_SINGLE_TOTAL = 24;
const ME_RANK = 22;

function apiResponse<T>(data: T): ApiResponse<T> {
  return { success: true, message: 'Success', data, timestamp: new Date().toISOString() };
}

function apiError(message: string, errorCode: string, errorParams?: Record<string, unknown>) {
  return {
    success: false,
    message,
    data: null,
    timestamp: new Date().toISOString(),
    errorCode,
    errorParams,
  };
}

function requireAuth(request: Request): Response | null {
  if (!request.headers.get('Authorization'))
    return HttpResponse.json(apiError('Unauthorized', 'UNAUTHORIZED'), { status: 401 });
  return null;
}

const person = (id: string, fullName: string) => ({ id, fullName, avatarUrl: null });

/** The entry at 1-based position `index` of the group's single board: ranks 1, 1, 3, 4 … (a tie at the top); the test user is at `ME_RANK`. */
function singleEntry(index: number): LeaderboardEntry {
  const rank = index === 2 ? 1 : index;
  const wins = 40 - index;
  const games = 50 - index;
  const mine = index === ME_RANK;
  return {
    rank,
    prevRank:
      index % 4 === 0 ? null : index % 4 === 1 ? index + 2 : index % 4 === 2 ? index : index - 1,
    initRank: null,
    players: [
      mine
        ? person(mockUser.id, `${mockUser.firstName} ${mockUser.lastName}`)
        : person(`player-${index}`, `Player ${index}`),
    ],
    values: [wins, games, Math.round((wins / games) * 1000) / 1000],
  };
}

function pairEntry(index: number): LeaderboardEntry {
  return {
    rank: index,
    prevRank: index,
    initRank: null,
    players: [
      person(`pair-${index}-a`, `Pair ${index} A`),
      person(`pair-${index}-b`, `Pair ${index} B`),
    ],
    values: [20 - index, 25, (20 - index) / 25],
  };
}

function board(
  scopeType: string,
  scopeId: number,
  kind: LeaderboardKind,
  entries: LeaderboardEntry[],
  extra: Partial<LeaderboardResponse> = {},
): LeaderboardResponse {
  return {
    sportId: BADMINTON_ID,
    scopeType,
    scopeId,
    kind,
    sort: SORT,
    total: entries.length,
    entries,
    me: null,
    nextCursor: null,
    rankedAt: '2026-11-24T05:31:00Z',
    ...extra,
  };
}

function neverBuilt(
  scopeType: string,
  scopeId: number,
  kind: LeaderboardKind,
): LeaderboardResponse {
  return board(scopeType, scopeId, kind, [], { sort: [], total: 0, rankedAt: null });
}

function parse(url: URL): { kind: LeaderboardKind; cursor: number; size: number } {
  const kind = (url.searchParams.get('kind') ?? 'SINGLE') as LeaderboardKind;
  return {
    kind,
    cursor: Number(url.searchParams.get('cursor') ?? 0),
    size: Number(url.searchParams.get('size') ?? 20),
  };
}

/** The Build now state of the owned group: the first call builds, the next ones are inside the cooldown. */
let ownedGroupBuilt = false;

export const leaderboardHandlers: HttpHandler[] = [
  http.get('/api/sessions/group/:groupId/leaderboard', ({ request, params }) => {
    const unauthorized = requireAuth(request);
    if (unauthorized) return unauthorized;
    const groupId = Number(params.groupId);
    const { kind, cursor, size } = parse(new URL(request.url));
    if (groupId === mockOwnedGroup.id) {
      // CLIENT-SESSION-82: a group whose leaderboard reset is being recounted answers no entries and says so
      const resetState = stateForRead(sessionIdFromRequest(request), groupId);
      if (resetState !== 'READY') {
        return HttpResponse.json(apiResponse({ ...board('GROUP', groupId, kind, []), resetState }));
      }
      const entries = Array.from({ length: 3 }, (_, index) => singleEntry(index + 1));
      return HttpResponse.json(
        apiResponse({ ...board('GROUP', groupId, kind, kind === 'PARTNER' ? [pairEntry(1)] : entries), resetState }),
      );
    }
    if (groupId !== mockGroup.id) {
      return HttpResponse.json(apiError('Not a member', 'SESSION_GROUP_MEMBER_REQUIRED'), {
        status: 403,
      });
    }
    if (kind === 'PARTNER') {
      const pairs = Array.from({ length: 4 }, (_, index) => pairEntry(index + 1));
      return HttpResponse.json(apiResponse(board('GROUP', groupId, kind, pairs)));
    }
    const resetState = stateForRead(sessionIdFromRequest(request), groupId);
    if (resetState !== 'READY') return HttpResponse.json(apiResponse({ ...board('GROUP', groupId, kind, []), resetState }));
    const all = Array.from({ length: GROUP_SINGLE_TOTAL }, (_, index) => singleEntry(index + 1));
    const entries = all.slice(cursor, cursor + size);
    const next = cursor + size < all.length ? cursor + size : null;
    return HttpResponse.json(
      apiResponse(
        board('GROUP', groupId, kind, entries, {
          total: GROUP_SINGLE_TOTAL,
          nextCursor: next,
          me: all[ME_RANK - 1],
        }),
      ),
    );
  }),

  http.post('/api/sessions/group/:groupId/leaderboard/refresh', ({ request, params }) => {
    const unauthorized = requireAuth(request);
    if (unauthorized) return unauthorized;
    const groupId = Number(params.groupId);
    if (groupId !== mockOwnedGroup.id) {
      return HttpResponse.json(apiError('Owner or admin only', 'SESSION_GROUP_ADMIN_REQUIRED'), {
        status: 403,
      });
    }
    if (ownedGroupBuilt) {
      return HttpResponse.json(
        apiError('Built recently', 'SESSION_RANKING_COOLDOWN', { retryAfterSeconds: 38 * 60 }),
        { status: 429 },
      );
    }
    ownedGroupBuilt = true;
    const now = Date.now();
    return HttpResponse.json(
      apiResponse<LeaderboardRefreshResponse>({
        rankedAt: new Date(now).toISOString(),
        nextRefreshAt: new Date(now + 60 * 60 * 1000).toISOString(),
      }),
    );
  }),

  // CLIENT-SHARE-1 (SESSION-97): the wider boards are readable without a token.
  http.get('/api/leaderboards/regions/:regionId', ({ request, params }) => {
    const regionId = Number(params.regionId);
    const { kind } = parse(new URL(request.url));
    if (regionId !== 101)
      return HttpResponse.json(apiResponse(neverBuilt('REGION', regionId, kind)));
    const entries = Array.from({ length: 3 }, (_, index) => singleEntry(index + 1));
    return HttpResponse.json(
      apiResponse(board('REGION', regionId, kind, kind === 'PARTNER' ? [pairEntry(1)] : entries)),
    );
  }),

  // CLIENT-SHARE-1 (SESSION-97): the wider boards are readable without a token.
  http.get('/api/leaderboards/countries/:countryId', ({ request, params }) => {
    const countryId = Number(params.countryId);
    const { kind } = parse(new URL(request.url));
    if (countryId !== 1)
      return HttpResponse.json(apiResponse(neverBuilt('COUNTRY', countryId, kind)));
    const entries = Array.from({ length: 3 }, (_, index) => singleEntry(index + 1));
    return HttpResponse.json(
      apiResponse(board('COUNTRY', countryId, kind, kind === 'PARTNER' ? [pairEntry(1)] : entries)),
    );
  }),
];
