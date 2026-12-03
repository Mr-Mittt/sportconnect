import { statColumnLabel } from '@/shared/lib/statsCatalog';
import type { LeaderboardSortItem, RankingRequire } from '@/shared/types/leaderboard';

type Translate = (key: string, options?: Record<string, unknown>) => string;

/** "Won (high first), then Games (low first)": the sort list in words; a weighted score is one item ("Weighted score (high first)"). */
export function describeSort(t: Translate, sort: readonly LeaderboardSortItem[]): string {
  return sort
    .map((item) => {
      const name = 'key' in item ? statColumnLabel(item.key) : t('group.seasons.rule.weighted');
      return `${name} (${t(item.dir === 'DESC' ? 'group.seasons.rule.high' : 'group.seasons.rule.low')})`;
    })
    .join(`, ${t('group.seasons.rule.then')} `);
}

/** "listed from 5 games" for a `games >= N` condition, and how many other conditions the rule has. */
export function describeRequire(t: Translate, require: readonly RankingRequire[]): string {
  const min = require.find((condition) => condition.key === 'games' && condition.op === '>=');
  const others = require.length - (min === undefined ? 0 : 1);
  return [
    min === undefined ? null : t('group.seasons.rule.listedFrom', { count: min.value }),
    others > 0 ? t('group.seasons.rule.otherConditions', { count: others }) : null,
  ]
    .filter((part): part is string => part !== null)
    .join(', ');
}
