import { createSessionStore } from './sessionStore.ts';

/**
 * MSW-1: replaces the old per-navigation `worker.use()` override pattern
 * (apiErrors.ts, emptyFeed.ts, expireSession.ts, emptySportProfiles.ts,
 * failCreatePostOnce.ts — all retired) with a flat set of per-session
 * boolean flags. The real handlers in handlers/*.ts check their relevant
 * flag first and short-circuit to the simulated response before falling
 * through to normal logic — same effective precedence `worker.use()` gave a
 * runtime-registered handler over the base one, without needing to replicate
 * msw's handler-list-precedence machinery server-side.
 *
 * `createPostFailOnce` is consumed (reset to `false`) the first time
 * feed.ts's create-post handler reads it — the "once" semantics
 * failCreatePostOnce.ts used to get from msw's `{ once: true }` handler
 * option.
 */
export interface SessionOverrides {
  feedError: boolean;
  feedEmpty: boolean;
  broadcastsError: boolean;
  groupsError: boolean;
  refreshExpired: boolean;
  sportProfilesEmpty: boolean;
  createPostFailOnce: boolean;
  notificationsEmpty: boolean;
  /** Empties `GET /sessions/upcoming` (the `UpcomingMatches` rail and the Matches page's Upcoming
   * section) — needed to reach `UpcomingMatches`' empty-state "Join a match" CTA in e2e, since the
   * default fixture user always has real upcoming sessions otherwise. */
  sessionsEmpty: boolean;
  /** CLIENT-GROUP-SESSION-2: the group session lists (`/today`, `/later`, `/history/dates`, `/history`) answer empty. Their fixtures are
   * laid out around the real today, which a frozen-clock visual spec cannot match, so those specs switch them off to keep the Posts-tab
   * shortcut empty, as it was before the server decided what "today" is. */
  groupSessionsEmpty: boolean;
  /** CLIENT-GROUP-SESSION-3: the owned group's member list (`GET /groups/:id/members`) also holds 130 synthetic members, so the group Share
   * dialog's first page of 100 is full and its "Load more" is reachable. */
  groupMembersVolume: boolean;
  /** CLIENT-SESSION-23: `GET /sessions/history` also returns 22 synthetic history dates (the newest
   * holding 23 sessions) for the requested sport — enough to reach both "Load more" levels
   * (dates past `dateCount=20`, sessions past a date's page size of 20). */
  historyVolume: boolean;
  /** CLIENT-SESSION-31: `GET /sessions/discover` (and `/discover/counts`) also see 25 synthetic
   * Badminton sessions, and `/discover` pages them for real (client page size 10) — enough to reach
   * a Discover section's "Load more". Off by default: `/discover` otherwise always returns one page. */
  discoverVolume: boolean;
  /** ACCOUNT-7: the next `GET /users/me` answers `isEmailVerified: false` (the default fixture account is verified), consumed once, so the email row's "Get verification now" is reachable. */
  emailUnverified: boolean;
  /** SPORT-20: `GET /users/me` answers the fixture user with Vietnam / Ho Chi Minh City (the default has no region, so the line under the wordmark is hidden). */
  inRegion: boolean;
  /** CLIENT-GL-38: `GET /sessions/{id}` shows the fixture session (id 1, Pickleball, the caller JOINED) as ONGOING with an end time an hour from now, so its Result section and record dialog are reachable. */
  resultsOngoing: boolean;
  /** CLIENT-GL-38: with `resultsOngoing`, the fixture session already holds two logged records (the visual specs need a filled Result section and dialog). */
  resultsRecords: boolean;
  /** CLIENT-SESSION-54: with `resultsRecords`, the sports have statistics on (`GET /sports`) and the session also holds a PREPARED ranked game the friend prepared with the caller in it (the caller can confirm it). */
  resultsRanked: boolean;
  /** CLIENT-SESSION-78: `GET /posts/feed` also holds a `SESSION_ANNOUNCEMENT` post (host: the friend, title "Friday doubles") pointing at session 1, so the Home feed's announcement card is reachable. Off by default: the shared feed fixture keeps its 3 posts. */
  sessionAnnouncement: boolean;
}

function defaultOverrides(): SessionOverrides {
  return {
    feedError: false,
    feedEmpty: false,
    broadcastsError: false,
    groupsError: false,
    refreshExpired: false,
    sportProfilesEmpty: false,
    createPostFailOnce: false,
    notificationsEmpty: false,
    sessionsEmpty: false,
    groupSessionsEmpty: false,
    groupMembersVolume: false,
    historyVolume: false,
    discoverVolume: false,
    emailUnverified: false,
    inRegion: false,
    resultsOngoing: false,
    resultsRecords: false,
    resultsRanked: false,
    sessionAnnouncement: false,
  };
}

const overrideSessions = createSessionStore(defaultOverrides);

export function getOverrides(sessionId: string): SessionOverrides {
  return overrideSessions.get(sessionId);
}

/** Admin-route entry point — flips exactly one flag on, by name. */
export function setOverride(sessionId: string, name: keyof SessionOverrides): void {
  overrideSessions.get(sessionId)[name] = true;
}

/**
 * Consumes `createPostFailOnce`: returns whether this call should fail, and
 * clears the flag so only the next create-post call is affected — mirrors
 * msw's old `{ once: true }` handler option.
 */
export function consumeCreatePostFailOnce(sessionId: string): boolean {
  const overrides = overrideSessions.get(sessionId);
  if (!overrides.createPostFailOnce) return false;
  overrides.createPostFailOnce = false;
  return true;
}

export function resetOverrides(sessionId: string): void {
  overrideSessions.reset(sessionId);
}
