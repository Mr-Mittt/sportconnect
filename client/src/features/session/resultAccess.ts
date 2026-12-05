import { RECORD_WINDOW_MS } from './resultTypes';
import type { Session } from './types';

/** What the Result section shows for one session and caller. */
export type ResultAccess =
  | { visible: false }
  | {
      visible: true;
      /**
       * Normal games can be entered (Update button, chat commands): inside the window, a JOINED participant or, in a group
       * session, any member viewing it (CLIENT-SESSION-75). Before the start: JOINED only.
       */
      canEdit: boolean;
      /** A JOINED participant inside the window: may prepare and propose a ranked game. */
      canRank: boolean;
      /** May confirm a game that names them (the named check is `canConfirmGame`): inside the window, joined or not in a group session. */
      canConfirm: boolean;
      /** `scheduledEndAt + 24h` has passed (the server refuses changes too: `SESSION_RECORD_WINDOW_CLOSED`). */
      windowClosed: boolean;
      /**
       * CLIENT-SESSION-54: the session has not started (SCHEDULED): only a ranked game can be logged (SESSION-88), so the dialog's
       * new rows are ranked and the chat commands (which add a normal game) are off.
       */
      rankedOnly?: boolean;
    };

/** When the 24-hour window for changing a session's results closes; null while the session has no end time. */
export function recordWindowEnd(session: Pick<Session, 'scheduledEndAt'>): Date | null {
  if (session.scheduledEndAt === null) return null;
  const end = new Date(session.scheduledEndAt);
  return Number.isNaN(end.getTime()) ? null : new Date(end.getTime() + RECORD_WINDOW_MS);
}

/**
 * CLIENT-GL-38: who sees the Result section and who may edit it.
 *
 * - Shown for an ONGOING or COMPLETED session whose sport has a result schema (`hasSchema`), and (CLIENT-SESSION-54, SESSION-88) for a
 *   SCHEDULED one when the sport has ranking on (`rankingEnabled`): before the start a ranked game can be prepared, a normal one cannot.
 * - CLIENT-SESSION-75 (SESSION-94): normal games are entered by a `JOINED` participant or any viewer of a group session (the records
 *   are readable by group members only; a 403 hides the section); ranked games stay with `JOINED`. All only
 *   until `scheduledEndAt + 24h` on the client's own clock; the server stays the source of truth and the
 *   dialog still shows its `SESSION_RECORD_WINDOW_CLOSED` if it disagrees.
 */
export function getResultAccess(
  session: Pick<Session, 'status' | 'scheduledEndAt' | 'callerParticipation'> & Partial<Pick<Session, 'groupId'>>,
  hasSchema: boolean,
  now: Date,
  rankingEnabled = false,
): ResultAccess {
  if (!hasSchema) return { visible: false };
  const isJoined = session.callerParticipation?.status === 'JOINED';
  const isGroupSession = session.groupId != null;
  if (session.status === 'SCHEDULED') {
    if (!rankingEnabled) return { visible: false };
    return {
      visible: true,
      canEdit: isJoined,
      canRank: isJoined,
      canConfirm: isJoined || isGroupSession,
      windowClosed: false,
      rankedOnly: true,
    };
  }
  if (session.status !== 'ONGOING' && session.status !== 'COMPLETED') return { visible: false };
  const end = recordWindowEnd(session);
  const windowClosed = end !== null && now.getTime() > end.getTime();
  const mayEnter = (isJoined || isGroupSession) && !windowClosed;
  return { visible: true, canEdit: mayEnter, canRank: isJoined && !windowClosed, canConfirm: mayEnter, windowClosed };
}
