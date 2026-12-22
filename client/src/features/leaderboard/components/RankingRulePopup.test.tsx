import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { RankingRulePopup } from './RankingRulePopup';

const sort = [
  { key: 'wins', dir: 'DESC' as const },
  { key: 'games', dir: 'ASC' as const },
];

describe('RankingRulePopup', () => {
  it('the Ranking rule button opens the order in force, each stat and which way it counts', async () => {
    render(<RankingRulePopup kind="SINGLE" sort={sort} own={null} />);
    await userEvent.setup().click(screen.getByRole('button', { name: 'Ranking rule' }));
    const items = screen.getAllByRole('listitem').map((li) => li.textContent);
    expect(items[0]).toContain('Won');
    expect(items[0]).toContain('high first');
    expect(items[1]).toContain('Games');
    expect(items[1]).toContain('low first');
    expect(screen.getByText('Ranked by (Players)')).toBeInTheDocument();
  });

  it('says the sport\'s rule when the group has none, and the group\'s own with its "listed from" when it has', async () => {
    const user = userEvent.setup();
    const { unmount } = render(<RankingRulePopup kind="SINGLE" sort={sort} own={null} />);
    await user.click(screen.getByRole('button', { name: 'Ranking rule' }));
    expect(screen.getByText(/the sport's rule/)).toBeInTheDocument();
    unmount();
    render(
      <RankingRulePopup
        kind="PARTNER"
        sort={sort}
        own={{ require: [{ key: 'games', op: '>=', value: 5 }] }}
      />,
    );
    await user.click(screen.getByRole('button', { name: 'Ranking rule' }));
    expect(screen.getByText(/Listed from 5 games · set by this group/)).toBeInTheDocument();
    expect(screen.getByText('Ranked by (Pairs)')).toBeInTheDocument();
  });

  it('a board never built says no rule is in force yet', async () => {
    render(<RankingRulePopup kind="SINGLE" sort={[]} own={null} />);
    await userEvent.setup().click(screen.getByRole('button', { name: 'Ranking rule' }));
    expect(screen.getByTestId('rule-none')).toBeInTheDocument();
  });

  it('Change is for an owner or admin only (it is given an onChange), and it calls it', async () => {
    const user = userEvent.setup();
    const { unmount } = render(<RankingRulePopup kind="SINGLE" sort={sort} own={null} />);
    await user.click(screen.getByRole('button', { name: 'Ranking rule' }));
    expect(screen.queryByRole('button', { name: 'Change' })).toBeNull();
    unmount();
    const onChange = vi.fn();
    render(<RankingRulePopup kind="SINGLE" sort={sort} own={null} onChange={onChange} />);
    await user.click(screen.getByRole('button', { name: 'Ranking rule' }));
    await user.click(screen.getByRole('button', { name: 'Change' }));
    expect(onChange).toHaveBeenCalledTimes(1);
  });
});
