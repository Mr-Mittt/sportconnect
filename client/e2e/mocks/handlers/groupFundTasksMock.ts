import type { FundTask, FundTaskActionName } from '../../../src/features/groups/fund/types.ts';

/*
 * CLIENT-GROUP-FUND-2: the group fund tasks' rules as the real server (B30, GroupFundTaskRules) applies them, so the e2e flows walk the same state machine.
 * The mock keeps the task as the server's response without the per-caller `actions`, which `actionsFor` computes for the one signed-in test user.
 */
export type MockFundTask = Omit<FundTask, 'actions'>;

export const isSelfTask = (task: MockFundTask): boolean => task.assigneeId === task.authorId;
const isFresh = (task: MockFundTask): boolean => task.assigneeAction === null;

function partyMayAttempt(action: FundTaskActionName, task: MockFundTask, caller: string): boolean {
  const author = task.authorId === caller;
  const assignee = task.assigneeId === caller;
  const contribution = task.kind === 'CONTRIBUTION';
  switch (action) {
    case 'DONE':
    case 'DECLINE':
      return assignee;
    case 'VERIFY':
      return contribution && task.status === 'DONE' ? assignee : author;
    case 'REJECT':
    case 'CANCEL':
    case 'EDIT':
      return author;
    case 'REMIND':
      return contribution
        ? task.status === 'DONE' && author
        : (task.status === 'OPEN' && author) || (task.status === 'DONE' && assignee);
  }
}

function statusAllows(action: FundTaskActionName, task: MockFundTask): boolean {
  const s = task.status;
  const contribution = task.kind === 'CONTRIBUTION';
  const live = s === 'OPEN' || s === 'DONE' || s === 'DECLINED';
  switch (action) {
    case 'DONE':
      return !contribution && s === 'OPEN';
    case 'DECLINE':
      return contribution ? s === 'DONE' : s === 'OPEN';
    case 'VERIFY':
      return s === 'DONE' || s === 'DECLINED' || (!contribution && s === 'OPEN' && (task.kind === 'IN' || isSelfTask(task)));
    case 'REJECT':
      return contribution ? s === 'DECLINED' : s === 'DONE' || s === 'DECLINED';
    case 'CANCEL':
      return (s === 'OPEN' || (contribution && s === 'DONE')) && isFresh(task);
    case 'EDIT':
      return live && (!contribution || isFresh(task));
    case 'REMIND':
      return !isSelfTask(task) && (contribution ? s === 'DONE' : s === 'OPEN' || s === 'DONE');
  }
}

const ORDER: FundTaskActionName[] = ['DONE', 'DECLINE', 'VERIFY', 'REJECT', 'CANCEL', 'REMIND', 'EDIT'];

export function actionsFor(task: MockFundTask, caller: string): FundTaskActionName[] {
  return ORDER.filter((action) => statusAllows(action, task) && partyMayAttempt(action, task, caller));
}

export type MockStep = 'done' | 'decline' | 'verify' | 'reject' | 'cancel' | 'remind';
const ACTION_OF: Record<MockStep, FundTaskActionName> = { done: 'DONE', decline: 'DECLINE', verify: 'VERIFY', reject: 'REJECT', cancel: 'CANCEL', remind: 'REMIND' };

export type StepResult = { ok: true; balanceDelta: number } | { ok: false; status: 403 | 409; errorCode: string };

/** Applies one step the way the server does: party check (403), status check (409), then the state change and the money. */
export function applyStep(task: MockFundTask, step: MockStep, caller: string, comment: string | null, now: string): StepResult {
  const action = ACTION_OF[step];
  if (!partyMayAttempt(action, task, caller)) return { ok: false, status: 403, errorCode: 'GROUP_FUND_TASK_ACTION_FORBIDDEN' };
  if (!statusAllows(action, task)) return { ok: false, status: 409, errorCode: 'GROUP_FUND_TASK_STATE_CHANGED' };
  task.updatedAt = now;
  let balanceDelta = 0;
  switch (step) {
    case 'done':
    case 'decline':
      task.status = step === 'done' ? 'DONE' : 'DECLINED';
      task.assigneeAction = step === 'done' ? 'DONE' : 'DECLINED';
      task.assigneeComment = comment;
      if (step === 'decline' && isSelfTask(task)) {
        // owner, 2026-12-12: declining one's own task is also accepting the decline
        task.status = 'CANCELLED';
        task.authorAction = 'ACCEPTED';
      }
      if (step === 'done' && isSelfTask(task)) {
        // owner, 2026-12-12: the Treasurer's own task has nobody to judge it, so DONE is DONE + VERIFY
        task.status = 'VERIFIED';
        task.authorAction = 'VERIFIED';
        task.verifiedAt = now;
        balanceDelta = task.kind === 'OUT' ? -task.amount : task.amount;
      }
      break;
    case 'verify':
      if (task.status === 'DECLINED') {
        task.status = 'CANCELLED';
        task.authorAction = 'ACCEPTED';
        task.authorComment = comment;
      } else {
        const contributionJudge = task.kind === 'CONTRIBUTION';
        if (contributionJudge) {
          task.assigneeAction = 'VERIFIED';
          task.assigneeComment = comment;
        } else {
          task.authorAction = 'VERIFIED';
          task.authorComment = comment;
        }
        task.status = 'VERIFIED';
        task.verifiedAt = now;
        balanceDelta = task.kind === 'OUT' ? -task.amount : task.amount;
      }
      break;
    case 'reject':
      task.status = task.kind === 'CONTRIBUTION' ? 'DONE' : 'OPEN';
      task.authorAction = 'REJECTED';
      task.authorComment = comment;
      break;
    case 'cancel':
      task.status = 'CANCELLED';
      task.authorAction = 'CANCELLED';
      task.authorComment = comment;
      break;
    case 'remind':
      break;
  }
  return { ok: true, balanceDelta };
}
