import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import type { SuggestedGroup } from '@/features/feed/types';
import type { SportKey, SportProfile } from '@/shared/types/sport';
import type { SuggestedGroupsViewModel } from './SuggestedGroupsList';
import { SuggestedGroupsSection } from './SuggestedGroupsSection';

vi.mock('@/shared/hooks/usePlaceName', () => ({ usePlaceName: () => 'Vietnam - Hanoi' }));

const sportsByKey = {
  football: { key: 'football', label: 'Football', iconUrl: '', colorRamp: 'teal' },
} as Record<SportKey, SportProfile>;

function suggested(id: number, overrides: Partial<SuggestedGroup> = {}): SuggestedGroup {
  return {
    id,
    sportId: 5,
    groupName: `Group ${id}`,
    avatarUrl: null,
    memberCount: 3,
    countryId: 1,
    regionId: 101,
    broadcastContent: null,
    ...overrides,
  };
}

function model(overrides: Partial<SuggestedGroupsViewModel> = {}): SuggestedGroupsViewModel {
  return {
    groups: [],
    isLoading: false,
    isError: false,
    onRetry: vi.fn(),
    hasMore: false,
    onLoadMore: vi.fn(),
    isLoadingMore: false,
    isLoadMoreError: false,
    requestingGroupName: null,
    onAskToJoin: vi.fn(),
    ...overrides,
  };
}

describe('SuggestedGroupsSection', () => {
  it('renders nothing when there is nothing to show', () => {
    const { container } = render(
      <SuggestedGroupsSection suggestions={model()} sportsByKey={sportsByKey} />,
    );
    expect(container).toBeEmptyDOMElement();
  });

  it('shows the heading and a card per group, in the given order', () => {
    render(
      <SuggestedGroupsSection
        suggestions={model({ groups: [suggested(2), suggested(1)] })}
        sportsByKey={sportsByKey}
      />,
    );
    const section = screen.getByRole('region', { name: 'Groups you may want to join' });
    expect(
      within(section)
        .getAllByRole('heading', { level: 3 })
        .map((h) => h.textContent),
    ).toEqual(['Group 2', 'Group 1']);
  });

  it("shows the title as a centered hint (the app hint style), not a heading", () => {
    render(<SuggestedGroupsSection suggestions={model({ groups: [suggested(1)] })} sportsByKey={sportsByKey} />);
    const hint = screen.getByText('Groups you may want to join');
    expect(hint.tagName).toBe('P');
    expect(hint).toHaveClass('text-center', 'text-text-muted');
    expect(screen.queryByRole('heading', { name: 'Groups you may want to join' })).not.toBeInTheDocument();
  });

  it('shows skeletons while loading, with the hint, and no cards', () => {
    render(
      <SuggestedGroupsSection suggestions={model({ isLoading: true })} sportsByKey={sportsByKey} />,
    );
    expect(screen.getByText('Groups you may want to join')).toBeInTheDocument();
    expect(screen.queryByRole('article')).not.toBeInTheDocument();
  });

  it('shows an inline error with Retry when the first load failed', async () => {
    const user = userEvent.setup();
    const onRetry = vi.fn();
    render(
      <SuggestedGroupsSection
        suggestions={model({ isError: true, onRetry })}
        sportsByKey={sportsByKey}
      />,
    );
    expect(screen.getByRole('alert')).toHaveTextContent("Couldn't load suggested groups.");
    await user.click(screen.getByRole('button', { name: 'Retry' }));
    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  it('Ask to join on a card passes up that group name; only the requesting card is disabled', async () => {
    const user = userEvent.setup();
    const onAskToJoin = vi.fn();
    render(
      <SuggestedGroupsSection
        suggestions={model({
          groups: [suggested(1), suggested(2)],
          onAskToJoin,
          requestingGroupName: 'Group 2',
        })}
        sportsByKey={sportsByKey}
      />,
    );
    expect(screen.getByRole('button', { name: 'Ask to join Group 2' })).toBeDisabled();
    await user.click(screen.getByRole('button', { name: 'Ask to join Group 1' }));
    expect(onAskToJoin).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ id: 1, groupName: 'Group 1', sportId: 5 }));
  });

  it('shows Load more only while there is a next page, and calls it', async () => {
    const user = userEvent.setup();
    const onLoadMore = vi.fn();
    const { rerender } = render(
      <SuggestedGroupsSection
        suggestions={model({ groups: [suggested(1)], hasMore: true, onLoadMore })}
        sportsByKey={sportsByKey}
      />,
    );
    await user.click(screen.getByRole('button', { name: 'Load more' }));
    expect(onLoadMore).toHaveBeenCalledTimes(1);

    rerender(
      <SuggestedGroupsSection
        suggestions={model({ groups: [suggested(1)], hasMore: false })}
        sportsByKey={sportsByKey}
      />,
    );
    expect(screen.queryByRole('button', { name: 'Load more' })).not.toBeInTheDocument();
  });

  it('disables Load more while the next page loads', () => {
    render(
      <SuggestedGroupsSection
        suggestions={model({ groups: [suggested(1)], hasMore: true, isLoadingMore: true })}
        sportsByKey={sportsByKey}
      />,
    );
    expect(screen.getByRole('button', { name: 'Load more' })).toBeDisabled();
  });

  it('a failed Load more keeps the groups already shown and offers its own Retry instead of Load more', async () => {
    const user = userEvent.setup();
    const onLoadMore = vi.fn();
    render(
      <SuggestedGroupsSection
        suggestions={model({
          groups: [suggested(1)],
          hasMore: true,
          isLoadMoreError: true,
          onLoadMore,
        })}
        sportsByKey={sportsByKey}
      />,
    );
    expect(screen.getByRole('heading', { name: 'Group 1' })).toBeInTheDocument();
    expect(screen.getByRole('alert')).toHaveTextContent("Couldn't load more groups.");
    expect(screen.queryByRole('button', { name: 'Load more' })).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Retry' }));
    expect(onLoadMore).toHaveBeenCalledTimes(1);
  });
});
