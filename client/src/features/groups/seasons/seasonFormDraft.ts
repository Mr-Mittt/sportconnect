import { daysCovered } from '@/shared/lib/seasonDates';
import type { CreateSeasonPayload, Season, SeasonCollectionMode, SeasonDefaults } from './types';

/** The season form while it is edited. Dates are `yyyy-MM-dd` strings (the date inputs' value, empty while not set). */
export interface SeasonDraft {
  name: string;
  startDate: string;
  endDate: string;
  collectionMode: SeasonCollectionMode;
  inheritRanks: boolean;
}

export const MAX_SEASON_NAME = 100;

/** A new season: no name, no dates, counted automatically, not starting from the group's ranks. */
export const emptySeasonDraft = (): SeasonDraft => ({
  name: '',
  startDate: '',
  endDate: '',
  collectionMode: 'AUTO',
  inheritRanks: false,
});

export function draftFromSeason(season: Season): SeasonDraft {
  return {
    name: season.name,
    startDate: season.startDate ?? '',
    endDate: season.endDate ?? '',
    collectionMode: season.collectionMode,
    inheritRanks: season.inheritRanks,
  };
}

/** What stops a save, in the order the form shows it; `null` when the draft can be sent (the server still checks overlap and the open-season limit). */
export type SeasonProblem =
  'NAME_REQUIRED' | 'DATES_REQUIRED' | 'START_IN_PAST' | 'END_BEFORE_START' | 'TOO_LONG';

export function seasonProblem(
  draft: SeasonDraft,
  defaults: Pick<SeasonDefaults, 'today' | 'maxDays'>,
): SeasonProblem | null {
  if (draft.name.trim() === '') return 'NAME_REQUIRED';
  if (draft.startDate === '' || draft.endDate === '') return 'DATES_REQUIRED';
  if (draft.startDate < defaults.today) return 'START_IN_PAST';
  if (draft.endDate < draft.startDate) return 'END_BEFORE_START';
  return daysCovered(draft.startDate, draft.endDate) > defaults.maxDays ? 'TOO_LONG' : null;
}

/** The body of a create or an edit: the stat list and the ranking rule are never sent (the server copies the group's at creation and keeps the season's on an edit). */
export function draftToPayload(draft: SeasonDraft): CreateSeasonPayload {
  return {
    name: draft.name.trim(),
    startDate: draft.startDate,
    endDate: draft.endDate,
    collectionMode: draft.collectionMode,
    inheritRanks: draft.inheritRanks,
  };
}

/** Whether the form differs from the season it started as (an edit is saved only then). */
export function isSeasonDraftDirty(draft: SeasonDraft, start: SeasonDraft): boolean {
  return (
    draft.name.trim() !== start.name.trim() ||
    draft.startDate !== start.startDate ||
    draft.endDate !== start.endDate ||
    draft.collectionMode !== start.collectionMode ||
    draft.inheritRanks !== start.inheritRanks
  );
}
