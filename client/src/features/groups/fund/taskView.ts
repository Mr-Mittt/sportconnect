import type { FundTask, FundTaskActionName } from './types';

/** CLIENT-GROUP-FUND-2: what a task row shows, derived from the server's own answer (status, last actions, `actions`). Pure: no copy here, only keys. */

/** Which sentence the "last response" line uses (`groups:fund.response.<key>`). */
export type FundResponseKey =
  'done' | 'contributed' | 'declined' | 'notConfirmed' | 'cannotCancel' | 'requestAgain';

export interface FundResponse {
  key: FundResponseKey;
  /** The person who responded (never the caller: the line is for the party that has to act next). */
  name: string;
  comment: string | null;
}

/** The two icon buttons of a row: the green check (positive) and the red cross (negative). */
export interface FundInlineActions {
  positive: FundTaskActionName;
  negative: FundTaskActionName;
}

const BLANK = (text: string | null): string | null =>
  text === null || text.trim() === '' ? null : text.trim();

/**
 * The two answers the caller owes on this task, or `null` when the caller has none:
 * - the assignee of a fresh or reopened task: done / decline;
 * - the Treasurer on a contribution: verify / decline;
 * - the judge of a task the other party answered (done or declined): verify / reject.
 * A direct verify of an `OPEN` task (cash paid in person) is not one of the two: it sits in the three-dot menu.
 */
export function inlineActions(task: FundTask): FundInlineActions | null {
  const has = (action: FundTaskActionName) => task.actions.includes(action);
  if (has('DONE') && has('DECLINE')) return { positive: 'DONE', negative: 'DECLINE' };
  if (task.kind === 'CONTRIBUTION' && task.status === 'DONE' && has('VERIFY') && has('DECLINE'))
    return { positive: 'VERIFY', negative: 'DECLINE' };
  if (task.status !== 'OPEN' && has('VERIFY') && has('REJECT'))
    return { positive: 'VERIFY', negative: 'REJECT' };
  return null;
}

/** The actions that stay in the three-dot menu: everything the row does not show as an icon. */
export function menuActions(task: FundTask): FundTaskActionName[] {
  const inline = inlineActions(task);
  return task.actions.filter(
    (action) => action !== inline?.positive && action !== inline?.negative,
  );
}

/**
 * The other party's last response, shown only while the task waits for the caller's next action (empty on a fresh task, owner 2026-12-11).
 * Derived from the status and the stored last actions, so a reopened task still says why it came back.
 */
export function lastResponse(task: FundTask): FundResponse | null {
  if (inlineActions(task) === null) return null;
  const author = task.authorName ?? '';
  const assignee = task.assigneeName ?? '';
  if (task.kind === 'CONTRIBUTION') {
    // a fresh contribution has no response yet: the member's own message is already on the row as the note (owner, 2026-12-12)
    if (task.status === 'DONE' && task.authorAction !== 'REJECTED') return null;
    if (task.status === 'DECLINED')
      return { key: 'declined', name: assignee, comment: BLANK(task.assigneeComment) };
    // sent back by the member after a decline: the reason they sent it back with
    return { key: 'contributed', name: author, comment: BLANK(task.authorComment) };
  }
  if (task.status === 'DONE')
    return { key: 'done', name: assignee, comment: BLANK(task.assigneeComment) };
  if (task.status === 'DECLINED')
    return { key: 'declined', name: assignee, comment: BLANK(task.assigneeComment) };
  if (task.status === 'OPEN' && task.authorAction === 'REJECTED') {
    const key: FundResponseKey =
      task.assigneeAction === 'DONE'
        ? 'notConfirmed'
        : task.kind === 'IN'
          ? 'cannotCancel'
          : 'requestAgain';
    return { key, name: author, comment: BLANK(task.authorComment) };
  }
  return null;
}

/**
 * Who a task in `DONE` or `DECLINED` waits for to verify it, when that is not the caller (the row then shows "Waiting for {name} to verify" beside the
 * status); `null` when the caller is the one who verifies, or the task is in another status. The judge of an InFlow or a request is its author, of a
 * contribution the Treasurer (assignee) while it is `DONE` and the member (author) once it is `DECLINED`.
 */
export function waitingForVerifier(task: FundTask): string | null {
  if (task.status !== 'DONE' && task.status !== 'DECLINED') return null;
  if (task.actions.includes('VERIFY')) return null;
  const judgeIsAssignee = task.kind === 'CONTRIBUTION' && task.status === 'DONE';
  const name = judgeIsAssignee ? task.assigneeName : task.authorName;
  return name !== null && name !== '' ? name : null;
}

/** The server step an action posts to (`POST /fund/tasks/{id}/{step}`); `EDIT` is a `PUT`, not a step. */
export function stepOf(
  action: FundTaskActionName,
): 'done' | 'decline' | 'verify' | 'reject' | 'cancel' | 'remind' | null {
  switch (action) {
    case 'DONE':
      return 'done';
    case 'DECLINE':
      return 'decline';
    case 'VERIFY':
      return 'verify';
    case 'REJECT':
      return 'reject';
    case 'CANCEL':
      return 'cancel';
    case 'REMIND':
      return 'remind';
    case 'EDIT':
      return null;
  }
}

const SPECIFIC_COPY = new Set([
  'OPEN_DONE',
  'OPEN_DECLINE',
  'IN_DONE_VERIFY',
  'IN_DONE_REJECT',
  'IN_DECLINED_VERIFY',
  'IN_DECLINED_REJECT',
  'OUT_DONE_VERIFY',
  'OUT_DONE_REJECT',
  'OUT_DECLINED_VERIFY',
  'OUT_DECLINED_REJECT',
  'CONTRIBUTION_DONE_VERIFY',
  'CONTRIBUTION_DONE_DECLINE',
  'CONTRIBUTION_DECLINED_VERIFY',
  'CONTRIBUTION_DECLINED_REJECT',
]);

/** The key of the hint and the confirmation of an action on this task (`groups:fund.act.<key>.{hint,confirm}`); a generic one when no specific wording exists. */
export function actCopyKey(task: FundTask, action: FundTaskActionName): string {
  const specific =
    task.status === 'OPEN' && (action === 'DONE' || action === 'DECLINE')
      ? `OPEN_${action}`
      : `${task.kind}_${task.status}_${action}`;
  return SPECIFIC_COPY.has(specific) ? specific : `GENERIC_${action}`;
}
