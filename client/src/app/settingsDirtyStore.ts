import { create } from 'zustand';

/** The parts of the group Settings tab that have a Save button of their own (and so can hold unsaved changes). */
export type DirtyPartId = 'seasonForm' | 'groupGeo' | 'permission' | 'statistics' | 'rankingSingle' | 'rankingPair';

/** Where "Check unsaved changes" can take the user: a part with a Save button, or the General section (rules and schedule save on blur). */
export type CheckTarget = DirtyPartId | 'general';

/** The order "Check unsaved changes" looks in: the first part with unsaved changes. */
export const DIRTY_ORDER: readonly DirtyPartId[] = ['seasonForm', 'groupGeo', 'permission', 'statistics', 'rankingSingle', 'rankingPair'];

/** The parts that report their unsaved state here (the Permission draft lives in `useSettingsUnsavedGuard`). CLIENT-GROUP-GEO-1 added the group's country and region; CLIENT-SESSION-43 the season form (on the Statistics tab). */
type ReportedPartId = 'seasonForm' | 'groupGeo' | 'statistics' | 'rankingSingle' | 'rankingPair';

const BLINK_MS = 1800;

interface SettingsDirtyState {
  /** The Statistics and Ranking parts report here whether they hold unsaved changes (the Permission draft lives in `useSettingsUnsavedGuard`). */
  dirty: Record<ReportedPartId, boolean>;
  setDirty: (id: ReportedPartId, value: boolean) => void;
  /** The part whose box blinks (a short while), set by "Check unsaved changes". */
  blinking: CheckTarget | null;
  blink: (id: CheckTarget) => void;
  /** A request to open a section the Settings tab owns (Permission or General); `nonce` makes the same request count again. */
  openRequest: { id: 'permission' | 'general'; nonce: number } | null;
  requestOpen: (id: 'permission' | 'general') => void;
}

let blinkTimer: ReturnType<typeof setTimeout> | undefined;

/**
 * CLIENT-SESSION-62: one registry for the Settings tab's unsaved changes. Each part with its own Save reports its state, so the leave guard (a tab or
 * group switch, a route change) can tell there is something to lose, and "Check unsaved changes" can go to the first one and make its box blink.
 * UI state only (never fetched data), not persisted.
 */
export const useSettingsDirtyStore = create<SettingsDirtyState>((set) => ({
  dirty: { seasonForm: false, groupGeo: false, statistics: false, rankingSingle: false, rankingPair: false },
  setDirty: (id, value) =>
    set((state) => (state.dirty[id] === value ? state : { dirty: { ...state.dirty, [id]: value } })),
  blinking: null,
  blink: (id) => {
    if (blinkTimer !== undefined) clearTimeout(blinkTimer);
    set({ blinking: id });
    blinkTimer = setTimeout(() => set({ blinking: null }), BLINK_MS);
  },
  openRequest: null,
  requestOpen: (id) => set((state) => ({ openRequest: { id, nonce: (state.openRequest?.nonce ?? 0) + 1 } })),
}));

/** True while any Statistics or Ranking part holds unsaved changes. */
export const selectAnyPartDirty = (state: SettingsDirtyState): boolean => Object.values(state.dirty).some(Boolean);
