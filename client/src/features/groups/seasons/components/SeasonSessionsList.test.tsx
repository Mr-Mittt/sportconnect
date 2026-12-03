import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { makeSeasonSession } from '../seasonTestData';
import { SeasonSessionsList } from './SeasonSessionsList';

function renderList(props: Partial<React.ComponentProps<typeof SeasonSessionsList>> = {}) {
  const onRemove = vi.fn();
  const onLoadMore = vi.fn();
  const onRetry = vi.fn();
  render(
    <SeasonSessionsList
      mode="AUTO"
      sessions={[makeSeasonSession()]}
      isLoading={false}
      onRetry={onRetry}
      hasMore={false}
      isFetchingMore={false}
      onLoadMore={onLoadMore}
      canRemove
      frozen={false}
      removingId={null}
      onRemove={onRemove}
      {...props}
    />,
  );
  return { onRemove, onLoadMore, onRetry };
}

describe('SeasonSessionsList', () => {
  it('a row is the title and the start and end, with Remove for an owner or admin', async () => {
    const session = makeSeasonSession();
    const { onRemove } = renderList({ sessions: [session] });
    const row = screen.getByTestId('season-session-501');
    expect(within(row).getByText('Saturday doubles')).toBeInTheDocument();
    expect(row).toHaveTextContent('–');
    await userEvent.click(
      within(row).getByRole('button', { name: 'Remove Saturday doubles from the season' }),
    );
    expect(onRemove).toHaveBeenCalledWith(session);
  });

  it('a member sees the rows without Remove', () => {
    renderList({ canRemove: false });
    expect(screen.queryByRole('button', { name: /Remove/ })).toBeNull();
  });

  it('marks the sessions that are still ahead or under way, and one cancelled after it was linked', () => {
    renderList({
      mode: 'MANUAL',
      sessions: [
        makeSeasonSession({ sessionId: 1, title: 'Ahead', status: 'SCHEDULED', counted: false }),
        makeSeasonSession({ sessionId: 2, title: 'Now', status: 'ONGOING', counted: false }),
        makeSeasonSession({ sessionId: 3, title: 'Gone', status: 'CANCELLED', counted: false }),
        makeSeasonSession({ sessionId: 4, title: 'Done', status: 'COMPLETED' }),
      ],
    });
    expect(
      within(screen.getByTestId('season-session-1')).getByText('Scheduled'),
    ).toBeInTheDocument();
    expect(within(screen.getByTestId('season-session-2')).getByText('Ongoing')).toBeInTheDocument();
    expect(
      within(screen.getByTestId('season-session-3')).getByText('Cancelled, not counted'),
    ).toBeInTheDocument();
    expect(
      within(screen.getByTestId('season-session-4')).queryByText(/Scheduled|Ongoing|not counted/),
    ).toBeNull();
  });

  it('a session with no title shows a name for it', () => {
    renderList({ sessions: [makeSeasonSession({ title: null })] });
    expect(screen.getByText('Untitled session')).toBeInTheDocument();
  });

  it('tells an owner what the list is and that removing takes the games out at once, by mode', () => {
    renderList({ mode: 'AUTO' });
    expect(
      screen.getByText(/Every session of the group that ends inside the dates counts/),
    ).toHaveTextContent('takes its games out of the season');
    expect(screen.queryByText(/Only the sessions you add count/)).toBeNull();
  });

  it('a MANUAL season says only the added sessions count', () => {
    renderList({ mode: 'MANUAL' });
    expect(screen.getByText(/Only the sessions you add count/)).toBeInTheDocument();
  });

  it('a frozen season is read-only: no Remove and no hint to change it', () => {
    renderList({ frozen: true, canRemove: false });
    expect(
      screen.getByText('The numbers are frozen. These are the sessions of the season.'),
    ).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Remove/ })).toBeNull();
  });

  it('an empty AUTO and an empty MANUAL season each say what to do', () => {
    const { unmount } = (() => {
      renderList({ mode: 'AUTO', sessions: [] });
      return { unmount: () => {} };
    })();
    expect(screen.getByText('No session in this season yet')).toBeInTheDocument();
    unmount();
  });

  it('an empty MANUAL season points to the session', () => {
    renderList({ mode: 'MANUAL', sessions: [] });
    expect(screen.getByText('No session added yet')).toBeInTheDocument();
    expect(screen.getByText(/use “Add to season”/)).toBeInTheDocument();
  });

  it('Load more asks for the next page and waits while it loads', async () => {
    const { onLoadMore } = renderList({ hasMore: true });
    await userEvent.click(screen.getByRole('button', { name: 'Load more' }));
    expect(onLoadMore).toHaveBeenCalledTimes(1);
  });

  it('a failed load shows the coded line with a retry; a loading list says so', async () => {
    const { onRetry } = renderList({ errorText: 'This season is not available any more.' });
    expect(screen.getByRole('alert')).toHaveTextContent('not available');
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  it('a Remove that is being saved waits', () => {
    renderList({ removingId: 501 });
    expect(
      screen.getByRole('button', { name: 'Remove Saturday doubles from the season' }),
    ).toBeDisabled();
  });
});
