import { create } from 'zustand';

interface UserCardState {
  /** FRIEND-4: the one user info card that is open, by the id of the `UserName` that owns it; `null` when none is. */
  openCardId: string | null;
  /** Opens this card, which closes any other (at most one card is open at a time). */
  open: (cardId: string) => void;
  /** Closes this card only if it is the open one: a late close from a card that was already replaced changes nothing. */
  close: (cardId: string) => void;
}

/** Not persisted: an open card is momentary UI state and never survives a reload. */
export const useUserCardStore = create<UserCardState>((set) => ({
  openCardId: null,
  open: (cardId) => set({ openCardId: cardId }),
  close: (cardId) => set((state) => (state.openCardId === cardId ? { openCardId: null } : state)),
}));
