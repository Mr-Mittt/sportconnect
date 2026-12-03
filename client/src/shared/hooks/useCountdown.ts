import { useEffect, useState } from 'react';

/**
 * CLIENT-SESSION-42: whole seconds left until `untilMs` (ms since the epoch), ticking once a second while there is time left; `0` when it
 * has passed or there is no time. One interval runs while there is time left, none once it reaches 0.
 */
export function useCountdown(untilMs: number | null): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (untilMs === null || untilMs <= Date.now()) return undefined;
    let id = 0;
    const tick = () => {
      const current = Date.now();
      setNow(current);
      if (current >= untilMs) window.clearInterval(id);
    };
    // The first tick is a timer too (not a direct setState in the effect): it brings `now` up to date for a new target.
    const first = window.setTimeout(tick, 0);
    id = window.setInterval(tick, 1000);
    return () => {
      window.clearTimeout(first);
      window.clearInterval(id);
    };
  }, [untilMs]);
  if (untilMs === null) return 0;
  return Math.max(0, Math.ceil((untilMs - now) / 1000));
}
