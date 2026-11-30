import { readTeams } from './recordData';
import type { RecordSchema } from './recordSchema';
import type { SessionRecord } from './resultTypes';

/**
 * CLIENT-SESSION-54: the server has no decline yet (SESSION-89 files it). While this is false the red cross on a ranked
 * game's row and the "Next time, bro" button of the confirmation dialog are not rendered; the layout keeps their place.
 */
export const RANKING_DECLINE_AVAILABLE = false;

/** The users named in a record, in team order, each once. Empty when the record does not read as a game. */
export function namedPlayers(record: Pick<SessionRecord, 'data'>, schema: RecordSchema): string[] {
  const read = readTeams(record.data, schema);
  if (read === null) return [];
  return [...new Set(read.teams.flatMap((team) => team.players))];
}

/** CLIENT-SESSION-54: a PREPARED ranked game waits for confirmations and is not counted (the server ignores it too), so it stays out of the scoreboard. */
export function countsForScoreboard(record: Pick<SessionRecord, 'status'>): boolean {
  return record.status !== 'PREPARED';
}

/**
 * CLIENT-SESSION-54: a ranked game that has no score yet (a prepared game): its two sides are drawn grey, with no winner or loser
 * colour, because nobody has won yet. A proposed game (a normal game with a score) keeps the winner and loser colours.
 */
export function isUnscoredRankedGame(record: SessionRecord, schema: RecordSchema): boolean {
  if (record.status === undefined || record.status === 'NORMAL') return false;
  const read = readTeams(record.data, schema);
  return read !== null && read.teams.every((team) => team.scores.every((score) => score === null));
}

/**
 * Whether the caller may confirm this game: it waits for confirmations (PREPARED or PROPOSED), the caller is named in it,
 * has not confirmed its current content yet, and may still change results (a JOINED participant inside the 24-hour
 * window; `canEdit`). The server stays the judge (`SESSION_RECORD_VERIFY_NOT_A_PLAYER`, `..._WINDOW_CLOSED`).
 */
export function canConfirmGame(params: {
  record: SessionRecord;
  schema: RecordSchema;
  currentUserId: string | undefined;
  canEdit: boolean;
}): boolean {
  const { record, schema, currentUserId, canEdit } = params;
  if (!canEdit || currentUserId === undefined) return false;
  if (record.status !== 'PREPARED' && record.status !== 'PROPOSED') return false;
  if (!namedPlayers(record, schema).includes(currentUserId)) return false;
  return !(record.ranking?.confirmedBy ?? []).includes(currentUserId);
}
