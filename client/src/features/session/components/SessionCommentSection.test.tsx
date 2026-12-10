import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import type { Comment } from '@/features/feed/types';
import { SessionCommentSection } from './SessionCommentSection';

function makeComment(overrides: Partial<Comment> = {}): Comment {
  return {
    id: 1,
    postId: '1',
    commentType: 'USER',
    userId: 'user-marcus',
    userFullName: 'Marcus Lee',
    userAvatarUrl: null,
    content: 'What time are we meeting?',
    parentCommentId: null,
    likeCount: 1,
    replyCount: 0,
    isLikedByCurrentUser: false,
    replies: [],
    createdAt: new Date(Date.now() - 60 * 60 * 1000).toISOString(),
    updatedAt: new Date(Date.now() - 60 * 60 * 1000).toISOString(),
    ...overrides,
  };
}

const noop = () => {};
const baseProps = {
  currentUserId: 'user-marcus',
  currentUser: { fullName: 'Marcus Lee', avatarUrl: null },
  onAddComment: noop,
  comments: [] as Comment[],
  isLoading: false,
  isError: false,
  isForbidden: false,
  hasMore: false,
  isFetchingMore: false,
  onFetchMore: noop,
  onAddReply: noop,
  isPosting: false,
  onDeleteComment: noop,
  onToggleCommentLike: noop,
};

describe('SessionCommentSection', () => {
  it('renders nothing when isForbidden', () => {
    const { container } = render(<SessionCommentSection {...baseProps} isForbidden />);
    expect(container).toBeEmptyDOMElement();
  });

  it('starts the thread with the composer, above the first comment (owner, 2026-11-14)', () => {
    render(<SessionCommentSection {...baseProps} comments={[makeComment()]} />);
    const input = screen.getByRole('textbox', { name: 'Add a comment' });
    expect(
      input.compareDocumentPosition(screen.getByText('What time are we meeting?')) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  });

  it('draws a stored tag as a chip and offers the people to the reply box (CLIENT-GL-50)', async () => {
    const user = userEvent.setup();
    const id = '123e4567-e89b-12d3-a456-426614174000';
    const mentionSource = {
      options: [{ id, name: 'Priya Shah', label: 'Priya Shah', avatarUrl: null }],
      onQueryChange: noop,
    };
    render(
      <SessionCommentSection
        {...baseProps}
        currentUserId="someone-else"
        mentionSource={mentionSource}
        comments={[makeComment({ content: `See you @[Priya Shah](${id})` })]}
      />,
    );
    expect(screen.getByRole('img', { name: 'Mention: Priya Shah' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Reply' }));
    await user.type(screen.getByRole('textbox', { name: 'Reply to Marcus Lee' }), '@Pr');
    expect(screen.getByRole('listbox', { name: 'People you can tag' })).toBeInTheDocument();
  });

  it('shows the empty state for a thread with zero comments', () => {
    render(<SessionCommentSection {...baseProps} />);
    expect(screen.getByText('No comments yet. Be the first to comment!')).toBeInTheDocument();
  });

  it('shows a loading state while isLoading', () => {
    render(<SessionCommentSection {...baseProps} isLoading />);
    expect(screen.getByText('Loading comments…')).toBeInTheDocument();
    expect(screen.queryByText('No comments yet. Be the first to comment!')).not.toBeInTheDocument();
  });

  it('shows an error message when isError', () => {
    render(<SessionCommentSection {...baseProps} isError />);
    expect(screen.getByText("Couldn't load comments.")).toBeInTheDocument();
  });

  it('renders comments, including nested replies, as plain text (no hashtag linking)', () => {
    render(
      <SessionCommentSection
        {...baseProps}
        comments={[
          makeComment({
            content: 'Bring your own #paddle',
            replies: [
              makeComment({
                id: 2,
                userFullName: 'Priya Shah',
                content: 'Agreed!',
                parentCommentId: 1,
              }),
            ],
          }),
        ]}
      />,
    );
    expect(screen.getByText('Agreed!')).toBeInTheDocument();
    expect(screen.getByText('Bring your own #paddle')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '#paddle' })).not.toBeInTheDocument();
  });

  it('shows "View more comments" when hasMore, calling onFetchMore on click', async () => {
    const user = userEvent.setup();
    const onFetchMore = vi.fn();
    render(
      <SessionCommentSection
        {...baseProps}
        comments={[makeComment()]}
        hasMore
        onFetchMore={onFetchMore}
      />,
    );
    await user.click(screen.getByRole('button', { name: 'View more comments' }));
    expect(onFetchMore).toHaveBeenCalledTimes(1);
  });

  it('reply/delete/like on a comment call through to their handlers', async () => {
    const user = userEvent.setup();
    const onToggleCommentLike = vi.fn();
    const onDeleteComment = vi.fn();
    const comment = makeComment();
    render(
      <SessionCommentSection
        {...baseProps}
        comments={[comment]}
        onToggleCommentLike={onToggleCommentLike}
        onDeleteComment={onDeleteComment}
      />,
    );
    await user.click(screen.getByRole('button', { name: 'Like comment' }));
    expect(onToggleCommentLike).toHaveBeenCalledWith(comment);

    await user.click(screen.getByRole('button', { name: 'Comment options' }));
    await user.click(await screen.findByText('Delete'));
    expect(onDeleteComment).toHaveBeenCalledWith(comment);
  });

  it('submits a reply via the reply box', async () => {
    const user = userEvent.setup();
    const onAddReply = vi.fn();
    const comment = makeComment();
    render(<SessionCommentSection {...baseProps} comments={[comment]} onAddReply={onAddReply} />);
    await user.click(screen.getByRole('button', { name: 'Reply' }));
    await user.type(
      screen.getByRole('textbox', { name: `Reply to ${comment.userFullName}` }),
      'Sounds good',
    );
    // CLIENT-SESSION-10: the main composer moved out of this component (now `SessionCommentComposer`,
    // rendered by SessionDetailModal) — the reply box's own "Post" is the only one here now.
    await user.click(screen.getByRole('button', { name: 'Post' }));
    expect(onAddReply).toHaveBeenCalledWith(comment.id, 'Sounds good');
  });

  it('renders no visible "Discussion" text — the section is named via aria-label only', () => {
    render(<SessionCommentSection {...baseProps} />);
    expect(screen.queryByText('Discussion')).not.toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Discussion' })).toBeInTheDocument();
  });

  // CLIENT-SESSION-13. A session that has started but has no human comments is a real and
  // probably common state — the thread must show its system entries, not the empty copy.
  // This works because system entries *are* comments (so `comments.length === 0` is false),
  // but that's an implicit consequence worth pinning down: an implementation that filtered
  // system entries out before the length check would silently regress it.
  it('renders a system-only thread rather than the empty state', () => {
    const systemComment = makeComment({
      id: 9,
      commentType: 'SESSION_SYSTEM',
      content: 'The session has started',
    });
    render(<SessionCommentSection {...baseProps} comments={[systemComment]} />);
    expect(screen.getByText('The session has started')).toBeInTheDocument();
    expect(screen.queryByText('No comments yet. Be the first to comment!')).not.toBeInTheDocument();
  });

  it('renders a mixed thread with both kinds in order', () => {
    const userComment = makeComment({ id: 1, content: 'What time are we meeting?' });
    const systemComment = makeComment({
      id: 2,
      commentType: 'SESSION_SYSTEM',
      content: 'Priya Shah joined the session',
    });
    render(<SessionCommentSection {...baseProps} comments={[userComment, systemComment]} />);
    expect(screen.getByText('What time are we meeting?')).toBeInTheDocument();
    expect(screen.getByText('Priya Shah joined the session')).toBeInTheDocument();
    // Only the user comment carries affordances.
    expect(screen.getAllByRole('button', { name: /like comment/i })).toHaveLength(1);
  });

  describe('CLIENT-SESSION-79: runs of system comments', () => {
    const system = (id: number, content: string, minute: number) =>
      makeComment({
        id,
        commentType: 'SESSION_SYSTEM',
        content,
        createdAt: `2026-12-01T10:0${minute}:00Z`,
      });
    const run = [
      system(4, 'Dan joined the session', 4),
      system(3, 'Cara joined the session', 3),
      system(2, 'Bob joined the session', 2),
    ];
    // The dialog body is the scroll container the section listens to.
    const inBody = (ui: React.ReactElement) => render(<div data-thread-scroll>{ui}</div>);

    it('shows two or more consecutive system comments as one block: the newest comment and the count hidden behind it', () => {
      inBody(<SessionCommentSection {...baseProps} comments={run} />);
      const block = screen.getByTestId('system-run');
      expect(block).toHaveTextContent('Dan joined the session (+2)');
      expect(screen.queryByText('Cara joined the session')).not.toBeInTheDocument();
      expect(screen.queryByText('Bob joined the session')).not.toBeInTheDocument();
    });

    it('a single system comment is shown as it is, with no block', () => {
      inBody(<SessionCommentSection {...baseProps} comments={[run[0]]} />);
      expect(screen.queryByTestId('system-run')).not.toBeInTheDocument();
      expect(screen.getByText('Dan joined the session')).toBeInTheDocument();
    });

    it('a click expands the run, and any scroll of the thread collapses it again', () => {
      const { container } = inBody(<SessionCommentSection {...baseProps} comments={run} />);
      fireEvent.click(screen.getByTestId('system-run'));
      expect(screen.queryByTestId('system-run')).not.toBeInTheDocument();
      expect(screen.getByText('Cara joined the session')).toBeInTheDocument();
      expect(screen.getByText('Bob joined the session')).toBeInTheDocument();
      // the scroll the click itself causes is ignored for a moment
      const body = container.querySelector('[data-thread-scroll]') as HTMLElement;
      const now = vi.spyOn(Date, 'now').mockReturnValue(Date.now() + 1000);
      fireEvent.scroll(body);
      now.mockRestore();
      expect(screen.getByTestId('system-run')).toHaveTextContent('Dan joined the session (+2)');
    });

    it('does not collapse on a scroll right after the click (the click grows the content)', () => {
      const { container } = inBody(<SessionCommentSection {...baseProps} comments={run} />);
      fireEvent.click(screen.getByTestId('system-run'));
      fireEvent.scroll(container.querySelector('[data-thread-scroll]') as HTMLElement);
      expect(screen.queryByTestId('system-run')).not.toBeInTheDocument();
    });

    it('a new system comment joins an expanded run, which stays expanded; a collapsed run shows it as the label', () => {
      const { rerender } = inBody(<SessionCommentSection {...baseProps} comments={run} />);
      const joined = [system(5, 'Eve joined the session', 5), ...run];
      rerender(
        <div data-thread-scroll>
          <SessionCommentSection {...baseProps} comments={joined} />
        </div>,
      );
      expect(screen.getByTestId('system-run')).toHaveTextContent('Eve joined the session (+3)');
      fireEvent.click(screen.getByTestId('system-run'));
      rerender(
        <div data-thread-scroll>
          <SessionCommentSection {...baseProps} comments={[system(6, 'Fay joined the session', 6), ...joined]} />
        </div>,
      );
      expect(screen.queryByTestId('system-run')).not.toBeInTheDocument();
      expect(screen.getByText('Fay joined the session')).toBeInTheDocument();
      expect(screen.getByText('Bob joined the session')).toBeInTheDocument();
    });

    it('a user comment between system comments keeps them apart: no run', () => {
      const comments = [
        system(4, 'Dan joined the session', 4),
        makeComment({ id: 3, content: 'See you there' }),
        system(2, 'Bob joined the session', 2),
      ];
      inBody(<SessionCommentSection {...baseProps} comments={comments} />);
      expect(screen.queryByTestId('system-run')).not.toBeInTheDocument();
    });
  });

  describe('CLIENT-SESSION-79: composer scroll', () => {
    function mountWithRects(rects: { body: [number, number]; composer: [number, number]; canScroll: boolean }) {
      const scrollBy = vi.fn();
      const { container } = render(
        <div data-thread-scroll>
          <SessionCommentSection {...baseProps} comments={[makeComment()]} />
        </div>,
      );
      const body = container.querySelector('[data-thread-scroll]') as HTMLElement;
      body.getBoundingClientRect = () => ({ top: rects.body[0], height: rects.body[1] }) as DOMRect;
      Object.defineProperty(body, 'scrollHeight', { value: rects.canScroll ? 1000 : 400, configurable: true });
      Object.defineProperty(body, 'clientHeight', { value: 400, configurable: true });
      body.scrollBy = scrollBy as unknown as typeof body.scrollBy;
      const input = screen.getByRole('textbox', { name: 'Add a comment' });
      // the composer's own wrapper (a direct child of the section) is what listens for the focus
      const wrapper = (Array.from(container.querySelectorAll('section > div')) as HTMLElement[]).find((el) =>
        el.contains(input),
      ) as HTMLElement;
      wrapper.getBoundingClientRect = () => ({ top: rects.composer[0], height: rects.composer[1] }) as DOMRect;
      return { scrollBy, input };
    }

    it('focusing the composer in the lower half scrolls the dialog so it ends up near the middle', async () => {
      const { scrollBy, input } = mountWithRects({ body: [100, 400], composer: [430, 40], canScroll: true });
      await userEvent.setup().click(input);
      expect(scrollBy).toHaveBeenCalledWith({ top: 150, behavior: 'smooth' });
    });

    it('does nothing when the composer is in the upper half, or when there is nothing to scroll', async () => {
      const upper = mountWithRects({ body: [100, 400], composer: [150, 40], canScroll: true });
      await userEvent.setup().click(upper.input);
      expect(upper.scrollBy).not.toHaveBeenCalled();
    });

    it('does nothing when the dialog cannot scroll', async () => {
      const flat = mountWithRects({ body: [100, 400], composer: [430, 40], canScroll: false });
      await userEvent.setup().click(flat.input);
      expect(flat.scrollBy).not.toHaveBeenCalled();
    });

    it('skips the focus the modal gives the composer by itself when it opens, but not a focus by the user', () => {
      const scrollBy = vi.fn();
      // The layout is set before the render: the composer takes its focus on mount.
      const rect = vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
        return (this.hasAttribute('data-thread-scroll') ? { top: 100, height: 400 } : { top: 430, height: 40 }) as DOMRect;
      });
      const scrollHeight = vi.spyOn(HTMLElement.prototype, 'scrollHeight', 'get').mockReturnValue(1000);
      const clientHeight = vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(400);
      HTMLElement.prototype.scrollBy = scrollBy as unknown as typeof HTMLElement.prototype.scrollBy;
      try {
        render(
          <div data-thread-scroll>
            <SessionCommentSection {...baseProps} comments={[makeComment()]} composerFocusRef={{ current: null }} />
          </div>,
        );
        const input = screen.getByRole('textbox', { name: 'Add a comment' });
        expect(input).toHaveFocus();
        expect(scrollBy).not.toHaveBeenCalled();
        // the next focus is the user's own: it scrolls
        input.blur();
        input.focus();
        expect(scrollBy).toHaveBeenCalledTimes(1);
      } finally {
        rect.mockRestore();
        scrollHeight.mockRestore();
        clientHeight.mockRestore();
        // @ts-expect-error jsdom has no scrollBy; the test installed one
        delete HTMLElement.prototype.scrollBy;
      }
    });
  });
});
