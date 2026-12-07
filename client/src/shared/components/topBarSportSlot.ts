import { createContext, useContext } from 'react';

/**
 * CLIENT-MOBILE-SUPPORT-2: the empty slot the TopBar leaves to the right of the brand name on a small screen.
 * `AppShell` owns the node and provides it here; a page's `SportSwitcher` portals its compact sport dropdown into
 * it. The sport itself and its callbacks stay the page's own (each page keeps its own active sport), so nothing
 * moves into a global store. `null` outside the shell (stories, tests): no portal, the pill row shows as before.
 */
const TopBarSportSlotContext = createContext<HTMLElement | null>(null);

export const TopBarSportSlotProvider = TopBarSportSlotContext.Provider;

export function useTopBarSportSlot(): HTMLElement | null {
  return useContext(TopBarSportSlotContext);
}
