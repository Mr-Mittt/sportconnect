/** The text shown for a stat that has no value (never a zero: a missing value is not nothing counted). */
export const NO_VALUE = '–';

/**
 * CLIENT-SESSION-41: the text of one statistics value, shared by every statistics table and board.
 * - `null` / `undefined`: an en dash.
 * - `winRate` is a ratio from the server (2/3): shown as a rounded percentage, `67%`.
 * - `winDiff` and `scoreDiff` are signed: `+3`, `-6`, `0`.
 * - every other stat is a count or a sum: an integer as is, a fraction rounded to one decimal.
 */
export function formatStatValue(key: string, value: number | null | undefined): string {
  if (value === null || value === undefined || Number.isNaN(value)) return NO_VALUE;
  if (key === 'winRate') return `${Math.round(value * 100)}%`;
  const text = Number.isInteger(value) ? String(value) : String(Math.round(value * 10) / 10);
  if (key === 'winDiff' || key === 'scoreDiff') return value > 0 ? `+${text}` : text;
  return text;
}

/** "24 Nov" / "24 thg 11": a game's date in the history. */
export function formatShortDate(iso: string, locale: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return NO_VALUE;
  return new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'short' }).format(date);
}

/** "24 Nov, 05:31": when a player's numbers were last updated. */
export function formatUpdatedAt(iso: string, locale: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return NO_VALUE;
  return new Intl.DateTimeFormat(locale, {
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  }).format(date);
}
