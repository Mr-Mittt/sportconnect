import { http, HttpResponse, type HttpHandler } from 'msw';
import type { ApiResponse } from '../../../src/shared/types/api.ts';
import type { Comment, CreateCommentPayload } from '../../../src/features/feed/types.ts';
import type { ParticipantStatus, Session, SessionParticipant } from '../../../src/shared/types/session.ts';
import type {
  RecordChangeSetRequest,
  RecordOperationResult,
  SessionRecord,
} from '../../../src/features/session/resultTypes.ts';
import {
  mockCancelledSession,
  mockDiscoverableSession,
  mockFriend,
  mockGroup,
  mockGroupMembers,
  mockGroupSession,
  mockInvitedSession,
  mockLocation,
  mockOwnedGroup,
  mockOwnedGroupSession,
  mockPreparingSession,
  mockRequestedSession,
  mockResultSchemas,
  mockSecondSessionJoinRequest,
  mockSession,
  mockSessionJoinRequest,
  mockUser,
  mockUserInvitedRow,
  mockUserRequestedRow,
} from '../fixtures.ts';
import { matchesName } from '../../../src/shared/lib/nameMatch.ts';
import { getOverrides } from '../overrides.ts';
import { createSessionStore, sessionIdFromRequest } from '../sessionStore.ts';

// CLIENT-SESSION-4: the only invitee identity this mock backend knows by id — same reasoning as
// groups.ts's own `[mockFriend.id]: mockFriend.fullName` map for invited-member display names.
const KNOWN_USER_NAMES: Record<string, string> = {
  [mockFriend.id]: mockFriend.fullName,
};

function apiResponse<T>(data: T, message = 'Success'): ApiResponse<T> {
  return { success: true, message, data, timestamp: new Date().toISOString() };
}

function apiError(message: string, errorCode?: string, errorParams?: Record<string, unknown>): ApiResponse<null> {
  return {
    success: false,
    message,
    data: null,
    timestamp: new Date().toISOString(),
    ...(errorCode ? { errorCode } : {}),
    ...(errorParams ? { errorParams } : {}),
  };
}

/**
 * CLIENT-SESSION-24: mirrors backend SESSION-33 — `scheduledStart` is a `java.time.Instant`, so
 * Jackson rejects an offset-less string (`2026-09-24T11:00:00`) with a 400 and only accepts `Z`
 * or a `±HH:MM` offset. This mock used to accept any string, which is why e2e never caught the
 * client still sending the old bare local datetime.
 */
const OFFSET_AWARE_ISO = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:\d{2})$/;

function isOffsetAware(value: string): boolean {
  return OFFSET_AWARE_ISO.test(value);
}

function requireAuth(request: Request): Response | null {
  if (!request.headers.get('Authorization')) {
    return HttpResponse.json(apiError('Unauthorized'), { status: 401 });
  }
  return null;
}

/**
 * SESSION-9: the real backend now attaches the caller's own `SessionParticipant` row (or null)
 * to every session-returning response as `callerParticipation`. This mock backend mirrors that
 * here rather than baking a static value into each fixture, so a card's Join/Accept/Cancel/Leave
 * action actually differs per session as the journey joins/leaves/accepts through it.
 */
function resolveCallerParticipation(session: SessionsSession, sessionId: number): SessionParticipant | null {
  const participants = session.participantsState[sessionId] ?? [];
  return participants.find((p) => p.userId === mockUser.id) ?? null;
}

function withCallerParticipation(session: SessionsSession, target: Session): Session {
  return { ...target, callerParticipation: resolveCallerParticipation(session, target.id) };
}

function mockPageResponse<T>(content: T[]) {
  return {
    content,
    totalPages: 1,
    totalElements: content.length,
    number: 0,
    size: Math.max(content.length, 20),
    first: true,
    last: true,
    numberOfElements: content.length,
    empty: content.length === 0,
  };
}

/**
 * CLIENT-SESSION-23 — a real Spring `Page` slice of `all` for the request's `page`/`size` (default
 * 0/20), unlike `mockPageResponse` above (always one page). `/upcoming` and `/history` need real
 * paging: the client's "Load more" reads `last`/`number` off the page it just got.
 */
function slicePage<T>(all: T[], url: URL) {
  const page = Number(url.searchParams.get('page') ?? 0);
  const size = Number(url.searchParams.get('size') ?? 20);
  const content = all.slice(page * size, (page + 1) * size);
  const totalPages = Math.max(1, Math.ceil(all.length / size));
  return {
    content,
    totalPages,
    totalElements: all.length,
    number: page,
    size,
    first: page === 0,
    last: page >= totalPages - 1,
    numberOfElements: content.length,
    empty: content.length === 0,
  };
}

/** `yyyy-MM-dd` of `scheduledStart` in `zone` — what the real backend's `viewerZoneId` bucketing
 * (SESSION-34/35) does with a session's true instant. The fixtures' offset-less `scheduledStart`
 * strings parse in this Node process's own zone, the same zone a default Playwright browser
 * context reports, so a fixture's wall-clock day survives the round trip unchanged. */
function dateInZone(scheduledStart: string, zone: string): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: zone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date(scheduledStart));
}

// ---------------------------------------------------------------------------------------------------------------------
// CLIENT-GROUP-SESSION-2 (backend SESSION-GROUP-12): a group's sessions by status. `/today`, `/later`, `/history/dates` and
// `/history`, member only, with a required `viewerZoneId` and a repeatable / comma-separated `status`. The day boundaries are
// read in this Node process's own zone, which a default Playwright browser context shares (see `dateInZone`), so the
// `viewerZoneId` the client sends is validated for presence but not used to move a boundary.
// ---------------------------------------------------------------------------------------------------------------------

const GROUP_LATER_STATUSES: ReadonlyArray<Session['status']> = ['PREPARING', 'SCHEDULED', 'CANCELLED'];
/** `/today`'s order: ONGOING, SCHEDULED, PREPARING, COMPLETED, CANCELLED, then start. */
const TODAY_STATUS_RANK: Record<string, number> = { ONGOING: 0, SCHEDULED: 1, PREPARING: 2, COMPLETED: 3, CANCELLED: 4 };

/** Local midnight `offsetDays` from today. */
function localDayStart(offsetDays = 0): Date {
  const day = new Date();
  day.setHours(0, 0, 0, 0);
  day.setDate(day.getDate() + offsetDays);
  return day;
}

/** Local `hour`:00 on the day `offsetDays` from today, as the fixtures' offset-less wall-clock string would mean it. */
function localTime(offsetDays: number, hour: number): string {
  const day = localDayStart(offsetDays);
  day.setHours(hour, 0, 0, 0);
  return day.toISOString();
}

/** The end of a session as the server reads it: its end time, or its start when it has none. */
function effectiveEnd(candidate: Session): Date {
  return new Date(candidate.scheduledEndAt ?? candidate.scheduledStart);
}

/**
 * The sessions the mock group list endpoints draw from: the group's stored sessions (the owned group's "Ladder night" is
 * re-timed to noon today, as the Posts-tab shortcut needs) plus, for the owned group only, a spread of sessions laid out
 * relative to today so the Sessions tab has every section to show: ongoing, completed and cancelled today; scheduled, cancelled
 * and draft ones from tomorrow on; and finished ones yesterday, last week and 40 days ago (outside the first 30-day window).
 * Not in `sessionsState`, so they have no detail route; nothing opens them.
 */
function groupSessionsFor(session: SessionsSession, groupId: number): Session[] {
  const stored = session.sessionsState
    .filter((candidate) => candidate.groupId === groupId)
    .map((candidate) => (candidate.id === mockOwnedGroupSession.id ? { ...candidate, scheduledStart: localTime(0, 12) } : candidate));
  if (groupId !== mockOwnedGroup.id) return stored;
  const make = (id: number, title: string, status: Session['status'], start: string, end: string | null): Session => ({
    ...mockOwnedGroupSession,
    id,
    title,
    status,
    scheduledStart: start,
    scheduledEndAt: end,
    participantCount: 3,
    callerParticipation: null,
    cancelledAt: status === 'CANCELLED' ? start : null,
    cancelReason: null,
  });
  return [
    ...stored,
    make(9001, 'Night ladder', 'ONGOING', localTime(-1, 22), localTime(1, 6)),
    make(9002, 'Early drills', 'COMPLETED', localTime(0, 0), localTime(0, 1)),
    make(9003, 'Cancelled today', 'CANCELLED', localTime(0, 9), localTime(0, 9)),
    make(9004, 'Tomorrow doubles', 'SCHEDULED', localTime(1, 18), localTime(1, 20)),
    make(9005, 'Cancelled tomorrow', 'CANCELLED', localTime(1, 19), localTime(1, 19)),
    make(9006, 'Next week draft', 'PREPARING', localTime(5, 18), null),
    make(9007, 'Yesterday evening', 'COMPLETED', localTime(-1, 18), localTime(-1, 20)),
    make(9008, 'Yesterday morning', 'COMPLETED', localTime(-1, 8), localTime(-1, 9)),
    make(9009, 'Cancelled yesterday', 'CANCELLED', localTime(-1, 10), localTime(-1, 10)),
    make(9010, 'Last week play', 'COMPLETED', localTime(-6, 18), localTime(-6, 19)),
    make(9011, 'Long ago play', 'COMPLETED', localTime(-40, 18), localTime(-40, 19)),
  ];
}

interface GroupListRequest {
  groupId: number;
  statuses: Session['status'][];
  url: URL;
}

/** The checks every group list shares, in the server's order: auth, member (403), then `viewerZoneId` and `status` (400). */
function readGroupListRequest(
  request: Request,
  groupIdParam: string,
  allowed: ReadonlyArray<Session['status']>,
  allowedText: string,
): GroupListRequest | Response {
  const unauthorized = requireAuth(request);
  if (unauthorized) return unauthorized;
  const groupId = Number(groupIdParam);
  if (![mockGroup.id, mockOwnedGroup.id].includes(groupId)) {
    return HttpResponse.json(apiError('Only members of this group can do that', 'SESSION_GROUP_MEMBER_REQUIRED'), { status: 403 });
  }
  const url = new URL(request.url);
  if (!url.searchParams.get('viewerZoneId')) return HttpResponse.json(apiError('viewerZoneId is required'), { status: 400 });
  const statuses = url.searchParams
    .getAll('status')
    .flatMap((value) => value.split(','))
    .filter((value) => value !== '') as Session['status'][];
  if (statuses.length === 0 || !statuses.every((status) => allowed.includes(status))) {
    return HttpResponse.json(apiError(`status must be one of ${allowedText}`), { status: 400 });
  }
  return { groupId, statuses, url };
}

/** The caller's own participant row on a session, or undefined — every "mine" list below is
 * scoped by this, exactly like the real `/upcoming`/`/history` (backend SESSION-27). */
function callerRow(session: SessionsSession, sessionId: number): SessionParticipant | undefined {
  return (session.participantsState[sessionId] ?? []).find((p) => p.userId === mockUser.id);
}

const UPCOMING_STATUSES: ReadonlyArray<Session['status']> = ['PREPARING', 'SCHEDULED', 'ONGOING'];
const HISTORY_STATUSES: ReadonlyArray<Session['status']> = ['CANCELLED', 'COMPLETED'];
/** `/upcoming`'s tiebreak for sessions sharing an exact `scheduledStart`. */
const UPCOMING_STATUS_RANK: Record<string, number> = { PREPARING: 0, SCHEDULED: 1, ONGOING: 2 };

/**
 * `overrides.historyVolume` (CLIENT-SESSION-23): synthesizes enough history for the client's two
 * "Load more" levels without hand-writing 40+ fixtures — 22 distinct dates (one more page than
 * `dateCount=20`) for the requested sport, one of which (the newest) holds 23 sessions (one more
 * than a date's own page size of 20). Generated per request from `sportId`, so either sport pill
 * sees it; not part of `sessionsState`, so they have no detail route (nothing needs one).
 */
function syntheticHistory(sportId: number): Session[] {
  const template = mockCancelledSession;
  const make = (id: number, day: number, minute: number): Session => ({
    ...template,
    id,
    sportId,
    title: `History session ${id}`,
    status: 'COMPLETED',
    cancelReason: null,
    cancelledBy: null,
    cancelledByFullName: null,
    cancelledAt: null,
    // Mid-day + minute steps: a wall-clock 10:xx never crosses a date line under any zone offset
    // the mock server and the browser context could plausibly differ by.
    scheduledStart: `2026-07-${String(day).padStart(2, '0')}T10:${String(minute).padStart(2, '0')}:00`,
    callerParticipation: {
      id: id,
      sessionId: id,
      userId: mockUser.id,
      userFullName: `${mockUser.firstName} ${mockUser.lastName}`,
      userAvatarUrl: mockUser.avatarUrl,
      status: 'JOINED',
      rejectReason: null,
      createdAt: '2026-07-01T00:00:00Z',
    },
  });
  const sessions: Session[] = [];
  // Newest date (Jul 22): 23 sessions, 10:00-10:22 — more than one 20-row page.
  for (let i = 0; i < 23; i++) sessions.push(make(1000 + i, 22, i));
  // 21 older dates (Jul 1-21), one session each -> 22 distinct dates in total.
  for (let day = 1; day <= 21; day++) sessions.push(make(2000 + day, day, 12));
  return sessions;
}

interface SessionsSession {
  sessionsState: Session[];
  participantsState: Record<number, SessionParticipant[]>;
  nextSessionId: number;
  nextParticipantId: number;
  // CLIENT-SESSION-8: session comment threads, keyed by the domain sessionId (unlike
  // feed.ts's commentsState, which is keyed by postId — session comments are reached only
  // through /sessions/{sessionId}/comments, never a postId in the URL). Same "small stateful
  // fake backend, not a fixed responder" reasoning as feed.ts's own commentsState.
  commentsState: Record<number, Comment[]>;
  nextCommentId: number;
  // CLIENT-GL-38 (SESSION-50): the session result records, keyed by sessionId, plus the client refs
  // already stored (a replayed add is UNCHANGED) and the id sequence (ids are never reused).
  recordsState: Record<number, SessionRecord[]>;
  recordRefsState: Record<number, Record<string, number>>;
  nextRecordId: number;
}

// CLIENT-SESSION-1's own stateful fake backend, same "not a fixed responder"
// reasoning as groups.ts/sport.ts — a created session must actually appear
// in a later GET /sessions/upcoming, and join/leave/cancel must actually mutate
// state a later GET re-reads (useCreateSession/useJoinSession/etc.'s own
// invalidateQueries would otherwise clobber a static fixture on refetch).
function seededJoinedRow(sessionId: number, id: number): SessionParticipant {
  return {
    id,
    sessionId,
    userId: mockUser.id,
    userFullName: `${mockUser.firstName} ${mockUser.lastName}`,
    userAvatarUrl: mockUser.avatarUrl,
    status: 'JOINED',
    rejectReason: null,
    createdAt: '2026-07-01T00:00:00Z',
  };
}

// The seeded JOINED rows above must be reflected in each session's own `participantCount` (real
// backend: JOINED rows + initialSlot), or a card would say "0/10" over a one-person Players list.
function withJoinedCount(target: Session): Session {
  return { ...target, participantCount: target.participantCount + 1 };
}

function defaultSessionsSession(): SessionsSession {
  return {
    sessionsState: [
      withJoinedCount(mockSession),
      withJoinedCount(mockGroupSession),
      withJoinedCount(mockOwnedGroupSession),
      { ...mockDiscoverableSession },
      { ...mockInvitedSession },
      { ...mockRequestedSession },
      withJoinedCount(mockCancelledSession),
      // CLIENT-SESSION-23: see the fixture's own note — soonest-first rail cap never shows it.
      withJoinedCount(mockPreparingSession),
    ],
    // CLIENT-SESSION-4: mockOwnedGroupSession (mockUser is group_owner) starts with one
    // pre-seeded REQUESTED row, so the approval queue has something to show without needing a
    // second live authenticated session. CLIENT-SESSION-12: mockInvitedSession/
    // mockRequestedSession pre-seed mockUser's own INVITED/REQUESTED row for the same reason,
    // one level down — the caller's own pending-invite/pending-approval view, not the owner's
    // queue.
    participantsState: {
      // CLIENT-SESSION-23: /upcoming and /history are participant-scoped (backend SESSION-27), so a
      // session only shows up in the fixture user's "My sessions"/rail once they hold a row on it.
      // Seeded JOINED for the four sessions the pre-23 mock surfaced via the mine/group fan-out:
      // mockSession (creator of a standalone session — the real backend auto-JOINs them),
      // mockGroupSession (a group session they joined), mockOwnedGroupSession (their own group
      // session, joined), and mockCancelledSession (creator, then cancelled — the History seed).
      // mockDiscoverableSession is deliberately left un-joined: it is the Discover/join fixture.
      [mockSession.id]: [seededJoinedRow(mockSession.id, 10)],
      [mockGroupSession.id]: [seededJoinedRow(mockGroupSession.id, 11)],
      [mockCancelledSession.id]: [seededJoinedRow(mockCancelledSession.id, 13)],
      [mockPreparingSession.id]: [seededJoinedRow(mockPreparingSession.id, 14)],
      [mockOwnedGroupSession.id]: [
        seededJoinedRow(mockOwnedGroupSession.id, 12),
        { ...mockSessionJoinRequest },
        { ...mockSecondSessionJoinRequest },
      ],
      [mockInvitedSession.id]: [{ ...mockUserInvitedRow }],
      [mockRequestedSession.id]: [{ ...mockUserRequestedRow }],
    },
    nextSessionId: 100,
    nextParticipantId: 100,
    // CLIENT-SESSION-8: mockSession (the creator/caller's own standalone session, so the
    // Discussion section's visibility gate always passes for it) starts with one pre-seeded
    // comment, so matches-journey.spec.ts has something to read before it posts a new one.
    commentsState: {
      [mockSession.id]: [
        {
          id: 1,
          postId: String(mockSession.id),
          commentType: 'USER',
          userId: mockFriend.id,
          userFullName: mockFriend.fullName,
          userAvatarUrl: null,
          content: 'What time are we meeting at the courts?',
          parentCommentId: null,
          likeCount: 0,
          replyCount: 0,
          isLikedByCurrentUser: false,
          replies: [],
          createdAt: '2026-08-01T09:00:00Z',
          updatedAt: '2026-08-01T09:00:00Z',
        },
        // CLIENT-SESSION-13: a SESSION_SYSTEM entry alongside the user comment, so the
        // thread fixture covers both kinds the backend actually writes. Mirrors SESSION-21's
        // real shape exactly — server-templated content, no likes/replies, and authored by
        // the session creator (mockUser owns mockSession), which is precisely why it must
        // not render as that person speaking.
        {
          id: 2,
          postId: String(mockSession.id),
          commentType: 'SESSION_SYSTEM',
          userId: mockUser.id,
          userFullName: `${mockUser.firstName} ${mockUser.lastName}`,
          userAvatarUrl: null,
          // CLIENT-GL-51: shown from the code (en/vi); `content` is only the fallback, so it differs on purpose.
          content: `${mockFriend.fullName} joined the session (stored text)`,
          systemCode: 'SESSION_JOINED',
          systemParams: { name: mockFriend.fullName },
          parentCommentId: null,
          likeCount: 0,
          replyCount: 0,
          isLikedByCurrentUser: false,
          replies: [],
          createdAt: '2026-08-01T09:30:00Z',
          updatedAt: '2026-08-01T09:30:00Z',
        },
      ],
    },
    nextCommentId: 100,
    recordsState: {},
    recordRefsState: {},
    nextRecordId: 1,
  };
}

const sessionsSessions = createSessionStore(defaultSessionsSession);

// CLIENT-GL-38: mirrors SESSION-50's SessionRecordServiceImpl closely enough for the dialog's e2e. A bad
// record is its own REJECTED result (the others are stored, status 200); only a malformed request is a
// whole-request 400. Not mirrored: the 24-hour window (covered by unit tests) and concurrency.
const MOCK_MAX_RECORD_BYTES = 4096;
const MOCK_MAX_RECORD_OPERATIONS = 50;

function maxRecordsFor(sportId: number): number {
  const configured = mockResultSchemas[sportId]?.maxRecords;
  return typeof configured === 'number' ? configured : 100;
}

function rejectedResult(
  base: Pick<RecordOperationResult, 'clientRef' | 'requestedId'>,
  errorCode: string,
  errorParams: Record<string, unknown> | null = null,
): RecordOperationResult {
  return { ...base, id: null, status: 'REJECTED', errorCode, errorParams };
}

function checkRecordPayload(
  playerIds: unknown,
  data: unknown,
  joined: Set<string>,
): { code: string; params: Record<string, unknown> | null } | null {
  if (
    !Array.isArray(playerIds) ||
    playerIds.length === 0 ||
    new Set(playerIds).size !== playerIds.length ||
    typeof data !== 'object' ||
    data === null ||
    Array.isArray(data)
  ) {
    return { code: 'SESSION_RECORD_INVALID', params: null };
  }
  if (new TextEncoder().encode(JSON.stringify(data)).length > MOCK_MAX_RECORD_BYTES) {
    return { code: 'SESSION_RECORD_TOO_LARGE', params: { maxBytes: MOCK_MAX_RECORD_BYTES } };
  }
  if (!playerIds.every((id) => typeof id === 'string' && joined.has(id))) {
    return { code: 'SESSION_RECORD_PLAYER_NOT_JOINED', params: null };
  }
  return null;
}

/** Applies one change set to the mock store; returns null for a malformed request (the caller answers 400). */
function applyMockRecordChanges(
  state: SessionsSession,
  target: Session,
  changes: RecordChangeSetRequest,
): { results: RecordOperationResult[]; records: SessionRecord[] } | null {
  const add = changes.add ?? [];
  const update = changes.update ?? [];
  const remove = changes.delete ?? [];
  const refs = add.map((op) => op.clientRef);
  const ids = [...update.map((op) => op.id), ...remove];
  if (
    add.length + update.length + remove.length > MOCK_MAX_RECORD_OPERATIONS ||
    refs.some((ref) => typeof ref !== 'string' || ref === '') ||
    new Set(refs).size !== refs.length ||
    ids.some((id) => typeof id !== 'number') ||
    new Set(ids).size !== ids.length
  ) {
    return null;
  }

  const sessionId = target.id;
  const stored = state.recordsState[sessionId] ?? [];
  const storedRefs = state.recordRefsState[sessionId] ?? {};
  const joined = new Set(
    (state.participantsState[sessionId] ?? []).filter((p) => p.status === 'JOINED').map((p) => p.userId),
  );
  const now = new Date().toISOString();
  let records = [...stored];
  const results: RecordOperationResult[] = [];
  // Operations that need a free slot (adds first, then restores of an update whose record is gone).
  const pending: Array<{ result: RecordOperationResult; data: SessionRecord['data']; ref: string | null; isRanked: boolean }> = [];

  for (const op of add) {
    const base = { clientRef: op.clientRef, requestedId: null };
    if (storedRefs[op.clientRef] !== undefined) {
      results.push({ ...base, id: storedRefs[op.clientRef], status: 'UNCHANGED', errorCode: null, errorParams: null });
      continue;
    }
    const problem = checkRecordPayload(op.playerIds, op.data, joined);
    if (problem) {
      results.push(rejectedResult(base, problem.code, problem.params));
      continue;
    }
    const result: RecordOperationResult = { ...base, id: null, status: 'CREATED', errorCode: null, errorParams: null };
    results.push(result);
    pending.push({ result, data: op.data, ref: op.clientRef, isRanked: op.isRanked === true });
  }

  const deleteIds = new Set(remove);
  for (const op of update) {
    const base = { clientRef: null, requestedId: op.id };
    if (deleteIds.has(op.id)) {
      continue;
    }
    const problem = checkRecordPayload(op.playerIds, op.data, joined);
    if (problem) {
      results.push(rejectedResult(base, problem.code, problem.params));
      continue;
    }
    const existing = records.find((record) => record.id === op.id);
    if (existing) {
      records = records.map((record) =>
        record.id === op.id ? { ...record, data: op.data, updatedBy: mockUser.id, updatedAt: now } : record,
      );
      results.push({ ...base, id: op.id, status: 'UPDATED', errorCode: null, errorParams: null });
    } else {
      const result: RecordOperationResult = { ...base, id: null, status: 'RESTORED', errorCode: null, errorParams: null };
      results.push(result);
      pending.push({ result, data: op.data, ref: null, isRanked: false });
    }
  }

  for (const id of remove) {
    const existed = records.some((record) => record.id === id);
    records = records.filter((record) => record.id !== id);
    results.push({
      clientRef: null,
      requestedId: id,
      id: null,
      status: existed ? 'DELETED' : 'UNCHANGED',
      errorCode: null,
      errorParams: null,
    });
  }

  const maxRecords = maxRecordsFor(target.sportId);
  const room = Math.max(0, maxRecords - records.length);
  pending.forEach((entry, index) => {
    if (index >= room) {
      entry.result.status = 'REJECTED';
      entry.result.errorCode = 'SESSION_RECORD_LIMIT_REACHED';
      entry.result.errorParams = { maxRecords };
      return;
    }
    const id = state.nextRecordId++;
    entry.result.id = id;
    records.push({
      id,
      data: entry.data,
      createdBy: mockUser.id,
      createdAt: now,
      updatedBy: null,
      updatedAt: now,
      isRanked: entry.isRanked,
      status: entry.isRanked ? 'PREPARED' : 'NORMAL',
      ranking: entry.isRanked ? { requestedBy: mockUser.id, confirmedBy: [mockUser.id] } : null,
    });
    if (entry.ref !== null) storedRefs[entry.ref] = id;
  });

  state.recordsState[sessionId] = records;
  state.recordRefsState[sessionId] = storedRefs;
  return { results, records };
}

/**
 * CLIENT-GL-38: with `resultsOngoing` on, the fixture session also has the fixture friend JOINED, so a record
 * (two teams of at least one player) can be built from two people. Added lazily so every other run keeps
 * the one-person roster the baselines were taken with.
 */
function ensureResultsFriend(state: SessionsSession, request: Request): void {
  if (!getOverrides(sessionIdFromRequest(request)).resultsOngoing) return;
  const rows = state.participantsState[mockSession.id] ?? [];
  if (rows.some((row) => row.userId === mockFriend.id)) return;
  if (getOverrides(sessionIdFromRequest(request)).resultsRecords && state.recordsState[mockSession.id] === undefined) {
    const logged = (id: number, first: string, second: string, scores: [number, number]): SessionRecord => ({
      id,
      data: { teams: [{ players: [first], scores: [scores[0]] }, { players: [second], scores: [scores[1]] }] },
      createdBy: mockUser.id,
      createdAt: '2026-07-07T18:00:00Z',
      updatedBy: null,
      updatedAt: '2026-07-07T18:00:00Z',
      isRanked: false,
      status: 'NORMAL',
      ranking: null,
    });
    state.recordsState[mockSession.id] = [
      logged(state.nextRecordId++, mockUser.id, mockFriend.id, [21, 18]),
      logged(state.nextRecordId++, mockFriend.id, mockUser.id, [21, 15]),
    ];
    // CLIENT-SESSION-54: the friend prepared a ranked game with the caller in it and already confirmed it.
    if (getOverrides(sessionIdFromRequest(request)).resultsRanked) {
      state.recordsState[mockSession.id].push({
        ...logged(state.nextRecordId++, mockFriend.id, mockUser.id, [21, 12]),
        createdBy: mockFriend.id,
        isRanked: true,
        status: 'PREPARED',
        ranking: { requestedBy: mockFriend.id, confirmedBy: [mockFriend.id] },
      });
    }
  }
  state.participantsState[mockSession.id] = [
    ...rows,
    { ...seededJoinedRow(mockSession.id, 90), userId: mockFriend.id, userFullName: mockFriend.fullName, userAvatarUrl: null },
  ];
}

/** The gate both record endpoints share: the session exists and the caller is JOINED to it. */
function recordsGate(state: SessionsSession, sessionId: number): Response | Session {
  const target = state.sessionsState.find((candidate) => candidate.id === sessionId);
  if (!target) return HttpResponse.json(apiError('Session not found', 'SESSION_NOT_FOUND'), { status: 404 });
  const isJoined = (state.participantsState[sessionId] ?? []).some(
    (p) => p.userId === mockUser.id && p.status === 'JOINED',
  );
  return isJoined
    ? target
    : HttpResponse.json(apiError('Not allowed', 'SESSION_RECORD_NOT_ALLOWED'), { status: 403 });
}

/** Locates a session comment (root or one-level reply) across every session's thread — same
 * shape as feed.ts's own `locateComment`, keyed by domain sessionId instead of postId. */
function locateSessionComment(
  session: SessionsSession,
  commentId: number,
): { sessionId: number; parentCommentId: number | null } | null {
  for (const [sessionIdKey, comments] of Object.entries(session.commentsState)) {
    for (const comment of comments) {
      if (comment.id === commentId) return { sessionId: Number(sessionIdKey), parentCommentId: null };
      if (comment.replies.some((reply) => reply.id === commentId)) {
        return { sessionId: Number(sessionIdKey), parentCommentId: comment.id };
      }
    }
  }
  return null;
}

function transformSessionComment(
  session: SessionsSession,
  sessionId: number,
  commentId: number,
  transform: (comment: Comment) => Comment,
): void {
  session.commentsState = {
    ...session.commentsState,
    [sessionId]: (session.commentsState[sessionId] ?? []).map((comment) => {
      if (comment.id === commentId) return transform(comment);
      if (comment.replies.some((reply) => reply.id === commentId)) {
        return {
          ...comment,
          replies: comment.replies.map((reply) =>
            reply.id === commentId ? transform(reply) : reply,
          ),
        };
      }
      return comment;
    }),
  };
}

// CLIENT-SESSION-22 — shared by /discover and /discover/counts below, mirroring SESSION-25's
// filter set. `date` itself is deliberately NOT filtered here (never was, pre-22 either) — every
// fixture session carries a fixed `scheduledStart` unrelated to "today", and this mock has always
// returned its date-agnostic match set regardless of the caller's requested date; the client only
// ever requests one date/window at a time, so this doesn't create any inconsistency a journey
// would notice.
/**
 * `overrides.discoverVolume` (CLIENT-SESSION-31): 25 extra discoverable Badminton sessions cloned
 * from `mockDiscoverableSession`, so a Discover section has more than one client page (size 10)
 * and shows "Load more". They pass every filter `discoverableSessions` applies (standalone,
 * SCHEDULED, someone else's, no caller participation) and are not part of `sessionsState`, so —
 * like `syntheticHistory` — they have no detail route.
 */
function syntheticDiscoverable(): Session[] {
  return Array.from({ length: 25 }, (_, i) => ({
    ...mockDiscoverableSession,
    id: 3000 + i,
    title: `Discover session ${i + 1}`,
    participantCount: i % 8,
  }));
}

function discoverableSessions(session: SessionsSession, sessionId: string, url: URL) {
  const sportIdParam = url.searchParams.get('sportId');
  const sportId = sportIdParam !== null ? Number(sportIdParam) : null;
  const title = url.searchParams.get('title');
  const locationIds = url.searchParams.getAll('locationId').map(Number);
  // CLIENT-SESSION-29: statuses (repeated `status` param), minOpenSlots, feeType, maxFeeAmountVnd
  // — the three new Discover filters, same AND-combined semantics the real /discover endpoint uses.
  const statuses = url.searchParams.getAll('status');
  const minOpenSlotsParam = url.searchParams.get('minOpenSlots');
  const minOpenSlots = minOpenSlotsParam !== null ? Number(minOpenSlotsParam) : null;
  const feeType = url.searchParams.get('feeType');
  const maxFeeAmountVndParam = url.searchParams.get('maxFeeAmountVnd');
  const maxFeeAmountVnd = maxFeeAmountVndParam !== null ? Number(maxFeeAmountVndParam) : null;
  const pool = getOverrides(sessionId).discoverVolume
    ? [...session.sessionsState, ...syntheticDiscoverable()]
    : session.sessionsState;
  return pool.filter((candidate) => {
    if (candidate.groupId !== null || !candidate.isPublic || candidate.status !== 'SCHEDULED') return false;
    if (candidate.createdBy === mockUser.id) return false;
    if (sportId !== null && candidate.sportId !== sportId) return false;
    if (title !== null && !(candidate.title ?? '').toLowerCase().includes(title.toLowerCase())) return false;
    if (locationIds.length > 0 && !locationIds.includes(candidate.location?.id ?? -1)) return false;
    if (statuses.length > 0 && !statuses.includes(candidate.status)) return false;
    if (minOpenSlots !== null && candidate.capacity - candidate.participantCount < minOpenSlots) return false;
    if (feeType !== null && candidate.feeType !== feeType) return false;
    if (
      maxFeeAmountVnd !== null &&
      (candidate.feeType !== 'FIXED' || (candidate.feeAmountVnd ?? 0) > maxFeeAmountVnd)
    )
      return false;
    // SESSION-42: mirrors the real backend's widened exclusion — a session the caller already
    // requested to join or was invited to shouldn't still surface as newly discoverable, same
    // as one they're already JOINED to (previously JOINED-only here).
    const alreadyParticipating = (session.participantsState[candidate.id] ?? []).some(
      (p) =>
        p.userId === mockUser.id &&
        (p.status === 'JOINED' || p.status === 'REQUESTED' || p.status === 'INVITED'),
    );
    return !alreadyParticipating;
  });
}

export const sessionHandlers: HttpHandler[] = [
  http.post('/api/sessions', async ({ request }) => {
    const unauthorized = requireAuth(request);
    if (unauthorized) return unauthorized;
    const body = (await request.json()) as {
      groupId?: number;
      // CLIENT-GROUP-SESSION-1: a group session's audience (`ALL_MEMBERS` by default)
      audience?: 'ALL_MEMBERS' | 'SPECIFIC';
      audienceUserIds?: string[];
      sportId?: number;
      title?: string;
      description?: string;
      // SESSION-24 / CLIENT-SESSION-21: both optional now — omitted -> PREPARING.
      locationId?: number;
      locationNote?: string;
      scheduledStart: string;
      durationMinutes?: number;
      capacity: number;
      feeType?: Session['feeType'];
      feeAmountVnd?: number;
      initialSlot?: number;
      autoApprove?: boolean;
      // SESSION-69: omitted = public; ignored for a group session
      isPublic?: boolean;
      // SESSION-46
      maleSlots?: number;
      femaleSlots?: number;
      gameMood: number;
      feeNote?: string;
      inviteeIds?: string[];
      // CLIENT-SESSION-15 / SESSION-23: path-keyed session attributes. The real backend filters
      // these against the sport's session schema; this mock stores what it's sent.
      attributes?: Record<string, unknown>;
    };
    if (!body.scheduledStart || body.capacity === undefined) {
      return HttpResponse.json(apiError('Validation failed'), { status: 400 });
    }
    if (!isOffsetAware(body.scheduledStart)) {
      return HttpResponse.json(apiError('scheduledStart must include a UTC offset'), { status: 400 });
    }
    // SESSION-49: the title is required again (mirrors the backend's SESSION_TITLE_REQUIRED).
    if ((body.title ?? '').trim() === '') {
      return HttpResponse.json(apiError('A session needs a title', 'SESSION_TITLE_REQUIRED'), { status: 400 });
    }
    // CLIENT-GROUP-SESSION-1 (SESSION-GROUP-1): any member may create a group session; a group the caller is not in is 403,
    // the group's own sport is used, `SPECIFIC` needs other members of the group (the fixture group with members is the
    // owned one; the member group of the other fixture has no member list, so its audience is not checked).
    const callerGroups = [mockGroup, mockOwnedGroup];
    const targetGroup = body.groupId !== undefined ? callerGroups.find((group) => group.id === body.groupId) : undefined;
    if (body.groupId !== undefined && targetGroup === undefined) {
      return HttpResponse.json(apiError('Only members of this group can do that', 'SESSION_GROUP_MEMBER_REQUIRED'), { status: 403 });
    }
    if (body.groupId !== undefined && body.audience === 'SPECIFIC') {
      const others = [...new Set(body.audienceUserIds ?? [])].filter((id) => id !== mockUser.id);
      if (others.length === 0) {
        return HttpResponse.json(apiError('Pick at least one member', 'SESSION_AUDIENCE_REQUIRED'), { status: 400 });
      }
      if (body.groupId === mockOwnedGroup.id) {
        const memberIds = new Set(mockGroupMembers.map((member) => member.userId));
        const notMembers = others.filter((id) => !memberIds.has(id));
        if (notMembers.length > 0) {
          return HttpResponse.json(
            apiError('Some people are not members of this group', 'SESSION_AUDIENCE_NOT_MEMBER', { count: notMembers.length }),
            { status: 400 },
          );
        }
      }
    }
    const session = sessionsSessions.get(sessionIdFromRequest(request));
    const initialSlot = body.initialSlot ?? 0;
    const created: Session = {
      id: session.nextSessionId++,
      groupId: body.groupId ?? null,
      sessionType: body.groupId !== undefined ? 'GROUP_RECURRING' : 'STANDALONE',
      createdBy: mockUser.id,
      createdByFullName: `${mockUser.firstName} ${mockUser.lastName}`,
      sportId: targetGroup?.sportId ?? body.sportId ?? mockLocation.sportId,
      sportName: mockLocation.sportName,
      title: body.title.trim(),
      description: body.description ?? null,
      location: body.locationId !== undefined ? mockLocation : null,
      locationNote: body.locationNote ?? null,
      scheduledStart: body.scheduledStart,
      scheduledEndAt:
        body.durationMinutes !== undefined
          ? new Date(new Date(body.scheduledStart).getTime() + body.durationMinutes * 60_000).toISOString()
          : null,
      // SESSION-24 / SESSION-46: a session starts PREPARING unless location, fee (and a FIXED fee's
      // amount) and duration are all set.
      status:
        body.locationId !== undefined &&
        body.feeType !== undefined &&
        (body.feeType !== 'FIXED' || body.feeAmountVnd !== undefined) &&
        body.durationMinutes !== undefined
          ? 'SCHEDULED'
          : 'PREPARING',
      cancelReason: null,
      cancelledBy: null,
      cancelledByFullName: null,
      cancelledAt: null,
      // Real backend: participantCount = real JOINED rows + initialSlot, and the creator is auto-JOINED
      // (SESSION-14 rule 8; since SESSION-GROUP-1 a group session's creator is JOINED too). CLIENT-SESSION-23
      // simulates it: /upcoming is participant-scoped, so a new session would otherwise never appear in the creator's list.
      participantCount: initialSlot + 1,
      capacity: body.capacity,
      feeType: body.feeType ?? null,
      feeAmountVnd: body.feeType === 'FIXED' ? (body.feeAmountVnd ?? null) : null,
      initialSlot,
      // A group session defaults to auto approve (SESSION-GROUP-1), a standalone one does not.
      autoApprove: body.autoApprove ?? body.groupId !== undefined,
      isPublic: body.groupId === undefined && body.isPublic !== false,
      // SESSION-46: 0 is stored as 0 on create (the real server only clears on update).
      maleSlots: body.maleSlots ?? null,
      femaleSlots: body.femaleSlots ?? null,
      gameMood: body.gameMood,
      feeNote: body.feeNote?.trim() ? body.feeNote.trim() : null,
      attributes: body.attributes ?? null,
      likeCount: 0,
      isLikedByCurrentUser: false,
      // The POST response itself is never read for this field — every list/detail GET resolves
      // `callerParticipation` per response from `participantsState` (withCallerParticipation).
      callerParticipation: null,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    session.sessionsState = [created, ...session.sessionsState];
    session.participantsState[created.id] = [
      {
        id: session.nextParticipantId++,
        sessionId: created.id,
        userId: mockUser.id,
        userFullName: `${mockUser.firstName} ${mockUser.lastName}`,
        userAvatarUrl: mockUser.avatarUrl,
        status: 'JOINED',
        rejectReason: null,
        createdAt: new Date().toISOString(),
      },
    ];
    // SESSION-6: pre-create an INVITED row per deduped invitee id (excluding the creator's own),
    // resolved only by that user's own later joinSession call, which bypasses autoApprove entirely.
    const dedupedInviteeIds = [...new Set(body.inviteeIds ?? [])].filter((id) => id !== mockUser.id);
    if (dedupedInviteeIds.length > 0) {
      session.participantsState[created.id] = [
        ...(session.participantsState[created.id] ?? []),
        ...dedupedInviteeIds.map(
          (inviteeId): SessionParticipant => ({
            id: session.nextParticipantId++,
            sessionId: created.id,
            userId: inviteeId,
            userFullName: KNOWN_USER_NAMES[inviteeId] ?? 'Invited user',
            userAvatarUrl: null,
            status: 'INVITED',
            rejectReason: null,
            createdAt: new Date().toISOString(),
          }),
        ),
      ];
    }
    return HttpResponse.json(apiResponse(created, 'Session created successfully'), { status: 201 });
  }),

  // The plain list (every status of the group, the caller's own paging). SESSION-GROUP-12 removed the `bucket` parameter.
  http.get('/api/sessions/group/:groupId', ({ request, params }) => {
    const unauthorized = requireAuth(request);
    if (unauthorized) return unauthorized;
    const sessionId = sessionIdFromRequest(request);
    if (getOverrides(sessionId).sessionsEmpty) {
      return HttpResponse.json(apiResponse(mockPageResponse([]), 'Sessions retrieved successfully'));
    }
    const groupId = Number(params.groupId);
    const session = sessionsSessions.get(sessionId);
    if (![mockGroup.id, mockOwnedGroup.id].includes(groupId)) {
      return HttpResponse.json(apiError('Only members of this group can do that', 'SESSION_GROUP_MEMBER_REQUIRED'), { status: 403 });
    }
    const results = session.sessionsState
      .filter((candidate) => candidate.groupId === groupId)
      .map((candidate) => withCallerParticipation(session, candidate));
    return HttpResponse.json(apiResponse(mockPageResponse(results), 'Sessions retrieved successfully'));
  }),

  // SESSION-GROUP-12: sessions whose playing time overlaps today, in the given statuses; ONGOING, SCHEDULED, PREPARING, COMPLETED,
  // CANCELLED, then start; page 50.
  http.get('/api/sessions/group/:groupId/today', ({ request, params }) => {
    const read = readGroupListRequest(request, String(params.groupId), ['PREPARING', 'SCHEDULED', 'ONGOING', 'COMPLETED', 'CANCELLED'], 'PREPARING, SCHEDULED, ONGOING, COMPLETED, CANCELLED');
    if (read instanceof Response) return read;
    const sessionId = sessionIdFromRequest(request);
    if (getOverrides(sessionId).sessionsEmpty || getOverrides(sessionId).groupSessionsEmpty) {
      return HttpResponse.json(apiResponse(mockPageResponse([])));
    }
    const session = sessionsSessions.get(sessionId);
    const dayStart = localDayStart(0).getTime();
    const dayEnd = localDayStart(1).getTime();
    const results = groupSessionsFor(session, read.groupId)
      .filter((candidate) => read.statuses.includes(candidate.status))
      .filter((candidate) => new Date(candidate.scheduledStart).getTime() < dayEnd && effectiveEnd(candidate).getTime() >= dayStart)
      .sort(
        (a, b) =>
          TODAY_STATUS_RANK[a.status] - TODAY_STATUS_RANK[b.status] ||
          new Date(a.scheduledStart).getTime() - new Date(b.scheduledStart).getTime() ||
          a.id - b.id,
      )
      .map((candidate) => withCallerParticipation(session, candidate));
    if (!read.url.searchParams.has('size')) read.url.searchParams.set('size', '50');
    return HttpResponse.json(apiResponse(slicePage(results, read.url), 'Sessions retrieved successfully'));
  }),

  // SESSION-GROUP-12: sessions starting from tomorrow on (PREPARING, SCHEDULED, CANCELLED), soonest start first, paged.
  http.get('/api/sessions/group/:groupId/later', ({ request, params }) => {
    const read = readGroupListRequest(request, String(params.groupId), GROUP_LATER_STATUSES, 'PREPARING, SCHEDULED, CANCELLED');
    if (read instanceof Response) return read;
    const sessionId = sessionIdFromRequest(request);
    if (getOverrides(sessionId).sessionsEmpty || getOverrides(sessionId).groupSessionsEmpty) {
      return HttpResponse.json(apiResponse(mockPageResponse([])));
    }
    const session = sessionsSessions.get(sessionId);
    const from = localDayStart(1).getTime();
    const results = groupSessionsFor(session, read.groupId)
      .filter((candidate) => read.statuses.includes(candidate.status))
      .filter((candidate) => new Date(candidate.scheduledStart).getTime() >= from)
      .sort((a, b) => new Date(a.scheduledStart).getTime() - new Date(b.scheduledStart).getTime() || a.id - b.id)
      .map((candidate) => withCallerParticipation(session, candidate));
    return HttpResponse.json(apiResponse(slicePage(results, read.url), 'Sessions retrieved successfully'));
  }),

  // SESSION-GROUP-12: the end dates of the finished sessions in a window of `days` days ending the day before `before`
  // (default today), newest first, with `hasMore` and `nextBefore` (the window's first day).
  http.get('/api/sessions/group/:groupId/history/dates', ({ request, params }) => {
    const read = readGroupListRequest(request, String(params.groupId), HISTORY_STATUSES, 'COMPLETED, CANCELLED');
    if (read instanceof Response) return read;
    const listSessionId = sessionIdFromRequest(request);
    const session = sessionsSessions.get(listSessionId);
    const days = Number(read.url.searchParams.get('days') ?? 30);
    if (!(days > 0)) return HttpResponse.json(apiError('days must be positive'), { status: 400 });
    const beforeParam = read.url.searchParams.get('before');
    const today = localDayStart(0);
    let windowEnd = beforeParam === null ? today : new Date(`${beforeParam}T00:00:00`);
    if (windowEnd.getTime() > today.getTime()) windowEnd = today;
    const windowStart = new Date(windowEnd);
    windowStart.setDate(windowStart.getDate() - Math.min(days, 90));
    const zone = read.url.searchParams.get('viewerZoneId')!;
    const matching = getOverrides(listSessionId).groupSessionsEmpty
      ? []
      : groupSessionsFor(session, read.groupId).filter((candidate) => read.statuses.includes(candidate.status));
    const counts = new Map<string, number>();
    for (const candidate of matching) {
      const end = effectiveEnd(candidate).getTime();
      if (end >= windowStart.getTime() && end < windowEnd.getTime()) {
        const date = dateInZone(effectiveEnd(candidate).toISOString(), zone);
        counts.set(date, (counts.get(date) ?? 0) + 1);
      }
    }
    const dates = [...counts.entries()]
      .sort((a, b) => b[0].localeCompare(a[0]))
      .map(([date, count]) => ({ date, count }));
    const hasMore = matching.some((candidate) => effectiveEnd(candidate).getTime() < windowStart.getTime());
    return HttpResponse.json(
      apiResponse({ dates, hasMore, nextBefore: dateInZone(windowStart.toISOString(), zone) }, 'History dates retrieved successfully'),
    );
  }),

  // SESSION-GROUP-12: one end date's finished sessions, newest end first, paged; `date` must be before today.
  http.get('/api/sessions/group/:groupId/history', ({ request, params }) => {
    const read = readGroupListRequest(request, String(params.groupId), HISTORY_STATUSES, 'COMPLETED, CANCELLED');
    if (read instanceof Response) return read;
    const historySessionId = sessionIdFromRequest(request);
    const session = sessionsSessions.get(historySessionId);
    const date = read.url.searchParams.get('date');
    const zone = read.url.searchParams.get('viewerZoneId')!;
    if (date === null || date >= dateInZone(new Date().toISOString(), zone)) {
      return HttpResponse.json(apiError('date must be before today'), { status: 400 });
    }
    const results = (getOverrides(historySessionId).groupSessionsEmpty ? [] : groupSessionsFor(session, read.groupId))
      .filter((candidate) => read.statuses.includes(candidate.status))
      .filter((candidate) => dateInZone(effectiveEnd(candidate).toISOString(), zone) === date)
      .sort((a, b) => effectiveEnd(b).getTime() - effectiveEnd(a).getTime() || b.id - a.id)
      .map((candidate) => withCallerParticipation(session, candidate));
    return HttpResponse.json(apiResponse(slicePage(results, read.url), 'Sessions retrieved successfully'));
  }),

  // CLIENT-SESSION-23 — `GET /sessions/upcoming` (backend SESSION-27/43), replacing the removed
  // `/mine`: sessions where the caller holds a JOINED or INVITED row, status
  // PREPARING/SCHEDULED/ONGOING, standalone or group-linked; optional `sportId` (absent = all sports)
  // and `date` (+ `viewerZoneId`, 400 without `date`); `scheduledStart` ASC with a
  // PREPARING→SCHEDULED→ONGOING tiebreak; real page/size paging. Registered before the
  // `:sessionId` catch-all, same route-ordering reasoning as /discover below.
  http.get('/api/sessions/upcoming', ({ request }) => {
    const unauthorized = requireAuth(request);
    if (unauthorized) return unauthorized;
    const url = new URL(request.url);
    const date = url.searchParams.get('date');
    const viewerZoneId = url.searchParams.get('viewerZoneId');
    if (date === null && viewerZoneId !== null) {
      return HttpResponse.json(apiError('viewerZoneId is only valid alongside date'), { status: 400 });
    }
    const sessionId = sessionIdFromRequest(request);
    if (getOverrides(sessionId).sessionsEmpty) {
      return HttpResponse.json(apiResponse(slicePage([], url), 'Sessions retrieved successfully'));
    }
    const sportIdParam = url.searchParams.get('sportId');
    const session = sessionsSessions.get(sessionId);
    const results = session.sessionsState
      .filter((candidate) => {
        if (!UPCOMING_STATUSES.includes(candidate.status)) return false;
        const row = callerRow(session, candidate.id);
        if (row?.status !== 'JOINED' && row?.status !== 'INVITED') return false;
        if (sportIdParam !== null && candidate.sportId !== Number(sportIdParam)) return false;
        if (date !== null && dateInZone(candidate.scheduledStart, viewerZoneId ?? 'UTC') !== date) return false;
        return true;
      })
      .sort(
        (a, b) =>
          Date.parse(a.scheduledStart) - Date.parse(b.scheduledStart) ||
          UPCOMING_STATUS_RANK[a.status] - UPCOMING_STATUS_RANK[b.status],
      )
      .map((candidate) => withCallerParticipation(session, candidate));
    return HttpResponse.json(apiResponse(slicePage(results, url), 'Sessions retrieved successfully'));
  }),

  // CLIENT-SESSION-23 — `GET /sessions/history` (backend SESSION-27/34/35/43), replacing the
  // removed `/joined`. `sportId` REQUIRED; exactly one of `date` (that day's CANCELLED/COMPLETED
  // sessions the caller was JOINED to, `scheduledStart` DESC, paged) or `dateCount` (the last N
  // distinct dates, most-recent-first, with per-date counts, `before` = exclusive cursor,
  // `hasMore` from fetching one extra). Both bucket by `viewerZoneId` (UTC when omitted).
  http.get('/api/sessions/history', ({ request }) => {
    const unauthorized = requireAuth(request);
    if (unauthorized) return unauthorized;
    const url = new URL(request.url);
    const sportIdParam = url.searchParams.get('sportId');
    const date = url.searchParams.get('date');
    const dateCountParam = url.searchParams.get('dateCount');
    const before = url.searchParams.get('before');
    if (sportIdParam === null) {
      return HttpResponse.json(apiError('sportId is required'), { status: 400 });
    }
    if ((date === null) === (dateCountParam === null)) {
      return HttpResponse.json(apiError('Exactly one of date or dateCount is required'), { status: 400 });
    }
    if (dateCountParam === null && before !== null) {
      return HttpResponse.json(apiError('before is only valid alongside dateCount'), { status: 400 });
    }
    const dateCount = dateCountParam !== null ? Number(dateCountParam) : null;
    if (dateCount !== null && !(dateCount > 0)) {
      return HttpResponse.json(apiError('dateCount must be positive'), { status: 400 });
    }

    const sessionId = sessionIdFromRequest(request);
    const zone = url.searchParams.get('viewerZoneId') ?? 'UTC';
    const sportId = Number(sportIdParam);
    const session = sessionsSessions.get(sessionId);
    const fromState = session.sessionsState
      .filter(
        (candidate) =>
          HISTORY_STATUSES.includes(candidate.status) &&
          candidate.sportId === sportId &&
          callerRow(session, candidate.id)?.status === 'JOINED',
      )
      .map((candidate) => withCallerParticipation(session, candidate));
    const candidates = [
      ...fromState,
      ...(getOverrides(sessionId).historyVolume ? syntheticHistory(sportId) : []),
    ];

    if (date !== null) {
      const results = candidates
        .filter((candidate) => dateInZone(candidate.scheduledStart, zone) === date)
        .sort((a, b) => Date.parse(b.scheduledStart) - Date.parse(a.scheduledStart));
      return HttpResponse.json(apiResponse(slicePage(results, url), 'Sessions retrieved successfully'));
    }

    const countsByDate = new Map<string, number>();
    for (const candidate of candidates) {
      const day = dateInZone(candidate.scheduledStart, zone);
      countsByDate.set(day, (countsByDate.get(day) ?? 0) + 1);
    }
    const allDates = [...countsByDate.entries()]
      .map(([day, count]) => ({ date: day, count }))
      .filter((entry) => before === null || entry.date < before)
      .sort((a, b) => b.date.localeCompare(a.date));
    const limit = dateCount ?? 0;
    return HttpResponse.json(
      apiResponse(
        { dates: allDates.slice(0, limit), hasMore: allDates.length > limit },
        'History dates retrieved successfully',
      ),
    );
  }),

  // CLIENT-SESSION-6: registered before the `:sessionId` catch-all below, same route-ordering
  // lesson CLIENT-SESSION-5 found for /locations/favorites — MSW matches in array order, and
  // `:sessionId` would otherwise swallow the literal strings "discover"/"upcoming" as a bogus id
  // (Number("discover") is NaN, so it'd fall through to a false "Session not found").
  http.get('/api/sessions/discover', ({ request }) => {
    const unauthorized = requireAuth(request);
    if (unauthorized) return unauthorized;
    const sessionId = sessionIdFromRequest(request);
    const session = sessionsSessions.get(sessionId);
    const url = new URL(request.url);
    const results = discoverableSessions(session, sessionId, url).map((candidate) =>
      withCallerParticipation(session, candidate),
    );
    // CLIENT-SESSION-31: only `discoverVolume` pages for real — every other run keeps the
    // always-one-page response the journeys were written against.
    const body = getOverrides(sessionId).discoverVolume ? slicePage(results, url) : mockPageResponse(results);
    return HttpResponse.json(apiResponse(body, 'Sessions retrieved successfully'));
  }),

  // SESSION-39 — shares /discover's filter set except date/pagination. `date` (repeated) picks the
  // explicit dates to report on; omitted -> today + next 7 days, same default window as the real
  // backend. Every matching session's full count is attributed to every date in the effective
  // window/list (see discoverableSessions' own doc comment on why date isn't really filtered here).
  http.get('/api/sessions/discover/counts', ({ request }) => {
    const unauthorized = requireAuth(request);
    if (unauthorized) return unauthorized;
    const url = new URL(request.url);
    const sessionId = sessionIdFromRequest(request);
    const session = sessionsSessions.get(sessionId);
    const count = discoverableSessions(session, sessionId, url).length;
    const explicitDates = url.searchParams.getAll('date');
    const dates =
      explicitDates.length > 0
        ? explicitDates
        : Array.from({ length: 8 }, (_, i) => {
            const date = new Date();
            date.setDate(date.getDate() + i);
            return date.toISOString().slice(0, 10);
          });
    return HttpResponse.json(
      apiResponse({ counts: dates.map((date) => ({ date, count })) }, 'Discover date counts retrieved successfully'),
    );
  }),

  // CLIENT-SESSION-29 — `GET /sessions/requested` (backend SESSION-42): the caller's own pending
  // REQUESTED rows, any status PREPARING/SCHEDULED/ONGOING, standalone or group-linked. No filter
  // params at all (unlike /discover, /upcoming) — registered before the `:sessionId` catch-all,
  // same route-ordering reasoning as /discover above.
  http.get('/api/sessions/requested', ({ request }) => {
    const unauthorized = requireAuth(request);
    if (unauthorized) return unauthorized;
    const session = sessionsSessions.get(sessionIdFromRequest(request));
    const results = session.sessionsState.filter((candidate) => {
      if (!['PREPARING', 'SCHEDULED', 'ONGOING'].includes(candidate.status)) return false;
      return (session.participantsState[candidate.id] ?? []).some(
        (p) => p.userId === mockUser.id && p.status === 'REQUESTED',
      );
    });
    return HttpResponse.json(
      apiResponse(
        mockPageResponse(results.map((candidate) => withCallerParticipation(session, candidate))),
        'Sessions retrieved successfully',
      ),
    );
  }),

  http.get('/api/sessions/:sessionId', ({ request, params }) => {
    const sessionId = Number(params.sessionId);
    const session = sessionsSessions.get(sessionIdFromRequest(request));
    const found = session.sessionsState.find((candidate) => candidate.id === sessionId);
    if (!found) {
      return HttpResponse.json(apiError('Session not found', 'SESSION_NOT_FOUND'), { status: 404 });
    }
    // CLIENT-SHARE-1: a caller with no token (a shared-link stranger) has no participation, like the real server.
    const detail = request.headers.get('Authorization')
      ? withCallerParticipation(session, found)
      : { ...found, callerParticipation: null };
    // CLIENT-GL-38: the Result section needs an ONGOING session still inside its 24-hour window.
    const shown =
      getOverrides(sessionIdFromRequest(request)).resultsOngoing && detail.id === mockSession.id
        ? { ...detail, status: 'ONGOING' as const, scheduledEndAt: new Date(Date.now() + 60 * 60 * 1000).toISOString() }
        : detail;
    return HttpResponse.json(apiResponse(shown, 'Session retrieved successfully'));
  }),

  http.put('/api/sessions/:sessionId', async ({ request, params }) => {
    const unauthorized = requireAuth(request);
    if (unauthorized) return unauthorized;
    const sessionId = Number(params.sessionId);
    const session = sessionsSessions.get(sessionIdFromRequest(request));
    const existing = session.sessionsState.find((candidate) => candidate.id === sessionId);
    if (!existing) {
      return HttpResponse.json(apiError('Session not found', 'SESSION_NOT_FOUND'), { status: 404 });
    }
    // The real request body is `UpdateSessionPayload` (a `locationId` number, not the resolved
    // `Location` object `Session.location` carries) — never `Partial<Session>`.
    const body = (await request.json()) as {
      title?: string;
      description?: string;
      locationId?: number;
      locationNote?: string;
      scheduledStart?: string;
      durationMinutes?: number;
      capacity?: number;
      feeType?: Session['feeType'];
      feeAmountVnd?: number;
      initialSlot?: number;
      autoApprove?: boolean;
      isPublic?: boolean;
      maleSlots?: number;
      femaleSlots?: number;
      gameMood?: number;
      feeNote?: string;
      attributes?: Record<string, unknown>;
    };
    if (body.scheduledStart !== undefined && !isOffsetAware(body.scheduledStart)) {
      return HttpResponse.json(apiError('scheduledStart must include a UTC offset'), { status: 400 });
    }
    // SESSION-49: a blank title is refused (mirrors SESSION_TITLE_REQUIRED); an omitted one leaves it alone.
    if (body.title !== undefined && body.title.trim() === '') {
      return HttpResponse.json(apiError('A session needs a title', 'SESSION_TITLE_REQUIRED'), { status: 400 });
    }
    // SESSION-46: any edit is refused unless the session is still PREPARING.
    if (existing.status !== 'PREPARING') {
      return HttpResponse.json(
        apiError('Session can no longer be edited', 'SESSION_NOT_PREPARING', { status: existing.status }),
        { status: 409 },
      );
    }
    // SESSION-46: null leaves, 0 clears; the resulting seats must fit in the open ones.
    const nextMale =
      body.maleSlots === undefined ? existing.maleSlots : body.maleSlots === 0 ? null : body.maleSlots;
    const nextFemale =
      body.femaleSlots === undefined ? existing.femaleSlots : body.femaleSlots === 0 ? null : body.femaleSlots;
    const nextCapacity = body.capacity ?? existing.capacity;
    const nextInitial = body.initialSlot ?? existing.initialSlot;
    const open = nextCapacity - (nextInitial + 1);
    const requested = (nextMale ?? 0) + (nextFemale ?? 0);
    if (requested > 0 && requested > open) {
      return HttpResponse.json(
        apiError('Gender slots exceed the open seats', 'SESSION_GENDER_SLOTS_EXCEED_OPEN', { requested, open }),
        { status: 400 },
      );
    }
    const resolvedLocation = body.locationId !== undefined ? mockLocation : existing.location;
    const resolvedFeeType = body.feeType ?? existing.feeType;
    const startMs = new Date(body.scheduledStart ?? existing.scheduledStart).getTime();
    // SESSION-46: a new duration sets the end from the (possibly new) start; a start-only edit shifts
    // the existing end by the same delta.
    let scheduledEndAt = existing.scheduledEndAt;
    if (body.durationMinutes !== undefined) {
      scheduledEndAt = new Date(startMs + body.durationMinutes * 60_000).toISOString();
    } else if (body.scheduledStart !== undefined && existing.scheduledEndAt !== null) {
      const delta = startMs - new Date(existing.scheduledStart).getTime();
      scheduledEndAt = new Date(new Date(existing.scheduledEndAt).getTime() + delta).toISOString();
    }
    const updated: Session = {
      ...existing,
      ...(body.title !== undefined && { title: body.title.trim() }),
      ...(body.description !== undefined && { description: body.description }),
      location: resolvedLocation,
      ...(body.locationNote !== undefined && { locationNote: body.locationNote }),
      ...(body.scheduledStart !== undefined && { scheduledStart: body.scheduledStart }),
      scheduledEndAt,
      ...(body.capacity !== undefined && { capacity: body.capacity }),
      feeType: resolvedFeeType,
      feeAmountVnd: resolvedFeeType === 'FIXED' ? (body.feeAmountVnd ?? existing.feeAmountVnd) : null,
      ...(body.initialSlot !== undefined && { initialSlot: body.initialSlot }),
      ...(body.autoApprove !== undefined && { autoApprove: body.autoApprove }),
      // SESSION-69: only a standalone session can change visibility; ignored for a group one
      ...(body.isPublic !== undefined && existing.groupId === null && { isPublic: body.isPublic }),
      maleSlots: nextMale,
      femaleSlots: nextFemale,
      ...(body.gameMood !== undefined && { gameMood: body.gameMood }),
      ...(body.feeNote !== undefined && { feeNote: body.feeNote.trim() === '' ? null : body.feeNote }),
      ...(body.attributes !== undefined && { attributes: body.attributes }),
      // SESSION-46: no automatic flip any more — only `POST /schedule` leaves PREPARING.
      updatedAt: new Date().toISOString(),
    };
    session.sessionsState = session.sessionsState.map((candidate) =>
      candidate.id === sessionId ? updated : candidate,
    );
    return HttpResponse.json(apiResponse(withCallerParticipation(session, updated), 'Session updated successfully'));
  }),

  // SESSION-46: the one way out of PREPARING. 409 unless PREPARING; 400 SESSION_NOT_READY listing
  // what is still missing (location, fee, duration).
  http.post('/api/sessions/:sessionId/schedule', ({ request, params }) => {
    const unauthorized = requireAuth(request);
    if (unauthorized) return unauthorized;
    const sessionId = Number(params.sessionId);
    const session = sessionsSessions.get(sessionIdFromRequest(request));
    const existing = session.sessionsState.find((candidate) => candidate.id === sessionId);
    if (!existing) {
      return HttpResponse.json(apiError('Session not found', 'SESSION_NOT_FOUND'), { status: 404 });
    }
    if (existing.status !== 'PREPARING') {
      return HttpResponse.json(
        apiError('Session is not being prepared', 'SESSION_NOT_PREPARING', { status: existing.status }),
        { status: 409 },
      );
    }
    const missing: string[] = [];
    if (existing.location === null) missing.push('location');
    if (existing.feeType === null || (existing.feeType === 'FIXED' && existing.feeAmountVnd === null)) {
      missing.push('fee');
    }
    if (existing.scheduledEndAt === null) missing.push('duration');
    if (missing.length > 0) {
      return HttpResponse.json(apiError('Session is not ready', 'SESSION_NOT_READY', { missing }), { status: 400 });
    }
    const scheduled: Session = { ...existing, status: 'SCHEDULED', updatedAt: new Date().toISOString() };
    session.sessionsState = session.sessionsState.map((candidate) =>
      candidate.id === sessionId ? scheduled : candidate,
    );
    return HttpResponse.json(apiResponse(withCallerParticipation(session, scheduled), 'Session scheduled'));
  }),

  http.post('/api/sessions/:sessionId/cancel', async ({ request, params }) => {
    const unauthorized = requireAuth(request);
    if (unauthorized) return unauthorized;
    const sessionId = Number(params.sessionId);
    const session = sessionsSessions.get(sessionIdFromRequest(request));
    const existing = session.sessionsState.find((candidate) => candidate.id === sessionId);
    if (!existing) {
      return HttpResponse.json(apiError('Session not found', 'SESSION_NOT_FOUND'), { status: 404 });
    }
    if (existing.status === 'COMPLETED' || existing.status === 'CANCELLED') {
      return HttpResponse.json(apiError('Session already completed or cancelled', 'SESSION_NOT_CANCELLABLE', { status: 'COMPLETED' }), { status: 409 });
    }
    // SESSION-114: a standalone session is cancelled before it starts, and only while nobody but the host has joined.
    if (existing.groupId === null) {
      if (existing.status === 'ONGOING') {
        return HttpResponse.json(apiError('Session already started', 'SESSION_NOT_CANCELLABLE', { status: 'ONGOING' }), { status: 409 });
      }
      const otherJoined = (session.participantsState[sessionId] ?? []).some(
        (p) => p.status === 'JOINED' && p.userId !== existing.createdBy,
      );
      if (otherJoined) {
        return HttpResponse.json(apiError('Other players have joined', 'SESSION_CANCEL_HAS_PARTICIPANTS'), { status: 409 });
      }
    }
    const body = (request.headers.get('content-length') === '0' ? {} : await request.json().catch(() => ({}))) as {
      reason?: string;
    };
    const updated: Session = {
      ...existing,
      status: 'CANCELLED',
      cancelReason: body.reason ?? null,
      cancelledBy: mockUser.id,
      cancelledByFullName: `${mockUser.firstName} ${mockUser.lastName}`,
      cancelledAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    session.sessionsState = session.sessionsState.map((candidate) =>
      candidate.id === sessionId ? updated : candidate,
    );
    return HttpResponse.json(apiResponse(withCallerParticipation(session, updated), 'Session cancelled successfully'));
  }),

  http.post('/api/sessions/:sessionId/join', ({ request, params }) => {
    const unauthorized = requireAuth(request);
    if (unauthorized) return unauthorized;
    const sessionId = Number(params.sessionId);
    const session = sessionsSessions.get(sessionIdFromRequest(request));
    const existing = session.sessionsState.find((candidate) => candidate.id === sessionId);
    if (!existing) {
      return HttpResponse.json(apiError('Session not found', 'SESSION_NOT_FOUND'), { status: 404 });
    }
    const participants = session.participantsState[sessionId] ?? [];
    const alreadyJoined = participants.some((p) => p.userId === mockUser.id && p.status === 'JOINED');
    if (!alreadyJoined) {
      const existingRow = participants.find((p) => p.userId === mockUser.id);
      // SESSION-6: an INVITED row always bypasses autoApprove; otherwise autoApprove decides
      // between an instant JOINED and a REQUESTED row awaiting the creator/owner-admin.
      const resolvedStatus: ParticipantStatus =
        existingRow?.status === 'INVITED' || existing.autoApprove ? 'JOINED' : 'REQUESTED';
      if (existingRow) {
        existingRow.status = resolvedStatus;
      } else {
        participants.push({
          id: session.nextParticipantId++,
          sessionId,
          userId: mockUser.id,
          userFullName: `${mockUser.firstName} ${mockUser.lastName}`,
          userAvatarUrl: null,
          status: resolvedStatus,
          rejectReason: null,
          createdAt: new Date().toISOString(),
        });
      }
      session.participantsState[sessionId] = participants;
      session.sessionsState = session.sessionsState.map((candidate) =>
        candidate.id === sessionId
          ? {
              ...candidate,
              participantCount:
                participants.filter((p) => p.status === 'JOINED').length + candidate.initialSlot,
            }
          : candidate,
      );
    }
    return HttpResponse.json(apiResponse(null, 'Joined session successfully'));
  }),

  http.delete('/api/sessions/:sessionId/leave', ({ request, params }) => {
    const unauthorized = requireAuth(request);
    if (unauthorized) return unauthorized;
    const sessionId = Number(params.sessionId);
    const session = sessionsSessions.get(sessionIdFromRequest(request));
    const participants = session.participantsState[sessionId] ?? [];
    // Real backend (SESSION-9): the same endpoint also serves Decline (INVITED) and Cancel-my-request
    // (REQUESTED), not only leaving a JOINED row. CLIENT-SESSION-30's e2e cancels a pending request.
    const row = participants.find(
      (p) =>
        p.userId === mockUser.id &&
        (p.status === 'JOINED' || p.status === 'INVITED' || p.status === 'REQUESTED'),
    );
    if (!row) {
      return HttpResponse.json(apiError('Not currently a participant in this session', 'SESSION_NOT_PARTICIPANT'), { status: 409 });
    }
    row.status = 'LEFT';
    session.sessionsState = session.sessionsState.map((candidate) =>
      candidate.id === sessionId
        ? {
            ...candidate,
            participantCount:
              participants.filter((p) => p.status === 'JOINED').length + candidate.initialSlot,
          }
        : candidate,
    );
    return HttpResponse.json(apiResponse(null, 'Left session successfully'));
  }),

  // CLIENT-SESSION-49 (SESSION-66): share a standalone session with friends. Mirrors the server's rules: 404 for an unknown
  // session, 403 `SESSION_SHARE_NOT_ALLOWED` for a group session, 400 for an empty or over-50 list; anyone already JOINED,
  // REQUESTED or INVITED (and the caller) is skipped and counted. Friendship and deactivation are not simulated: every other
  // id counts as sent. Nothing in the session changes (no participant row), like the real endpoint.
  http.post('/api/sessions/:sessionId/shares', async ({ request, params }) => {
    const unauthorized = requireAuth(request);
    if (unauthorized) return unauthorized;
    const sessionId = Number(params.sessionId);
    const session = sessionsSessions.get(sessionIdFromRequest(request));
    const existing = session.sessionsState.find((candidate) => candidate.id === sessionId);
    if (!existing) {
      return HttpResponse.json(apiError('Session not found', 'SESSION_NOT_FOUND'), { status: 404 });
    }
    // CLIENT-GROUP-SESSION-3 (SESSION-GROUP-3): a group session is shared by a member of its group (403 `SESSION_GROUP_MEMBER_REQUIRED`
    // otherwise) with other members of the group; a private standalone session is refused.
    const isGroupSession = existing.groupId !== null;
    if (isGroupSession && ![mockGroup.id, mockOwnedGroup.id].includes(existing.groupId as number)) {
      return HttpResponse.json(apiError('Only members of this group can do that', 'SESSION_GROUP_MEMBER_REQUIRED'), { status: 403 });
    }
    if (!isGroupSession && !existing.isPublic) {
      return HttpResponse.json(apiError('A private session cannot be shared', 'SESSION_SHARE_NOT_ALLOWED'), { status: 403 });
    }
    const body = (await request.json()) as { userIds?: string[] };
    const userIds = [...new Set(body.userIds ?? [])];
    if (userIds.length === 0 || userIds.length > 50) {
      return HttpResponse.json(apiError('Validation failed', 'VALIDATION_FAILED'), { status: 400 });
    }
    const alreadyIn = new Set(
      (session.participantsState[sessionId] ?? [])
        .filter((p) => p.status === 'JOINED' || p.status === 'REQUESTED' || p.status === 'INVITED')
        .map((p) => p.userId),
    );
    // A group session's recipients must be members of the group: the owned group's roster and the synthetic volume members (the other
    // fixture group has no roster here, so every id counts as a member of it).
    const groupMemberIds = new Set(mockGroupMembers.map((member) => member.userId));
    const isRecipient = (id: string) =>
      !isGroupSession || existing.groupId !== mockOwnedGroup.id || groupMemberIds.has(id) || id.startsWith('volume-member-');
    const sent = userIds.filter((id) => id !== mockUser.id && !alreadyIn.has(id) && isRecipient(id)).length;
    return HttpResponse.json(apiResponse({ sent, skipped: userIds.length - sent }, 'Session shared successfully'));
  }),

  http.get('/api/sessions/:sessionId/participants', ({ request, params }) => {
    const sessionId = Number(params.sessionId);
    // SESSION-6: status omitted defaults to JOINED (the public default); any other status (in
    // practice REQUESTED, the approval queue) is real-backend-gated to canManage, but this mock
    // — same as every other handler here — doesn't simulate that 400, only the filter behavior.
    ensureResultsFriend(sessionsSessions.get(sessionIdFromRequest(request)), request);
    const status = (new URL(request.url).searchParams.get('status') as ParticipantStatus | null) ?? 'JOINED';
    const participants = (
      sessionsSessions.get(sessionIdFromRequest(request)).participantsState[sessionId] ?? []
    ).filter((p) => p.status === status);
    return HttpResponse.json(apiResponse(mockPageResponse(participants), 'Participants retrieved successfully'));
  }),

  http.post('/api/sessions/:sessionId/participants/:userId/approve', ({ request, params }) => {
    const unauthorized = requireAuth(request);
    if (unauthorized) return unauthorized;
    const sessionId = Number(params.sessionId);
    const session = sessionsSessions.get(sessionIdFromRequest(request));
    const participants = session.participantsState[sessionId] ?? [];
    const row = participants.find((p) => p.userId === params.userId && p.status === 'REQUESTED');
    if (!row) {
      return HttpResponse.json(apiError('No pending join request for this user', 'SESSION_JOIN_REQUEST_NOT_FOUND'), { status: 404 });
    }
    row.status = 'JOINED';
    session.sessionsState = session.sessionsState.map((candidate) =>
      candidate.id === sessionId
        ? {
            ...candidate,
            participantCount:
              participants.filter((p) => p.status === 'JOINED').length + candidate.initialSlot,
          }
        : candidate,
    );
    return HttpResponse.json(apiResponse(null, 'Participant approved successfully'));
  }),

  http.post('/api/sessions/:sessionId/participants/:userId/reject', async ({ request, params }) => {
    const unauthorized = requireAuth(request);
    if (unauthorized) return unauthorized;
    const sessionId = Number(params.sessionId);
    const session = sessionsSessions.get(sessionIdFromRequest(request));
    const participants = session.participantsState[sessionId] ?? [];
    const row = participants.find((p) => p.userId === params.userId && p.status === 'REQUESTED');
    if (!row) {
      return HttpResponse.json(apiError('No pending join request for this user', 'SESSION_JOIN_REQUEST_NOT_FOUND'), { status: 404 });
    }
    const body = (request.headers.get('content-length') === '0' ? {} : await request.json().catch(() => ({}))) as {
      reason?: string;
    };
    row.status = 'LEFT';
    row.rejectReason = body.reason ?? null;
    return HttpResponse.json(apiResponse(null, 'Participant rejected successfully'));
  }),

  // CLIENT-SESSION-8: this mock doesn't simulate the real backend's 403 for a non-participant
  // (SessionGate) — every seeded/created session here is reachable only by its creator/owner in
  // practice, so the happy path is what's worth faking. Real access-gating is IT-tested
  // server-side (SessionPostAccessGateIntegrationTest), same "mock doesn't simulate every 4xx"
  // precedent participants/approve/reject above already follow.
  http.get('/api/sessions/:sessionId/comments', ({ request, params }) => {
    const unauthorized = requireAuth(request);
    if (unauthorized) return unauthorized;
    const sessionId = Number(params.sessionId);
    const session = sessionsSessions.get(sessionIdFromRequest(request));
    return HttpResponse.json(
      apiResponse(mockPageResponse(session.commentsState[sessionId] ?? []), 'Comments retrieved successfully'),
    );
  }),

  // CLIENT-GL-50 (SESSION-GL-64): the people an `@` in a comment offers: the session's JOINED, REQUESTED and INVITED
  // participants, matched on name with the server's rule, `size` 5 by default and at most 20. This mock does not model a
  // group session's other members or the 403 for a stranger (both are IT-tested server-side).
  http.get('/api/sessions/:sessionId/thread-people', ({ request, params }) => {
    const unauthorized = requireAuth(request);
    if (unauthorized) return unauthorized;
    const sessionId = Number(params.sessionId);
    const url = new URL(request.url);
    const query = url.searchParams.get('q') ?? '';
    const asked = Number(url.searchParams.get('size') ?? 5);
    const size = Math.min(Math.max(Number.isFinite(asked) ? Math.trunc(asked) : 5, 1), 20);
    const session = sessionsSessions.get(sessionIdFromRequest(request));
    ensureResultsFriend(session, request);
    const people = (session.participantsState[sessionId] ?? [])
      .filter((p) => ['JOINED', 'REQUESTED', 'INVITED'].includes(p.status) && matchesName(p.userFullName, query))
      .sort((a, b) => a.userFullName.localeCompare(b.userFullName))
      .slice(0, size)
      .map((p) => ({ userId: p.userId, fullName: p.userFullName, avatarUrl: p.userAvatarUrl }));
    return HttpResponse.json(apiResponse(people, 'People retrieved successfully'));
  }),

  http.post('/api/sessions/:sessionId/comments', async ({ request, params }) => {
    const unauthorized = requireAuth(request);
    if (unauthorized) return unauthorized;
    const sessionId = Number(params.sessionId);
    const body = (await request.json()) as CreateCommentPayload;
    if (!body.content) {
      return HttpResponse.json(apiError('Validation failed'), { status: 400 });
    }
    const session = sessionsSessions.get(sessionIdFromRequest(request));
    const created: Comment = {
      id: session.nextCommentId++,
      postId: String(sessionId),
      commentType: 'USER',
      userId: mockUser.id,
      userFullName: `${mockUser.firstName} ${mockUser.lastName}`,
      userAvatarUrl: mockUser.avatarUrl,
      content: body.content,
      parentCommentId: body.parentCommentId ?? null,
      likeCount: 0,
      replyCount: 0,
      isLikedByCurrentUser: false,
      replies: [],
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    if (body.parentCommentId === undefined) {
      session.commentsState = {
        ...session.commentsState,
        [sessionId]: [created, ...(session.commentsState[sessionId] ?? [])],
      };
    } else {
      session.commentsState = {
        ...session.commentsState,
        [sessionId]: (session.commentsState[sessionId] ?? []).map((comment) =>
          comment.id === body.parentCommentId
            ? { ...comment, replyCount: comment.replyCount + 1, replies: [...comment.replies, created] }
            : comment,
        ),
      };
    }
    return HttpResponse.json(apiResponse(created, 'Comment created successfully'), { status: 201 });
  }),

  http.post('/api/sessions/:sessionId/comments/:commentId/like', ({ request, params }) => {
    const unauthorized = requireAuth(request);
    if (unauthorized) return unauthorized;
    const commentId = Number(params.commentId);
    const session = sessionsSessions.get(sessionIdFromRequest(request));
    const located = locateSessionComment(session, commentId);
    if (!located) return HttpResponse.json(apiError('Comment not found'), { status: 404 });
    transformSessionComment(session, located.sessionId, commentId, (comment) => ({
      ...comment,
      isLikedByCurrentUser: true,
      likeCount: comment.likeCount + 1,
    }));
    return HttpResponse.json(apiResponse(null, 'Comment liked successfully'));
  }),

  http.delete('/api/sessions/:sessionId/comments/:commentId/like', ({ request, params }) => {
    const unauthorized = requireAuth(request);
    if (unauthorized) return unauthorized;
    const commentId = Number(params.commentId);
    const session = sessionsSessions.get(sessionIdFromRequest(request));
    const located = locateSessionComment(session, commentId);
    if (!located) return HttpResponse.json(apiError('Comment not found'), { status: 404 });
    transformSessionComment(session, located.sessionId, commentId, (comment) => ({
      ...comment,
      isLikedByCurrentUser: false,
      likeCount: Math.max(0, comment.likeCount - 1),
    }));
    return HttpResponse.json(apiResponse(null, 'Comment unliked successfully'));
  }),

  // CLIENT-SESSION-8: likes/unlikes the session's own SESSION_POST anchor (SESSION-10 "post-ship
  // addition"). Same "mock doesn't simulate every 4xx" precedent as the comment handlers above.
  http.post('/api/sessions/:sessionId/like', ({ request, params }) => {
    const unauthorized = requireAuth(request);
    if (unauthorized) return unauthorized;
    const sessionId = Number(params.sessionId);
    const session = sessionsSessions.get(sessionIdFromRequest(request));
    const existing = session.sessionsState.find((candidate) => candidate.id === sessionId);
    if (!existing) {
      return HttpResponse.json(apiError('Session not found', 'SESSION_NOT_FOUND'), { status: 404 });
    }
    if (existing.isLikedByCurrentUser) {
      return HttpResponse.json(apiError('Already liked', 'POST_ALREADY_LIKED'), { status: 409 });
    }
    session.sessionsState = session.sessionsState.map((candidate) =>
      candidate.id === sessionId
        ? { ...candidate, isLikedByCurrentUser: true, likeCount: candidate.likeCount + 1 }
        : candidate,
    );
    return HttpResponse.json(apiResponse(null, 'Session liked successfully'));
  }),

  http.delete('/api/sessions/:sessionId/like', ({ request, params }) => {
    const unauthorized = requireAuth(request);
    if (unauthorized) return unauthorized;
    const sessionId = Number(params.sessionId);
    const session = sessionsSessions.get(sessionIdFromRequest(request));
    const existing = session.sessionsState.find((candidate) => candidate.id === sessionId);
    if (!existing) {
      return HttpResponse.json(apiError('Session not found', 'SESSION_NOT_FOUND'), { status: 404 });
    }
    if (!existing.isLikedByCurrentUser) {
      return HttpResponse.json(apiError('Not currently liked', 'POST_NOT_LIKED'), { status: 409 });
    }
    session.sessionsState = session.sessionsState.map((candidate) =>
      candidate.id === sessionId
        ? { ...candidate, isLikedByCurrentUser: false, likeCount: Math.max(0, candidate.likeCount - 1) }
        : candidate,
    );
    return HttpResponse.json(apiResponse(null, 'Session unliked successfully'));
  }),

  // CLIENT-GL-38 (SESSION-50): the session's result records and the change-set endpoint.
  // CLIENT-SESSION-54 (SESSION-88): two lists replace the old GET .../records: the ranked games (PREPARED, PROPOSED, VERIFIED)
  // and the normal games (NORMAL).
  ...(['ranked', 'normal'] as const).map((kind) =>
    http.get(`/api/sessions/:sessionId/records/${kind}`, ({ request, params }) => {
      const unauthorized = requireAuth(request);
      if (unauthorized) return unauthorized;
      const state = sessionsSessions.get(sessionIdFromRequest(request));
      ensureResultsFriend(state, request);
      const sessionId = Number(params.sessionId);
      const gate = recordsGate(state, sessionId);
      if (gate instanceof Response) return gate;
      const all = state.recordsState[sessionId] ?? [];
      const list = all.filter((record) => ((record.status ?? 'NORMAL') !== 'NORMAL') === (kind === 'ranked'));
      return HttpResponse.json(apiResponse(list, 'Records retrieved successfully'));
    }),
  ),

  // CLIENT-SESSION-75 (SESSION-94): who a game can name: the joined players, then a group session's other members.
  http.get('/api/sessions/:sessionId/records/players', ({ request, params }) => {
    const unauthorized = requireAuth(request);
    if (unauthorized) return unauthorized;
    const state = sessionsSessions.get(sessionIdFromRequest(request));
    ensureResultsFriend(state, request);
    const sessionId = Number(params.sessionId);
    const gate = recordsGate(state, sessionId);
    if (gate instanceof Response) return gate;
    const joined = (state.participantsState[sessionId] ?? [])
      .filter((row) => row.status === 'JOINED')
      .map((row) => ({ userId: row.userId, fullName: row.userFullName, avatarUrl: row.userAvatarUrl, joined: true, selectable: true }));
    const others = (gate.groupId === null ? [] : mockGroupMembers)
      .filter((member) => !joined.some((player) => player.userId === member.userId))
      .map((member) => ({ userId: member.userId, fullName: member.userFullName, avatarUrl: member.userAvatarUrl, joined: false, selectable: true }));
    return HttpResponse.json(apiResponse([...joined, ...others], 'Record players retrieved successfully'));
  }),

  // The proposer sends the game as the confirmation dialog shows it; the mock checks the same sides and a normal game.
  http.post('/api/sessions/:sessionId/records/:recordId/ranking-request', async ({ request, params }) => {
    const unauthorized = requireAuth(request);
    if (unauthorized) return unauthorized;
    const state = sessionsSessions.get(sessionIdFromRequest(request));
    const sessionId = Number(params.sessionId);
    const gate = recordsGate(state, sessionId);
    if (gate instanceof Response) return gate;
    const records = state.recordsState[sessionId] ?? [];
    const record = records.find((candidate) => candidate.id === Number(params.recordId));
    if (!record) return HttpResponse.json(apiError('Record not found', 'SESSION_RECORD_NOT_FOUND'), { status: 404 });
    if ((record.status ?? 'NORMAL') !== 'NORMAL') {
      return HttpResponse.json(apiError('Already requested', 'SESSION_RECORD_RANKING_ALREADY_REQUESTED'), { status: 409 });
    }
    const body = (await request.json()) as { playerIds: string[]; data: SessionRecord['data'] };
    const sides = (data: SessionRecord['data']) =>
      ((data.teams as Array<{ players: string[] }> | undefined) ?? []).map((team) => [...team.players].sort().join(','));
    if (sides(body.data).join('|') !== sides(record.data).join('|')) {
      return HttpResponse.json(apiError('Players changed', 'SESSION_RECORD_RANKING_PLAYERS_CHANGED'), { status: 409 });
    }
    const proposed: SessionRecord = {
      ...record,
      data: body.data,
      status: 'PROPOSED',
      ranking: { requestedBy: mockUser.id, confirmedBy: [mockUser.id] },
    };
    state.recordsState[sessionId] = records.map((candidate) => (candidate.id === record.id ? proposed : candidate));
    return HttpResponse.json(apiResponse(proposed, 'Ranking requested successfully'));
  }),

  http.post('/api/sessions/:sessionId/records/:recordId/verify', ({ request, params }) => {
    const unauthorized = requireAuth(request);
    if (unauthorized) return unauthorized;
    const state = sessionsSessions.get(sessionIdFromRequest(request));
    const sessionId = Number(params.sessionId);
    const gate = recordsGate(state, sessionId);
    if (gate instanceof Response) return gate;
    const records = state.recordsState[sessionId] ?? [];
    const record = records.find((candidate) => candidate.id === Number(params.recordId));
    if (!record) return HttpResponse.json(apiError('Record not found', 'SESSION_RECORD_NOT_FOUND'), { status: 404 });
    if (record.status !== 'PREPARED' && record.status !== 'PROPOSED') {
      return HttpResponse.json(apiError('Not proposed', 'SESSION_RECORD_NOT_PROPOSED'), { status: 409 });
    }
    const confirmedBy = [...new Set([...(record.ranking?.confirmedBy ?? []), mockUser.id])];
    const named = ((record.data.teams as Array<{ players: string[] }> | undefined) ?? []).flatMap((team) => team.players);
    const verified: SessionRecord = {
      ...record,
      status: named.every((id) => confirmedBy.includes(id)) ? 'VERIFIED' : record.status,
      ranking: { requestedBy: record.ranking?.requestedBy ?? null, confirmedBy },
    };
    state.recordsState[sessionId] = records.map((candidate) => (candidate.id === record.id ? verified : candidate));
    return HttpResponse.json(apiResponse(verified, 'Record confirmed successfully'));
  }),

  http.post('/api/sessions/:sessionId/records/changes', async ({ request, params }) => {
    const unauthorized = requireAuth(request);
    if (unauthorized) return unauthorized;
    const state = sessionsSessions.get(sessionIdFromRequest(request));
    ensureResultsFriend(state, request);
    const sessionId = Number(params.sessionId);
    const gate = recordsGate(state, sessionId);
    if (gate instanceof Response) return gate;
    // The mock treats the fixture session as ONGOING for records when its detail does (resultsOngoing).
    const loggable = gate.status === 'SCHEDULED' || gate.status === 'ONGOING' || gate.status === 'COMPLETED' || (getOverrides(sessionIdFromRequest(request)).resultsOngoing && gate.id === mockSession.id);
    if (!loggable) {
      return HttpResponse.json(apiError('Not loggable', 'SESSION_RECORD_NOT_LOGGABLE'), { status: 409 });
    }
    const outcome = applyMockRecordChanges(state, gate, (await request.json()) as RecordChangeSetRequest);
    if (outcome === null) {
      return HttpResponse.json(apiError('Malformed change set', 'SESSION_RECORD_INVALID'), { status: 400 });
    }
    return HttpResponse.json(apiResponse(outcome, 'Records updated successfully'));
  }),
];

/** Test-only reset — used by the mock server's `/__mock/sessions/:id/reset`. */
export function resetSessionHandlersState(sessionId: string): void {
  sessionsSessions.reset(sessionId);
}

/**
 * CLIENT-SESSION-8: cross-store fallback for feed.ts's `DELETE /api/posts/comments/:commentId`
 * handler — the real backend's `Comment` table (and this one endpoint) is genuinely shared
 * between feed comments and session comments (SESSION-10's `SESSION_POST` reuse), so a comment
 * id feed.ts's own store doesn't recognize might belong to a session's thread instead. Returns
 * `true` if it was found (and deleted) here, so the caller knows not to 404.
 */
export function deleteSessionCommentIfPresent(mockServerSessionId: string, commentId: number): boolean {
  const session = sessionsSessions.get(mockServerSessionId);
  const located = locateSessionComment(session, commentId);
  if (!located) return false;
  if (located.parentCommentId === null) {
    session.commentsState = {
      ...session.commentsState,
      [located.sessionId]: (session.commentsState[located.sessionId] ?? []).filter(
        (comment) => comment.id !== commentId,
      ),
    };
  } else {
    session.commentsState = {
      ...session.commentsState,
      [located.sessionId]: (session.commentsState[located.sessionId] ?? []).map((comment) =>
        comment.id === located.parentCommentId
          ? {
              ...comment,
              replyCount: Math.max(0, comment.replyCount - 1),
              replies: comment.replies.filter((reply) => reply.id !== commentId),
            }
          : comment,
      ),
    };
  }
  return true;
}
