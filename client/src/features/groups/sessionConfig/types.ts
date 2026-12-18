import type { Location } from '@/shared/types/location';
import type { FeeType } from '@/shared/types/session';
import type { GroupStatsReset } from '@/shared/types/statsReset';
import type { GroupSessionAudience } from '@/features/session/types';

/** CLIENT-GROUP-SESSION-4 (SESSION-GROUP-4): how a group's regular sessions repeat. A configuration is a weekday (`WEEKLY`, Monday = 1) or a day of the month (`MONTHLY`, 1 to 31). */
export type RecurrenceMode = 'WEEKLY' | 'MONTHLY';

/** CLIENT-SESSION-62 (SESSION-84): what makes a session count for the `sessions` stat: `joined` and / or `atLeast1Game`, met together (`AND`) or either (`OR`). */
export interface SessionsStatConfig {
  when?: Array<'joined' | 'atLeast1Game'>;
  combine?: 'AND' | 'OR';
}

/** A group's own list of stats (`statsConfig`): the catalog stats it counts (`columns`) and the `sessions` options. An empty object, sent, clears it. */
export interface GroupStatsConfig {
  columns?: string[];
  config?: { sessions?: SessionsStatConfig };
}

/** Why a catalog stat is not in a group's list: the sport turned it off, a formula needs a stat the sport turned off, or it is just not listed. */
export type StatOffReason = 'SPORT_DISABLED' | 'OPERAND_DISABLED' | 'NOT_IN_LIST';

/** The list in force (the group's own, else the sport's), built against the sport's current schema on every read; `null` while the sport's statistics are off. */
export interface EffectiveStatsConfig {
  columns: string[];
  config: { sessions?: SessionsStatConfig };
  off: Record<string, StatOffReason>;
}

/** `GET/PUT /api/sessions/group/{groupId}/settings`. A group that never saved is `enabled: false`, `WEEKLY`. `cancelledSessions` is how many scheduled regular sessions the last call cancelled. */
export interface GroupSessionSettings {
  groupId: number;
  enabled: boolean;
  mode: RecurrenceMode;
  cancelledSessions: number;
  /** CLIENT-SESSION-60 (SESSION-78): the group's statistics and leaderboard switch; `null` when the group's sport has statistics off or the group has no sport (then nothing is shown and a change is refused with 409). */
  statisticsEnabled: boolean | null;
  /** CLIENT-SESSION-62: the group's own list of stats, or `null` when it has none (the sport's list applies). Optional: a server older than SESSION-84 does not send it. */
  statsConfig?: GroupStatsConfig | null;
  /** CLIENT-SESSION-62: the list in force; `null` while the sport's statistics are off. Optional like `statsConfig`. */
  effectiveStatsConfig?: EffectiveStatsConfig | null;
  /** CLIENT-SESSION-82 (SESSION-105): the group's leaderboard reset; `null` when the group's sport has statistics off. Optional: an older server does not send it. */
  statsReset?: GroupStatsReset | null;
}

/**
 * Partial update: send only what changes. `cancelScheduled` counts only on a call that turns generation off or switches the mode (the server
 * ignores it otherwise): `true` cancels the group's scheduled regular sessions, `false` or omitted leaves them there.
 */
export interface UpdateGroupSessionSettingsPayload {
  enabled?: boolean;
  mode?: RecurrenceMode;
  cancelScheduled?: boolean;
  /** CLIENT-SESSION-60: send only this to change the switch and nothing else. */
  statisticsEnabled?: boolean;
  /** CLIENT-SESSION-62: the group's own list (the full `columns` every time); `{}` clears it so the sport's list applies again. */
  statsConfig?: GroupStatsConfig;
}

/** CLIENT-SESSION-82: `PUT /api/sessions/group/{groupId}/stats-reset` body; `null` clears the reset (the group counts every game again). */
export interface UpdateGroupStatsResetPayload {
  resetDate: string | null;
}

/** What a configuration still lacks to generate a session; a configuration that lacks any is a draft. */
export type RecurrenceMissingField = 'locationId' | 'durationMinutes' | 'feeAmountVnd';

/** One member of a `SPECIFIC` audience as the server resolves it: the picker's `{id, name, avatarUrl}`. */
export interface GroupSessionAudienceMember {
  id: string;
  name: string;
  avatarUrl: string | null;
}

/** One recurrence configuration (`GET .../recurrences` answers every configuration of both modes). */
export interface GroupSessionRecurrence {
  id: number;
  groupId: number;
  mode: RecurrenceMode;
  /** 1 to 7 (Monday = 1) for `WEEKLY`, 1 to 31 for `MONTHLY`. */
  dayKey: number;
  /** The wall-clock start in the location's zone, `HH:mm:ss`. */
  startTime: string;
  durationMinutes: number | null;
  locationId: number | null;
  /** The resolved `locationId` (null when there is none or it is no longer available). */
  location: Location | null;
  locationNote: string | null;
  audience: GroupSessionAudience;
  /** The chosen members of a `SPECIFIC` audience, named by the server (CLIENT-GROUP-SESSION-5; it replaces the bare ids), in the order they were picked. */
  audienceMembers: GroupSessionAudienceMember[];
  feeType: FeeType;
  feeAmountVnd: number | null;
  feeNote: string | null;
  gameMood: number;
  attributes: Record<string, unknown> | null;
  draft: boolean;
  missing: RecurrenceMissingField[];
  createdAt: string;
  updatedAt: string;
}
