import { useTranslation } from 'react-i18next';
import { statColumnLabel } from '@/shared/lib/statsCatalog';
import type { LeaderboardKind } from '@/shared/types/leaderboard';
import { describeRequire, describeSort } from '../seasonRuleText';
import type { SeasonRankingRule } from '../types';
import type { GroupStatsConfig } from '../../sessionConfig/types';

const KINDS: readonly LeaderboardKind[] = ['SINGLE', 'PARTNER'];

/**
 * CLIENT-SESSION-43: a season's stat list and ranking rule **read-only** (owner, 2026-12-02): the stats as chips and the rule per board kind in words, with the tip that
 * they come from the group (the server copies the group's at creation; they are not edited here).
 */
export function SeasonRuleSummary({
  statsConfig,
  rankingRule,
}: {
  statsConfig: GroupStatsConfig;
  rankingRule: SeasonRankingRule;
}) {
  const { t } = useTranslation('statistics');
  const columns = statsConfig.columns ?? [];
  return (
    <div className="flex flex-col gap-3" data-testid="season-rule-summary">
      <div>
        <div className="mb-1 text-xs font-medium text-text-secondary">
          {t('group.seasons.form.statsTitle')}
        </div>
        {columns.length === 0 ? (
          <p className="text-2xs text-text-muted">{t('group.seasons.form.noStats')}</p>
        ) : (
          <ul className="flex flex-wrap gap-1.5" aria-label={t('group.seasons.form.statsTitle')}>
            {columns.map((key) => (
              <li
                key={key}
                className="border-hairline rounded-full border-border-strong bg-surface-1 px-2.5 py-0.5 text-xs text-text-primary"
              >
                {statColumnLabel(key)}
              </li>
            ))}
          </ul>
        )}
      </div>
      <div>
        <div className="mb-1 text-xs font-medium text-text-secondary">
          {t('group.seasons.form.ruleTitle')}
        </div>
        <div className="border-hairline flex flex-col gap-2 rounded-lg border-border bg-surface-0 px-3 py-2.5 text-2sm">
          {KINDS.map((kind) => {
            const rule = rankingRule[kind];
            if (rule === undefined && kind === 'PARTNER') return null;
            return (
              <div
                key={kind}
                className="border-hairline-t first:border-t-0 border-border pt-2 first:pt-0"
                data-testid={`season-rule-${kind}`}
              >
                <b className="font-semibold">
                  {t(kind === 'SINGLE' ? 'group.seasons.rule.single' : 'group.seasons.rule.pair')}
                </b>
                {' · '}
                {rule === undefined ? (
                  <span className="text-text-muted">{t('group.seasons.form.noRule')}</span>
                ) : (
                  <>
                    {describeSort(t, rule.sort)}
                    {describeRequire(t, rule.require) !== '' && (
                      <span className="text-text-muted">{`, ${describeRequire(t, rule.require)}`}</span>
                    )}
                  </>
                )}
              </div>
            );
          })}
        </div>
      </div>
      <p className="text-2xs text-text-muted">{t('group.seasons.form.fromGroup')}</p>
    </div>
  );
}
