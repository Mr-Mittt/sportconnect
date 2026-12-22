import { render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import i18n from '@/app/i18n';
import { describeSort } from '../seasonRuleText';
import { SeasonRuleSummary } from './SeasonRuleSummary';
import { makeSeason, seasonDefaults } from '../seasonTestData';

const t = (key: string, options?: Record<string, unknown>) =>
  i18n.t(key, { ns: 'statistics', ...options }) as string;

describe('SeasonRuleSummary', () => {
  it('shows the stat list as chips and the rule per kind in words, read-only with the tip that they come from the group', () => {
    render(
      <SeasonRuleSummary
        statsConfig={seasonDefaults.statsConfig}
        rankingRule={seasonDefaults.rankingRule}
      />,
    );
    const chips = within(screen.getByRole('list', { name: 'Statistics shown in this season' }));
    expect(chips.getAllByRole('listitem').map((item) => item.textContent)).toEqual([
      'Games',
      'Won',
      'Lost',
      'Win rate',
    ]);
    expect(screen.getByTestId('season-rule-SINGLE')).toHaveTextContent('Players · Won (high first)');
    expect(screen.getByTestId('season-rule-PARTNER')).toHaveTextContent(
      'Pairs · Win rate (high first), listed from 5 games',
    );
    expect(
      screen.getByText("These come from the group's settings when the season is created."),
    ).toBeInTheDocument();
    expect(screen.queryByRole('switch')).toBeNull();
    expect(screen.queryByRole('combobox')).toBeNull();
  });

  it('says so when a kind has no rule or no stat is counted; the Pair line is left out when the sport has none', () => {
    render(<SeasonRuleSummary statsConfig={{}} rankingRule={{ SINGLE: undefined }} />);
    expect(screen.getByText('No statistic is counted yet.')).toBeInTheDocument();
    expect(screen.getByTestId('season-rule-SINGLE')).toHaveTextContent(
      'No rule: no board is built for this kind.',
    );
    expect(screen.queryByTestId('season-rule-PARTNER')).toBeNull();
  });

  it('describes a sort with its directions in order, and a weighted score as one item', () => {
    expect(
      describeSort(t, [
        { key: 'wins', dir: 'DESC' },
        { key: 'games', dir: 'ASC' },
      ]),
    ).toBe('Won (high first), then Games (low first)');
    expect(describeSort(t, [{ sum: { wins: 3 }, dir: 'DESC' }])).toBe(
      'Weighted score (high first)',
    );
  });

  it('counts the other conditions after the minimum games', () => {
    const season = makeSeason({
      rankingRule: {
        SINGLE: {
          sort: [{ key: 'wins', dir: 'DESC' }],
          require: [
            { key: 'games', op: '>=', value: 4 },
            { key: 'wins', op: '>=', value: 1 },
          ],
        },
      },
    });
    render(<SeasonRuleSummary statsConfig={season.statsConfig} rankingRule={season.rankingRule} />);
    expect(screen.getByTestId('season-rule-SINGLE')).toHaveTextContent(
      'listed from 4 games, and 1 other conditions',
    );
  });
});
