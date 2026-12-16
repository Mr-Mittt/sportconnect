import { useEffect, type RefObject } from 'react';

/**
 * CLIENT-MOBILE-SUPPORT-3: a pill row or tab row that scrolls sideways on a small screen keeps its
 * selected item in sight: when `selectionKey` changes (and once on mount), the row is scrolled just
 * enough to show the item marked `aria-selected="true"` or `aria-pressed="true"`.
 *
 * Only the row's own `scrollLeft` moves (never `scrollIntoView`, which would also scroll the page
 * when the row is below the fold, and the Chat tab freezes page scroll on purpose). A row that does
 * not overflow, or an item already in view, is left alone, so it is a no-op on a wide screen.
 */
export function useScrollSelectedIntoView(rowRef: RefObject<HTMLElement | null>, selectionKey: unknown): void {
  useEffect(() => {
    const row = rowRef.current;
    const selected = row?.querySelector<HTMLElement>('[aria-selected="true"], [aria-pressed="true"]');
    if (!row || !selected) return;
    const rowBox = row.getBoundingClientRect();
    const itemBox = selected.getBoundingClientRect();
    if (itemBox.left < rowBox.left) row.scrollLeft -= rowBox.left - itemBox.left;
    else if (itemBox.right > rowBox.right) row.scrollLeft += itemBox.right - rowBox.right;
  }, [rowRef, selectionKey]);
}
