/**
 * CLIENT-GROUP-FUND-1: the group fund's state, hand-mirrored from B29's `GroupFundStateResponse`
 * (`GET /api/groups/{groupId}/fund`). While the fund is **disabled** a plain member gets only `setUp`, `enabled: false` and
 * their own flags (no Treasurer, no balances, no currency); the owner and admins see everything. `currency` is ignored by the
 * client (VND only, the amounts are formatted by `formatVnd`).
 */
export interface GroupFundState {
  /** The fund was switched on at least once, whatever its current switch. The first enable needs a Treasurer. */
  setUp: boolean;
  enabled: boolean;
  treasurerId: string | null;
  treasurerName: string | null;
  currency: string | null;
  openingBalance: number | null;
  balance: number | null;
  /** The caller's own flags (Jackson names them `ownerOrAdmin` and `treasurer`). */
  ownerOrAdmin: boolean;
  treasurer: boolean;
}

/** `PUT /api/groups/{groupId}/fund` (owner or admin): the first enable sends the Treasurer and an optional opening balance; later switches only `enabled`. */
export interface UpdateGroupFundPayload {
  enabled: boolean;
  treasurerId?: string;
  openingBalance?: number;
}

/** `PUT /api/groups/{groupId}/fund/treasurer` (owner or admin, once the fund is set up). */
export interface ChangeFundTreasurerPayload {
  treasurerId: string;
}

/** The opening balance the server accepts: 0 to 10^12. */
export const MAX_OPENING_BALANCE = 1_000_000_000_000;

/** CLIENT-GROUP-FUND-2: B30's task kinds. A contribution is a member's own "I paid" for the Treasurer to verify. */
export type FundTaskKind = 'IN' | 'OUT' | 'CONTRIBUTION';
export type FundTaskStatus = 'OPEN' | 'DONE' | 'DECLINED' | 'VERIFIED' | 'CANCELLED';
/** What the server's `actions` list can hold: the caller's next possible steps on a task (the server decides, the client only renders). */
export type FundTaskActionName = 'DONE' | 'DECLINE' | 'VERIFY' | 'REJECT' | 'CANCEL' | 'REMIND' | 'EDIT';
export const FUND_TASK_STATUSES: readonly FundTaskStatus[] = ['OPEN', 'DONE', 'DECLINED', 'VERIFIED', 'CANCELLED'];

/** `GroupFundTaskResponse`: one task, visible only to its author and assignee. */
export interface FundTask {
  id: number;
  kind: FundTaskKind;
  status: FundTaskStatus;
  amount: number;
  message: string | null;
  deadline: string | null;
  authorId: string;
  authorName: string | null;
  assigneeId: string | null;
  assigneeName: string | null;
  authorAction: string | null;
  authorComment: string | null;
  assigneeAction: string | null;
  assigneeComment: string | null;
  direct: boolean;
  verifiedAt: string | null;
  createdAt: string;
  updatedAt: string;
  actions: FundTaskActionName[];
}

/** `GroupFundHistoryEntryResponse`: a verified entry that moved money (an accepted decline ends CANCELLED and never shows here). */
export interface FundHistoryEntry {
  id: number;
  kind: FundTaskKind;
  amount: number;
  message: string | null;
  authorId: string;
  authorName: string | null;
  assigneeId: string | null;
  assigneeName: string | null;
  direct: boolean;
  counted: boolean;
  verifiedAt: string;
}

export type FundTaskSide = 'assignee' | 'author';

export interface CreateInflowsPayload {
  assigneeIds: string[];
  amount: number;
  message?: string;
  /** ISO instant; the server defaults it to the end of the month in Vietnam. */
  deadline?: string;
}
export interface CreateAmountPayload {
  amount: number;
  message?: string;
}
export interface CreateExpensePayload {
  amount: number;
  message: string;
}
export interface UpdateTaskPayload {
  amount?: number;
  message?: string;
}

/** The server's ceiling for one amount. */
export const MAX_FUND_AMOUNT = 1_000_000_000_000;
export const MAX_FUND_TEXT = 500;
