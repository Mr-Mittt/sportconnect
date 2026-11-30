import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { GROUP_COLUMNS, member } from '../groupStatisticsTestData';
import { MembersList } from './MembersList';

function renderList(props: Partial<React.ComponentProps<typeof MembersList>> = {}) {
  const onOpenMember = vi.fn();
  const onLoadMore = vi.fn();
  render(
    <MembersList
      columns={GROUP_COLUMNS}
      rows={[member('u1', 'Bao Nguyen', 8, 4), member('u2', 'Linh Tran', 7, 5)]}
      total={2}
      hasNextPage={false}
      isFetchingNextPage={false}
      isPageError={false}
      onLoadMore={onLoadMore}
      onOpenMember={onOpenMember}
      {...props}
    />,
  );
  return { onOpenMember, onLoadMore };
}

describe('MembersList', () => {
  it("lists the members with the group's own columns in order, one line of Label: value pairs on a card", () => {
    renderList();
    const [first] = within(screen.getByTestId('stats-cards')).getAllByRole('listitem');
    expect(first).toHaveTextContent('Bao Nguyen');
    expect(first.querySelector('dl')).toHaveTextContent('Games:8Won:4Lost:4Win rate:50%Sessions:8');
  });

  it('says how many are shown of the total', () => {
    renderList({ total: 24 });
    expect(screen.getByText('2 of 24')).toBeInTheDocument();
  });

  it("opens a member from the card with that member's id and an accessible name", async () => {
    const { onOpenMember } = renderList();
    await userEvent
      .setup()
      // jsdom has no CSS, so the table and the cards both exist: use the card's button
      .click(
        within(screen.getByTestId('stats-cards')).getByRole('button', {
          name: 'Open the statistics of Linh Tran',
        }),
      );
    expect(onOpenMember).toHaveBeenCalledTimes(1);
    expect(onOpenMember).toHaveBeenCalledWith('u2');
  });

  it('shows Load more while there is a next page, and a failed page without dropping the rows', async () => {
    const { onLoadMore } = renderList({ hasNextPage: true, isPageError: true });
    expect(screen.getByRole('alert')).toHaveTextContent('Could not load more. Try again.');
    await userEvent.setup().click(screen.getByRole('button', { name: 'Load more' }));
    expect(onLoadMore).toHaveBeenCalledTimes(1);
  });

  it('has no Load more on the last page', () => {
    renderList();
    expect(screen.queryByRole('button', { name: 'Load more' })).toBeNull();
  });

  it('names a member the lookup does not know a former player', () => {
    renderList({
      rows: [{ member: { id: 'x', fullName: null, avatarUrl: null }, values: { games: 1 } }],
      total: 1,
    });
    expect(
      within(screen.getByTestId('stats-cards')).getByRole('button', {
        name: 'Open the statistics of Former player',
      }),
    ).toBeInTheDocument();
  });
});
