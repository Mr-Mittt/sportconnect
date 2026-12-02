import { http, HttpResponse, type HttpHandler } from 'msw';
import type { ApiResponse } from '../../../src/shared/types/api.ts';
import type {
  GroupMemberStatisticsResponse,
  GroupStatisticsMember,
  GroupStatisticsResponse,
} from '../../../src/shared/types/groupStatistics.ts';
import type {
  LeaderboardEntry,
  LeaderboardKind,
  LeaderboardRefreshResponse,
  LeaderboardResponse,
} from '../../../src/shared/types/leaderboard.ts';
import type { StatsPlayer } from '../../../src/shared/types/statistics.ts';
import { mockOwnedGroup, mockUser } from '../fixtures.ts';

/*
 * CLIENT-SESSION-68 (SESSION-55): a season's statistics and leaderboard, answering like the real read API for the seasons seeded in `groups.ts`
 * (the owned group's: 101 Autumn ladder ONGOING, 102 Summer cup FINALISED that started from the group's ranks, 103 Spring test CANCELLED,
 * 104 Winter league COMPLETED that counted nothing; any other id is empty too):
 *  - `.../stats` and `.../stats/members/{userId}`: 3 members with a counted game in 101, none elsewhere;
 *  - `.../leaderboard`: 101 has a board (ranked 24 Nov, `prevRank` set), 102 its final board (`initRank` set for all but the last subject), 104 never built (null `rankedAt`);
 *  - `.../leaderboard/refresh`: owner or admin of the owned group; the first call builds, the next ones are inside the cooldown (429).
 */

const BADMINTON_ID = 1;
const COLUMNS = ['games', 'wins', 'losses', 'winRate'];
const SORT = [
  { key: 'wins', dir: 'DESC' as const },
  { key: 'games', dir: 'DESC' as const },
  { key: 'winRate', dir: 'DESC' as const },
];

const apiResponse = <T>(data: T): ApiResponse<T> => ({
  success: true,
  message: 'Success',
  data,
  timestamp: new Date().toISOString(),
});
const apiError = (message: string, errorCode: string, errorParams?: Record<string, unknown>) => ({
  success: false,
  message,
  data: null,
  timestamp: new Date().toISOString(),
  errorCode,
  errorParams,
});
const person = (id: string, fullName: string): StatsPlayer => ({ id, fullName, avatarUrl: null });
const requireAuth = (request: Request): Response | null =>
  request.headers.get('Authorization')
    ? null
    : HttpResponse.json(apiError('Unauthorized', 'UNAUTHORIZED'), { status: 401 });

const NAMES = ['Linh Tran', 'Minh Khoa', 'An Pham'];
const SEASON_MEMBERS = 3;
const memberId = (index: number) => (index === 0 ? mockUser.id : `season-member-${index}`);
const memberName = (index: number) =>
  index === 0
    ? `${mockUser.firstName} ${mockUser.lastName}`
    : (NAMES[index - 1] ?? `Member ${index}`);

function memberRow(index: number): GroupStatisticsMember {
  const games = 8 - index;
  const wins = Math.max(games - 3 - index, 0);
  return {
    member: person(memberId(index), memberName(index)),
    values: { games, wins, losses: games - wins, winRate: wins / games },
  };
}

function entry(index: number, prevRank: number | null, initRank: number | null): LeaderboardEntry {
  const wins = 10 - index;
  return {
    rank: index + 1,
    prevRank,
    initRank,
    players: [person(memberId(index), memberName(index))],
    values: [wins, 14 - index, Math.round((wins / (14 - index)) * 1000) / 1000],
  };
}

function pair(index: number, initRank: number | null): LeaderboardEntry {
  return {
    rank: index + 1,
    prevRank: index + 1,
    initRank,
    players: [
      person(`pair-${index}-a`, `Pair ${index + 1} A`),
      person(`pair-${index}-b`, `Pair ${index + 1} B`),
    ],
    values: [6 - index, 8, (6 - index) / 8],
  };
}

function board(
  seasonId: number,
  kind: LeaderboardKind,
  entries: LeaderboardEntry[],
  rankedAt: string | null,
): LeaderboardResponse {
  return {
    sportId: BADMINTON_ID,
    scopeType: 'SEASON',
    scopeId: seasonId,
    kind,
    sort: rankedAt === null ? [] : SORT,
    total: entries.length,
    entries,
    me: null,
    nextCursor: null,
    rankedAt,
  };
}

function seasonBoard(seasonId: number, kind: LeaderboardKind): LeaderboardResponse {
  if (seasonId === 101) {
    return board(
      seasonId,
      kind,
      kind === 'PARTNER'
        ? [pair(0, null)]
        : [entry(0, 3, null), entry(1, 1, null), entry(2, null, null)],
      '2026-11-24T05:31:00Z',
    );
  }
  if (seasonId === 102 || seasonId === 103) {
    // a finalised season that started from the group's ranks: the move is `initRank` minus the final rank; the last subject was not on the group board then
    return board(
      seasonId,
      kind,
      kind === 'PARTNER'
        ? [pair(0, 3), pair(1, null)]
        : [entry(0, 1, 4), entry(1, 2, 1), entry(2, 3, null)],
      '2026-12-02T00:05:00Z',
    );
  }
  return board(seasonId, kind, [], null);
}

/** The Build now state of the Autumn ladder: the first call builds, the next ones are inside the cooldown. */
let built = false;

export const seasonStatsHandlers: HttpHandler[] = [
  http.get('/api/sessions/group/:groupId/seasons/:seasonId/stats', ({ request, params }) => {
    const unauthorized = requireAuth(request);
    if (unauthorized) return unauthorized;
    const counted = Number(params.seasonId) === 101;
    const rows = counted
      ? Array.from({ length: SEASON_MEMBERS }, (_, index) => memberRow(index))
      : [];
    const body: GroupStatisticsResponse = {
      sportId: BADMINTON_ID,
      columns: COLUMNS,
      members: {
        content: rows,
        totalElements: rows.length,
        totalPages: counted ? 1 : 0,
        number: 0,
        size: 20,
        last: true,
      },
      asOf: counted ? '2026-11-24T05:31:00Z' : null,
    };
    return HttpResponse.json(apiResponse(body));
  }),

  http.get(
    '/api/sessions/group/:groupId/seasons/:seasonId/stats/members/:userId',
    ({ request, params }) => {
      const unauthorized = requireAuth(request);
      if (unauthorized) return unauthorized;
      const userId = String(params.userId);
      const index = userId === mockUser.id ? 0 : Number(userId.replace('season-member-', ''));
      const body: GroupMemberStatisticsResponse = {
        sportId: BADMINTON_ID,
        columns: COLUMNS,
        member: person(userId, memberName(Number.isInteger(index) ? index : 1)),
        totals: { games: 8, wins: 5, losses: 3, winRate: 0.625 },
        pairs: [],
        pairsTotal: 0,
        partners: [],
        partnersTotal: 0,
        asOf: '2026-11-24T05:31:00Z',
      };
      return HttpResponse.json(apiResponse(body));
    },
  ),

  http.get('/api/sessions/group/:groupId/seasons/:seasonId/leaderboard', ({ request, params }) => {
    const unauthorized = requireAuth(request);
    if (unauthorized) return unauthorized;
    const kind = (new URL(request.url).searchParams.get('kind') ?? 'SINGLE') as LeaderboardKind;
    return HttpResponse.json(apiResponse(seasonBoard(Number(params.seasonId), kind)));
  }),

  http.post(
    '/api/sessions/group/:groupId/seasons/:seasonId/leaderboard/refresh',
    ({ request, params }) => {
      const unauthorized = requireAuth(request);
      if (unauthorized) return unauthorized;
      if (Number(params.groupId) !== mockOwnedGroup.id) {
        return HttpResponse.json(apiError('Owner or admin only', 'SESSION_GROUP_ADMIN_REQUIRED'), {
          status: 403,
        });
      }
      if (built) {
        return HttpResponse.json(
          apiError('Built recently', 'SESSION_RANKING_COOLDOWN', { retryAfterSeconds: 38 * 60 }),
          { status: 429 },
        );
      }
      built = true;
      const now = Date.now();
      return HttpResponse.json(
        apiResponse<LeaderboardRefreshResponse>({
          rankedAt: new Date(now).toISOString(),
          nextRefreshAt: new Date(now + 60 * 60 * 1000).toISOString(),
        }),
      );
    },
  ),
];
