import { useLayoutEffect, useRef, useState, type RefObject } from 'react';

/** The chat below the profile keeps at least this much height (px): header, a few messages and the composer. */
export const CHAT_MIN_HEIGHT_PX = 240;
/** Gap (px) between the profile and the chat (`gap-3.5`). */
const GAP_PX = 14;
/** The cover is 3:1, so it is a third of the column's width tall. */
const COVER_RATIO = 3;

/**
 * CLIENT-MEDIA-1: whether the friend profile must drop its cover and show as one row (avatar, name, bio, action). The
 * column has a fixed height; the chat keeps `CHAT_MIN_HEIGHT_PX`; what is left is the profile's. While the full profile is
 * on screen its height is measured (everything except the cover, which is `width / 3`); once compact, that measurement is
 * remembered so the full mode returns when the column grows again.
 */
export function useCompactProfile(
  column: RefObject<HTMLElement | null>,
  panel: RefObject<HTMLElement | null>,
  /** Changes when the column (re)mounts, e.g. another friend is selected: the refs are only read in the effect. */
  resetKey: string | undefined,
): boolean {
  const [compact, setCompact] = useState(false);
  const compactRef = useRef(false);
  const restHeight = useRef<number | null>(null);

  useLayoutEffect(() => {
    const columnElement = column.current;
    if (columnElement === null) return undefined;

    const measure = () => {
      const width = columnElement.clientWidth;
      const panelElement = panel.current;
      if (!compactRef.current && panelElement !== null) {
        restHeight.current = panelElement.offsetHeight - width / COVER_RATIO;
      }
      if (restHeight.current === null) return;
      const fullHeight = width / COVER_RATIO + restHeight.current;
      const next = columnElement.clientHeight - GAP_PX - CHAT_MIN_HEIGHT_PX < fullHeight;
      compactRef.current = next;
      setCompact(next);
    };

    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(columnElement);
    if (panel.current !== null) observer.observe(panel.current);
    return () => observer.disconnect();
  }, [column, panel, resetKey]);

  return compact;
}
