import { IconArrowDown, IconArrowUp } from '@tabler/icons-react';
import { useTranslation } from 'react-i18next';

interface RankChangeProps {
  rank: number;
  prevRank: number | null;
}

/**
 * CLIENT-SESSION-42: how an entry moved since the last build (`design-reference-leaderboard.html`): an arrow and the number of places, to the
 * right of the rank; **nothing at all when there is no previous rank** (no "new" badge, owner decision). The colour is never the only signal:
 * the arrow, the number and a screen-reader sentence say it too; "unchanged" is spoken but not drawn.
 */
export function RankChange({ rank, prevRank }: RankChangeProps) {
  const { t } = useTranslation('statistics');
  if (prevRank === null) return null;
  const moved = prevRank - rank;
  if (moved === 0) return <span className="sr-only">{t('board.same')}</span>;
  const up = moved > 0;
  const places = Math.abs(moved);
  return (
    <span
      className={`inline-flex items-center text-2xs font-medium ${up ? 'text-text-success' : 'text-text-danger'}`}
      data-testid="rank-change"
      data-direction={up ? 'up' : 'down'}
    >
      {up ? (
        <IconArrowUp className="size-3" aria-hidden="true" />
      ) : (
        <IconArrowDown className="size-3" aria-hidden="true" />
      )}
      <span aria-hidden="true">{places}</span>
      <span className="sr-only">{t(up ? 'board.up' : 'board.down', { count: places })}</span>
    </span>
  );
}
