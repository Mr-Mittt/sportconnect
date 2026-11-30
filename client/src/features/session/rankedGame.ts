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
