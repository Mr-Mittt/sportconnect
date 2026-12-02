import type { Season, SeasonSession, SeasonStatus } from './types';

/** The statuses that hold one of the group's two open places. */
export const OPEN_STATUSES: readonly SeasonStatus[] = ['SCHEDULED', 'ONGOING'];
/** The statuses a season ends in or waits to be finalised in. */
export const FINISHED_STATUSES: readonly SeasonStatus[] = ['COMPLETED', 'FINALISED', 'CANCELLED'];

export const isOpenSeason = (season: Pick<Season, 'status'>) =>
  OPEN_STATUSES.includes(season.status);

/**
 * An edit is allowed only while the season is `SCHEDULED` **and its start has not passed**: the status job lags by up to 5 minutes, so the clock decides
 * too (the server refuses the same call with 409 `SESSION_SEASON_NOT_EDITABLE`).
 */
export function canEditSeason(season: Pick<Season, 'status' | 'startAt'>, now: Date): boolean {
  return season.status === 'SCHEDULED' && now.getTime() < new Date(season.startAt).getTime();
}

/** A season can be cancelled from `SCHEDULED` or `ONGOING`; `COMPLETED`, `FINALISED` and `CANCELLED` cannot (409 `SESSION_SEASON_NOT_CANCELLABLE`). */
export const canCancelSeason = (season: Pick<Season, 'status'>) => isOpenSeason(season);

/** A season whose numbers no longer change. */
export const isFrozenSeason = (season: Pick<Season, 'status'>) =>
  season.status === 'FINALISED' || season.status === 'CANCELLED';

/** Finalise now is for a `COMPLETED` season (409 `SESSION_SEASON_NOT_FINALISABLE` for any other status). */
export const canFinaliseSeason = (season: Pick<Season, 'status'>) => season.status === 'COMPLETED';

/**
 * The sessions of a season that have not finished yet (`SCHEDULED` or `ONGOING`): finalising before they do leaves them out of the numbers for good. Read from
 * the sessions loaded so far (the season's list is newest start first, so in a completed season they are normally on the first page: this is a warning, not a guarantee).
 */
export const unfinishedSessions = (sessions: readonly SeasonSession[]): SeasonSession[] =>
  sessions.filter((session) => session.status === 'SCHEDULED' || session.status === 'ONGOING');

/** A season whose sessions an owner or admin can still change (the server refuses `FINALISED` and `CANCELLED` with 409 `SESSION_SEASON_LINKS_NOT_ALLOWED`). */
export const canChangeSessions = (season: Pick<Season, 'status'>) => !isFrozenSeason(season);
