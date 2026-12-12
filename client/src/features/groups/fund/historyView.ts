import type { FundHistoryEntry } from './types';

/** The day an entry belongs to (Vietnam's calendar, like the deadlines), as the group heading's sort key and label. */
function dayOf(iso: string): string {
  return new Date(iso).toLocaleDateString(undefined, {
    timeZone: 'Asia/Ho_Chi_Minh',
    weekday: 'short',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  });
}

/** Entries in the order given, cut into runs of the same day (the server sends newest first, so the days come newest first too). */
export function groupByDay(
  entries: FundHistoryEntry[],
): { day: string; entries: FundHistoryEntry[] }[] {
  const groups: { day: string; entries: FundHistoryEntry[] }[] = [];
  for (const entry of entries) {
    const day = dayOf(entry.verifiedAt);
    const last = groups[groups.length - 1];
    if (last !== undefined && last.day === day) last.entries.push(entry);
    else groups.push({ day, entries: [entry] });
  }
  return groups;
}
