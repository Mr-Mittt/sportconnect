import { IconListNumbers, IconSettings } from '@tabler/icons-react';
import { useTranslation } from 'react-i18next';
import { statColumnLabel } from '@/shared/lib/statsCatalog';
import type { LeaderboardKind, LeaderboardSortItem, RankingRequire } from '@/shared/types/leaderboard';
import { Button } from '@/shared/ui/button';
import { Popover, PopoverContent, PopoverTrigger } from '@/shared/ui/popover';

interface RankingRulePopupProps {
  kind: LeaderboardKind;
  /** The order the board was built with (empty: never built, so no rule is in force yet). */
  sort: readonly LeaderboardSortItem[];
  /** The group's own conditions for this kind (the sport's are not readable by a member); `null` when the group has no rule of its own. */
  own: { require: readonly RankingRequire[] } | null;
  /** An owner or admin: sees "Change", which opens the Settings tab on this kind's ranking part. */
  onChange?: () => void;
}

/**
 * CLIENT-SESSION-62 (CLIENT-SESSION-66's popup): the **Ranking rule** button on the group board and the popup it opens
 * (`design-reference-group-stats-list.html`, frame 3): the order in force for the board's kind (each stat and which way it counts), "Listed from
 * N games" when the group's own rule has one, and where the rule comes from. For an owner or admin a **Change** button goes to the Settings tab,
 * Statistics and leaderboard, the Ranking part of this kind, opened. A member sees it read-only.
 */
export function RankingRulePopup({ kind, sort, own, onChange }: RankingRulePopupProps) {
  const { t } = useTranslation('statistics');
  const min = own?.require.find((condition) => condition.key === 'games' && condition.op === '>=');
  return (
    <Popover>
      <PopoverTrigger asChild>
        <button
          type="button"
          className="inline-flex cursor-pointer items-center gap-1 rounded-full border-hairline border-border-strong bg-surface-2 px-2.5 py-1 text-2xs text-text-secondary focus-visible:ring-2 focus-visible:ring-border-accent focus-visible:outline-none"
        >
          <IconListNumbers className="size-3.5" aria-hidden="true" />
          {t('board.rule.button')}
        </button>
      </PopoverTrigger>
      <PopoverContent className="w-72 rounded-xl border-hairline border-border-strong bg-surface-2 p-3 shadow-lg" aria-label={t('board.rule.button')}>
        <h4 className="mb-1.5 text-2sm font-semibold text-text-primary">
          {t('board.rule.title', { kind: t(kind === 'PARTNER' ? 'board.pairs' : 'board.single') })}
        </h4>
        {sort.length === 0 ? (
          <p className="text-2xs text-text-secondary" data-testid="rule-none">
            {t('board.rule.none')}
          </p>
        ) : (
          <ol className="list-decimal pl-5 text-2sm text-text-primary" data-testid="rule-order">
            {sort.map((item, index) => (
              <li key={index}>
                {'key' in item ? statColumnLabel(item.key) : t('board.score')}{' '}
                <span className="text-2xs text-text-muted">
                  ({t(item.dir === 'DESC' ? 'board.rule.high' : 'board.rule.low')})
                </span>
              </li>
            ))}
          </ol>
        )}
        <p className="mt-1.5 text-2xs text-text-secondary">
          {min !== undefined && `${t('board.rule.listedFrom', { count: min.value })} · `}
          {t(own === null ? 'board.rule.sportRule' : 'board.rule.groupRule')}
        </p>
        {onChange !== undefined && (
          <div className="mt-2.5 flex flex-col items-end gap-1">
            <Button type="button" size="sm" onClick={onChange}>
              <IconSettings className="size-3.5" aria-hidden="true" />
              {t('board.rule.change')}
            </Button>
            <span className="text-2xs text-text-muted">{t('board.rule.changeHint')}</span>
          </div>
        )}
      </PopoverContent>
    </Popover>
  );
}
