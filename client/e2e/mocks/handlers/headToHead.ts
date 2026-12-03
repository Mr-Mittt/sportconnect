import { http, HttpResponse, type HttpHandler } from 'msw';
import type { ApiResponse } from '../../../src/shared/types/api.ts';
import type {
  HeadToHeadOpponent,
  HeadToHeadOpponentsResponse,
  HeadToHeadPair,
  HeadToHeadPairsResponse,
  HeadToHeadRecord,
} from '../../../src/shared/types/headToHead.ts';
import type { StatsPlayer } from '../../../src/shared/types/statistics.ts';
import { mockGroup, mockOwnedGroup, mockUser } from '../fixtures.ts';

/*
 * CLIENT-SESSION-56 (SESSION-76): the head-to-head reads, answering like the real API.
 *  - The group's (`/api/sessions/group/{groupId}/h2h/members/{userId}/...`): only `mockGroup` (the test user belongs to it; any other group is the 403
 *    a non-member gets). Every member has the same 12 opponents (the list of `design-reference-head-to-head.html`: Linh Tran 7-3 first, Tuan Do 2-5 is
 *    the most lost to), except `group-member-none`, who has none. Partner `...-1` of a member has 12 opposing pairs (ten show, then Load more) and
 *    partner `...-2` has 3 pairs and a row at its cap (`capped`); any other partner has 3 pairs.
 *  - The season's (`.../seasons/{seasonId}/h2h/...`): the owned group's season 101 has 4 opponents for anyone, any other season has none.
 * The sizes are the real API's: `page` from 0, `size` 1 to 50, `total` is the whole count.
 */

const BADMINTON_ID = 1;

const apiResponse = <T>(data: T): ApiResponse<T> => ({
  success: true,
  message: 'Success',
  data,
  timestamp: new Date().toISOString(),
});
const apiError = (message: string, errorCode: string) => ({
  success: false,
  message,
  data: null,
  timestamp: new Date().toISOString(),
  errorCode,
});
const person = (id: string, fullName: string | null): StatsPlayer => ({
  id,
  fullName,
  avatarUrl: null,
});
const record = (wins: number, losses: number): HeadToHeadRecord => ({
  wins,
  losses,
  draws: null,
  games: wins + losses,
});
const requireAuth = (request: Request): Response | null =>
  request.headers.get('Authorization')
    ? null
    : HttpResponse.json(apiError('Unauthorized', 'UNAUTHORIZED'), { status: 401 });
const notAMember = () =>
  HttpResponse.json(apiError('Not a member', 'SESSION_GROUP_MEMBER_REQUIRED'), { status: 403 });

const TWELVE: Array<[string, number, number]> = [
  ['Linh Tran', 7, 3],
  ['Minh Khoa', 5, 4],
  ['An Pham', 4, 4],
  ['Hoa Vu', 6, 1],
  ['Tuan Do', 2, 5],
  ['Quang Ngo', 3, 3],
  ['Phuc Le', 3, 2],
  ['Nam Bui', 1, 4],
  ['Khanh Ta', 2, 1],
  ['Dung Ha', 1, 2],
  ['Viet Tong', 2, 0],
  ['Thu Huynh', 0, 2],
];
const opponents = (names: Array<[string, number, number]>): HeadToHeadOpponent[] =>
  names.map(([name, wins, losses], index) => ({
    opponent: person(`h2h-opponent-${index + 1}`, name),
    record: record(wins, losses),
  }));

const pairs = (count: number): HeadToHeadPair[] =>
  Array.from({ length: count }, (_, index) => ({
    opposing: [
      person(`h2h-pair-${index + 1}-a`, `Pair ${index + 1}A`),
      person(`h2h-pair-${index + 1}-b`, `Pair ${index + 1}B`),
    ],
    record: record(3 - (index % 3), index % 3),
  }));

function paged<T>(all: T[], request: Request): { items: T[]; total: number } {
  const url = new URL(request.url);
  const page = Number(url.searchParams.get('page') ?? 0);
  const size = Math.min(Number(url.searchParams.get('size') ?? 20), 50);
  return { items: all.slice(page * size, page * size + size), total: all.length };
}

const memberOf = (userId: string): StatsPlayer =>
  userId === mockUser.id
    ? person(userId, `${mockUser.firstName} ${mockUser.lastName}`)
    : person(userId, `Member ${userId.replace(/^\D+/, '')}`);

function opponentsBody(userId: string, all: HeadToHeadOpponent[], request: Request) {
  const { items, total } = paged(all, request);
  const body: HeadToHeadOpponentsResponse = {
    sportId: BADMINTON_ID,
    player: memberOf(userId),
    items,
    total,
  };
  return HttpResponse.json(apiResponse(body));
}

function pairsBody(userId: string, partnerId: string, request: Request) {
  const count = partnerId.endsWith('-1') ? 12 : 3;
  const { items, total } = paged(pairs(count), request);
  const body: HeadToHeadPairsResponse = {
    sportId: BADMINTON_ID,
    player: memberOf(userId),
    partner: person(partnerId, 'Partner'),
    items,
    total,
    capped: partnerId.endsWith('-2'),
  };
  return HttpResponse.json(apiResponse(body));
}

export const headToHeadHandlers: HttpHandler[] = [
  http.get('/api/sessions/group/:groupId/h2h/members/:userId/opponents', ({ request, params }) => {
    const unauthorized = requireAuth(request);
    if (unauthorized) return unauthorized;
    if (Number(params.groupId) !== mockGroup.id) return notAMember();
    const userId = String(params.userId);
    return opponentsBody(userId, userId === 'group-member-none' ? [] : opponents(TWELVE), request);
  }),

  http.get(
    '/api/sessions/group/:groupId/h2h/members/:userId/partners/:partnerId/pairs',
    ({ request, params }) => {
      const unauthorized = requireAuth(request);
      if (unauthorized) return unauthorized;
      if (Number(params.groupId) !== mockGroup.id) return notAMember();
      return pairsBody(String(params.userId), String(params.partnerId), request);
    },
  ),

  http.get(
    '/api/sessions/group/:groupId/seasons/:seasonId/h2h/members/:userId/opponents',
    ({ request, params }) => {
      const unauthorized = requireAuth(request);
      if (unauthorized) return unauthorized;
      if (Number(params.groupId) !== mockOwnedGroup.id) return notAMember();
      const counted = Number(params.seasonId) === 101;
      return opponentsBody(
        String(params.userId),
        counted ? opponents(TWELVE.slice(0, 4)) : [],
        request,
      );
    },
  ),

  http.get(
    '/api/sessions/group/:groupId/seasons/:seasonId/h2h/members/:userId/partners/:partnerId/pairs',
    ({ request, params }) => {
      const unauthorized = requireAuth(request);
      if (unauthorized) return unauthorized;
      if (Number(params.groupId) !== mockOwnedGroup.id) return notAMember();
      return pairsBody(String(params.userId), String(params.partnerId), request);
    },
  ),
];
