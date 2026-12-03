import { useTranslation } from 'react-i18next';
import { IconMedal } from '@tabler/icons-react';

/** Place (1, 2, 3) -> the medal's colour token and size. Bronze is the base (20px); silver is 1.25x (25px) and gold 1.5x (30px) of it. */
const MEDAL_CLASS: Record<number, string> = {
  1: 'size-7.5 text-medal-gold',
  2: 'size-6.25 text-medal-silver',
  3: 'size-5 text-medal-bronze',
};
const MEDAL_NAME = { 1: 'gold', 2: 'silver', 3: 'bronze' } as const;

/**
 * The width of the rank column (room for a 3-digit rank, owner 2026-12-01) and the gap after it. What follows the rank on a card (the medal
 * or the first avatar, and the "Won: 10 Games: 14" line under it) all start at this one x: `pl-9` is this width (`w-7`) plus this gap (`gap-2`).
 */
export const RANK_COLUMN = 'w-7';
export const CARD_INDENT = 'pl-9';

interface RankBadgeProps {
  rank: number;
}

/**
 * CLIENT-SESSION-42: the **rank column** of a leaderboard entry: just the rank number, left-aligned in a column wide enough for three digits, so
 * every number lines up. The medal ({@link RankMedal}) and the rank change ({@link RankChange}) are on the players' side.
 */
export function RankBadge({ rank }: RankBadgeProps) {
  return (
    <b
      className={`${RANK_COLUMN} shrink-0 text-left text-sm font-semibold tabular-nums`}
      data-testid="rank-badge"
    >
      {rank}
    </b>
  );
}

interface RankMedalProps {
  rank: number;
}

/**
 * CLIENT-SESSION-42 (owner, 2026-12-01): the **gold, silver or bronze medal** of places 1, 2 and 3 (the entry's own `rank`, so a tie for
 * first gives two gold medals and the next place is 3, bronze), drawn **before the first avatar**. An entry without a medal has no space for
 * one: its first avatar takes the medal's place, so avatars and medals share one vertical line. The medal has a text name for a screen reader.
 */
export function RankMedal({ rank }: RankMedalProps) {
  const { t } = useTranslation('statistics');
  if (rank < 1 || rank > 3) return null;
  const medal = rank as 1 | 2 | 3;
  return (
    <span className="inline-flex shrink-0 items-center">
      <IconMedal
        className={MEDAL_CLASS[medal]}
        aria-hidden="true"
        data-testid="medal"
        data-medal={MEDAL_NAME[medal]}
      />
      <span className="sr-only">{t(`board.medal.${MEDAL_NAME[medal]}`)}</span>
    </span>
  );
}
