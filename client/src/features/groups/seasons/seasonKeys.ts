import type { SeasonStatus } from './types';

/** CLIENT-SESSION-43: TanStack Query keys of a group's seasons. */
export const seasonKeys = {
  all: (groupId: number) => ['groupSeasons', groupId] as const,
  /** `GET .../seasons`: a list, per status filter (its pages share the key). */
  list: (groupId: number, statuses: readonly SeasonStatus[]) =>
    [...seasonKeys.all(groupId), 'list', [...statuses].sort().join(',')] as const,
  /** `GET .../seasons/{id}`. */
  one: (groupId: number, seasonId: number) =>
    [...seasonKeys.all(groupId), 'one', seasonId] as const,
  /** `GET .../seasons/{id}/sessions` (the sessions in the season; its pages share the key). */
  sessions: (groupId: number, seasonId: number) =>
    [...seasonKeys.all(groupId), 'sessions', seasonId] as const,
  /** `GET .../seasons/defaults`. */
  defaults: (groupId: number) => [...seasonKeys.all(groupId), 'defaults'] as const,
};

/** CLIENT-SESSION-67: `GET /api/sessions/{sessionId}/seasons/fitting`. Not under a group: a session page knows the session first. */
export const fittingSeasonKeys = {
  all: () => ['fittingSeasons'] as const,
  one: (sessionId: number) => [...fittingSeasonKeys.all(), sessionId] as const,
};
