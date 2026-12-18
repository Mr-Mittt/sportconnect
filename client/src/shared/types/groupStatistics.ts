import type { ResetState } from './statsReset';
import type { StatsEntry, StatsPlayer, StatValues } from './statistics';

// CLIENT-SESSION-65: a group's member statistics (SESSION-73), typed 1:1 against modules/session/session-api/.../dto/
// {GroupStatisticsResponse, GroupStatisticsMemberDto, GroupMemberStatisticsResponse}.java. A group has no all/ranked split: one map of values.

/** One row of the members list. */
export interface GroupStatisticsMember {
  member: StatsPlayer;
  values: StatValues;
}

/** The members page of `GET /api/sessions/group/{groupId}/stats` (Spring's `Page`: `number` is 0-based). */
export interface GroupStatisticsMembersPage {
  content: GroupStatisticsMember[];
  totalElements: number;
  totalPages: number;
  number: number;
  size: number;
  last: boolean;
}

/**
 * `GET /api/sessions/group/{groupId}/stats?page=&size=`: one row per current, active member who has a counted game, most games first. The
 * columns are the group's own list (SESSION-84), so they can differ from the sport's. `asOf` is the newest update among all the members.
 */
export interface GroupStatisticsResponse {
  sportId: number;
  columns: string[];
  members: GroupStatisticsMembersPage;
  asOf: string | null;
  /** CLIENT-SESSION-82 (SESSION-105): `PENDING` or `FAILED` while the group's leaderboard reset is recounted (no members are returned then); absent from an older server and from a season's list. */
  resetState?: ResetState;
}

/**
 * `GET /api/sessions/group/{groupId}/stats/members/{userId}?page=&size=`: one member's totals and their pairs or partners (the sport's one
 * grouping), shown even for a member who left the group. A member with no row has `null` values, empty lists and `asOf: null`.
 */
export interface GroupMemberStatisticsResponse {
  sportId: number;
  columns: string[];
  member: StatsPlayer;
  totals: StatValues;
  pairs: StatsEntry[];
  pairsTotal: number;
  partners: StatsEntry[];
  partnersTotal: number;
  asOf: string | null;
  /** CLIENT-SESSION-82: as on `GroupStatisticsResponse`. */
  resetState?: ResetState;
}
