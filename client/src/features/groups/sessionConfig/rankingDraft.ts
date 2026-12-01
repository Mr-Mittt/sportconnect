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
  /** "Reset to default" was chosen: Save removes the group's own rule, so the sport's applies (the sport's rule is not readable by a member, so no slots are shown). */
  inherit: boolean;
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
    inherit: false,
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
  if (draft.inherit) return null; // nothing is sent: the group's own rule is removed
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
  if (draft.inherit !== start.inherit) return true;
  if (draft.inherit) return false;
  if (draft.minGames.trim() !== start.minGames.trim()) return true;
  return draft.slots.some(
    (slot, index) =>
      slot.key !== start.slots[index].key ||
      (slot.key !== null && slot.dir !== start.slots[index].dir),
  );
}

/** "Reset to default": the form shows that the sport's rule will apply (Save removes the group's own rule). */
export function resetToSportRule(draft: RankingDraft): RankingDraft {
  return { ...draft, inherit: true };
}
