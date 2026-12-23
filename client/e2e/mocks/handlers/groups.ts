import { http, HttpResponse, type HttpHandler } from 'msw';
import type { ApiResponse } from '../../../src/shared/types/api.ts';
import type {
  CreateGroupPayload,
  CreateInvitationPayload,
  Group,
  GroupInfo,
  GroupInvitation,
  GroupMember,
  GroupSearchResult,
  SuggestedGroup,
  GroupSettings,
  JoinRequest,
  JoinRequestPayload,
  UpdateGroupGeneralDataPayload,
  UpdateGroupPayload,
  UpdateGroupSettingsPayload,
} from '../../../src/features/feed/types.ts';
import {
  mockBadmintonLocation,
  mockFriend,
  mockGroup,
  mockGroupInfo,
  mockGroupInvitation,
  mockGroupJoinRequest,
  mockGroupMembers,
  mockGroupSessionRecurrences,
  mockGroupSessionSettings,
  mockGroupSettings,
  mockLocation,
  mockOwnedGroup,
  mockPageResponse,
  mockPublicGroup,
  mockSuggestedGroups,
  mockReceivedInvitation,
  mockSentInvitation,
  mockUser,
} from '../fixtures.ts';
import { mockRegionsByCountryId } from './reference.ts';
import { mockMediaUrl, mockQrUrl } from './media.ts';
import type { CreateSeasonPayload, FittingSeason, Season, SeasonLinksPayload, SeasonSession, SeasonStatus, UpdateSeasonPayload } from '../../../src/features/groups/seasons/types.ts';
import type {
  EffectiveStatsConfig,
  GroupSessionRecurrence,
  GroupSessionSettings,
  GroupStatsConfig,
  RecurrenceMode,
} from '../../../src/features/groups/sessionConfig/types.ts';
import type { RankingRule, RankingRulePayload } from '../../../src/shared/types/leaderboard.ts';
import { matchesName } from '../../../src/shared/lib/nameMatch.ts';
import { getOverrides } from '../overrides.ts';
import { actionsFor, applyStep, type MockFundTask, type MockStep } from './groupFundTasksMock.ts';
import { createSessionStore, sessionIdFromRequest } from '../sessionStore.ts';
import { requestStatsReset, resetGroupStatsResetState, statsResetOf } from './groupStatsResetState.ts';

function apiResponse<T>(data: T, message = 'Success'): ApiResponse<T> {
  return { success: true, message, data, timestamp: new Date().toISOString() };
}

function apiError(message: string): ApiResponse<null> {
  return { success: false, message, data: null, timestamp: new Date().toISOString() };
}

/** A coded failure in the C12 shape: `errorCode` is what the client turns into its own en/vi copy. */
function codedError(status: number, errorCode: string, message: string, errorParams?: Record<string, unknown>): Response {
  return HttpResponse.json({ ...apiError(message), errorCode, ...(errorParams ? { errorParams } : {}) }, { status });
}

/**
 * CLIENT-SESSION-43 (SESSION-55): the season rules as the server checks them, in its order: a name (400 `SESSION_SEASON_NAME_REQUIRED`), a start that is not in the past
 * (`SESSION_SEASON_START_IN_PAST`), an end that is not before the start (`SESSION_SEASON_DATES_INVALID`), at most 31 days (`SESSION_SEASON_TOO_LONG`), at most 2 open seasons
 * (409 `SESSION_SEASON_LIMIT`, a new season only) and no overlap with a season that is not cancelled (409 `SESSION_SEASON_OVERLAP`, naming the clashing season's dates).
 * `editing` is the id of the season being edited: it never clashes with itself and does not count against the limit.
 */
function seasonProblem(body: { name: string; startDate: string; endDate: string }, seasons: Season[], editing: number | null): Response | null {
  if (!body.name || body.name.trim() === '') return codedError(400, 'SESSION_SEASON_NAME_REQUIRED', 'Season name is required');
  if (body.startDate < isoDay(0)) return codedError(400, 'SESSION_SEASON_START_IN_PAST', 'The season cannot start in the past');
  if (body.endDate < body.startDate) return codedError(400, 'SESSION_SEASON_DATES_INVALID', 'The end is before the start');
  const days = Math.round((new Date(`${body.endDate}T00:00:00Z`).getTime() - new Date(`${body.startDate}T00:00:00Z`).getTime()) / 86_400_000) + 1;
  if (days > 31) return codedError(400, 'SESSION_SEASON_TOO_LONG', 'A season lasts at most 31 days');
  const others = seasons.filter((season) => season.id !== editing);
  if (editing === null && others.filter((season) => season.status === 'SCHEDULED' || season.status === 'ONGOING').length >= 2) {
    return codedError(409, 'SESSION_SEASON_LIMIT', 'A group can have at most 2 open seasons');
  }
  const clash = others.find((season) => season.status !== 'CANCELLED' && season.startDate !== null && season.endDate !== null && body.startDate <= season.endDate && body.endDate >= season.startDate);
  if (clash) return codedError(409, 'SESSION_SEASON_OVERLAP', 'The dates overlap another season', { seasonId: clash.id, startDate: clash.startDate, endDate: clash.endDate });
  return null;
}

/**
 * CLIENT-GROUP-GEO-1 (B25): the group's country and region as the server checks them: both or neither (`GROUP_GEO_INCOMPLETE`), a known country
 * (`COUNTRY_UNKNOWN`) and a region of that country (`REGION_UNKNOWN`). `null` when the pair is fine or absent.
 */
function geoProblem(countryId: number | undefined, regionId: number | undefined): Response | null {
  if (countryId === undefined && regionId === undefined) return null;
  if (countryId === undefined || regionId === undefined) return codedError(400, 'GROUP_GEO_INCOMPLETE', 'Send both the country and the region of the group');
  const regions = mockRegionsByCountryId[countryId];
  if (regions === undefined) return codedError(400, 'COUNTRY_UNKNOWN', 'Unknown country');
  if (!regions.some((region) => region.id === regionId)) return codedError(400, 'REGION_UNKNOWN', 'Unknown region');
  return null;
}

const sportRule = (sportId: number, kind: 'SINGLE' | 'PARTNER', sort: RankingRule['sort'], require: RankingRule['require']): RankingRule => ({
  sportId,
  scopeType: 'SPORT',
  scopeId: 0,
  kind,
  sort,
  require,
  version: 1,
  updatedAt: null,
});

/** CLIENT-SESSION-73: the sport's default ranking rules by sport id (what `GET /api/sessions/ranking/rules/{sportId}` answers). */
const SPORT_DEFAULT_RANKING_RULES: Record<number, RankingRule[]> = {
  1: [
    sportRule(1, 'SINGLE', [{ key: 'wins', dir: 'DESC' }, { key: 'games', dir: 'ASC' }], []),
    sportRule(1, 'PARTNER', [{ key: 'wins', dir: 'DESC' }], []),
  ],
  3: [sportRule(3, 'SINGLE', [{ key: 'wins', dir: 'DESC' }, { key: 'winRate', dir: 'DESC' }], [{ key: 'games', op: '>=', value: 3 }])],
};

/*
 * CLIENT-SESSION-62 (SESSION-84, SESSION-54): the group's own list of stats and ranking rules. The sport lists games, wins, losses, win rate, points for and
 * sessions; it turns Points against off (so Pts +/- is off through its operand) and does not list Wins +/-. A group's own list (`statsConfig`) replaces the
 * sport's; `{}` clears it. Removing a stat a group's own ranking rule names is a 409 `SESSION_GROUP_STAT_IN_USE`.
 */
const STAT_CATALOG = ['games', 'wins', 'losses', 'winRate', 'winDiff', 'scoreFor', 'scoreAgainst', 'scoreDiff', 'sessions'];
const SPORT_STAT_COLUMNS = ['games', 'wins', 'losses', 'winRate', 'scoreFor', 'sessions'];
const SPORT_STAT_OFF: Record<string, 'SPORT_DISABLED' | 'OPERAND_DISABLED'> = { scoreAgainst: 'SPORT_DISABLED', scoreDiff: 'OPERAND_DISABLED' };

function effectiveStats(settings: GroupSessionSettings): EffectiveStatsConfig | null {
  if (settings.statisticsEnabled === null) return null;
  const columns = STAT_CATALOG.filter((key) => (settings.statsConfig?.columns ?? SPORT_STAT_COLUMNS).includes(key));
  const off: EffectiveStatsConfig['off'] = {};
  for (const key of STAT_CATALOG) {
    if (SPORT_STAT_OFF[key]) off[key] = SPORT_STAT_OFF[key];
    else if (!columns.includes(key)) off[key] = 'NOT_IN_LIST';
  }
  return {
    columns,
    config: columns.includes('sessions') ? { sessions: settings.statsConfig?.config?.sessions ?? { when: ['joined'], combine: 'OR' } } : {},
    off,
  };
}

function withEffective(settings: GroupSessionSettings): GroupSessionSettings {
  return { ...settings, statsConfig: settings.statsConfig ?? null, effectiveStatsConfig: effectiveStats(settings) };
}

function requireAuth(request: Request): Response | null {
  if (!request.headers.get('Authorization')) {
    return HttpResponse.json(apiError('Unauthorized'), { status: 401 });
  }
  return null;
}

/** The test user's role in a group of this session (`undefined` = not a member), as the group lists carry it. */
/** CLIENT-GROUP-FUND-1: what the mock keeps of a group's fund (the real server's `group_funds` row, with the Treasurer's name resolved at write time). */
interface MockGroupFund {
  setUp: boolean;
  enabled: boolean;
  treasurerId: string | null;
  treasurerName: string | null;
  openingBalance: number;
  balance: number;
  /** CLIENT-GROUP-FUND-6 (B37): the Treasurer's payment details, as the server's `payment_*` columns keep them (the QR as a media id). */
  payment?: MockFundPayment;
}

interface MockFundPayment {
  bankName: string | null;
  accountNumber: string | null;
  accountHolder: string | null;
  note: string | null;
  qrMediaId: string | null;
  updatedById: string | null;
  updatedByName: string | null;
  updatedAt: string | null;
}

/** B37's limits and cleaning, in the server's order: the three one-line fields collapse whitespace, the note keeps its line breaks. */
const FUND_PAYMENT_MAX = { bankName: 100, accountNumber: 50, accountHolder: 100, note: 500 } as const;

function cleanPaymentText(field: keyof typeof FUND_PAYMENT_MAX, value: unknown): { value: string | null } | { tooLong: keyof typeof FUND_PAYMENT_MAX } {
  if (typeof value !== 'string') return { value: null };
  const cleaned = field === 'note' ? value.replace(/\r\n?/g, '\n').trim() : value.trim().replace(/\s+/g, ' ');
  if (cleaned === '') return { value: null };
  return cleaned.length > FUND_PAYMENT_MAX[field] ? { tooLong: field } : { value: cleaned };
}

/** `paymentInfo` as the server's state carries it: null when no text and no picture is set. */
function paymentInfoOf(fund: MockGroupFund): Record<string, unknown> | null {
  const p = fund.payment;
  if (p === undefined || (p.bankName === null && p.accountNumber === null && p.accountHolder === null && p.note === null && p.qrMediaId === null)) return null;
  return { bankName: p.bankName, accountNumber: p.accountNumber, accountHolder: p.accountHolder, note: p.note, qrUrl: p.qrMediaId === null ? null : mockQrUrl(), updatedById: p.updatedById, updatedByName: p.updatedByName, updatedAt: p.updatedAt };
}

function callerRole(state: { userGroupsState: Group[] }, groupId: number): string | null | undefined {
  const group = state.userGroupsState.find((candidate) => candidate.id === groupId);
  return group === undefined ? undefined : group.currentUserRole;
}

/** CLIENT-GROUP-FUND-1: the fund as `GET /api/groups/{id}/fund` answers for a caller: a disabled fund shows a plain member only the flags. */
function fundStateFor(state: GroupsSession, groupId: number, role: string | null): Record<string, unknown> {
  const fund = state.groupFundState[groupId];
  const ownerOrAdmin = role === 'group_owner' || role === 'group_admin';
  const flags = { ownerOrAdmin, treasurer: fund?.treasurerId === mockUser.id };
  if (fund === undefined) {
    return { setUp: false, enabled: false, treasurerId: null, treasurerName: null, currency: null, openingBalance: null, balance: null, paymentInfo: null, ...flags };
  }
  if (!fund.enabled && !ownerOrAdmin) {
    // B37: a plain member sees nothing of a disabled fund; the Treasurer still gets the payment details, and only those
    return { setUp: fund.setUp, enabled: false, treasurerId: null, treasurerName: null, currency: null, openingBalance: null, balance: null, paymentInfo: flags.treasurer ? paymentInfoOf(fund) : null, ...flags };
  }
  const visible: Partial<MockGroupFund> = { ...fund };
  delete visible.payment;
  return { ...visible, currency: 'VND', paymentInfo: paymentInfoOf(fund), ...flags };
}

const ALEX_ID = '44444444-4444-4444-8444-444444444444';

/** CLIENT-GROUP-FUND-2: a seeded fund task (the server's response without the caller's `actions`). */
function seedFundTask(id: number, fields: Partial<MockFundTask> & Pick<MockFundTask, 'kind' | 'authorId' | 'amount'>): MockFundTask {
  return {
    id,
    status: 'OPEN',
    message: null,
    deadline: null,
    assigneeId: null,
    authorName: null,
    assigneeName: null,
    authorAction: null,
    authorComment: null,
    assigneeAction: null,
    assigneeComment: null,
    direct: false,
    verifiedAt: null,
    createdAt: '2026-12-01T00:00:00Z',
    updatedAt: '2026-12-01T00:00:00Z',
    ...fields,
  };
}

/** CLIENT-GROUP-FUND-2: the caller's view of a fund task: the task with the `actions` the rules give the signed-in user. */
function fundTaskView(task: MockFundTask): Record<string, unknown> {
  return { ...task, actions: actionsFor(task, mockUser.id) };
}

function pagedFund<T>(items: T[], page: number, size: number): Record<string, unknown> {
  const content = items.slice(page * size, page * size + size);
  const totalPages = Math.max(1, Math.ceil(items.length / size));
  return { content, totalPages, totalElements: items.length, number: page, size, first: page === 0, last: page >= totalPages - 1, numberOfElements: content.length, empty: content.length === 0 };
}

function fundNameOf(state: GroupsSession, groupId: number, userId: string | null): string | null {
  if (userId === null) return null;
  if (userId === mockUser.id) return `${mockUser.firstName} ${mockUser.lastName}`;
  const fund = state.groupFundState[groupId];
  if (fund?.treasurerId === userId && fund.treasurerName !== null) return fund.treasurerName;
  return (state.groupMembersState[groupId] ?? []).find((member) => member.userId === userId)?.userFullName ?? 'Someone';
}

/** CLIENT-GROUP-FUND-2: the fund tasks' endpoints (B30). Member checks and the enabled fund come first, as on the server. */
function fundTaskHandlers(): HttpHandler[] {
  const gate = (request: Request, params: Record<string, string | readonly string[] | undefined>) => {
    const unauthorized = requireAuth(request);
    if (unauthorized) return { error: unauthorized };
    const groupId = Number(params.groupId);
    const state = groupsSessions.get(sessionIdFromRequest(request));
    const role = callerRole(state, groupId);
    if (role === undefined) return { error: codedError(404, 'GROUP_NOT_FOUND', 'Group not found') };
    if (role === null) return { error: codedError(403, 'GROUP_MEMBER_REQUIRED', 'Only group members can do that') };
    const fund = state.groupFundState[groupId];
    if (fund === undefined || !fund.enabled) return { error: codedError(404, 'GROUP_FUND_NOT_ENABLED', 'The group fund is not enabled') };
    return { groupId, state, fund };
  };
  const create = (state: GroupsSession, groupId: number, fields: Partial<MockFundTask> & Pick<MockFundTask, 'kind' | 'authorId' | 'amount'>): MockFundTask => {
    const now = new Date().toISOString();
    const task: MockFundTask = {
      id: state.nextFundTaskId++,
      status: 'OPEN',
      message: null,
      deadline: null,
      assigneeId: null,
      authorAction: null,
      authorComment: null,
      assigneeAction: null,
      assigneeComment: null,
      direct: false,
      verifiedAt: null,
      createdAt: now,
      updatedAt: now,
      ...fields,
      authorName: fundNameOf(state, groupId, fields.authorId),
      assigneeName: fundNameOf(state, groupId, fields.assigneeId ?? null),
    };
    (state.groupFundTasks[groupId] ??= []).push(task);
    return task;
  };
  const findTask = (state: GroupsSession, groupId: number, taskId: number): MockFundTask | undefined =>
    (state.groupFundTasks[groupId] ?? []).find((task) => task.id === taskId && (task.authorId === mockUser.id || task.assigneeId === mockUser.id));

  return [
    http.post('/api/groups/:groupId/fund/inflows', async ({ request, params }) => {
      const g = gate(request, params);
      if ('error' in g) return g.error;
      if (g.fund.treasurerId !== mockUser.id) return codedError(403, 'GROUP_FUND_NOT_TREASURER', 'Only the Treasurer can do this');
      const body = (await request.json()) as { assigneeIds: string[]; amount: number; message?: string; deadline?: string };
      if (body.deadline !== undefined && new Date(body.deadline) < new Date()) return codedError(400, 'GROUP_FUND_DEADLINE_IN_PAST', 'The deadline is already past');
      const created = body.assigneeIds.map((assigneeId) =>
        create(g.state, g.groupId, { kind: 'IN', authorId: mockUser.id, assigneeId, amount: body.amount, message: body.message ?? null, deadline: body.deadline ?? null }),
      );
      return HttpResponse.json(apiResponse(created.map(fundTaskView)), { status: 201 });
    }),

    http.post('/api/groups/:groupId/fund/outflows', async ({ request, params }) => {
      const g = gate(request, params);
      if ('error' in g) return g.error;
      const body = (await request.json()) as { amount: number; message?: string };
      const task = create(g.state, g.groupId, { kind: 'OUT', authorId: mockUser.id, assigneeId: g.fund.treasurerId, amount: body.amount, message: body.message ?? null });
      return HttpResponse.json(apiResponse(fundTaskView(task)), { status: 201 });
    }),

    http.post('/api/groups/:groupId/fund/contributions', async ({ request, params }) => {
      const g = gate(request, params);
      if ('error' in g) return g.error;
      const body = (await request.json()) as { amount: number; message?: string };
      const task = create(g.state, g.groupId, {
        kind: 'CONTRIBUTION',
        authorId: mockUser.id,
        assigneeId: g.fund.treasurerId,
        amount: body.amount,
        message: body.message ?? null,
        status: 'DONE',
        authorAction: 'DONE',
      });
      return HttpResponse.json(apiResponse(fundTaskView(task)), { status: 201 });
    }),

    http.post('/api/groups/:groupId/fund/expenses', async ({ request, params }) => {
      const g = gate(request, params);
      if ('error' in g) return g.error;
      if (g.fund.treasurerId !== mockUser.id) return codedError(403, 'GROUP_FUND_NOT_TREASURER', 'Only the Treasurer can do this');
      const body = (await request.json()) as { amount: number; message?: string };
      if (body.message === undefined || body.message.trim() === '') return codedError(400, 'GROUP_FUND_MESSAGE_REQUIRED', 'A message is required');
      const task = create(g.state, g.groupId, {
        kind: 'OUT',
        authorId: mockUser.id,
        amount: body.amount,
        message: body.message,
        status: 'VERIFIED',
        authorAction: 'VERIFIED',
        direct: true,
        verifiedAt: new Date().toISOString(),
      });
      g.fund.balance -= body.amount;
      return HttpResponse.json(apiResponse(fundTaskView(task)), { status: 201 });
    }),

    http.post('/api/groups/:groupId/fund/tasks/:taskId/:step', async ({ request, params }) => {
      const g = gate(request, params);
      if ('error' in g) return g.error;
      const task = findTask(g.state, g.groupId, Number(params.taskId));
      if (task === undefined) return codedError(404, 'GROUP_FUND_TASK_NOT_FOUND', 'Task not found');
      const text = await request.text();
      const comment = text === '' ? null : ((JSON.parse(text) as { comment?: string | null }).comment ?? null);
      const result = applyStep(task, params.step as MockStep, mockUser.id, comment, new Date().toISOString());
      if (result.ok === false) return codedError(result.status, result.errorCode, 'Not allowed');
      g.fund.balance += result.balanceDelta;
      return HttpResponse.json(apiResponse(fundTaskView(task)));
    }),

    http.put('/api/groups/:groupId/fund/tasks/:taskId', async ({ request, params }) => {
      const g = gate(request, params);
      if ('error' in g) return g.error;
      const task = findTask(g.state, g.groupId, Number(params.taskId));
      if (task === undefined) return codedError(404, 'GROUP_FUND_TASK_NOT_FOUND', 'Task not found');
      const body = (await request.json()) as { amount?: number; message?: string };
      if (!actionsFor(task, mockUser.id).includes('EDIT')) return codedError(409, 'GROUP_FUND_TASK_STATE_CHANGED', 'The task is no longer in a state that allows this');
      if (task.assigneeAction !== null && (body.amount !== undefined || body.message !== undefined)) {
        return codedError(409, 'GROUP_FUND_TASK_EDIT_NOT_ALLOWED', 'The amount and the message can only be changed before the other person has answered');
      }
      if (body.amount !== undefined) task.amount = body.amount;
      if (body.message !== undefined) task.message = body.message === '' ? null : body.message;
      return HttpResponse.json(apiResponse(fundTaskView(task)));
    }),

    http.get('/api/groups/:groupId/fund/tasks', ({ request, params }) => {
      const g = gate(request, params);
      if ('error' in g) return g.error;
      const url = new URL(request.url);
      const side = url.searchParams.get('as') === 'author' ? 'authorId' : 'assigneeId';
      const authorList = side === 'authorId';
      const statuses = (url.searchParams.get('status') ?? 'OPEN,DONE').split(',');
      const mine = (g.state.groupFundTasks[g.groupId] ?? []).filter((task) => task[side] === mockUser.id && statuses.includes(task.status) && !(authorList && task.assigneeId === task.authorId)).reverse();
      return HttpResponse.json(apiResponse(pagedFund(mine.map(fundTaskView), Number(url.searchParams.get('page') ?? 0), Number(url.searchParams.get('size') ?? 20))));
    }),

    http.get('/api/groups/:groupId/fund/history', ({ request, params }) => {
      const g = gate(request, params);
      if ('error' in g) return g.error;
      const url = new URL(request.url);
      const entries = (g.state.groupFundTasks[g.groupId] ?? [])
        .filter((task) => task.status === 'VERIFIED')
        .reverse()
        .map((task) => ({
          id: task.id,
          kind: task.kind,
          amount: task.amount,
          message: task.message,
          authorId: task.authorId,
          authorName: task.authorName,
          assigneeId: task.assigneeId,
          assigneeName: task.assigneeName,
          direct: task.direct,
          counted: true,
          verifiedAt: task.verifiedAt,
        }));
      return HttpResponse.json(apiResponse(pagedFund(entries, Number(url.searchParams.get('page') ?? 0), Number(url.searchParams.get('size') ?? 20))));
    }),
  ];
}

/*
 * CLIENT-SESSION-43 (SESSION-55): the group seasons mock. Dates are plain local dates in Asia/Ho_Chi_Minh (the mock group timezone), built relative to today so the
 * statuses stay right whenever the suite runs; `startAt` and `endAt` (exclusive) are the instants of the start of the first day and of the day after the last.
 */
const SEASON_ZONE = 'Asia/Ho_Chi_Minh';
const isoDay = (offsetDays: number): string => {
  const date = new Date();
  date.setDate(date.getDate() + offsetDays);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
};
const nextDay = (iso: string): string => {
  const date = new Date(`${iso}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + 1);
  return date.toISOString().slice(0, 10);
};
const SEASON_STATS = { columns: ['games', 'wins', 'losses', 'winRate'], config: {} };
const SEASON_RULE = {
  SINGLE: { sort: [{ key: 'wins', dir: 'DESC' as const }, { key: 'games', dir: 'ASC' as const }], require: [] },
  PARTNER: { sort: [{ key: 'winRate', dir: 'DESC' as const }], require: [{ key: 'games', op: '>=' as const, value: 5 }] },
};

function seedSeason(
  id: number,
  groupId: number,
  sportId: number,
  name: string,
  status: SeasonStatus,
  startOffset: number,
  endOffset: number,
  collectionMode: Season['collectionMode'],
  inheritRanks: boolean,
): Season {
  const startDate = isoDay(startOffset);
  const endDate = isoDay(endOffset);
  return {
    id,
    groupId,
    sportId,
    name,
    startAt: new Date(`${startDate}T00:00:00+07:00`).toISOString(),
    endAt: new Date(`${nextDay(endDate)}T00:00:00+07:00`).toISOString(),
    startDate,
    endDate,
    timezone: SEASON_ZONE,
    status,
    collectionMode,
    inheritRanks,
    statsConfig: SEASON_STATS,
    rankingRule: SEASON_RULE,
    postId: String(id + 5000),
    createdBy: mockUser.id,
    createdAt: new Date().toISOString(),
    cancelledAt: status === 'CANCELLED' ? new Date().toISOString() : null,
    finalisedAt: status === 'FINALISED' ? new Date().toISOString() : null,
    linkedSessionCount: 0,
    unlinkedSessionCount: 0,
    likeCount: null,
    isLikedByCurrentUser: null,
  };
}

function seedSeasons(groupId: number, sportId: number): Season[] {
  return [
    // CLIENT-SESSION-67: a completed season an owner can finalise (it overlaps neither the ongoing one nor the finalised one)
    seedSeason(104, groupId, sportId, 'Winter league', 'COMPLETED', -40, -12, 'MANUAL', false),
    seedSeason(101, groupId, sportId, 'Autumn ladder', 'ONGOING', -10, 20, 'AUTO', true),
    seedSeason(102, groupId, sportId, 'Summer cup', 'FINALISED', -100, -70, 'MANUAL', true),
    seedSeason(103, groupId, sportId, 'Spring test', 'CANCELLED', -140, -120, 'AUTO', false),
  ];
}

/*
 * CLIENT-SESSION-67 (SESSION-91, SESSION-92): the sessions in each season. `listed` are the sessions the season has (newest start first when listed), `outside` the ones
 * that fit its dates but are not in it (taken out of an AUTO season, not yet linked to a MANUAL one). Taking a session out moves it from one to the other, so the season's
 * Sessions section and a session's footer (the fitting read) always agree. `SESSION_SEASON` says which season the two fixture sessions of the Sessions mock fit.
 */
function seasonSession(sessionId: number, title: string, daysAgo: number, status: SeasonSession['status']): SeasonSession {
  const start = new Date();
  start.setDate(start.getDate() - daysAgo);
  start.setHours(19, 0, 0, 0);
  return {
    sessionId,
    title,
    scheduledStart: start.toISOString(),
    scheduledEndAt: new Date(start.getTime() + 2 * 60 * 60 * 1000).toISOString(),
    status,
    counted: status === 'COMPLETED',
  };
}
interface SeasonSessions {
  listed: SeasonSession[];
  outside: SeasonSession[];
}
const SESSION_SEASON: Record<number, number> = { 3: 101, 2: 900 };
function seedSeasonSessions(): Record<number, SeasonSessions> {
  return {
    101: {
      listed: [seasonSession(3, 'Ladder night', -3, 'SCHEDULED'), seasonSession(301, 'Monday night', 3, 'COMPLETED'), seasonSession(302, 'Saturday doubles', 5, 'COMPLETED'), seasonSession(303, 'Club night', 8, 'COMPLETED')],
      outside: [seasonSession(304, 'Friday friendly', 6, 'COMPLETED')],
    },
    102: { listed: [seasonSession(501, 'Cup final', 75, 'COMPLETED')], outside: [] },
    104: {
      listed: [seasonSession(401, 'Winter opener', 30, 'COMPLETED'), seasonSession(402, 'Winter derby', 20, 'COMPLETED'), seasonSession(403, 'Late rally', 13, 'ONGOING')],
      outside: [],
    },
    900: { listed: [seasonSession(2, 'Friday 5-a-side', -1, 'SCHEDULED')], outside: [] },
  };
}
const SEASON_WRITABLE: readonly SeasonStatus[] = ['SCHEDULED', 'ONGOING', 'COMPLETED'];

interface GroupsSession {
  userGroupsState: Group[];
  publicGroupsState: GroupSearchResult[];
  // CLIENT-GROUP-DISCOVERY-1: what GET /api/groups/suggested serves (already in the server's order).
  suggestedGroupsState: SuggestedGroup[];
  joinRequestsState: JoinRequest[];
  // GRP-2: keyed by groupId — only mockOwnedGroup has a real fixture entry;
  // any other groupId 404s (no group-settings row for a group that isn't
  // part of this session's fixtures).
  groupSettingsState: Record<number, GroupSettings>;
  // GRP-2: rules/schedule, same keying reasoning as groupSettingsState.
  groupInfoState: Record<number, GroupInfo>;
  // GRP-3: the group-scoped roster/queues Members tab reads — same
  // "only mockOwnedGroup has fixture rows" keying as groupSettingsState.
  groupMembersState: Record<number, GroupMember[]>;
  groupJoinRequestsState: Record<number, JoinRequest[]>;
  sentInvitationsState: Record<number, GroupInvitation[]>;
  // GRP-7: the owner/admin's pending_owner approval queue per group —
  // distinct from sentInvitationsState (which GRP-3 already keys by group
  // and holds every invitation regardless of status, standing in for "the
  // caller's own sent invitations" without actually filtering by inviter).
  // Keeping this separate avoids coupling GRP-7's new merged-queue behavior
  // to GRP-3's existing fixture/tests.
  groupInvitationsState: Record<number, GroupInvitation[]>;
  // CLIENT-GROUP-SESSION-4: a group's regular-session settings and configurations (both modes), keyed by groupId; a group with no entry is OFF, weekly, with none.
  groupSessionSettingsState: Record<number, GroupSessionSettings>;
  // CLIENT-GROUP-FUND-1: a group's fund (groupId -> state); a group with no entry was never set up. `mockOwnedGroup` (the test user owns it) was never set up,
  // `mockGroup` (the test user only belongs to it) has its fund on with a Treasurer and a balance.
  groupFundState: Record<number, MockGroupFund>;
  // CLIENT-GROUP-FUND-2: the fund's tasks (groupId -> tasks, oldest first) and the next id; the rules are `groupFundTasksMock.ts`.
  groupFundTasks: Record<number, MockFundTask[]>;
  nextFundTaskId: number;
  // CLIENT-SESSION-62: a group's own ranking rules (groupId -> rules); none means the sport's rule follows.
  groupRankingRulesState: Record<number, RankingRule[]>;
  // CLIENT-SESSION-43: a group's seasons (groupId -> seasons), newest start first when listed; mockOwnedGroup has one open season and two finished ones, mockGroup one open one.
  groupSeasonsState: Record<number, Season[]>;
  nextSeasonId: number;
  // CLIENT-SESSION-67: the sessions in each season (seasonId -> listed and outside), see seedSeasonSessions.
  seasonSessionsState: Record<number, SeasonSessions>;
  groupSessionRecurrencesState: Record<number, GroupSessionRecurrence[]>;
  // CLIENT-GROUP-SESSION-6: scheduled regular sessions per group and configuration (groupId -> recurrenceId -> how many), what the count endpoint reports and
  // `cancelScheduled` empties. Only these two configurations of mockOwnedGroup have any.
  groupScheduledRegularSessions: Record<number, Record<number, number>>;
  // GRP-7: pending_user invitations addressed to the test user, across every
  // group — not group-scoped, unlike the other invitation state above.
  userPendingInvitationsState: GroupInvitation[];
  nextGroupId: number;
  nextJoinRequestId: number;
  nextMemberId: number;
  nextInvitationId: number;
}

// GRP-4: resolves a search result's id -> display name for a freshly created
// invitation's `inviteeFullName` (the POST body only carries `inviteeId`).
// Same small-dictionary reasoning as friends.ts's KNOWN_USERS — only needs
// to cover ids this mock's own /users/search handler (friends.ts, reused
// as-is for GRP-4) can actually return with `friendshipStatus: 'FRIENDS'`,
// since GRP-4's client drops every non-friend row before an invite is
// reachable at all.
const KNOWN_INVITEE_NAMES: Record<string, string> = {
  [mockFriend.id]: mockFriend.fullName,
};

// FEED-5's own small stateful fake backend, same "not a fixed responder"
// reasoning as feed.ts's postsState — a created group must actually appear
// in a later GET /groups/user/:userId (useCreateGroup's onSuccess cache
// write already handles this client-side, but useUserGroups' background
// invalidate+refetch would otherwise clobber it if this were static).
function defaultGroupsSession(): GroupsSession {
  return {
    userGroupsState: [mockGroup, mockOwnedGroup],
    publicGroupsState: [
      { ...mockGroup, description: mockGroup.description, isMember: true } as unknown as GroupSearchResult,
      mockPublicGroup,
    ],
    suggestedGroupsState: mockSuggestedGroups.map((group) => ({ ...group })),
    joinRequestsState: [],
    // mockGroup (the one the test user only belongs to) has settings and info too: the real server lets a member read them, and the Settings tab of a
    // member shows them read-only. Without them the member's tab raced a 404 ("Couldn't load permission settings") against the test's assertions.
    groupSettingsState: {
      [mockOwnedGroup.id]: { ...mockGroupSettings },
      [mockGroup.id]: { ...mockGroupSettings, groupId: mockGroup.id },
    },
    groupInfoState: {
      [mockOwnedGroup.id]: { ...mockGroupInfo },
      [mockGroup.id]: { ...mockGroupInfo, groupId: mockGroup.id, groupName: mockGroup.groupName, isPrivate: mockGroup.isPrivate },
    },
    groupMembersState: { [mockOwnedGroup.id]: mockGroupMembers.map((member) => ({ ...member })) },
    groupJoinRequestsState: { [mockOwnedGroup.id]: [{ ...mockGroupJoinRequest }] },
    sentInvitationsState: { [mockOwnedGroup.id]: [{ ...mockSentInvitation }] },
    groupInvitationsState: { [mockOwnedGroup.id]: [{ ...mockGroupInvitation }] },
    // mockGroup is the one the test user only belongs to: generation is ON there too, with one Tuesday slot, so a member's read-only view has something to show.
    groupSessionSettingsState: {
      [mockOwnedGroup.id]: { ...mockGroupSessionSettings },
      [mockGroup.id]: { ...mockGroupSessionSettings, groupId: mockGroup.id, statisticsEnabled: true },
    },
    // CLIENT-GROUP-FUND-1
    groupFundState: {
      [mockGroup.id]: {
        setUp: true,
        enabled: true,
        treasurerId: '44444444-4444-4444-8444-444444444444',
        treasurerName: 'Alex Chen',
        openingBalance: 100000,
        balance: 250000,
        // CLIENT-GROUP-FUND-6: set by the current Treasurer, so no warning
        payment: {
          bankName: 'Vietcombank',
          accountNumber: '0123 456 789',
          accountHolder: 'CHEN ALEX',
          note: 'Write your name and "Friday" in the message.\nThanks!',
          qrMediaId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
          updatedById: '44444444-4444-4444-8444-444444444444',
          updatedByName: 'Alex Chen',
          updatedAt: '2026-12-20T09:30:00Z',
        },
      },
    },
    // mockGroup (Treasurer Alex Chen): a fresh InFlow asked of the test user, and a request of the test user that Alex already marked done, so a member
    // can answer one and judge the other without a second signed-in person.
    groupFundTasks: {
      [mockGroup.id]: [
        seedFundTask(1, { kind: 'IN', authorId: ALEX_ID, assigneeId: mockUser.id, amount: 80000, message: 'Court fee', authorName: 'Alex Chen', assigneeName: 'Jordan Lee' }),
        seedFundTask(2, {
          kind: 'OUT',
          authorId: mockUser.id,
          assigneeId: ALEX_ID,
          amount: 45000,
          message: 'Shuttlecocks',
          status: 'DONE',
          assigneeAction: 'DONE',
          assigneeComment: 'handed over at the court',
          authorName: 'Jordan Lee',
          assigneeName: 'Alex Chen',
        }),
      ],
    },
    nextFundTaskId: 3,
    groupRankingRulesState: {},
    groupSeasonsState: { [mockOwnedGroup.id]: seedSeasons(mockOwnedGroup.id, mockOwnedGroup.sportId), [mockGroup.id]: [seedSeason(900, mockGroup.id, mockGroup.sportId, 'Friday ladder', 'ONGOING', -5, 20, 'AUTO', false)] },
    nextSeasonId: 100,
    seasonSessionsState: seedSeasonSessions(),
    groupSessionRecurrencesState: {
      [mockOwnedGroup.id]: mockGroupSessionRecurrences.map((recurrence) => ({ ...recurrence })),
      [mockGroup.id]: [{ ...mockGroupSessionRecurrences[0], groupId: mockGroup.id }],
    },
    groupScheduledRegularSessions: { [mockOwnedGroup.id]: { 1: 2, 4: 1 } },
    userPendingInvitationsState: [{ ...mockReceivedInvitation }],
    nextGroupId: 100,
    nextJoinRequestId: 100,
    nextMemberId: 100,
    nextInvitationId: 100,
  };
}

// MSW-1: session-keyed, same reasoning as feed.ts's feedSessions.
const groupsSessions = createSessionStore(defaultGroupsSession);

export const groupHandlers: HttpHandler[] = [
  // Moved from feed.ts (FEED-5) — now stateful (userGroupsState) so a group
  // created via POST /groups actually appears on refetch. A static handler
  // would otherwise clobber useCreateGroup's optimistic cache write the
  // moment its onSettled background invalidate refires this GET.
  http.get('/api/groups/user/:userId', ({ request }) => {
    const unauthorized = requireAuth(request);
    if (unauthorized) return unauthorized;
    const sessionId = sessionIdFromRequest(request);
    // MSW-1: replaces apiErrors.ts's overrideGroupsToError.
    if (getOverrides(sessionId).groupsError) {
      return HttpResponse.json(apiError('Simulated groups failure'), { status: 500 });
    }
    return HttpResponse.json(
      apiResponse(mockPageResponse(groupsSessions.get(sessionId).userGroupsState), 'Groups retrieved successfully'),
    );
  }),

  http.post('/api/groups', async ({ request }) => {
    const unauthorized = requireAuth(request);
    if (unauthorized) return unauthorized;
    const body = (await request.json()) as CreateGroupPayload;
    if (!body.groupName || body.sportId === undefined) {
      return HttpResponse.json(apiError('Validation failed'), { status: 400 });
    }
    const geoRefusal = geoProblem(body.countryId, body.regionId);
    if (geoRefusal) return geoRefusal;
    if (body.countryId === undefined) return codedError(400, 'GROUP_GEO_REQUIRED', 'The owner\'s profile has no country and region');
    const session = groupsSessions.get(sessionIdFromRequest(request));
    const created: Group = {
      id: session.nextGroupId++,
      sportId: body.sportId,
      groupName: body.groupName,
      description: body.description ?? null,
      avatarUrl: null,
      coverUrl: null,
      isPrivate: body.isPrivate,
      isActive: true,
      createdBy: mockUser.id,
      createdByFullName: `${mockUser.firstName} ${mockUser.lastName}`,
      memberCount: 1,
      currentUserRole: 'group_owner',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      pinnedPosts: null,
      countryId: body.countryId,
      regionId: body.regionId!,
      timezone: null,
    };
    session.userGroupsState = [created, ...session.userGroupsState];
    session.publicGroupsState = [
      { ...created, isMember: true } as unknown as GroupSearchResult,
      ...session.publicGroupsState,
    ];
    return HttpResponse.json(apiResponse(created, 'Group created successfully'), { status: 201 });
  }),

  http.get('/api/groups/public', ({ request }) => {
    const unauthorized = requireAuth(request);
    if (unauthorized) return unauthorized;
    const url = new URL(request.url);
    const sportId = url.searchParams.get('sportId');
    const keyword = url.searchParams.get('keyword');
    let results = groupsSessions.get(sessionIdFromRequest(request)).publicGroupsState;
    if (sportId !== null) {
      results = results.filter((group) => group.sportId === Number(sportId));
    }
    if (keyword !== null && keyword !== '') {
      results = results.filter((group) =>
        group.groupName.toLowerCase().includes(keyword.toLowerCase()),
      );
    }
    return HttpResponse.json(apiResponse(mockPageResponse(results), 'Groups retrieved successfully'));
  }),

  // CLIENT-GROUP-DISCOVERY-1 (B26): the suggested groups and the Join Group dialog's search, one endpoint, paged by number. Mirrors the
  // server: the keyword (name contains, case-insensitive), `sportIds`, the place (the region; else the country; never widened and never
  // defaulted from the caller), and the exclusions (groups the caller is in, has a pending join request to, or a pending invitation to).
  http.get('/api/groups/suggested', ({ request }) => {
    const unauthorized = requireAuth(request);
    if (unauthorized) return unauthorized;
    const url = new URL(request.url);
    const keyword = (url.searchParams.get('keyword') ?? '').trim().toLowerCase();
    const sportIds = url.searchParams.getAll('sportIds').map(Number);
    const countryId = url.searchParams.get('countryId');
    const regionId = url.searchParams.get('regionId');
    const page = Number(url.searchParams.get('page') ?? 0);
    const size = Number(url.searchParams.get('size') ?? 10);
    const session = groupsSessions.get(sessionIdFromRequest(request));
    const excluded = new Set<number>([
      ...session.userGroupsState.map((group) => group.id),
      ...session.joinRequestsState.filter((request_) => request_.status === 'pending').map((request_) => request_.groupId),
      ...session.userPendingInvitationsState.map((invitation) => invitation.groupId),
    ]);
    const eligible = session.suggestedGroupsState.filter(
      (group) =>
        !excluded.has(group.id) &&
        (keyword === '' || group.groupName.toLowerCase().includes(keyword)) &&
        (sportIds.length === 0 || sportIds.includes(group.sportId)) &&
        (regionId !== null ? group.regionId === Number(regionId) : countryId === null || group.countryId === Number(countryId)),
    );
    const content = eligible.slice(page * size, page * size + size);
    return HttpResponse.json(
      apiResponse(
        {
          content,
          totalPages: Math.max(1, Math.ceil(eligible.length / size)),
          totalElements: eligible.length,
          number: page,
          size,
          first: page === 0,
          last: (page + 1) * size >= eligible.length,
          numberOfElements: content.length,
          empty: content.length === 0,
        },
        'Suggested groups retrieved successfully',
      ),
    );
  }),

  http.post('/api/groups/join-requests', async ({ request }) => {
    const unauthorized = requireAuth(request);
    if (unauthorized) return unauthorized;
    const body = (await request.json()) as JoinRequestPayload;
    const session = groupsSessions.get(sessionIdFromRequest(request));
    const targetGroup =
      session.publicGroupsState.find((group) => group.groupName === body.groupName) ??
      session.suggestedGroupsState.find((group) => group.groupName === body.groupName);
    if (!targetGroup) {
      return HttpResponse.json(apiError('Group not found'), { status: 404 });
    }
    const alreadyPending = session.joinRequestsState.some(
      (request_) => request_.groupId === targetGroup.id && request_.status === 'pending',
    );
    if (alreadyPending) {
      return HttpResponse.json(apiError('A pending request already exists'), { status: 400 });
    }
    const created: JoinRequest = {
      id: session.nextJoinRequestId++,
      groupId: targetGroup.id,
      groupName: targetGroup.groupName,
      userId: mockUser.id,
      userFullName: `${mockUser.firstName} ${mockUser.lastName}`,
      userAvatarUrl: null,
      status: 'pending',
      message: body.message ?? null,
      reviewedBy: null,
      reviewedByFullName: null,
      reviewedAt: null,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    session.joinRequestsState = [created, ...session.joinRequestsState];
    return HttpResponse.json(apiResponse(created, 'Join request created successfully'), {
      status: 201,
    });
  }),

  http.get('/api/groups/join-requests/user/:userId', ({ request }) => {
    const unauthorized = requireAuth(request);
    if (unauthorized) return unauthorized;
    const pending = groupsSessions
      .get(sessionIdFromRequest(request))
      .joinRequestsState.filter((request_) => request_.status === 'pending');
    return HttpResponse.json(
      apiResponse(mockPageResponse(pending), 'Join requests retrieved successfully'),
    );
  }),

  // GRP-8 part 3: withdraw one of the caller's own pending join requests —
  // mirrors the accept/decline handlers' "find in joinRequestsState, mutate,
  // 200" shape. No ownership check needed (same reasoning as the real
  // backend's cancelJoinRequest) since this mock's join-requests state is
  // already scoped to the one test user.
  http.delete('/api/groups/join-requests/:requestId', ({ request, params }) => {
    const unauthorized = requireAuth(request);
    if (unauthorized) return unauthorized;
    const requestId = Number(params.requestId);
    const session = groupsSessions.get(sessionIdFromRequest(request));
    session.joinRequestsState = session.joinRequestsState.filter(
      (request_) => request_.id !== requestId,
    );
    return HttpResponse.json(apiResponse(null, 'Join request cancelled'));
  }),

  // GRP-1: Privacy toggle goes through this endpoint (immediate-apply).
  // rules/schedule are also still accepted here for backend back-compat
  // (B19) — mirrored below — but the client itself moved to the dedicated
  // .../generalData endpoint (GRP-9) and no longer sends them here.
  http.put('/api/groups/:groupId', async ({ request, params }) => {
    const unauthorized = requireAuth(request);
    if (unauthorized) return unauthorized;
    const groupId = Number(params.groupId);
    const session = groupsSessions.get(sessionIdFromRequest(request));
    const existingGroup = session.userGroupsState.find((candidate) => candidate.id === groupId);
    if (!existingGroup) {
      return HttpResponse.json(apiError('Group not found'), { status: 404 });
    }
    const body = (await request.json()) as UpdateGroupPayload;
    const geoRefusal = geoProblem(body.countryId, body.regionId);
    if (geoRefusal) return geoRefusal;
    const updatedGroup: Group = {
      ...existingGroup,
      ...(body.countryId !== undefined && body.regionId !== undefined ? { countryId: body.countryId, regionId: body.regionId } : {}),
      ...(body.groupName !== undefined ? { groupName: body.groupName } : {}),
      ...(body.description !== undefined ? { description: body.description } : {}),
      ...(body.isPrivate !== undefined ? { isPrivate: body.isPrivate } : {}),
      updatedAt: new Date().toISOString(),
    };
    session.userGroupsState = session.userGroupsState.map((candidate) =>
      candidate.id === groupId ? updatedGroup : candidate,
    );
    // rules/schedule/isPrivate aren't part of GroupResponse's own
    // consumers here but groupInfoState is a separate cached snapshot, not
    // derived from userGroupsState on each read — keep it in sync so a
    // later GET .../info reflects them, matching the real backend (where
    // getGroupInfo reads isPrivate off the same live Group row).
    const existingInfo = session.groupInfoState[groupId];
    if (
      existingInfo &&
      (body.rules !== undefined || body.schedule !== undefined || body.isPrivate !== undefined)
    ) {
      session.groupInfoState[groupId] = {
        ...existingInfo,
        ...(body.rules !== undefined ? { rules: body.rules } : {}),
        ...(body.schedule !== undefined ? { schedule: body.schedule } : {}),
        ...(body.isPrivate !== undefined ? { isPrivate: body.isPrivate } : {}),
        updatedAt: new Date().toISOString(),
      };
    }
    return HttpResponse.json(apiResponse(updatedGroup, 'Group updated successfully'));
  }),

  // GRP-2 — legacy path, kept unchanged (mirrors the real backend: reserved
  // for a different future purpose, not used by the client anymore).
  http.get('/api/groups/:groupId/info', ({ request, params }) => {
    const unauthorized = requireAuth(request);
    if (unauthorized) return unauthorized;
    const groupId = Number(params.groupId);
    const info = groupsSessions.get(sessionIdFromRequest(request)).groupInfoState[groupId];
    if (!info) {
      return HttpResponse.json(apiError('Group not found'), { status: 404 });
    }
    return HttpResponse.json(apiResponse(info, 'Info retrieved successfully'));
  }),

  // B19/GRP-9: canonical GET path, matches PUT .../generalData below — the
  // client's useGroupGeneralData hook calls this one, not /info above. Same
  // groupInfoState backing as /info here (it's one fixture map either way),
  // even though the real backend keeps the two as separate DTOs/methods.
  http.get('/api/groups/:groupId/generalData', ({ request, params }) => {
    const unauthorized = requireAuth(request);
    if (unauthorized) return unauthorized;
    const groupId = Number(params.groupId);
    const info = groupsSessions.get(sessionIdFromRequest(request)).groupInfoState[groupId];
    if (!info) {
      return HttpResponse.json(apiError('Group not found'), { status: 404 });
    }
    return HttpResponse.json(apiResponse(info, 'General data retrieved successfully'));
  }),

  // B19/GRP-9: dedicated write path for the fields GET .../generalData reads
  // back — owner/admin only in the real backend, kept unenforced here like
  // every other mutating handler in this file (auth-only, no role check).
  http.put('/api/groups/:groupId/generalData', async ({ request, params }) => {
    const unauthorized = requireAuth(request);
    if (unauthorized) return unauthorized;
    const groupId = Number(params.groupId);
    const session = groupsSessions.get(sessionIdFromRequest(request));
    const existingInfo = session.groupInfoState[groupId];
    if (!existingInfo) {
      return HttpResponse.json(apiError('Group not found'), { status: 404 });
    }
    const body = (await request.json()) as UpdateGroupGeneralDataPayload;
    const updatedInfo: GroupInfo = {
      ...existingInfo,
      ...(body.groupName !== undefined ? { groupName: body.groupName } : {}),
      ...(body.description !== undefined ? { description: body.description } : {}),
      ...(body.rules !== undefined ? { rules: body.rules } : {}),
      ...(body.schedule !== undefined ? { schedule: body.schedule } : {}),
      updatedAt: new Date().toISOString(),
    };
    session.groupInfoState[groupId] = updatedInfo;
    return HttpResponse.json(apiResponse(updatedInfo, 'Group general data updated successfully'));
  }),

  // CLIENT-MEDIA-2 (B35): a group's avatar and cover are set from a confirmed upload (`{mediaId}`) and removed with DELETE;
  // the answer is the group's general data with the picture's URL (the real one is a signed URL, here the same stand-in
  // the profile uses). `mock-fail-set-picture` in the group name makes a PUT answer 409 MEDIA_EXPIRED, for the failure paths.
  ...(['avatar', 'cover'] as const).flatMap((kind) => {
    const field = kind === 'avatar' ? 'avatarUrl' : 'coverUrl';
    const apply = (request: Request, groupId: number, url: string | null) => {
      const session = groupsSessions.get(sessionIdFromRequest(request));
      const existing = session.userGroupsState.find((candidate) => candidate.id === groupId);
      const info = session.groupInfoState[groupId];
      if (!existing || !info) return null;
      session.userGroupsState = session.userGroupsState.map((candidate) =>
        candidate.id === groupId ? { ...candidate, [field]: url, updatedAt: new Date().toISOString() } : candidate,
      );
      const updated: GroupInfo = { ...info, [field]: url, updatedAt: new Date().toISOString() };
      session.groupInfoState[groupId] = updated;
      return { info: updated, group: existing };
    };
    return [
      http.put(`/api/groups/:groupId/${kind}`, async ({ request, params }) => {
        const unauthorized = requireAuth(request);
        if (unauthorized) return unauthorized;
        const body = (await request.json()) as { mediaId?: string };
        if (!body.mediaId) {
          return HttpResponse.json(apiError('mediaId is required'), { status: 400 });
        }
        const groupId = Number(params.groupId);
        const session = groupsSessions.get(sessionIdFromRequest(request));
        const group = session.userGroupsState.find((candidate) => candidate.id === groupId);
        if (group?.groupName.includes('mock-fail-set-picture')) {
          return codedError(409, 'MEDIA_EXPIRED', 'Expired');
        }
        const done = apply(request, groupId, mockMediaUrl(body.mediaId, kind));
        if (!done) return HttpResponse.json(apiError('Group not found'), { status: 404 });
        return HttpResponse.json(apiResponse(done.info, `Group ${kind} updated successfully`));
      }),
      http.delete(`/api/groups/:groupId/${kind}`, ({ request, params }) => {
        const unauthorized = requireAuth(request);
        if (unauthorized) return unauthorized;
        const done = apply(request, Number(params.groupId), null);
        if (!done) return HttpResponse.json(apiError('Group not found'), { status: 404 });
        return HttpResponse.json(apiResponse(done.info, `Group ${kind} removed successfully`));
      }),
    ];
  }),

  http.get('/api/groups/:groupId/settings', ({ request, params }) => {
    const unauthorized = requireAuth(request);
    if (unauthorized) return unauthorized;
    const groupId = Number(params.groupId);
    const settings = groupsSessions.get(sessionIdFromRequest(request)).groupSettingsState[groupId];
    if (!settings) {
      return HttpResponse.json(apiError('Group settings not found'), { status: 404 });
    }
    return HttpResponse.json(apiResponse(settings, 'Settings retrieved successfully'));
  }),

  http.put('/api/groups/:groupId/settings', async ({ request, params }) => {
    const unauthorized = requireAuth(request);
    if (unauthorized) return unauthorized;
    const groupId = Number(params.groupId);
    const session = groupsSessions.get(sessionIdFromRequest(request));
    const existing = session.groupSettingsState[groupId];
    if (!existing) {
      return HttpResponse.json(apiError('Group settings not found'), { status: 404 });
    }
    const body = (await request.json()) as UpdateGroupSettingsPayload;
    const updated: GroupSettings = {
      ...existing,
      ...body,
      updatedAt: new Date().toISOString(),
    };
    session.groupSettingsState[groupId] = updated;
    return HttpResponse.json(apiResponse(updated, 'Settings updated successfully'));
  }),

  // GRP-3
  http.get('/api/groups/:groupId/members', ({ request, params }) => {
    const unauthorized = requireAuth(request);
    if (unauthorized) return unauthorized;
    const groupId = Number(params.groupId);
    const sessionId = sessionIdFromRequest(request);
    const stored = groupsSessions.get(sessionId).groupMembersState[groupId] ?? [];
    // CLIENT-GROUP-SESSION-3: a real Spring page (`page`, `size`), and the `groupMembersVolume` override adds 130 members to the owned
    // group so the group Share dialog's first page of 100 is full.
    const volume =
      getOverrides(sessionId).groupMembersVolume && groupId === mockOwnedGroup.id
        ? Array.from({ length: 130 }, (_, i) => ({
            ...mockGroupMembers[2],
            id: 1000 + i,
            userId: `volume-member-${i + 1}`,
            userFullName: `Member ${String(i + 1).padStart(3, '0')}`,
          }))
        : [];
    const members = [...stored, ...volume];
    const url = new URL(request.url);
    const page = Number(url.searchParams.get('page') ?? 0) || 0;
    const size = Number(url.searchParams.get('size') ?? 20) || 20;
    const content = members.slice(page * size, (page + 1) * size);
    const totalPages = Math.max(1, Math.ceil(members.length / size));
    return HttpResponse.json(
      apiResponse(
        {
          content,
          totalPages,
          totalElements: members.length,
          number: page,
          size,
          first: page === 0,
          last: page >= totalPages - 1,
          numberOfElements: content.length,
          empty: content.length === 0,
        },
        'Members retrieved successfully',
      ),
    );
  }),

  // B23 (CLIENT-GL-50 part 2): the name search over a group's members, for tagging in a group post and its comments. The
  // server's rule (`matchesName`: word-start, accents ignored, every word), `size` default 5, cut to 20, id + name + avatar only.
  http.get('/api/groups/:groupId/members/search', ({ request, params }) => {
    const unauthorized = requireAuth(request);
    if (unauthorized) return unauthorized;
    const groupId = Number(params.groupId);
    const members = groupsSessions.get(sessionIdFromRequest(request)).groupMembersState[groupId];
    if (members === undefined) return HttpResponse.json(apiError('Group not found'), { status: 404 });
    const url = new URL(request.url);
    const query = url.searchParams.get('q') ?? '';
    const size = Math.max(1, Math.min(Number(url.searchParams.get('size') ?? 5) || 5, 20));
    const found = members
      .filter((member) => matchesName(member.userFullName, query))
      .slice(0, size)
      .map((member) => ({ userId: member.userId, fullName: member.userFullName, avatarUrl: member.userAvatarUrl }));
    return HttpResponse.json(apiResponse(found, 'Members retrieved successfully'));
  }),

  // CLIENT-GROUP-SESSION-4 (SESSION-GROUP-4/6): a group's regular-session settings and configurations. Read is any member's; every write is the owner's or an
  // admin's (403 `SESSION_GROUP_ADMIN_REQUIRED`), a non-member gets 403 `SESSION_GROUP_MEMBER_REQUIRED`. A cancel (`cancelScheduled`) empties the group's
  // scheduled regular sessions (`groupScheduledRegularSessions`) and answers how many.
  // CLIENT-GROUP-FUND-1 (B29): the group fund's state and settings. While the fund is off a plain member gets only the flags; the owner and admins see everything.
  http.get('/api/groups/:groupId/fund', ({ request, params }) => {
    const unauthorized = requireAuth(request);
    if (unauthorized) return unauthorized;
    const groupId = Number(params.groupId);
    const state = groupsSessions.get(sessionIdFromRequest(request));
    const role = callerRole(state, groupId);
    if (role === undefined) return codedError(404, 'GROUP_NOT_FOUND', 'Group not found');
    if (role === null) return codedError(403, 'GROUP_MEMBER_REQUIRED', 'Only group members can do that');
    return HttpResponse.json(apiResponse(fundStateFor(state, groupId, role)));
  }),

  http.put('/api/groups/:groupId/fund', async ({ request, params }) => {
    const unauthorized = requireAuth(request);
    if (unauthorized) return unauthorized;
    const groupId = Number(params.groupId);
    const state = groupsSessions.get(sessionIdFromRequest(request));
    const role = callerRole(state, groupId);
    if (role === undefined) return codedError(404, 'GROUP_NOT_FOUND', 'Group not found');
    if (role !== 'group_owner' && role !== 'group_admin') return codedError(403, 'GROUP_ADMIN_REQUIRED', 'Only the group owner or an admin can do that');
    const body = (await request.json()) as { enabled?: boolean; treasurerId?: string; openingBalance?: number };
    const current = state.groupFundState[groupId];
    if (current === undefined || !current.setUp) {
      if (body.enabled !== true) return codedError(409, 'GROUP_FUND_NOT_SET_UP', 'The group fund has not been turned on yet');
      if (body.treasurerId === undefined) return codedError(400, 'GROUP_FUND_TREASURER_REQUIRED', 'Choose a Treasurer');
      const treasurer = (state.groupMembersState[groupId] ?? []).find((member) => member.userId === body.treasurerId);
      if (treasurer === undefined) return codedError(404, 'GROUP_MEMBER_NOT_FOUND', 'That person is not a member of this group');
      const opening = body.openingBalance ?? 0;
      state.groupFundState[groupId] = { setUp: true, enabled: true, treasurerId: treasurer.userId, treasurerName: treasurer.userFullName, openingBalance: opening, balance: opening };
    } else if (body.enabled !== undefined) {
      current.enabled = body.enabled;
    }
    return HttpResponse.json(apiResponse(fundStateFor(state, groupId, role)));
  }),

  http.put('/api/groups/:groupId/fund/treasurer', async ({ request, params }) => {
    const unauthorized = requireAuth(request);
    if (unauthorized) return unauthorized;
    const groupId = Number(params.groupId);
    const state = groupsSessions.get(sessionIdFromRequest(request));
    const role = callerRole(state, groupId);
    if (role === undefined) return codedError(404, 'GROUP_NOT_FOUND', 'Group not found');
    if (role !== 'group_owner' && role !== 'group_admin') return codedError(403, 'GROUP_ADMIN_REQUIRED', 'Only the group owner or an admin can do that');
    const current = state.groupFundState[groupId];
    if (current === undefined || !current.setUp) return codedError(409, 'GROUP_FUND_NOT_SET_UP', 'The group fund has not been turned on yet');
    const body = (await request.json()) as { treasurerId: string };
    const treasurer = (state.groupMembersState[groupId] ?? []).find((member) => member.userId === body.treasurerId);
    if (treasurer === undefined) return codedError(404, 'GROUP_MEMBER_NOT_FOUND', 'That person is not a member of this group');
    current.treasurerId = treasurer.userId;
    current.treasurerName = treasurer.userFullName;
    return HttpResponse.json(apiResponse(fundStateFor(state, groupId, role)));
  }),

  // CLIENT-GROUP-FUND-6 (B37): the Treasurer's payment details, in the server's check order: group, member, fund set up, Treasurer only, then the values.
  http.put('/api/groups/:groupId/fund/payment-info', async ({ request, params }) => {
    const unauthorized = requireAuth(request);
    if (unauthorized) return unauthorized;
    const groupId = Number(params.groupId);
    const state = groupsSessions.get(sessionIdFromRequest(request));
    const role = callerRole(state, groupId);
    if (role === undefined) return codedError(404, 'GROUP_NOT_FOUND', 'Group not found');
    if (role === null) return codedError(403, 'GROUP_MEMBER_REQUIRED', 'Only group members can do that');
    const fund = state.groupFundState[groupId];
    if (fund === undefined || !fund.setUp) return codedError(409, 'GROUP_FUND_NOT_SET_UP', 'The group fund has not been turned on yet');
    if (fund.treasurerId !== mockUser.id) return codedError(403, 'GROUP_FUND_TREASURER_ONLY', 'Only the Treasurer can do this');
    const body = (await request.json()) as Record<string, unknown>;
    const cleaned = {} as Record<keyof typeof FUND_PAYMENT_MAX, string | null>;
    for (const field of Object.keys(FUND_PAYMENT_MAX) as Array<keyof typeof FUND_PAYMENT_MAX>) {
      const value = cleanPaymentText(field, body[field]);
      if ('tooLong' in value) {
        return codedError(400, 'GROUP_FUND_PAYMENT_FIELD_TOO_LONG', `The ${value.tooLong} is too long`, { field: value.tooLong, max: FUND_PAYMENT_MAX[value.tooLong] });
      }
      cleaned[field] = value.value;
    }
    fund.payment = { ...cleaned, qrMediaId: fund.payment?.qrMediaId ?? null, updatedById: mockUser.id, updatedByName: `${mockUser.firstName} ${mockUser.lastName}`, updatedAt: new Date().toISOString() };
    return HttpResponse.json(apiResponse(fundStateFor(state, groupId, role)));
  }),

  http.put('/api/groups/:groupId/fund/payment-info/qr', async ({ request, params }) => {
    const unauthorized = requireAuth(request);
    if (unauthorized) return unauthorized;
    const groupId = Number(params.groupId);
    const state = groupsSessions.get(sessionIdFromRequest(request));
    const role = callerRole(state, groupId);
    if (role === undefined) return codedError(404, 'GROUP_NOT_FOUND', 'Group not found');
    if (role === null) return codedError(403, 'GROUP_MEMBER_REQUIRED', 'Only group members can do that');
    const fund = state.groupFundState[groupId];
    if (fund === undefined || !fund.setUp) return codedError(409, 'GROUP_FUND_NOT_SET_UP', 'The group fund has not been turned on yet');
    if (fund.treasurerId !== mockUser.id) return codedError(403, 'GROUP_FUND_TREASURER_ONLY', 'Only the Treasurer can do this');
    const body = (await request.json()) as { mediaId: string };
    const current = fund.payment;
    fund.payment = { bankName: null, accountNumber: null, accountHolder: null, note: null, ...current, qrMediaId: body.mediaId, updatedById: mockUser.id, updatedByName: `${mockUser.firstName} ${mockUser.lastName}`, updatedAt: new Date().toISOString() };
    return HttpResponse.json(apiResponse(fundStateFor(state, groupId, role)));
  }),

  http.delete('/api/groups/:groupId/fund/payment-info/qr', ({ request, params }) => {
    const unauthorized = requireAuth(request);
    if (unauthorized) return unauthorized;
    const groupId = Number(params.groupId);
    const state = groupsSessions.get(sessionIdFromRequest(request));
    const role = callerRole(state, groupId);
    if (role === undefined) return codedError(404, 'GROUP_NOT_FOUND', 'Group not found');
    if (role === null) return codedError(403, 'GROUP_MEMBER_REQUIRED', 'Only group members can do that');
    const fund = state.groupFundState[groupId];
    if (fund === undefined || !fund.setUp) return codedError(409, 'GROUP_FUND_NOT_SET_UP', 'The group fund has not been turned on yet');
    if (fund.treasurerId !== mockUser.id) return codedError(403, 'GROUP_FUND_TREASURER_ONLY', 'Only the Treasurer can do this');
    if (fund.payment !== undefined && fund.payment.qrMediaId !== null) {
      fund.payment = { ...fund.payment, qrMediaId: null, updatedById: mockUser.id, updatedByName: `${mockUser.firstName} ${mockUser.lastName}`, updatedAt: new Date().toISOString() };
    }
    return HttpResponse.json(apiResponse(fundStateFor(state, groupId, role)));
  }),

  // CLIENT-GROUP-FUND-2 (B30): the fund's tasks. A task is visible only to its author and assignee, like the server.
  ...fundTaskHandlers(),

  http.get('/api/sessions/group/:groupId/settings', ({ request, params }) => {
    const unauthorized = requireAuth(request);
    if (unauthorized) return unauthorized;
    const groupId = Number(params.groupId);
    const state = groupsSessions.get(sessionIdFromRequest(request));
    if (callerRole(state, groupId) === undefined) return codedError(403, 'SESSION_GROUP_MEMBER_REQUIRED', 'Only members of this group can do that');
    const settings = state.groupSessionSettingsState[groupId] ?? { groupId, enabled: false, mode: 'WEEKLY' as RecurrenceMode, cancelledSessions: 0, statisticsEnabled: null };
    // CLIENT-SESSION-82: the leaderboard reset rides on the settings answer (null while the sport has statistics off)
    const statsReset = settings.statisticsEnabled === null ? null : statsResetOf(sessionIdFromRequest(request), groupId);
    return HttpResponse.json(apiResponse({ ...withEffective(settings), statsReset }));
  }),

  // CLIENT-SESSION-82 (SESSION-105): sets, changes or clears the group's leaderboard reset; the recount is simulated by groupStatsResetState.ts.
  http.put('/api/sessions/group/:groupId/stats-reset', async ({ request, params }) => {
    const unauthorized = requireAuth(request);
    if (unauthorized) return unauthorized;
    const groupId = Number(params.groupId);
    const sessionId = sessionIdFromRequest(request);
    const state = groupsSessions.get(sessionId);
    const role = callerRole(state, groupId);
    if (role === undefined) return codedError(403, 'SESSION_GROUP_MEMBER_REQUIRED', 'Only members of this group can do that');
    if (role !== 'group_owner' && role !== 'group_admin') return codedError(403, 'SESSION_GROUP_ADMIN_REQUIRED', 'Only the group owner or an admin can do that');
    const settings = state.groupSessionSettingsState[groupId];
    if (settings === undefined || settings.statisticsEnabled === null) return codedError(409, 'SESSION_GROUP_STATISTICS_NOT_AVAILABLE', 'Statistics are not available for this group');
    if (settings.statisticsEnabled === false) return codedError(409, 'SESSION_GROUP_STATISTICS_OFF', 'Statistics are off for this group');
    const body = (await request.json()) as { resetDate: string | null };
    const current = statsResetOf(sessionId, groupId);
    if (current.resetState !== 'READY') return codedError(409, 'SESSION_GROUP_RESET_IN_PROGRESS', 'The group is being recounted');
    if (body.resetDate !== null) {
      const today = new Date().toISOString().slice(0, 10);
      if (body.resetDate > today) return codedError(400, 'SESSION_GROUP_RESET_DATE_INVALID', 'The date is in the future', { reason: 'FUTURE', date: body.resetDate });
      if (body.resetDate < '2026-06-05') return codedError(400, 'SESSION_GROUP_RESET_DATE_INVALID', 'The date is before the group was created', { reason: 'BEFORE_GROUP_CREATED', date: body.resetDate });
    }
    if (body.resetDate === current.resetDate) return HttpResponse.json(apiResponse(current));
    return HttpResponse.json(apiResponse(requestStatsReset(sessionId, groupId, body.resetDate)));
  }),

  http.put('/api/sessions/group/:groupId/settings', async ({ request, params }) => {
    const unauthorized = requireAuth(request);
    if (unauthorized) return unauthorized;
    const groupId = Number(params.groupId);
    const state = groupsSessions.get(sessionIdFromRequest(request));
    const role = callerRole(state, groupId);
    if (role === undefined) return codedError(403, 'SESSION_GROUP_MEMBER_REQUIRED', 'Only members of this group can do that');
    if (role !== 'group_owner' && role !== 'group_admin') return codedError(403, 'SESSION_GROUP_ADMIN_REQUIRED', 'Only the group owner or an admin can do that');
    const body = (await request.json()) as { enabled?: boolean; mode?: RecurrenceMode; cancelScheduled?: boolean; statisticsEnabled?: boolean; statsConfig?: GroupStatsConfig };
    const current = state.groupSessionSettingsState[groupId] ?? { groupId, enabled: false, mode: 'WEEKLY' as RecurrenceMode, cancelledSessions: 0, statisticsEnabled: null };
    // CLIENT-SESSION-60 (SESSION-78): a change of the switch is refused while the group's sport has statistics off (the stored value is null).
    if (body.statisticsEnabled !== undefined && current.statisticsEnabled === null) {
      return codedError(409, 'SESSION_GROUP_STATISTICS_NOT_AVAILABLE', 'Statistics are not available for this group');
    }
    // CLIENT-SESSION-62: a change of the group's own list of stats. `{}` clears it; a stat the sport turned off is refused; a stat the group's own ranking rule names cannot leave.
    let statsConfig = current.statsConfig ?? null;
    if (body.statsConfig !== undefined) {
      const requested = body.statsConfig;
      if (requested.columns === undefined) {
        statsConfig = null;
      } else {
        const disabled = requested.columns.find((key) => SPORT_STAT_OFF[key] !== undefined);
        if (disabled !== undefined) return codedError(400, 'SESSION_GROUP_STATS_CONFIG_INVALID', 'Stat turned off by the sport', { reason: 'STAT_DISABLED_BY_SPORT', detail: disabled });
        const unknown = requested.columns.find((key) => !STAT_CATALOG.includes(key));
        if (unknown !== undefined) return codedError(400, 'SESSION_GROUP_STATS_CONFIG_INVALID', 'Unknown stat', { reason: 'STAT_UNKNOWN', detail: unknown });
        for (const rule of state.groupRankingRulesState[groupId] ?? []) {
          const used = rule.sort.flatMap((item) => ('key' in item ? [item.key] : [])).find((key) => !requested.columns!.includes(key));
          if (used !== undefined) return codedError(409, 'SESSION_GROUP_STAT_IN_USE', 'The stat is used by the ranking rule', { detail: used, kind: rule.kind });
        }
        statsConfig = requested;
      }
    }
    const updated: GroupSessionSettings = {
      ...current,
      statsConfig,
      statisticsEnabled: body.statisticsEnabled ?? current.statisticsEnabled,
      enabled: body.enabled ?? current.enabled,
      mode: body.mode ?? current.mode,
      cancelledSessions: 0,
    };
    // Like the server: `cancelScheduled` counts only on a call that turns generation off or switches the mode.
    const endsGeneration = body.enabled === false || (body.mode !== undefined && body.mode !== current.mode);
    if (body.cancelScheduled === true && endsGeneration) {
      const scheduled = state.groupScheduledRegularSessions[groupId] ?? {};
      updated.cancelledSessions = Object.values(scheduled).reduce((sum, n) => sum + n, 0);
      state.groupScheduledRegularSessions[groupId] = {};
    }
    state.groupSessionSettingsState[groupId] = updated;
    const statsReset = updated.statisticsEnabled === null ? null : statsResetOf(sessionIdFromRequest(request), groupId);
    return HttpResponse.json(apiResponse({ ...withEffective(updated), statsReset }, 'Settings updated'));
  }),

  // CLIENT-SESSION-62 (SESSION-54 slice B): the group's own ranking rules. Read is any member's; write is the owner's or an admin's. A key the group's list does not
  // hold is 400 `SESSION_RANKING_SORT_INVALID` (`STAT_NOT_COLLECTED`); a single-player-only stat on the PARTNER kind is `STAT_NOT_FOR_KIND`.
  // CLIENT-SESSION-73 (SESSION-90): a sport's default ranking rules, any signed-in user, by sport. Pickleball (3): wins then win rate, listed from 3 games.
  // Badminton (1): wins then games (low first) for Single, wins for Pair. Any other sport answers 404 like a sport with statistics off.
  http.get('/api/sessions/ranking/rules/:sportId', ({ request, params }) => {
    const unauthorized = requireAuth(request);
    if (unauthorized) return unauthorized;
    const rules = SPORT_DEFAULT_RANKING_RULES[Number(params.sportId)];
    if (rules === undefined) return codedError(404, 'SPORT_NOT_FOUND', 'Sport not found');
    return HttpResponse.json(apiResponse(rules));
  }),

  http.get('/api/sessions/group/:groupId/leaderboard/rules', ({ request, params }) => {
    const unauthorized = requireAuth(request);
    if (unauthorized) return unauthorized;
    const groupId = Number(params.groupId);
    const state = groupsSessions.get(sessionIdFromRequest(request));
    if (callerRole(state, groupId) === undefined) return codedError(403, 'SESSION_GROUP_MEMBER_REQUIRED', 'Only members of this group can do that');
    return HttpResponse.json(apiResponse(state.groupRankingRulesState[groupId] ?? []));
  }),

  http.put('/api/sessions/group/:groupId/leaderboard/rules', async ({ request, params }) => {
    const unauthorized = requireAuth(request);
    if (unauthorized) return unauthorized;
    const groupId = Number(params.groupId);
    const state = groupsSessions.get(sessionIdFromRequest(request));
    const role = callerRole(state, groupId);
    if (role === undefined) return codedError(403, 'SESSION_GROUP_MEMBER_REQUIRED', 'Only members of this group can do that');
    if (role !== 'group_owner' && role !== 'group_admin') return codedError(403, 'SESSION_GROUP_ADMIN_REQUIRED', 'Only the group owner or an admin can do that');
    const body = (await request.json()) as RankingRulePayload;
    const settings = state.groupSessionSettingsState[groupId];
    const collected = (settings ? effectiveStats(settings)?.columns : undefined) ?? [];
    for (const item of body.sort) {
      if (!('key' in item)) continue;
      if (!collected.includes(item.key)) return codedError(400, 'SESSION_RANKING_SORT_INVALID', 'Stat not collected', { reason: 'STAT_NOT_COLLECTED', detail: item.key });
      if (body.kind === 'PARTNER' && item.key === 'sessions') return codedError(400, 'SESSION_RANKING_SORT_INVALID', 'Stat not for this kind', { reason: 'STAT_NOT_FOR_KIND', detail: item.key });
    }
    const rules = state.groupRankingRulesState[groupId] ?? [];
    const previous = rules.find((rule) => rule.kind === body.kind);
    const saved: RankingRule = { sportId: 1, scopeType: 'GROUP', scopeId: groupId, kind: body.kind, sort: body.sort, require: body.require ?? [], version: (previous?.version ?? 0) + 1, updatedAt: new Date().toISOString() };
    state.groupRankingRulesState[groupId] = [...rules.filter((rule) => rule.kind !== body.kind), saved];
    return HttpResponse.json(apiResponse(saved, 'Ranking rule saved'));
  }),

  http.delete('/api/sessions/group/:groupId/leaderboard/rules', ({ request, params }) => {
    const unauthorized = requireAuth(request);
    if (unauthorized) return unauthorized;
    const groupId = Number(params.groupId);
    const state = groupsSessions.get(sessionIdFromRequest(request));
    const role = callerRole(state, groupId);
    if (role === undefined) return codedError(403, 'SESSION_GROUP_MEMBER_REQUIRED', 'Only members of this group can do that');
    if (role !== 'group_owner' && role !== 'group_admin') return codedError(403, 'SESSION_GROUP_ADMIN_REQUIRED', 'Only the group owner or an admin can do that');
    const kind = new URL(request.url).searchParams.get('kind');
    state.groupRankingRulesState[groupId] = (state.groupRankingRulesState[groupId] ?? []).filter((rule) => rule.kind !== kind);
    return HttpResponse.json(apiResponse(null, 'Ranking rule removed'));
  }),

  // ---- CLIENT-SESSION-43 (SESSION-55): the group's seasons. Any member reads; the owner or an admin writes (403 `SESSION_GROUP_ADMIN_REQUIRED`).
  http.get('/api/sessions/group/:groupId/seasons/defaults', ({ request, params }) => {
    const unauthorized = requireAuth(request);
    if (unauthorized) return unauthorized;
    const groupId = Number(params.groupId);
    const state = groupsSessions.get(sessionIdFromRequest(request));
    if (callerRole(state, groupId) === undefined) return codedError(403, 'SESSION_GROUP_MEMBER_REQUIRED', 'Only members of this group can do that');
    return HttpResponse.json(apiResponse({ statsConfig: SEASON_STATS, rankingRule: SEASON_RULE, timezone: SEASON_ZONE, today: isoDay(0), maxDays: 31 }));
  }),

  http.get('/api/sessions/group/:groupId/seasons', ({ request, params }) => {
    const unauthorized = requireAuth(request);
    if (unauthorized) return unauthorized;
    const groupId = Number(params.groupId);
    const state = groupsSessions.get(sessionIdFromRequest(request));
    if (callerRole(state, groupId) === undefined) return codedError(403, 'SESSION_GROUP_MEMBER_REQUIRED', 'Only members of this group can do that');
    const url = new URL(request.url);
    const statuses = url.searchParams.getAll('status');
    const page = Number(url.searchParams.get('page') ?? '0');
    const size = Number(url.searchParams.get('size') ?? '20');
    const all = (state.groupSeasonsState[groupId] ?? [])
      .filter((season) => statuses.length === 0 || statuses.includes(season.status))
      .sort((a, b) => (b.startDate ?? '').localeCompare(a.startDate ?? ''));
    const content = all.slice(page * size, page * size + size);
    return HttpResponse.json(
      apiResponse({
        content,
        totalPages: Math.max(1, Math.ceil(all.length / size)),
        totalElements: all.length,
        number: page,
        size,
        first: page === 0,
        last: (page + 1) * size >= all.length,
        numberOfElements: content.length,
        empty: content.length === 0,
      }),
    );
  }),

  http.post('/api/sessions/group/:groupId/seasons', async ({ request, params }) => {
    const unauthorized = requireAuth(request);
    if (unauthorized) return unauthorized;
    const groupId = Number(params.groupId);
    const state = groupsSessions.get(sessionIdFromRequest(request));
    const role = callerRole(state, groupId);
    if (role === undefined) return codedError(403, 'SESSION_GROUP_MEMBER_REQUIRED', 'Only members of this group can do that');
    if (role !== 'group_owner' && role !== 'group_admin') return codedError(403, 'SESSION_GROUP_ADMIN_REQUIRED', 'Only the group owner or an admin can do that');
    const body = (await request.json()) as CreateSeasonPayload;
    const seasons = state.groupSeasonsState[groupId] ?? [];
    const refusal = seasonProblem(body, seasons, null);
    if (refusal) return refusal;
    const group = state.userGroupsState.find((candidate) => candidate.id === groupId)!;
    const startOffset = Math.round((new Date(`${body.startDate}T00:00:00Z`).getTime() - new Date(`${isoDay(0)}T00:00:00Z`).getTime()) / 86_400_000);
    const endOffset = Math.round((new Date(`${body.endDate}T00:00:00Z`).getTime() - new Date(`${isoDay(0)}T00:00:00Z`).getTime()) / 86_400_000);
    const created = seedSeason(state.nextSeasonId++, groupId, group.sportId, body.name.trim(), startOffset > 0 ? 'SCHEDULED' : 'ONGOING', startOffset, endOffset, body.collectionMode ?? 'AUTO', body.inheritRanks ?? false);
    state.groupSeasonsState[groupId] = [...seasons, created];
    return HttpResponse.json(apiResponse(created, 'Season created'), { status: 201 });
  }),

  http.get('/api/sessions/group/:groupId/seasons/:seasonId', ({ request, params }) => {
    const unauthorized = requireAuth(request);
    if (unauthorized) return unauthorized;
    const groupId = Number(params.groupId);
    const state = groupsSessions.get(sessionIdFromRequest(request));
    if (callerRole(state, groupId) === undefined) return codedError(403, 'SESSION_GROUP_MEMBER_REQUIRED', 'Only members of this group can do that');
    const season = (state.groupSeasonsState[groupId] ?? []).find((candidate) => candidate.id === Number(params.seasonId));
    if (!season) return codedError(404, 'SESSION_SEASON_NOT_FOUND', 'Season not found');
    return HttpResponse.json(apiResponse({ ...season, likeCount: 0, isLikedByCurrentUser: false }));
  }),

  http.put('/api/sessions/group/:groupId/seasons/:seasonId', async ({ request, params }) => {
    const unauthorized = requireAuth(request);
    if (unauthorized) return unauthorized;
    const groupId = Number(params.groupId);
    const state = groupsSessions.get(sessionIdFromRequest(request));
    const role = callerRole(state, groupId);
    if (role === undefined) return codedError(403, 'SESSION_GROUP_MEMBER_REQUIRED', 'Only members of this group can do that');
    if (role !== 'group_owner' && role !== 'group_admin') return codedError(403, 'SESSION_GROUP_ADMIN_REQUIRED', 'Only the group owner or an admin can do that');
    const seasons = state.groupSeasonsState[groupId] ?? [];
    const season = seasons.find((candidate) => candidate.id === Number(params.seasonId));
    if (!season) return codedError(404, 'SESSION_SEASON_NOT_FOUND', 'Season not found');
    if (season.status !== 'SCHEDULED' || new Date(season.startAt).getTime() <= Date.now()) return codedError(409, 'SESSION_SEASON_NOT_EDITABLE', 'The season can no longer be edited');
    const body = (await request.json()) as UpdateSeasonPayload;
    const merged = { name: body.name ?? season.name, startDate: body.startDate ?? season.startDate ?? '', endDate: body.endDate ?? season.endDate ?? '', collectionMode: body.collectionMode, inheritRanks: body.inheritRanks };
    const refusal = seasonProblem(merged, seasons, season.id);
    if (refusal) return refusal;
    const startOffset = Math.round((new Date(`${merged.startDate}T00:00:00Z`).getTime() - new Date(`${isoDay(0)}T00:00:00Z`).getTime()) / 86_400_000);
    const endOffset = Math.round((new Date(`${merged.endDate}T00:00:00Z`).getTime() - new Date(`${isoDay(0)}T00:00:00Z`).getTime()) / 86_400_000);
    const updated = {
      ...seedSeason(season.id, groupId, season.sportId, merged.name.trim(), startOffset > 0 ? 'SCHEDULED' : 'ONGOING', startOffset, endOffset, body.collectionMode ?? season.collectionMode, body.inheritRanks ?? season.inheritRanks),
      statsConfig: season.statsConfig,
      rankingRule: season.rankingRule,
    };
    state.groupSeasonsState[groupId] = seasons.map((candidate) => (candidate.id === season.id ? updated : candidate));
    return HttpResponse.json(apiResponse(updated, 'Season updated'));
  }),

  http.post('/api/sessions/group/:groupId/seasons/:seasonId/cancel', ({ request, params }) => {
    const unauthorized = requireAuth(request);
    if (unauthorized) return unauthorized;
    const groupId = Number(params.groupId);
    const state = groupsSessions.get(sessionIdFromRequest(request));
    const role = callerRole(state, groupId);
    if (role === undefined) return codedError(403, 'SESSION_GROUP_MEMBER_REQUIRED', 'Only members of this group can do that');
    if (role !== 'group_owner' && role !== 'group_admin') return codedError(403, 'SESSION_GROUP_ADMIN_REQUIRED', 'Only the group owner or an admin can do that');
    const seasons = state.groupSeasonsState[groupId] ?? [];
    const season = seasons.find((candidate) => candidate.id === Number(params.seasonId));
    if (!season) return codedError(404, 'SESSION_SEASON_NOT_FOUND', 'Season not found');
    if (season.status !== 'SCHEDULED' && season.status !== 'ONGOING') return codedError(409, 'SESSION_SEASON_NOT_CANCELLABLE', 'The season cannot be cancelled');
    const cancelled: Season = { ...season, status: 'CANCELLED', cancelledAt: new Date().toISOString() };
    state.groupSeasonsState[groupId] = seasons.map((candidate) => (candidate.id === season.id ? cancelled : candidate));
    return HttpResponse.json(apiResponse(cancelled, 'Season cancelled'));
  }),

  // ---- CLIENT-SESSION-67 (SESSION-91, SESSION-92): the sessions in a season, the link call, finalise and the fitting read.
  http.get('/api/sessions/group/:groupId/seasons/:seasonId/sessions', ({ request, params }) => {
    const unauthorized = requireAuth(request);
    if (unauthorized) return unauthorized;
    const groupId = Number(params.groupId);
    const state = groupsSessions.get(sessionIdFromRequest(request));
    if (callerRole(state, groupId) === undefined) return codedError(403, 'SESSION_GROUP_MEMBER_REQUIRED', 'Only members of this group can do that');
    const season = (state.groupSeasonsState[groupId] ?? []).find((candidate) => candidate.id === Number(params.seasonId));
    if (!season) return codedError(404, 'SESSION_SEASON_NOT_FOUND', 'Season not found');
    const url = new URL(request.url);
    const page = Number(url.searchParams.get('page') ?? '0');
    const size = Number(url.searchParams.get('size') ?? '20');
    const all = [...(state.seasonSessionsState[season.id]?.listed ?? [])].sort((a, b) => b.scheduledStart.localeCompare(a.scheduledStart));
    const content = all.slice(page * size, page * size + size);
    return HttpResponse.json(
      apiResponse({
        content,
        totalPages: Math.max(1, Math.ceil(all.length / size)),
        totalElements: all.length,
        number: page,
        size,
        first: page === 0,
        last: (page + 1) * size >= all.length,
        numberOfElements: content.length,
        empty: content.length === 0,
      }),
    );
  }),

  http.put('/api/sessions/group/:groupId/seasons/:seasonId/sessions', async ({ request, params }) => {
    const unauthorized = requireAuth(request);
    if (unauthorized) return unauthorized;
    const groupId = Number(params.groupId);
    const state = groupsSessions.get(sessionIdFromRequest(request));
    const role = callerRole(state, groupId);
    if (role === undefined) return codedError(403, 'SESSION_GROUP_MEMBER_REQUIRED', 'Only members of this group can do that');
    if (role !== 'group_owner' && role !== 'group_admin') return codedError(403, 'SESSION_GROUP_ADMIN_REQUIRED', 'Only the owner or an admin can do that');
    const season = (state.groupSeasonsState[groupId] ?? []).find((candidate) => candidate.id === Number(params.seasonId));
    if (!season) return codedError(404, 'SESSION_SEASON_NOT_FOUND', 'Season not found');
    if (!SEASON_WRITABLE.includes(season.status)) return codedError(409, 'SESSION_SEASON_LINKS_NOT_ALLOWED', 'The sessions of this season cannot be changed now', { status: season.status, collectionMode: season.collectionMode });
    const body = (await request.json()) as SeasonLinksPayload;
    const sessions = state.seasonSessionsState[season.id] ?? { listed: [], outside: [] };
    for (const id of body.add ?? []) {
      const known = sessions.listed.some((item) => item.sessionId === id) || sessions.outside.some((item) => item.sessionId === id);
      if (!known) return codedError(400, 'SESSION_SEASON_SESSION_INVALID', 'That session cannot be part of this season', { reason: 'NOT_FOUND', sessionId: id });
    }
    for (const id of body.remove ?? []) {
      const found = sessions.listed.find((item) => item.sessionId === id);
      if (found) sessions.outside = [...sessions.outside, found];
      sessions.listed = sessions.listed.filter((item) => item.sessionId !== id);
    }
    for (const id of body.add ?? []) {
      const found = sessions.outside.find((item) => item.sessionId === id);
      if (found) sessions.listed = [...sessions.listed, found];
      sessions.outside = sessions.outside.filter((item) => item.sessionId !== id);
    }
    state.seasonSessionsState[season.id] = sessions;
    const first = [...sessions.listed].sort((a, b) => b.scheduledStart.localeCompare(a.scheduledStart)).slice(0, 20);
    return HttpResponse.json(
      apiResponse({ content: first, totalPages: 1, totalElements: sessions.listed.length, number: 0, size: 20, first: true, last: true, numberOfElements: first.length, empty: first.length === 0 }, 'Season sessions updated'),
    );
  }),

  http.post('/api/sessions/group/:groupId/seasons/:seasonId/finalise', ({ request, params }) => {
    const unauthorized = requireAuth(request);
    if (unauthorized) return unauthorized;
    const groupId = Number(params.groupId);
    const state = groupsSessions.get(sessionIdFromRequest(request));
    const role = callerRole(state, groupId);
    if (role === undefined) return codedError(403, 'SESSION_GROUP_MEMBER_REQUIRED', 'Only members of this group can do that');
    if (role !== 'group_owner' && role !== 'group_admin') return codedError(403, 'SESSION_GROUP_ADMIN_REQUIRED', 'Only the owner or an admin can do that');
    const seasons = state.groupSeasonsState[groupId] ?? [];
    const season = seasons.find((candidate) => candidate.id === Number(params.seasonId));
    if (!season) return codedError(404, 'SESSION_SEASON_NOT_FOUND', 'Season not found');
    if (season.status !== 'COMPLETED') return codedError(409, 'SESSION_SEASON_NOT_FINALISABLE', 'Only a completed season can be finalised', { status: season.status });
    const finalised: Season = { ...season, status: 'FINALISED', finalisedAt: new Date().toISOString() };
    state.groupSeasonsState[groupId] = seasons.map((candidate) => (candidate.id === season.id ? finalised : candidate));
    return HttpResponse.json(apiResponse(finalised, 'Season finalised'));
  }),

  // a session fits the season the fixture says (SESSION_SEASON), whatever its fixed date: any member of the session's group reads it
  http.get('/api/sessions/:sessionId/seasons/fitting', ({ request, params }) => {
    const unauthorized = requireAuth(request);
    if (unauthorized) return unauthorized;
    const sessionId = Number(params.sessionId);
    const state = groupsSessions.get(sessionIdFromRequest(request));
    const seasonId = SESSION_SEASON[sessionId];
    const found = seasonId === undefined ? undefined : Object.values(state.groupSeasonsState).flat().find((candidate) => candidate.id === seasonId);
    if (!found || !SEASON_WRITABLE.includes(found.status)) return HttpResponse.json(apiResponse([] as FittingSeason[]));
    if (callerRole(state, found.groupId) === undefined) return codedError(403, 'SESSION_GROUP_MEMBER_REQUIRED', 'Only members of this group can do that');
    const sessions = state.seasonSessionsState[found.id];
    const fitting: FittingSeason = {
      seasonId: found.id,
      name: found.name,
      status: found.status,
      collectionMode: found.collectionMode,
      startDate: found.startDate,
      endDate: found.endDate,
      timezone: found.timezone,
      inSeason: sessions?.listed.some((item) => item.sessionId === sessionId) ?? false,
    };
    return HttpResponse.json(apiResponse([fitting]));
  }),

  http.get('/api/sessions/group/:groupId/recurrences', ({ request, params }) => {
    const unauthorized = requireAuth(request);
    if (unauthorized) return unauthorized;
    const groupId = Number(params.groupId);
    const state = groupsSessions.get(sessionIdFromRequest(request));
    if (callerRole(state, groupId) === undefined) return codedError(403, 'SESSION_GROUP_MEMBER_REQUIRED', 'Only members of this group can do that');
    return HttpResponse.json(apiResponse(state.groupSessionRecurrencesState[groupId] ?? []));
  }),

  // CLIENT-GROUP-SESSION-5: add (POST, in the group's current mode) and replace (PUT) a configuration. Owner or admin only; `dayKey` and `startTime` are
  // required; a missing location, duration or fixed fee amount saves a draft (`draft`, `missing`); 5 per mode and day (409 `SESSION_RECURRENCE_DAY_LIMIT`).
  // A `SPECIFIC` audience answers its members named from the group's member list, as the server does.
  ...(['post', 'put'] as const).map((method) =>
    http[method](method === 'post' ? '/api/sessions/group/:groupId/recurrences' : '/api/sessions/group/:groupId/recurrences/:recurrenceId', async ({ request, params }) => {
      const unauthorized = requireAuth(request);
      if (unauthorized) return unauthorized;
      const groupId = Number(params.groupId);
      const state = groupsSessions.get(sessionIdFromRequest(request));
      const role = callerRole(state, groupId);
      if (role === undefined) return codedError(403, 'SESSION_GROUP_MEMBER_REQUIRED', 'Only members of this group can do that');
      if (role !== 'group_owner' && role !== 'group_admin') return codedError(403, 'SESSION_GROUP_ADMIN_REQUIRED', 'Only the group owner or an admin can do that');

      const body = (await request.json()) as {
        dayKey?: number;
        startTime?: string;
        durationMinutes?: number;
        locationId?: number;
        locationNote?: string;
        audience?: 'ALL_MEMBERS' | 'SPECIFIC';
        audienceUserIds?: string[];
        feeType?: GroupSessionRecurrence['feeType'];
        feeAmountVnd?: number;
        feeNote?: string;
        gameMood?: number;
        attributes?: Record<string, unknown>;
      };
      const list = state.groupSessionRecurrencesState[groupId] ?? [];
      const existing = method === 'put' ? list.find((recurrence) => recurrence.id === Number(params.recurrenceId)) : undefined;
      if (method === 'put' && existing === undefined) return codedError(404, 'SESSION_RECURRENCE_NOT_FOUND', 'Recurrence not found');
      const mode: RecurrenceMode = existing?.mode ?? state.groupSessionSettingsState[groupId]?.mode ?? 'WEEKLY';
      const max = mode === 'MONTHLY' ? 31 : 7;
      if (typeof body.dayKey !== 'number' || body.dayKey < 1 || body.dayKey > max) return codedError(400, 'SESSION_RECURRENCE_DAY_INVALID', 'Invalid day');
      if (body.startTime === undefined || body.startTime === '') return codedError(400, 'SESSION_RECURRENCE_START_REQUIRED', 'Start time required');
      const sameDay = list.filter((recurrence) => recurrence.mode === mode && recurrence.dayKey === body.dayKey && recurrence.id !== existing?.id);
      if (sameDay.length >= 5) return codedError(409, 'SESSION_RECURRENCE_DAY_LIMIT', 'A day can have up to 5 configurations');

      const location = [mockLocation, mockBadmintonLocation].find((candidate) => candidate.id === body.locationId) ?? null;
      const feeType = body.feeType ?? 'FREE';
      const missing: GroupSessionRecurrence['missing'] = [];
      if (location === null) missing.push('locationId');
      if (body.durationMinutes === undefined) missing.push('durationMinutes');
      if (feeType === 'FIXED' && body.feeAmountVnd === undefined) missing.push('feeAmountVnd');
      const members = state.groupMembersState[groupId] ?? [];
      const audience = body.audience ?? 'ALL_MEMBERS';
      const saved: GroupSessionRecurrence = {
        id: existing?.id ?? Math.max(0, ...Object.values(state.groupSessionRecurrencesState).flat().map((recurrence) => recurrence.id)) + 1,
        groupId,
        mode,
        dayKey: body.dayKey,
        startTime: body.startTime.length === 5 ? `${body.startTime}:00` : body.startTime,
        durationMinutes: body.durationMinutes ?? null,
        locationId: location?.id ?? null,
        location,
        locationNote: body.locationNote ?? null,
        audience,
        audienceMembers:
          audience === 'SPECIFIC'
            ? (body.audienceUserIds ?? []).flatMap((id) => {
                const member = members.find((candidate) => candidate.userId === id);
                return member === undefined ? [] : [{ id, name: member.userFullName, avatarUrl: member.userAvatarUrl }];
              })
            : [],
        feeType,
        feeAmountVnd: feeType === 'FIXED' ? (body.feeAmountVnd ?? null) : null,
        feeNote: body.feeNote ?? null,
        gameMood: body.gameMood ?? 5,
        attributes: body.attributes ?? null,
        draft: missing.length > 0,
        missing,
        createdAt: existing?.createdAt ?? '2026-11-20T10:00:00',
        updatedAt: '2026-11-20T10:00:00Z',
      };
      state.groupSessionRecurrencesState[groupId] = existing === undefined ? [...list, saved] : list.map((recurrence) => (recurrence.id === saved.id ? saved : recurrence));
      return HttpResponse.json(apiResponse(saved, existing === undefined ? 'Recurrence added' : 'Recurrence updated'), { status: existing === undefined ? 201 : 200 });
    }),
  ),

  http.delete('/api/sessions/group/:groupId/recurrences/:recurrenceId', ({ request, params }) => {
    const unauthorized = requireAuth(request);
    if (unauthorized) return unauthorized;
    const groupId = Number(params.groupId);
    const recurrenceId = Number(params.recurrenceId);
    const state = groupsSessions.get(sessionIdFromRequest(request));
    const role = callerRole(state, groupId);
    if (role === undefined) return codedError(403, 'SESSION_GROUP_MEMBER_REQUIRED', 'Only members of this group can do that');
    if (role !== 'group_owner' && role !== 'group_admin') return codedError(403, 'SESSION_GROUP_ADMIN_REQUIRED', 'Only the group owner or an admin can do that');
    const list = state.groupSessionRecurrencesState[groupId] ?? [];
    if (!list.some((recurrence) => recurrence.id === recurrenceId)) {
      return codedError(404, 'SESSION_RECURRENCE_NOT_FOUND', 'Recurrence not found');
    }
    state.groupSessionRecurrencesState[groupId] = list.filter((recurrence) => recurrence.id !== recurrenceId);
    const scheduled = state.groupScheduledRegularSessions[groupId] ?? {};
    const cancelled = new URL(request.url).searchParams.get('cancelScheduled') === 'true' ? (scheduled[recurrenceId] ?? 0) : 0;
    if (cancelled > 0) delete scheduled[recurrenceId];
    return HttpResponse.json(apiResponse({ count: cancelled }, 'Recurrence deleted'));
  }),

  // CLIENT-GROUP-SESSION-6 (SESSION-GROUP-6): how many scheduled regular sessions a delete (`scope=RECURRENCE`) or an OFF / mode switch (`scope=ALL`) leaves behind.
  http.get('/api/sessions/group/:groupId/regular-sessions/count', ({ request, params }) => {
    const unauthorized = requireAuth(request);
    if (unauthorized) return unauthorized;
    const groupId = Number(params.groupId);
    const state = groupsSessions.get(sessionIdFromRequest(request));
    const role = callerRole(state, groupId);
    if (role === undefined) return codedError(403, 'SESSION_GROUP_MEMBER_REQUIRED', 'Only members of this group can do that');
    if (role !== 'group_owner' && role !== 'group_admin') return codedError(403, 'SESSION_GROUP_ADMIN_REQUIRED', 'Only the group owner or an admin can do that');
    const url = new URL(request.url);
    const scheduled = state.groupScheduledRegularSessions[groupId] ?? {};
    const recurrenceId = Number(url.searchParams.get('recurrenceId'));
    const count =
      url.searchParams.get('scope') === 'RECURRENCE' ? (scheduled[recurrenceId] ?? 0) : Object.values(scheduled).reduce((sum, n) => sum + n, 0);
    return HttpResponse.json(apiResponse({ count }, 'Count retrieved successfully'));
  }),

  http.get('/api/groups/:groupId/join-requests', ({ request, params }) => {
    const unauthorized = requireAuth(request);
    if (unauthorized) return unauthorized;
    const groupId = Number(params.groupId);
    const requests =
      groupsSessions.get(sessionIdFromRequest(request)).groupJoinRequestsState[groupId] ?? [];
    return HttpResponse.json(
      apiResponse(mockPageResponse(requests), 'Join requests retrieved successfully'),
    );
  }),

  http.get('/api/groups/:groupId/invitations/sent', ({ request, params }) => {
    const unauthorized = requireAuth(request);
    if (unauthorized) return unauthorized;
    const groupId = Number(params.groupId);
    const invitations =
      groupsSessions.get(sessionIdFromRequest(request)).sentInvitationsState[groupId] ?? [];
    return HttpResponse.json(
      apiResponse(mockPageResponse(invitations), 'Sent invitations retrieved successfully'),
    );
  }),

  // GRP-4. The real backend's not-friends/allowMemberInvites-off 400s aren't
  // simulated here — GRP-4's client already filters non-friend search
  // results out before an invite can ever be attempted, so an e2e journey
  // never reaches those paths. Already-a-member and the idempotent
  // already-invited case ARE simulated, since a search result can't rule
  // those out client-side (U6 doesn't filter by group).
  http.post('/api/groups/:groupId/invitations', async ({ request, params }) => {
    const unauthorized = requireAuth(request);
    if (unauthorized) return unauthorized;
    const groupId = Number(params.groupId);
    const body = (await request.json()) as CreateInvitationPayload;
    if (!body.inviteeId) {
      return HttpResponse.json(apiError('Invitee ID is required'), { status: 400 });
    }
    const session = groupsSessions.get(sessionIdFromRequest(request));
    const isAlreadyMember = (session.groupMembersState[groupId] ?? []).some(
      (member) => member.userId === body.inviteeId,
    );
    if (isAlreadyMember) {
      return HttpResponse.json(apiError('User is already a member of this group'), { status: 400 });
    }
    const existing = (session.sentInvitationsState[groupId] ?? []).find(
      (invitation) => invitation.inviteeId === body.inviteeId,
    );
    if (existing) {
      return HttpResponse.json(apiResponse(existing, 'Invitation sent successfully'), { status: 201 });
    }
    const group = session.userGroupsState.find((candidate) => candidate.id === groupId);
    const created: GroupInvitation = {
      id: session.nextInvitationId++,
      groupId,
      groupName: group?.groupName ?? 'Group',
      sportId: group?.sportId ?? 0,
      inviterId: mockUser.id,
      inviterFullName: `${mockUser.firstName} ${mockUser.lastName}`,
      inviterFullNames: [`${mockUser.firstName} ${mockUser.lastName}`],
      inviteeId: body.inviteeId,
      inviteeFullName: KNOWN_INVITEE_NAMES[body.inviteeId] ?? 'New Friend',
      status: 'pending_owner',
      reviewedBy: null,
      reviewedAt: null,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    session.sentInvitationsState[groupId] = [...(session.sentInvitationsState[groupId] ?? []), created];
    return HttpResponse.json(apiResponse(created, 'Invitation sent successfully'), { status: 201 });
  }),

  // GRP-7 part 1: the owner/admin's pending_owner approval queue for a
  // group, merged client-side with join requests into one chronological
  // list — distinct from /invitations/sent (GRP-3, "invitations I sent"),
  // see groupInvitationsState's own comment above.
  http.get('/api/groups/:groupId/invitations', ({ request, params }) => {
    const unauthorized = requireAuth(request);
    if (unauthorized) return unauthorized;
    const groupId = Number(params.groupId);
    const invitations =
      groupsSessions.get(sessionIdFromRequest(request)).groupInvitationsState[groupId] ?? [];
    return HttpResponse.json(
      apiResponse(mockPageResponse(invitations), 'Invitations retrieved successfully'),
    );
  }),

  // Same "search every group's queue by id" shape as
  // /join-requests/:requestId/accept below — :invitationId alone identifies
  // the group. Real backend behavior (B11) can short-circuit this straight
  // to accepted if the invitee already has a pending join request — not
  // simulated here, same "don't replicate every backend edge case"
  // precedent GRP-4 already set for its own 400s.
  http.put('/api/groups/invitations/:invitationId/approve', ({ request, params }) => {
    const unauthorized = requireAuth(request);
    if (unauthorized) return unauthorized;
    const invitationId = Number(params.invitationId);
    const session = groupsSessions.get(sessionIdFromRequest(request));
    const groupId = Object.keys(session.groupInvitationsState)
      .map(Number)
      .find((id) => session.groupInvitationsState[id].some((inv) => inv.id === invitationId));
    if (groupId === undefined) {
      return HttpResponse.json(apiError('Invitation not found'), { status: 404 });
    }
    session.groupInvitationsState[groupId] = session.groupInvitationsState[groupId].filter(
      (inv) => inv.id !== invitationId,
    );
    return HttpResponse.json(apiResponse(null, 'Invitation approved'));
  }),

  http.put('/api/groups/invitations/:invitationId/decline', ({ request, params }) => {
    const unauthorized = requireAuth(request);
    if (unauthorized) return unauthorized;
    const invitationId = Number(params.invitationId);
    const session = groupsSessions.get(sessionIdFromRequest(request));
    for (const groupId of Object.keys(session.groupInvitationsState).map(Number)) {
      session.groupInvitationsState[groupId] = session.groupInvitationsState[groupId].filter(
        (inv) => inv.id !== invitationId,
      );
    }
    return HttpResponse.json(apiResponse(null, 'Invitation declined'));
  }),

  // GRP-7 part 2: every pending_user invitation addressed to the test user,
  // across all groups — backs GroupDiscoveryPanel's "Invitations" section.
  http.get('/api/groups/invitations/user', ({ request }) => {
    const unauthorized = requireAuth(request);
    if (unauthorized) return unauthorized;
    const pending = groupsSessions.get(sessionIdFromRequest(request)).userPendingInvitationsState;
    return HttpResponse.json(
      apiResponse(mockPageResponse(pending), 'Invitations retrieved successfully'),
    );
  }),

  // Accepting makes the test user a member of a group they may not have had
  // any prior fixture row for (e.g. mockPublicGroup/Riverside Hoopers) —
  // synthesizes a full Group from the matching publicGroupsState search
  // result so it appears in a later GET /groups/user/:userId, same
  // "actually mutate state so a refetch reflects it" reasoning as every
  // other stateful handler in this file.
  http.put('/api/groups/invitations/:invitationId/accept', ({ request, params }) => {
    const unauthorized = requireAuth(request);
    if (unauthorized) return unauthorized;
    const invitationId = Number(params.invitationId);
    const session = groupsSessions.get(sessionIdFromRequest(request));
    const invitation = session.userPendingInvitationsState.find((inv) => inv.id === invitationId);
    if (!invitation) {
      return HttpResponse.json(apiError('Invitation not found'), { status: 404 });
    }
    session.userPendingInvitationsState = session.userPendingInvitationsState.filter(
      (inv) => inv.id !== invitationId,
    );
    const alreadyMember = session.userGroupsState.some((group) => group.id === invitation.groupId);
    if (!alreadyMember) {
      const searchResult = session.publicGroupsState.find((group) => group.id === invitation.groupId);
      const joinedGroup: Group = {
        id: invitation.groupId,
        sportId: searchResult?.sportId ?? 0,
        groupName: invitation.groupName,
        description: searchResult?.description ?? null,
        avatarUrl: searchResult?.avatarUrl ?? null,
        coverUrl: null,
        isPrivate: false,
        isActive: true,
        createdBy: invitation.inviterId,
        createdByFullName: invitation.inviterFullName,
        memberCount: (searchResult?.memberCount ?? 0) + 1,
        currentUserRole: 'group_member',
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
        pinnedPosts: null,
        countryId: 1,
        regionId: 101,
        timezone: null,
      };
      session.userGroupsState = [joinedGroup, ...session.userGroupsState];
    }
    session.publicGroupsState = session.publicGroupsState.map((group) =>
      group.id === invitation.groupId ? { ...group, isMember: true } : group,
    );
    return HttpResponse.json(apiResponse(null, 'Invitation accepted'));
  }),

  http.put('/api/groups/invitations/:invitationId/reject', ({ request, params }) => {
    const unauthorized = requireAuth(request);
    if (unauthorized) return unauthorized;
    const invitationId = Number(params.invitationId);
    const session = groupsSessions.get(sessionIdFromRequest(request));
    session.userPendingInvitationsState = session.userPendingInvitationsState.filter(
      (inv) => inv.id !== invitationId,
    );
    return HttpResponse.json(apiResponse(null, 'Invitation rejected'));
  }),

  // GRP-3: accept moves the request out of its group's pending queue and
  // appends a new group_member row (matching the real backend's
  // addMember-on-accept behavior) — searches every group's queue for the
  // requestId rather than taking a groupId, same as the real
  // /join-requests/{requestId}/accept endpoint (requestId alone identifies
  // the group).
  http.put('/api/groups/join-requests/:requestId/accept', ({ request, params }) => {
    const unauthorized = requireAuth(request);
    if (unauthorized) return unauthorized;
    const requestId = Number(params.requestId);
    const session = groupsSessions.get(sessionIdFromRequest(request));
    const groupId = Object.keys(session.groupJoinRequestsState)
      .map(Number)
      .find((id) => session.groupJoinRequestsState[id].some((req) => req.id === requestId));
    if (groupId === undefined) {
      return HttpResponse.json(apiError('Request not found'), { status: 404 });
    }
    const acceptedRequest = session.groupJoinRequestsState[groupId].find((req) => req.id === requestId)!;
    session.groupJoinRequestsState[groupId] = session.groupJoinRequestsState[groupId].filter(
      (req) => req.id !== requestId,
    );
    const newMember: GroupMember = {
      id: session.nextMemberId++,
      groupId,
      userId: acceptedRequest.userId,
      userFullName: acceptedRequest.userFullName,
      userAvatarUrl: acceptedRequest.userAvatarUrl,
      roleId: 3,
      roleName: 'group_member',
      roleLevel: 1,
      joinedAt: new Date().toISOString(),
    };
    session.groupMembersState[groupId] = [...(session.groupMembersState[groupId] ?? []), newMember];
    return HttpResponse.json(apiResponse(null, 'Join request accepted'));
  }),

  http.put('/api/groups/join-requests/:requestId/decline', ({ request, params }) => {
    const unauthorized = requireAuth(request);
    if (unauthorized) return unauthorized;
    const requestId = Number(params.requestId);
    const session = groupsSessions.get(sessionIdFromRequest(request));
    for (const groupId of Object.keys(session.groupJoinRequestsState).map(Number)) {
      session.groupJoinRequestsState[groupId] = session.groupJoinRequestsState[groupId].filter(
        (req) => req.id !== requestId,
      );
    }
    return HttpResponse.json(apiResponse(null, 'Join request declined'));
  }),
];

/** B28: a group's sport as the session's group list knows it, for the post handlers (the real server stamps it on a group post). */
export function groupSportIdInSession(sessionId: string, groupId: number): number | null {
  return groupsSessions.get(sessionId).userGroupsState.find((group) => group.id === groupId)?.sportId ?? null;
}

/** Test-only reset — used by the mock server's `/__mock/sessions/:id/reset`. */
export function resetGroupHandlersState(sessionId: string): void {
  groupsSessions.reset(sessionId);
  resetGroupStatsResetState(sessionId);
}

/**
 * GRP-8 part 3 — seeds the test user's own pending join requests directly
 * (rather than driving JoinGroupModal's search UI, which has no existing
 * e2e coverage to build on) — same "seed state directly via an admin route"
 * shape as `seedPostsState`. Reached via `/__mock/sessions/:id/seed-join-requests`.
 */
export function seedJoinRequestsState(sessionId: string, requests: JoinRequest[]): void {
  groupsSessions.get(sessionId).joinRequestsState = requests;
}
