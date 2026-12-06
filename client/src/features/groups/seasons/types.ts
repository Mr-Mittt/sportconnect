import type {
  LeaderboardKind,
  LeaderboardSortItem,
  RankingRequire,
} from '@/shared/types/leaderboard';
import type { SessionStatus } from '@/shared/types/session';
import type { GroupStatsConfig } from '../sessionConfig/types';

/**
 * CLIENT-SESSION-43 (SESSION-55): where a group season is in its life (a mirrored server enum, CLIENT-NOTIF-4). `SCHEDULED` before its start, fully editable;
 * `ONGOING` counting; `COMPLETED` after its end, inside the guard window; `FINALISED` and `CANCELLED` are final. The status job runs every 5 minutes, so a status
 * can lag by that much: an edit is refused once `startAt` has passed even while the status still says `SCHEDULED`.
 */
export type SeasonStatus = 'SCHEDULED' | 'ONGOING' | 'COMPLETED' | 'FINALISED' | 'CANCELLED';

/** How a season gets its sessions: `AUTO` every session of the group inside the dates, `MANUAL` only the ones an owner or admin linked (CLIENT-SESSION-67). */
export type SeasonCollectionMode = 'AUTO' | 'MANUAL';

/** A season's ranking rule: one sort list and its conditions per board kind (a kind without one is absent). */
export type SeasonRankingRule = Partial<
  Record<LeaderboardKind, { sort: LeaderboardSortItem[]; require: RankingRequire[] }>
>;

/**
 * Mirrors `SeasonResponse`. A season is the half-open range `[startAt, endAt)` of UTC instants; `startDate`, `endDate` (the last day, inclusive) and
 * `timezone` are for showing it, read in the group's **current** timezone (absent when the group's region has none). `likeCount` and
 * `isLikedByCurrentUser` are filled on the single-season read only.
 */
export interface Season {
  id: number;
  groupId: number;
  sportId: number;
  name: string;
  startAt: string;
  endAt: string;
  startDate: string | null;
  endDate: string | null;
  timezone: string | null;
  status: SeasonStatus;
  collectionMode: SeasonCollectionMode;
  inheritRanks: boolean;
  statsConfig: GroupStatsConfig;
  rankingRule: SeasonRankingRule;
  postId: string | null;
  createdBy: string;
  createdAt: string;
  cancelledAt: string | null;
  finalisedAt: string | null;
  /** MANUAL seasons: how many sessions are linked; `0` for AUTO. */
  linkedSessionCount: number;
  /** AUTO seasons: how many sessions an owner or admin took out (they do not count); `0` for MANUAL (SESSION-91). */
  unlinkedSessionCount: number;
  likeCount: number | null;
  isLikedByCurrentUser: boolean | null;
}

/** Mirrors `SeasonDefaultsResponse`: what the create form starts from (the group's own stat list and rule, the group's timezone, today in it, the longest season). */
export interface SeasonDefaults {
  statsConfig: GroupStatsConfig;
  rankingRule: SeasonRankingRule;
  timezone: string | null;
  /** Today's date in the group's timezone (`yyyy-MM-dd`): the earliest start. */
  today: string;
  maxDays: number;
}

/** `POST .../seasons`: dates are local (`yyyy-MM-dd`, the group's timezone). The stat list and rule are left out: the server copies the group's. */
export interface CreateSeasonPayload {
  name: string;
  startDate: string;
  endDate: string;
  collectionMode?: SeasonCollectionMode;
  inheritRanks?: boolean;
}

/** `PUT .../seasons/{id}` (only a `SCHEDULED` season): a field left out keeps its value. */
export type UpdateSeasonPayload = Partial<CreateSeasonPayload>;

/**
 * CLIENT-SESSION-67 (SESSION-92): a session in a season, mirrors `SeasonLinkedSessionResponse`. A MANUAL season lists the sessions linked to it (a linked session
 * cancelled later stays, `counted` false), an AUTO season the group's sessions ending inside its dates except the ones taken out. `scheduledEndAt` is the end the
 * season's window is read against (the start for a session that has none). `counted` is whether the season has counted the session yet.
 */
export interface SeasonSession {
  sessionId: number;
  title: string | null;
  scheduledStart: string;
  scheduledEndAt: string;
  status: SessionStatus;
  counted: boolean;
}

/**
 * Mirrors `FittingSeasonResponse` (`GET /api/sessions/{id}/seasons/fitting`, any member): a season of the session's group (scheduled, ongoing or completed) whose
 * dates hold the session's end time; at most one. `inSeason`: a MANUAL season has the session linked, an AUTO season has not taken it out.
 */
export interface FittingSeason {
  seasonId: number;
  name: string;
  status: SeasonStatus;
  collectionMode: SeasonCollectionMode;
  startDate: string | null;
  endDate: string | null;
  timezone: string | null;
  inSeason: boolean;
}

/** `PUT .../seasons/{id}/sessions`: at most 20 ids in each list. */
export interface SeasonLinksPayload {
  add?: number[];
  remove?: number[];
}

/** The group has at most this many open (`SCHEDULED` or `ONGOING`) seasons. */
export const MAX_OPEN_SEASONS = 2;
