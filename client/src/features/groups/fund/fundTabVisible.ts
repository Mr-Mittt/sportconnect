import { isGroupManager } from '@/shared/lib/groupRole';
import type { GroupFundState } from './types';

/**
 * CLIENT-GROUP-FUND-1 (owner decision): the Fund tab is shown to **every member while the fund is enabled**; while it is disabled **only the
 * owner and admins** see it (with a "currently disabled" note and a way to the setting), a plain member never sees a disabled fund. While
 * the state is loading, failed to load or is not known yet, the tab is hidden: showing it before knowing could flash a tab a member must not see.
 */
export function isFundTabVisible(fund: GroupFundState | undefined, currentUserRole: string | null | undefined): boolean {
  if (fund === undefined) return false;
  if (fund.enabled) return true;
  return isGroupManager(currentUserRole);
}
