import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import type { LeaderboardEntry } from '@/shared/types/leaderboard';
import { entry } from '../leaderboardTestData';
import { RailLeaderboardCard } from './RailLeaderboardCard';

const rows: LeaderboardEntry[] = [
  entry(1, 3, [['u1', 'Linh Tran']]),
  entry(2, 2, [['me', 'Bao Nguyen']]),
  entry(3, null, [['u3', 'Minh Khoa']]),
];

function card(props: Partial<React.ComponentProps<typeof RailLeaderboardCard>> = {}) {
  return render(
    <RailLeaderboardCard
      status="filled"
      subtitle="Sunday Smashers · Group board"
      rows={rows}
      pinned={null}
      isMine={(e) => e.players.some((p) => p.id === 'me')}
      meId="me"
      onRetry={() => {}}
      onSeeAll={() => {}}
      {...props}
    />,
  );
}

describe('RailLeaderboardCard', () => {
  it('shows the title, which board it is, and a row each with rank, name and the move', () => {
    card();
    const region = screen.getByRole('region', { name: 'Leaderboard' });
    expect(within(region).getByRole('heading', { name: 'Leaderboard' })).toBeInTheDocument();
    expect(screen.getByTestId('rail-subtitle')).toHaveTextContent('Sunday Smashers · Group board');
    const items = screen.getAllByTestId('rail-row');
    expect(items).toHaveLength(3);
    expect(items[0]).toHaveTextContent('Linh Tran');
    expect(within(items[0]).getByTestId('rank-badge')).toHaveTextContent('1');
    expect(within(items[0]).getByText('2 places up since the last build')).toBeInTheDocument();
  });

  it('marks my row with (You) and tints it', () => {
    card();
    const mine = screen.getAllByTestId('rail-row')[1];
    expect(mine).toHaveAttribute('data-me', 'true');
    expect(mine).toHaveTextContent('(You)');
    expect(screen.getAllByTestId('rail-row')[0]).not.toHaveAttribute('data-me');
  });

  it('when I am outside the rows, my row follows a dashed divider', () => {
    card({ pinned: entry(37, 41, [['me', 'Bao Nguyen']]) });
    expect(screen.getByRole('separator')).toBeInTheDocument();
    const items = screen.getAllByTestId('rail-row');
    expect(items).toHaveLength(4);
    expect(items[3]).toHaveAttribute('data-me', 'true');
    expect(within(items[3]).getByTestId('rank-badge')).toHaveTextContent('37');
  });

  it('See all calls back, and is absent when there is nowhere to go', async () => {
    const onSeeAll = vi.fn();
    const { unmount } = card({ onSeeAll });
    await userEvent.setup().click(screen.getByRole('button', { name: 'See all' }));
    expect(onSeeAll).toHaveBeenCalledTimes(1);
    unmount();
    card({ onSeeAll: undefined });
    expect(screen.queryByRole('button', { name: 'See all' })).toBeNull();
  });

  it('keeps the header in every state: loading skeletons, empty, no sport, no place', () => {
    const { unmount } = card({ status: 'loading' });
    expect(screen.getByTestId('rail-loading')).toHaveAttribute('aria-busy', 'true');
    expect(screen.getByRole('heading', { name: 'Leaderboard' })).toBeInTheDocument();
    unmount();
    const empty = card({ status: 'empty', rows: [] });
    expect(
      screen.getByText('No ranking yet. Set up a ranked game and write your name on the board.'),
    ).toBeInTheDocument();
    empty.unmount();
    const noSport = card({ status: 'noSport', rows: [] });
    expect(screen.getByText('Add a sport to see its leaderboard.')).toBeInTheDocument();
    noSport.unmount();
    card({ status: 'noPlace', rows: [] });
    expect(screen.getByText(/Add your country in your profile/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'See all' })).toBeNull();
  });

  it('an error says so and retries; a coded one shows its own copy, never the server prose', async () => {
    const onRetry = vi.fn();
    const coded = {
      isAxiosError: true,
      response: {
        status: 403,
        data: {
          success: false,
          message: 'English prose',
          data: null,
          errorCode: 'SESSION_GROUP_MEMBER_REQUIRED',
        },
      },
    };
    card({ status: 'error', rows: [], error: coded, onRetry });
    expect(screen.getByRole('alert')).not.toHaveTextContent('English prose');
    await userEvent.setup().click(screen.getByRole('button', { name: 'Try again' }));
    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  it('a plain failure shows the generic line', () => {
    card({ status: 'error', rows: [], error: new Error('boom') });
    expect(screen.getByRole('alert')).toHaveTextContent('Could not load the leaderboard.');
  });
});
