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
