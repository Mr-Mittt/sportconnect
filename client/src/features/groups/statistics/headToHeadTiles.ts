import type { HeadToHeadRecord } from '@/shared/types/headToHead';

/** Anything with a head-to-head result: an opponent or an opposing pair. */
interface WithRecord {
  record: HeadToHeadRecord;
}

/**
 * CLIENT-SESSION-56, "Most won against": the entry with the most wins, never one with no win at all; a tie goes to the one with more games, then to the
 * one listed first. `null` when the player has beaten nobody. The mirror of `mostLostTo`. Computed over the complete list: call it only once every page
 * is in.
 */
export function mostWonAgainst<T extends WithRecord>(items: readonly T[]): T | null {
  let best: T | null = null;
  for (const item of items) {
    if (item.record.wins === 0) continue;
    if (
      best === null ||
      item.record.wins > best.record.wins ||
      (item.record.wins === best.record.wins && item.record.games > best.record.games)
    ) {
      best = item;
    }
  }
  return best;
}

/**
 * CLIENT-SESSION-56, "Most lost to": the entry with the most losses, never one with no loss at all; a tie goes to the one with more games, then to
 * the one listed first. `null` when nobody has beaten the player. Computed over the complete list: call it only once every page is in.
 */
export function mostLostTo<T extends WithRecord>(items: readonly T[]): T | null {
  let best: T | null = null;
  for (const item of items) {
    if (item.record.losses === 0) continue;
    if (
      best === null ||
      item.record.losses > best.record.losses ||
      (item.record.losses === best.record.losses && item.record.games > best.record.games)
    ) {
      best = item;
    }
  }
  return best;
}

/**
 * CLIENT-SESSION-56, the summary beside the partner select: the games, wins, losses and draws against all the opposing pairs, the sum of the list.
 * `draws` stays `null` unless some entry carries a draws number (a sport that keeps draws).
 */
export function sumRecords(items: readonly WithRecord[]): HeadToHeadRecord {
  let wins = 0;
  let losses = 0;
  let draws = 0;
  let anyDraws = false;
  for (const { record } of items) {
    wins += record.wins;
    losses += record.losses;
    if (record.draws !== null) {
      anyDraws = true;
      draws += record.draws;
    }
  }
  return { wins, losses, draws: anyDraws ? draws : null, games: wins + losses + draws };
}
