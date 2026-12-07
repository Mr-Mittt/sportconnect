/** The product name shown on screen (CLIENT-BRAND-1). One place, so a later rename is one line. */
export const BRAND_NAME = 'YourSport';

/**
 * The seasonal decoration on the brand name (a Santa hat) runs from 1 December to 6 January, by the
 * reader's local date. `VITE_BRAND_DECORATION=off` forces the plain name (the e2e server sets it so
 * every spec and baseline is the same on any day). The plain name is the base and the rollback: with
 * this returning false nothing about the brand changes.
 */
export function isBrandDecorationActive(
  now: Date,
  flag: string | undefined = import.meta.env.VITE_BRAND_DECORATION as string | undefined,
): boolean {
  if (flag === 'off') return false;
  const month = now.getMonth();
  return month === 11 || (month === 0 && now.getDate() <= 6);
}
