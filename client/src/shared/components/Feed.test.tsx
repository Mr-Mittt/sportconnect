import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Post } from '@/features/feed/types';
import type { SportKey, SportProfile } from '@/shared/types/sport';
import { Feed } from './Feed';

const sportsByKey: Record<SportKey, SportProfile> = {
  football: { key: 'football', label: 'Football', iconUrl: '/images/sports/football.png', colorRamp: 'teal' },
  basketball: {
    key: 'basketball',
    label: 'Basketball',
    iconUrl: '/images/sports/basketball.png',
    colorRamp: 'coral',
  },
  tennis: { key: 'tennis', label: 'Tennis', iconUrl: '/images/sports/tennis.png', colorRamp: 'purple' },
};

class FakeIntersectionObserver {
  observe = vi.fn();
  disconnect = vi.fn();
  unobserve = vi.fn();
}

const makePost = (id: string, sportId: number | null, userFullName: string): Post => ({
  id,
  userId: 'someone-else',
  userFullName,
  userAvatarUrl: null,
  postType: 'USER_FEED',
  groupId: null,
  content: `${userFullName}'s post`,
  latitude: null,
  longitude: null,
  locationName: null,
  sportId,
  visibility: 'public',
  media: [],
  hashtags: [],
  previewComments: [],
  likeCount: 0,
  commentCount: 0,
  shareCount: 0,
  isLikedByCurrentUser: false,
  createdAt: new Date(Date.now() - 60 * 60 * 1000).toISOString(),
  updatedAt: new Date(Date.now() - 60 * 60 * 1000).toISOString(),
  broadcastEndTime: null,
});

const posts = [
  makePost('1', 5, 'Marcus'), // football (Soccer, id 5)
  makePost('2', 6, 'Priya'), // basketball
  makePost('3', 5, 'Hana'), // football
];

const noop = () => {};
const baseProps = {
  sportsByKey,
  currentUserId: 'someone-else',
  onToggleLike: noop,
  onHashtagClick: noop,
  onDeletePost: noop,
  onOpenComments: noop,
  onLoadMore: noop,
  hasMorePosts: false,
  isFetchingMorePosts: false,
  isLoading: false,
  isError: false,
  onRetry: noop,
  isLoadMoreError: false,
};

describe('Feed', () => {
  beforeEach(() => {
    vi.stubGlobal('IntersectionObserver', FakeIntersectionObserver);
  });

  it('shows all posts when activeSport is "all"', () => {
    render(<Feed {...baseProps} posts={posts} activeSport="all" />);
    expect(screen.getAllByRole('article')).toHaveLength(3);
  });

  it('filters posts by the active sport via the temporary sportId map', () => {
    render(<Feed {...baseProps} posts={posts} activeSport="football" />);
    expect(screen.getAllByRole('article')).toHaveLength(2);
    expect(screen.queryByText("Priya's post")).not.toBeInTheDocument();
  });

  it('renders the empty state for a sport with zero posts', () => {
    render(<Feed {...baseProps} posts={posts} activeSport="tennis" />);
    expect(screen.getByText('No posts yet for this sport.')).toBeInTheDocument();
    expect(screen.queryAllByRole('article')).toHaveLength(0);
  });

  // CLIENT-SESSION-42: with no All pill a sport is always selected; a sport whose posts are all on a later page shows nothing yet and must still be able to load it.
  it('an empty filtered list still offers Load more (and fires it from the button) while more pages exist', async () => {
    const onLoadMore = vi.fn();
    render(<Feed {...baseProps} posts={posts} activeSport="tennis" hasMorePosts onLoadMore={onLoadMore} />);
    expect(screen.queryAllByRole('article')).toHaveLength(0);
    await userEvent.setup().click(screen.getByRole('button', { name: 'Load more' }));
    expect(onLoadMore).toHaveBeenCalledTimes(1);
  });

  it('an empty filtered list on the last page has no Load more', () => {
    render(<Feed {...baseProps} posts={posts} activeSport="tennis" hasMorePosts={false} />);
    expect(screen.queryByRole('button', { name: 'Load more' })).toBeNull();
  });

  it('a post with no sport shows under a sport pill only when showSportless is set', () => {
    const withNone = [...posts, makePost('9', null, 'Casey')];
    const { rerender } = render(<Feed {...baseProps} posts={withNone} activeSport="basketball" />);
    expect(screen.getAllByRole('article')).toHaveLength(1);
    rerender(<Feed {...baseProps} posts={withNone} activeSport="basketball" showSportless />);
    expect(screen.getAllByRole('article')).toHaveLength(2);
  });

  // B28: the server stamps the group's sport on a group's system post, so it passes the sport filter like any group post; one with no sport (how they were written before) is hidden under a pill.
  it('a GROUP_SYSTEM post that carries the group sport shows under that sport pill and under "all", and one with no sport does not', () => {
    const system = (id: string, sportId: number | null): Post => ({
      ...makePost(id, sportId, 'Owner'),
      postType: 'GROUP_SYSTEM',
      groupId: 7,
    });
    const withSport = [...posts, system('20', 6)];
    const { rerender } = render(<Feed {...baseProps} posts={withSport} activeSport="basketball" />);
    expect(screen.getAllByRole('article')).toHaveLength(2); // Priya's basketball post + the system post
    rerender(<Feed {...baseProps} posts={withSport} activeSport="all" />);
    expect(screen.getAllByRole('article')).toHaveLength(4);
    rerender(<Feed {...baseProps} posts={[...posts, system('21', null)]} activeSport="basketball" />);
    expect(screen.getAllByRole('article')).toHaveLength(1); // only Priya's: the sport-less system post is hidden
  });

  it('renders loading skeletons while isLoading (not the empty-state message)', () => {
    render(<Feed {...baseProps} posts={[]} activeSport="all" isLoading />);
    expect(screen.queryByText('No posts yet for this sport.')).not.toBeInTheDocument();
    expect(screen.queryAllByRole('article')).toHaveLength(0);
  });

  it('renders an error state with a retry action while isError, not the empty-state message', async () => {
    const user = userEvent.setup();
    const onRetry = vi.fn();
    render(<Feed {...baseProps} posts={[]} activeSport="all" isError onRetry={onRetry} />);
    expect(screen.queryByText('No posts yet for this sport.')).not.toBeInTheDocument();
    expect(screen.getByText("Couldn't load posts.")).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Retry' }));
    expect(onRetry).toHaveBeenCalled();
  });

  it('shows a retry affordance in place of the load-more button when isLoadMoreError, keeping already-loaded posts visible', async () => {
    const user = userEvent.setup();
    const onLoadMore = vi.fn();
    render(
      <Feed
        {...baseProps}
        posts={posts}
        activeSport="all"
        hasMorePosts
        isLoadMoreError
        onLoadMore={onLoadMore}
      />,
    );
    expect(screen.getAllByRole('article')).toHaveLength(3);
    expect(screen.getByText("Couldn't load more posts.")).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Load more' })).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Retry' }));
    expect(onLoadMore).toHaveBeenCalledTimes(1);
  });

  it('shows a "Load more" button when hasMorePosts, calling onLoadMore on click', async () => {
    const user = userEvent.setup();
    const onLoadMore = vi.fn();
    render(
      <Feed {...baseProps} posts={posts} activeSport="all" hasMorePosts onLoadMore={onLoadMore} />,
    );
    const button = screen.getByRole('button', { name: 'Load more' });
    await user.click(button);
    expect(onLoadMore).toHaveBeenCalledTimes(1);
  });

  it('disables the load-more button and shows a loading label while fetching the next page', () => {
    render(<Feed {...baseProps} posts={posts} activeSport="all" hasMorePosts isFetchingMorePosts />);
    const button = screen.getByRole('button', { name: 'Loading…' });
    expect(button).toBeDisabled();
  });

  it('does not render a load-more button when there is no next page', () => {
    render(<Feed {...baseProps} posts={posts} activeSport="all" hasMorePosts={false} />);
    expect(screen.queryByRole('button', { name: /load more/i })).not.toBeInTheDocument();
  });

  it('resolves each post’s sport badge via the real sportId, not a mock sport field', () => {
    render(<Feed {...baseProps} posts={posts} activeSport="all" />);
    expect(screen.getAllByText('Football')).toHaveLength(2);
    expect(screen.getAllByText('Basketball')).toHaveLength(1);
  });

  it('hides every post\'s sport badge when showSportBadge is false (Groups page, one sport selected)', () => {
    render(<Feed {...baseProps} posts={posts} activeSport="all" showSportBadge={false} />);
    expect(screen.queryByText('Football')).not.toBeInTheDocument();
    expect(screen.queryByText('Basketball')).not.toBeInTheDocument();
  });

  it('resolves each group post\'s "username > groupname" via groupsById (Home Feed / Groups "All")', () => {
    const groupPost: Post = { ...posts[0], postType: 'GROUP_POST', groupId: 42 };
    render(
      <Feed
        {...baseProps}
        posts={[groupPost]}
        activeSport="all"
        groupsById={{ 42: { groupName: '1st Football', sportId: 5 } }}
      />,
    );
    expect(screen.getByText('1st Football')).toBeInTheDocument();
  });

  it('calls onGroupClick with (groupId, sportId) when the group name link is clicked', async () => {
    const user = userEvent.setup();
    const onGroupClick = vi.fn();
    const groupPost: Post = { ...posts[0], postType: 'GROUP_POST', groupId: 42 };
    render(
      <Feed
        {...baseProps}
        posts={[groupPost]}
        activeSport="all"
        groupsById={{ 42: { groupName: '1st Football', sportId: 5 } }}
        onGroupClick={onGroupClick}
      />,
    );
    await user.click(screen.getByRole('button', { name: '1st Football' }));
    expect(onGroupClick).toHaveBeenCalledWith(42, 5);
  });

  it('omits the group name when showGroupName is false (a specific group\'s own feed)', () => {
    const groupPost: Post = { ...posts[0], postType: 'GROUP_POST', groupId: 42 };
    render(
      <Feed
        {...baseProps}
        posts={[groupPost]}
        activeSport="all"
        groupsById={{ 42: { groupName: '1st Football', sportId: 5 } }}
        showGroupName={false}
      />,
    );
    expect(screen.queryByText('1st Football')).not.toBeInTheDocument();
  });
});
