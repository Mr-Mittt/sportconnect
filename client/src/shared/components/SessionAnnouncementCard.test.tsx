import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import type { Post } from '@/features/feed/types';
import { Feed } from './Feed';
import { SessionAnnouncementCard } from './SessionAnnouncementCard';

const announcement: Post = {
  id: '9',
  userId: 'host-1',
  userFullName: 'Linh Tran',
  userAvatarUrl: null,
  postType: 'SESSION_ANNOUNCEMENT',
  groupId: null,
  content: 'New session: Friday doubles',
  latitude: null,
  longitude: null,
  locationName: null,
  sportId: 5,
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
  systemCode: 'SESSION_ANNOUNCED',
  systemParams: { sessionId: '42', title: 'Friday doubles' },
};

describe('SessionAnnouncementCard', () => {
  it('shows the host and the title sentence, with no options, like or comment, and keeps copy link', () => {
    render(
      <SessionAnnouncementCard
        post={announcement}

        sessionId={42}
        onOpenSession={vi.fn()}
      />,
    );
    expect(screen.getByText('Linh Tran')).toBeInTheDocument();
    expect(screen.getByText('New session: Friday doubles')).toBeInTheDocument();
    expect(screen.queryByLabelText('Post options')).not.toBeInTheDocument();
    expect(screen.queryByLabelText('Like')).not.toBeInTheDocument();
    expect(screen.queryByLabelText('View comments')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: /copy/i })).toBeInTheDocument();
  });

  it('opens the session on click, even for the host (no options menu)', async () => {
    const onOpenSession = vi.fn();
    render(
      <SessionAnnouncementCard
        post={{ ...announcement, userId: 'me' }}

        sessionId={42}
        onOpenSession={onOpenSession}
      />,
    );
    await userEvent.click(screen.getByRole('button', { name: 'Open session: Friday doubles' }));
    expect(onOpenSession).toHaveBeenCalledWith(42);
    expect(screen.queryByLabelText('Post options')).not.toBeInTheDocument();
  });

  it('falls back to the stored English content when the title param is missing', () => {
    render(
      <SessionAnnouncementCard
        post={{ ...announcement, systemParams: { sessionId: '42' } }}

        sessionId={42}
        onOpenSession={vi.fn()}
      />,
    );
    expect(screen.getByText('New session: Friday doubles')).toBeInTheDocument();
  });
});

describe('Feed with a SESSION_ANNOUNCEMENT post', () => {
  class FakeIntersectionObserver {
    observe = vi.fn();
    disconnect = vi.fn();
    unobserve = vi.fn();
  }
  const props = {
    sportsByKey: {} as never,
    currentUserId: 'me',
    onToggleLike: () => {},
    onHashtagClick: () => {},
    onDeletePost: () => {},
    onOpenComments: () => {},
    hasMorePosts: false,
    isFetchingMorePosts: false,
    onLoadMore: () => {},
    isLoading: false,
    isError: false,
    onRetry: () => {},
    isLoadMoreError: false,
    activeSport: 'football' as const,
    showSportless: true,
  };

  it('renders the card when a session handler is given and a plain post card when not', () => {
    vi.stubGlobal('IntersectionObserver', FakeIntersectionObserver);
    const { rerender } = render(<Feed {...props} posts={[announcement]} onOpenSession={vi.fn()} />);
    expect(
      screen.getByRole('button', { name: 'Open session: Friday doubles' }),
    ).toBeInTheDocument();
    expect(screen.queryByLabelText('Like')).not.toBeInTheDocument();
    rerender(<Feed {...props} posts={[announcement]} />);
    expect(
      screen.queryByRole('button', { name: 'Open session: Friday doubles' }),
    ).not.toBeInTheDocument();
    expect(screen.getByLabelText('Like')).toBeInTheDocument();
  });

  it('shows a plain post card when the session id is not a number', () => {
    vi.stubGlobal('IntersectionObserver', FakeIntersectionObserver);
    const bad = { ...announcement, systemParams: { sessionId: 'abc', title: 'x' } };
    render(<Feed {...props} posts={[bad]} onOpenSession={vi.fn()} />);
    expect(screen.getByLabelText('Like')).toBeInTheDocument();
  });

  it('keeps any other post type as a plain post card, even with a sessionId param', () => {
    vi.stubGlobal('IntersectionObserver', FakeIntersectionObserver);
    const other = { ...announcement, postType: 'GROUP_SYSTEM' as const };
    render(<Feed {...props} posts={[other]} onOpenSession={vi.fn()} />);
    expect(screen.getByLabelText('Like')).toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: 'Open session: Friday doubles' }),
    ).not.toBeInTheDocument();
  });
});
