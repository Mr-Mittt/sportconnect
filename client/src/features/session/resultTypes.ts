// CLIENT-GL-38: session result records (game logging). Typed 1:1 against
// modules/session/session-api/.../dto/{SessionRecordDto,RecordChangeSetRequest,RecordChangeSetResponse,
// RecordOperationResult,RecordOperationStatus}.java (SESSION-50). The server stores a record's `data`
// as the client sent it, so `RecordData` is opaque here: the sport's result schema decides its shape.

/** A record's payload. Players, sides, winner and scores all live inside; the server never reads it. */
export type RecordData = Record<string, unknown>;

/** SESSION-88: a game's stored ranked-game status. NORMAL = a normal game; the other three are the ranked group. */
export type RankingStatus = 'NORMAL' | 'PREPARED' | 'PROPOSED' | 'VERIFIED';

/** SESSION-72: who prepared or proposed a game and who has confirmed its current content. */
export interface RecordRanking {
  requestedBy: string | null;
  confirmedBy: string[];
}

/**
 * A record of `GET /api/sessions/{id}/records/ranked` or `/records/normal` (SESSION-88; the old `GET .../records` is gone), oldest
 * first. There is no `players` field: read it from `data`. `isRanked` = logged as a ranked game; `status` is the stored status.
 * The three new fields are optional so a record built by older code or a test still type-checks (absent = a normal game).
 */
export interface SessionRecord {
  id: number;
  data: RecordData;
  createdBy: string;
  createdAt: string;
  updatedBy: string | null;
  updatedAt: string;
  isRanked?: boolean;
  status?: RankingStatus;
  ranking?: RecordRanking | null;
}

/** The ranked group: PREPARED, PROPOSED or VERIFIED (the normal group is everything else). */
export function isRankedGame(record: Pick<SessionRecord, 'status'>): boolean {
  return record.status !== undefined && record.status !== 'NORMAL';
}

/** Mirrors `RecordOperationStatus`. `REJECTED` = this one operation was refused, the others were applied. */
export type RecordOperationStatus = 'CREATED' | 'UPDATED' | 'RESTORED' | 'DELETED' | 'UNCHANGED' | 'REJECTED';

/** The `SESSION_RECORD_*` codes a REJECTED operation can carry. */
export type RecordRejectionCode =
  | 'SESSION_RECORD_INVALID'
  | 'SESSION_RECORD_TOO_LARGE'
  | 'SESSION_RECORD_PLAYER_NOT_JOINED'
  | 'SESSION_RECORD_PLAYER_NOT_MEMBER'
  | 'SESSION_RECORD_LIMIT_REACHED'
  | 'SESSION_RECORD_NORMAL_NOT_ALLOWED'
  | 'SESSION_RECORD_RANKED_PLAYERS_ONLY'
  | 'SESSION_RECORD_RANKING_PROPOSER_NOT_JOINED'
  | 'SESSION_RECORD_RANKING_NOT_AVAILABLE'
  | 'SESSION_RECORD_RANKING_NOT_RANKABLE';

export interface RecordAddOperation {
  /** Client-generated UUID: a retried request never stores the record twice. */
  clientRef: string;
  /** Every user named in `data`; the server checks they are JOINED and does not store the list. */
  playerIds: string[];
  data: RecordData;
  /** SESSION-88: log it as a ranked game (PREPARED, the other players are asked to confirm). Omitted = a normal game. */
  isRanked?: boolean;
}

/** SESSION-88: the body of `POST /sessions/{id}/records/{recordId}/ranking-request`. */
export interface RankingRequestBody {
  playerIds: string[];
  data: RecordData;
}

export interface RecordUpdateOperation {
  id: number;
  playerIds: string[];
  data: RecordData;
}

export interface RecordChangeSetRequest {
  add: RecordAddOperation[];
  update: RecordUpdateOperation[];
  delete: number[];
}

export interface RecordOperationResult {
  /** An add's client ref; null for an update or delete. */
  clientRef: string | null;
  /** The id an update or delete was asked to change; null for an add. */
  requestedId: number | null;
  /** The resulting record id (new for an add or a restore); null for a delete. */
  id: number | null;
  status: RecordOperationStatus;
  /** Set only when `status` is REJECTED. */
  errorCode: string | null;
  /** `{ maxBytes }` or `{ maxRecords }` for the codes that have one. */
  errorParams: Record<string, unknown> | null;
}

export interface RecordChangeSetResponse {
  results: RecordOperationResult[];
  /** All records of the session after the change set, oldest first. */
  records: SessionRecord[];
}

/** The server's cap on operations in one change set (`RecordChangeSetRequest`). */
export const MAX_RECORD_OPERATIONS = 50;
/** The server's fixed cap on one record's serialized `data`, in UTF-8 bytes. */
export const MAX_RECORD_BYTES = 4096;
/** How long after `scheduledEndAt` a session's records can still be changed. */
export const RECORD_WINDOW_MS = 24 * 60 * 60 * 1000;

/** CLIENT-SESSION-75: one item of `GET /sessions/{id}/records/players` (SESSION-94's `SessionRecordPlayerDto`). */
export interface SessionRecordPlayer {
  userId: string;
  fullName: string;
  avatarUrl: string | null;
  /** A JOINED participant of the session. */
  joined: boolean;
  /** Can be named in a game saved now; false for a deactivated group member who has not joined (kept for the name). */
  selectable: boolean;
}
