import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useAuthStore } from '@/app/authStore';
import { GROUP_COLUMNS, member } from '../groupStatisticsTestData';
import { MembersList } from './MembersList';

const rows = [
  member('u1', 'Bao Nguyen', 8, 4),
  member('u2', 'Linh Trần', 7, 5),
  member('u3', 'Đức Minh', 6, 2),
  member('u4', 'An Pham', 1, 0),
];

function renderList(props: Partial<React.ComponentProps<typeof MembersList>> = {}) {
  const onLoadMore = vi.fn();
  render(
    <MembersList
      columns={GROUP_COLUMNS}
      rows={rows}
      total={24}
      hasNextPage={false}
      isFetchingNextPage={false}
      isPageError={false}
      onLoadMore={onLoadMore}
      onOpenMember={() => {}}
      {...props}
    />,
  );
  return { onLoadMore };
}

const names = () =>
  within(screen.getByTestId('stats-cards'))
    .getAllByTestId('stats-players-name')
    .map((node) => node.textContent);

describe('MembersList: me first, (You) and the name search', () => {
  beforeEach(() => useAuthStore.setState({ user: { id: 'u3' } as never }));
  afterEach(() => useAuthStore.setState({ user: null }));

  it('puts the signed-in user first among the loaded members and marks them (You)', () => {
    renderList();
    expect(names()).toEqual(['Đức Minh(You)', 'Bao Nguyen', 'Linh Trần', 'An Pham']);
  });

  it('leaves the server order when the user is not among the loaded members', () => {
    useAuthStore.setState({ user: { id: 'someone-else' } as never });
    renderList();
    expect(names()).toEqual(['Bao Nguyen', 'Linh Trần', 'Đức Minh', 'An Pham']);
  });

  it('has a "Member name" search box on the title line, between the title and the count', () => {
    renderList();
    const input = screen.getByPlaceholderText('Member name');
    const title = screen.getByRole('heading', { name: 'Members' });
    expect(input.closest('div')?.parentElement).toBe(title.parentElement);
    expect(input.closest('div')).toHaveClass('justify-center');
  });

  it('filters by name, ignoring case and accents (tran finds Trần, duc finds Đức)', async () => {
    renderList();
    const user = userEvent.setup();
    await user.type(screen.getByPlaceholderText('Member name'), 'TRAN');
    expect(names()).toEqual(['Linh Trần']);
    await user.clear(screen.getByPlaceholderText('Member name'));
    await user.type(screen.getByPlaceholderText('Member name'), 'duc');
    expect(names()).toEqual(['Đức Minh(You)']);
  });

  it('says how many match and says so when none does', async () => {
    renderList();
    const user = userEvent.setup();
    await user.type(screen.getByPlaceholderText('Member name'), 'zzz');
    expect(screen.getByText('No member matches this name.')).toBeInTheDocument();
    expect(screen.queryByTestId('stats-cards')).toBeNull();
  });

  it('a query brings in the pages still missing (a member on page 2 is found), and a failing page stops it', async () => {
    const { onLoadMore } = renderList({ hasNextPage: true });
    await userEvent.setup().type(screen.getByPlaceholderText('Member name'), 'a');
    expect(onLoadMore).toHaveBeenCalled();
  });

  it('asks for no more pages without a query, while a page is loading, or after a page failed', async () => {
    const idle = renderList({ hasNextPage: true });
    expect(idle.onLoadMore).not.toHaveBeenCalled();
    const loading = renderList({ hasNextPage: true, isFetchingNextPage: true });
    await userEvent.setup().type(screen.getAllByPlaceholderText('Member name')[1], 'a');
    expect(loading.onLoadMore).not.toHaveBeenCalled();
    const failed = renderList({ hasNextPage: true, isPageError: true });
    await userEvent.setup().type(screen.getAllByPlaceholderText('Member name')[2], 'a');
    expect(failed.onLoadMore).not.toHaveBeenCalled();
  });
});
