import { useEffect, useState } from 'react';

/**
 * CLIENT-SESSION-65: whether the viewport is at least `px` wide (`window.matchMedia`, following resizes). Where `matchMedia` does not exist
 * (jsdom) it answers `true`, the desktop layout. It exists for what CSS alone cannot say, such as a tab list's `aria-orientation`.
 */
export function useMinWidth(px: number): boolean {
  const query = `(min-width: ${px}px)`;
  const read = () =>
    typeof window === 'undefined' ||
    typeof window.matchMedia !== 'function' ||
    window.matchMedia(query).matches;
  const [matches, setMatches] = useState(read);

  useEffect(() => {
    if (typeof window.matchMedia !== 'function') return undefined;
    const list = window.matchMedia(query);
    const onChange = () => setMatches(list.matches);
    onChange();
    list.addEventListener('change', onChange);
    return () => list.removeEventListener('change', onChange);
  }, [query]);

  return matches;
}
