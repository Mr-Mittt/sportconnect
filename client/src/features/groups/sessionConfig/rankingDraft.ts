import { isSingleOnlyStat } from '@/shared/lib/statsCatalog';
import type {
  LeaderboardKind,
  LeaderboardSortItem,
  RankingRequire,
  RankingRulePayload,
} from '@/shared/types/leaderboard';

/** The server's limit: at most four sort keys in a rule. */
export const MAX_RANK_SLOTS = 4;

/** One slot of the ranking: a stat (or none) and its direction (`DESC`, high first, by default). */
export interface RankSlot {
  key: string | null;
  dir: 'ASC' | 'DESC';
}

/** CLIENT-SESSION-62: a ranking rule while it is edited: four slots in priority order, "listed from N games", and what the editor does not edit. */
export interface RankingDraft {
  slots: RankSlot[];
  /** The text of the "Listed from N games" field ('' for none). */
  minGames: string;
  /** Conditions other than `games >= N` that the rule already had: kept as they are when saved. */
  otherRequire: RankingRequire[];
  /** The rule had a weighted-sum key the slots cannot show: saving replaces it with the slots' keys. */
  hadWeightedSum: boolean;
}

const emptySlot = (): RankSlot => ({ key: null, dir: 'DESC' });
const isGamesMin = (condition: RankingRequire) =>
  condition.key === 'games' && condition.op === '>=';

/** The draft of a rule (a stored one, or the order a board was built with): the key items fill the slots in order, the rest are kept apart. */
export function draftFromRule(
  sort: readonly LeaderboardSortItem[],
  require: readonly RankingRequire[],
): RankingDraft {
  const keyed = sort.filter((item): item is { key: string; dir: 'ASC' | 'DESC' } => 'key' in item);
  const slots: RankSlot[] = Array.from({ length: MAX_RANK_SLOTS }, (_, index) => {
    const item = keyed[index];
    return item === undefined ? emptySlot() : { key: item.key, dir: item.dir };
  });
  const games = require.find(isGamesMin);
  return {
    slots,
    minGames: games === undefined ? '' : String(games.value),
    otherRequire: require.filter((condition) => !isGamesMin(condition)),
    hadWeightedSum: sort.some((item) => 'sum' in item),
  };
}

/** The stats a kind's board can rank by: the group's collected stats, and for pairs without the single-only ones (`sessions`). */
export function rankingOptions(kind: LeaderboardKind, collected: readonly string[]): string[] {
  return kind === 'PARTNER' ? collected.filter((key) => !isSingleOnlyStat(key)) : [...collected];
}

export function setSlotKey(draft: RankingDraft, index: number, key: string | null): RankingDraft {
  return { ...draft, slots: draft.slots.map((slot, i) => (i === index ? { ...slot, key } : slot)) };
}

export function setSlotDir(draft: RankingDraft, index: number, dir: 'ASC' | 'DESC'): RankingDraft {
  return { ...draft, slots: draft.slots.map((slot, i) => (i === index ? { ...slot, dir } : slot)) };
}

/** The keys already taken by the other slots (a stat sits in one slot only). */
export function keysTakenElsewhere(draft: RankingDraft, index: number): Set<string> {
  return new Set(
    draft.slots
      .filter((slot, i) => i !== index && slot.key !== null)
      .map((slot) => slot.key as string),
  );
}

/** `''` is none (no condition); otherwise a whole number of games **above 0** (owner, 2026-12-01). */
export function parseMinGames(text: string): number | null | 'invalid' {
  const trimmed = text.trim();
  if (trimmed === '') return null;
  if (!/^[1-9]\d{0,3}$/.test(trimmed)) return 'invalid';
  return Number(trimmed);
}

/** What stops a save: no key at all (a rule needs at least one), or a "listed from" that is not a number. */
export function rankingProblem(draft: RankingDraft): 'NO_KEY' | 'MIN_GAMES_INVALID' | null {
  if (!draft.slots.some((slot) => slot.key !== null)) return 'NO_KEY';
  return parseMinGames(draft.minGames) === 'invalid' ? 'MIN_GAMES_INVALID' : null;
}

/** The body to send: the filled slots in order, the "listed from" as `games >= N` (none when empty or 0), and the conditions kept from before. */
export function draftToPayload(kind: LeaderboardKind, draft: RankingDraft): RankingRulePayload {
  const sort: LeaderboardSortItem[] = draft.slots
    .filter((slot) => slot.key !== null)
    .map((slot) => ({ key: slot.key as string, dir: slot.dir }));
  const min = parseMinGames(draft.minGames);
  const require: RankingRequire[] = [...draft.otherRequire];
  if (typeof min === 'number' && min > 0) require.unshift({ key: 'games', op: '>=', value: min });
  return { kind, sort, require };
}

/** Whether the draft differs from the one it started as (the save is enabled only then). */
export function isRankingDirty(draft: RankingDraft, start: RankingDraft): boolean {
  if (draft.minGames.trim() !== start.minGames.trim()) return true;
  return draft.slots.some(
    (slot, index) =>
      slot.key !== start.slots[index].key ||
      (slot.key !== null && slot.dir !== start.slots[index].dir),
  );
}

/** A rule as the editor takes it: the sort items and the conditions. */
export interface RuleSource {
  sort: LeaderboardSortItem[];
  require: RankingRequire[];
}

/**
 * CLIENT-SESSION-73: the sport's rule of a kind as a group that collects `collected` would follow it, the way the server reads a rule through a group's
 * list (`retainedFor`): a sort key the group does not collect (or, for a Pair board, a single-only one) is dropped, and so is a condition on a stat the
 * group does not collect. `null` when no key is left (no rule to reset to), or when the sport has none.
 */
export function narrowSportRule(
  kind: LeaderboardKind,
  rule: RuleSource | undefined,
  collected: readonly string[],
): RuleSource | null {
  if (rule === undefined) return null;
  const allowed = new Set(rankingOptions(kind, collected));
  const sort = rule.sort.filter((item) =>
    'key' in item ? allowed.has(item.key) : Object.keys(item.sum).every((key) => allowed.has(key)),
  );
  if (!sort.some((item) => 'key' in item)) return null;
  return { sort, require: rule.require.filter((condition) => collected.includes(condition.key)) };
}

const filledSlots = (draft: RankingDraft) =>
  draft.slots.filter((slot) => slot.key !== null).map((slot) => `${slot.key}:${slot.dir}`);

/**
 * Whether two drafts are the same rule: the filled slots in order (stat and direction), the minimum and the other conditions. A draft that had a weighted
 * score is never the same as one that has none (the slots cannot show it, so saving would replace it).
 */
export function sameRule(a: RankingDraft, b: RankingDraft): boolean {
  if (a.hadWeightedSum || b.hadWeightedSum) return false;
  return (
    JSON.stringify(filledSlots(a)) === JSON.stringify(filledSlots(b)) &&
    a.minGames.trim() === b.minGames.trim() &&
    JSON.stringify(a.otherRequire) === JSON.stringify(b.otherRequire)
  );
}
