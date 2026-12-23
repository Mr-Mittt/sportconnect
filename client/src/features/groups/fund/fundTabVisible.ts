import { isGroupManager } from '@/shared/lib/groupRole';
import type { GroupFundState } from './types';

/**
 * CLIENT-GROUP-FUND-1 (owner decision): the Fund tab is shown to **every member while the fund is enabled**; while it is disabled **only the
 * owner and admins** see it (with a "currently disabled" note and a way to the setting), a plain member never sees a disabled fund. While
 * the state is loading, failed to load or is not known yet, the tab is hidden: showing it before knowing could flash a tab a member must not see.
 *
 * CLIENT-GROUP-FUND-6 (owner, 2026-12-23): the **Treasurer** also sees it while the fund is disabled, because the server lets them set the
 * payment details before the fund goes on (the tab then shows only the note and those details; the state they get has nothing else).
 */
export function isFundTabVisible(fund: GroupFundState | undefined, currentUserRole: string | null | undefined): boolean {
  if (fund === undefined) return false;
  if (fund.enabled || fund.treasurer) return true;
  return isGroupManager(currentUserRole);
}
