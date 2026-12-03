import { http, HttpResponse, type HttpHandler } from 'msw';
import type { ApiResponse } from '../../../src/shared/types/api.ts';
import type {
  PlayerStatisticsResponse,
  StatsGame,
  StatsGamesPage,
  StatsGroup,
  StatsPlayer,
} from '../../../src/shared/types/statistics.ts';
import type {
  GroupMemberStatisticsResponse,
  GroupStatisticsMember,
  GroupStatisticsResponse,
} from '../../../src/shared/types/groupStatistics.ts';
import { mockGroup, mockOwnedGroup, mockUser } from '../fixtures.ts';

/*
 * CLIENT-SESSION-41 (SESSION-73): `GET /api/stats/me` and `GET /api/stats/me/games`, answering like the real read API.
 * Sport 1 (Badminton) has statistics on: 25 partners (so a second page of 20 + 5 exists), two places and 45 counted games (so the
 * history needs a second page by cursor). Every other sport has statistics off: no columns, no values and no lists, while the history is
 * still readable (empty here). Names and numbers are deterministic so a spec can assert them.
 */

const BADMINTON_ID = 1;
const COLUMNS = ['games', 'wins', 'losses', 'winRate', 'scoreDiff', 'sessions'];
const PARTNER_TOTAL = 25;
const GAMES_TOTAL = 45;

function apiResponse<T>(data: T, message = 'Success'): ApiResponse<T> {
  return { success: true, message, data, timestamp: new Date().toISOString() };
}

function apiError(message: string, errorCode?: string): ApiResponse<null> {
  return { success: false, message, data: null, timestamp: new Date().toISOString(), errorCode };
}

function requireAuth(request: Request): Response | null {
  if (!request.headers.get('Authorization'))
    return HttpResponse.json(apiError('Unauthorized'), { status: 401 });
  return null;
}

const player = (id: string, fullName: string): StatsPlayer => ({ id, fullName, avatarUrl: null });

const totals = {
  all: { games: 45, wins: 27, losses: 18, winRate: 0.6, scoreDiff: 51, sessions: 30 },
  ranked: { games: 12, wins: 8, losses: 4, winRate: 8 / 12, scoreDiff: 20, sessions: 10 },
  normal: { games: 33, wins: 19, losses: 14, winRate: 19 / 33, scoreDiff: 31, sessions: 24 },
};

function partner(index: number): StatsGroup {
  const games = 30 - index;
  return {
    players: [player(`partner-${index}`, `Partner ${index}`)],
    values: {
      all: {
        games,
        wins: Math.round(games * 0.6),
        losses: games - Math.round(games * 0.6),
        winRate: 0.6,
        scoreDiff: games,
      },
      ranked: { games: Math.floor(games / 3), wins: 1, losses: 1, winRate: 0.5, scoreDiff: 2 },
      normal: {
        games: games - Math.floor(games / 3),
        wins: 1,
        losses: 1,
        winRate: 0.5,
        scoreDiff: 3,
      },
    },
  };
}

function game(index: number): StatsGame {
  const won = index % 3 !== 0;
  return {
    recordId: 1000 - index,
    sessionId: 200 + index,
    title: index === 1 ? null : `Game night ${index}`,
    playedAt: new Date(Date.UTC(2026, 10, 25 - (index % 20), 10, 0, 0)).toISOString(),
    ranking: index % 4 === 0,
    outcome: index === 5 ? 'DRAW' : won ? 'WIN' : 'LOSS',
    teams: [
      {
        players: [
          player(mockUser.id, 'Jordan Lee'),
          player(`partner-${index % 5}`, `Partner ${index % 5}`),
        ],
        scores: [won ? 21 : 15],
      },
      {
        players: [
          player(`op-${index}-a`, `Opponent ${index}A`),
          player(`op-${index}-b`, `Opponent ${index}B`),
        ],
        scores: [won ? 15 : 21],
      },
    ],
  };
}

const GROUP_COLUMNS = ['games', 'wins', 'losses', 'winRate', 'sessions'];
const GROUP_MEMBER_TOTAL = 24;
const MEMBER_PARTNER_TOTAL = 22;

function groupMember(index: number): GroupStatisticsMember {
  const games = 40 - index;
  return {
    // the signed-in test user is the 7th member of the server's order (the client moves them first, CLIENT-SESSION-42)
    member:
      index === 7
        ? player(mockUser.id, `${mockUser.firstName} ${mockUser.lastName}`)
        : player(`group-member-${index}`, `Member ${index}`),
    values: {
      games,
      wins: Math.floor(games / 2),
      losses: games - Math.floor(games / 2),
      winRate: 0.5,
      sessions: games - 5,
    },
  };
}

export const statsHandlers: HttpHandler[] = [
  http.get('/api/stats/me', ({ request }) => {
    const unauthorized = requireAuth(request);
    if (unauthorized) return unauthorized;
    const url = new URL(request.url);
    const sportId = Number(url.searchParams.get('sportId'));
    if (!Number.isInteger(sportId) || sportId <= 0) {
      return HttpResponse.json(apiError('sportId is required', 'VALIDATION_ERROR'), {
        status: 400,
      });
    }
    if (sportId !== BADMINTON_ID) {
      // Statistics off for every other sport: nothing is shown (columns empty, no values, no lists).
      const off: PlayerStatisticsResponse = {
        sportId,
        columns: [],
        totals: { all: {}, ranked: {}, normal: {} },
        pairs: [],
        pairsTotal: 0,
        partners: [],
        partnersTotal: 0,
        scopes: [],
        asOf: null,
      };
      return HttpResponse.json(apiResponse(off));
    }
    const page = Number(url.searchParams.get('page') ?? 0);
    const size = Number(url.searchParams.get('size') ?? 20);
    const all = Array.from({ length: PARTNER_TOTAL }, (_, index) => partner(index + 1));
    const body: PlayerStatisticsResponse = {
      sportId,
      columns: COLUMNS,
      totals,
      pairs: [],
      pairsTotal: 0,
      partners: all.slice(page * size, page * size + size),
      partnersTotal: PARTNER_TOTAL,
      scopes: [
        { scope: 'REGION', countryId: 1, regionId: 101, values: { games: 8 } },
        { scope: 'COUNTRY', countryId: 1, regionId: null, values: { games: 12 } },
      ],
      asOf: '2026-11-24T05:31:00Z',
    };
    return HttpResponse.json(apiResponse(body));
  }),

  http.get('/api/stats/me/games', ({ request }) => {
    const unauthorized = requireAuth(request);
    if (unauthorized) return unauthorized;
    const url = new URL(request.url);
    const sportId = Number(url.searchParams.get('sportId'));
    const size = Number(url.searchParams.get('size') ?? 20);
    if (sportId !== BADMINTON_ID)
      return HttpResponse.json(apiResponse<StatsGamesPage>({ games: [], nextCursor: null }));
    const cursor = url.searchParams.get('cursor');
    const all = Array.from({ length: GAMES_TOTAL }, (_, index) => game(index + 1));
    // The cursor is the last record id of the previous page: continue after it (record ids fall as the games get older).
    const start =
      cursor === null ? 0 : all.findIndex((candidate) => candidate.recordId === Number(cursor)) + 1;
    const games = all.slice(start, start + size);
    const last = games[games.length - 1];
    const hasMore = start + size < all.length;
    return HttpResponse.json(
      apiResponse<StatsGamesPage>({ games, nextCursor: hasMore && last ? last.recordId : null }),
    );
  }),

  // CLIENT-SESSION-65 (SESSION-73): the group's members' statistics. The group the test user only belongs to (`mockGroup`, Badminton)
  // has statistics on and 24 members with a counted game (so a second page of 20 + 4 exists); every other group answers the member
  // refusal. A group's columns are its own list (here without `scoreDiff`).
  http.get('/api/sessions/group/:groupId/stats', ({ request, params }) => {
    const unauthorized = requireAuth(request);
    if (unauthorized) return unauthorized;
    if (Number(params.groupId) === mockOwnedGroup.id) {
      // The group the test user owns has statistics off: nothing is counted, no columns.
      const off: GroupStatisticsResponse = {
        sportId: mockOwnedGroup.sportId ?? 0,
        columns: [],
        members: { content: [], totalElements: 0, totalPages: 0, number: 0, size: 20, last: true },
        asOf: null,
      };
      return HttpResponse.json(apiResponse(off));
    }
    if (Number(params.groupId) !== mockGroup.id) {
      return HttpResponse.json(apiError('Not a member', 'SESSION_GROUP_MEMBER_REQUIRED'), {
        status: 403,
      });
    }
    const url = new URL(request.url);
    const page = Number(url.searchParams.get('page') ?? 0);
    const size = Number(url.searchParams.get('size') ?? 20);
    const all = Array.from({ length: GROUP_MEMBER_TOTAL }, (_, index) => groupMember(index + 1));
    const content = all.slice(page * size, page * size + size);
    const body: GroupStatisticsResponse = {
      sportId: BADMINTON_ID,
      columns: GROUP_COLUMNS,
      members: {
        content,
        totalElements: GROUP_MEMBER_TOTAL,
        totalPages: Math.ceil(GROUP_MEMBER_TOTAL / size),
        number: page,
        size,
        last: (page + 1) * size >= GROUP_MEMBER_TOTAL,
      },
      asOf: '2026-11-24T05:31:00Z',
    };
    return HttpResponse.json(apiResponse(body));
  }),

  http.get('/api/sessions/group/:groupId/stats/members/:userId', ({ request, params }) => {
    const unauthorized = requireAuth(request);
    if (unauthorized) return unauthorized;
    if (Number(params.groupId) !== mockGroup.id) {
      return HttpResponse.json(apiError('Not a member', 'SESSION_GROUP_MEMBER_REQUIRED'), {
        status: 403,
      });
    }
    const userId = String(params.userId);
    const url = new URL(request.url);
    const page = Number(url.searchParams.get('page') ?? 0);
    const size = Number(url.searchParams.get('size') ?? 20);
    const index = Number(userId.replace('group-member-', ''));
    const member = player(userId, Number.isInteger(index) ? `Member ${index}` : null);
    // A member with no row: null values, empty lists, no update time.
    if (userId === 'group-member-none') {
      const none: GroupMemberStatisticsResponse = {
        sportId: BADMINTON_ID,
        columns: GROUP_COLUMNS,
        member: player(userId, 'No Row Member'),
        totals: {},
        pairs: [],
        pairsTotal: 0,
        partners: [],
        partnersTotal: 0,
        asOf: null,
      };
      return HttpResponse.json(apiResponse(none));
    }
    const partners = Array.from({ length: MEMBER_PARTNER_TOTAL }, (_, n) => ({
      players: [player(`partner-of-${index}-${n + 1}`, `Partner ${n + 1}`)],
      values: {
        games: 20 - n,
        wins: 10 - Math.floor(n / 2),
        losses: 10 - Math.ceil(n / 2),
        winRate: 0.5,
        sessions: 10,
      },
    }));
    const body: GroupMemberStatisticsResponse = {
      sportId: BADMINTON_ID,
      columns: GROUP_COLUMNS,
      member,
      totals: { games: 24, wins: 15, losses: 9, winRate: 0.625, sessions: 12 },
      pairs: [],
      pairsTotal: 0,
      partners: partners.slice(page * size, page * size + size),
      partnersTotal: MEMBER_PARTNER_TOTAL,
      asOf: '2026-11-24T05:31:00Z',
    };
    return HttpResponse.json(apiResponse(body));
  }),
];
