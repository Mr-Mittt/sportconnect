import { create } from 'zustand';
import type { SportKey } from '@/shared/types/sport';

interface TopBarSportState {
  /**
   * SPORT-20: the sport the current page's `SportSwitcher` has selected, handed to the shell so the region line under
   * the wordmark can count that sport. `null` on a page with no sport selector. Not persisted and not a shared "active
   * sport": each page still keeps its own (client/CLAUDE.md, 2026-07-25); this is a read-only mirror for the TopBar.
   */
  activeSportKey: SportKey | null;
  setActiveSportKey: (key: SportKey | null) => void;
}

export const useTopBarSportStore = create<TopBarSportState>()((set) => ({
  activeSportKey: null,
  setActiveSportKey: (key) => set({ activeSportKey: key }),
}));
