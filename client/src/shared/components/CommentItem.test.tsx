import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Comment } from '@/features/feed/types';
import { CommentItem } from './CommentItem';

function makeComment(overrides: Partial<Comment> = {}): Comment {
  return {
    id: 1,
    postId: '1',
    commentType: 'USER',
    userId: 'user-marcus',
    userFullName: 'Marcus Lee',
    userAvatarUrl: null,
    content: 'Great session!',
    parentCommentId: null,
    likeCount: 2,
    replyCount: 0,
    isLikedByCurrentUser: false,
    replies: [],
    createdAt: new Date(Date.now() - 60 * 60 * 1000).toISOString(),
    updatedAt: new Date(Date.now() - 60 * 60 * 1000).toISOString(),
    ...overrides,
  };
}

const noop = () => {};

describe('CommentItem', () => {
  it('renders author, relative time, content, and initials', () => {
    render(
      <CommentItem
        comment={makeComment()}
        currentUserId="someone-else"
        onToggleLike={noop}
        onDelete={noop}
        onReply={noop}
        isSubmittingReply={false}
        onHashtagClick={noop}
      />,
    );
    expect(screen.getByText('Marcus Lee')).toBeInTheDocument();
    expect(screen.getByText('1h ago')).toBeInTheDocument();
    expect(screen.getByText('Great session!')).toBeInTheDocument();
    expect(screen.getByText('ML')).toBeInTheDocument();
  });

  it('like button reports the comment and reflects liked state from props', async () => {
    const user = userEvent.setup();
    const onToggleLike = vi.fn();
    const comment = makeComment();
    render(
      <CommentItem
        comment={comment}
        currentUserId="someone-else"
        onToggleLike={onToggleLike}
        onDelete={noop}
        onReply={noop}
        isSubmittingReply={false}
        onHashtagClick={noop}
      />,
    );
    const likeButton = screen.getByRole('button', { name: 'Like comment' });
    expect(likeButton).toHaveTextContent('2');
    await user.click(likeButton);
    expect(onToggleLike).toHaveBeenCalledWith(comment);
  });

  it('shows the "..." options menu only for the caller’s own comment', () => {
    const { rerender } = render(
      <CommentItem
        comment={makeComment({ userId: 'someone-else' })}
        currentUserId="user-marcus"
        onToggleLike={noop}
        onDelete={noop}
        onReply={noop}
        isSubmittingReply={false}
        onHashtagClick={noop}
      />,
    );
    expect(screen.queryByRole('button', { name: 'Comment options' })).not.toBeInTheDocument();

    rerender(
      <CommentItem
        comment={makeComment({ userId: 'user-marcus' })}
        currentUserId="user-marcus"
        onToggleLike={noop}
        onDelete={noop}
        onReply={noop}
        isSubmittingReply={false}
        onHashtagClick={noop}
      />,
    );
    expect(screen.getByRole('button', { name: 'Comment options' })).toBeInTheDocument();
  });

  it('options menu: Delete reports the comment, and there is no Edit item (no backend endpoint yet)', async () => {
    const user = userEvent.setup();
    const onDelete = vi.fn();
    const comment = makeComment({ userId: 'user-marcus' });
    render(
      <CommentItem
        comment={comment}
        currentUserId="user-marcus"
        onToggleLike={noop}
        onDelete={onDelete}
        onReply={noop}
        isSubmittingReply={false}
        onHashtagClick={noop}
      />,
    );
    await user.click(screen.getByRole('button', { name: 'Comment options' }));

    // No Edit item while no API edits a comment (CLIENT-SESSION-79): Delete is the only action.
    expect(await screen.findByText('Delete')).toBeInTheDocument();
    expect(screen.queryByText('Edit')).not.toBeInTheDocument();

    await user.click(screen.getByText('Delete'));
    expect(onDelete).toHaveBeenCalledWith(comment);
  });

  it('shows Reply for a root comment and opens/submits a reply composer', async () => {
    const user = userEvent.setup();
    const onReply = vi.fn();
    render(
      <CommentItem
        comment={makeComment({ id: 5 })}
        currentUserId="someone-else"
        onToggleLike={noop}
        onDelete={noop}
        onReply={onReply}
        isSubmittingReply={false}
        onHashtagClick={noop}
      />,
    );
    await user.click(screen.getByRole('button', { name: 'Reply' }));
    const input = screen.getByRole('textbox', { name: 'Reply to Marcus Lee' });
    await user.type(input, 'Nice one!');
    await user.click(screen.getByRole('button', { name: 'Post' }));
    expect(onReply).toHaveBeenCalledWith(5, 'Nice one!');
  });

  describe('the reply composer', () => {
    const box = () => screen.queryByRole('textbox', { name: 'Reply to Marcus Lee' });

    it('opens focused and shows the current user avatar', async () => {
      const user = userEvent.setup();
      render(
        <CommentItem
          comment={makeComment({ id: 5 })}
          currentUserId="someone-else"
          currentUser={{ fullName: 'Priya Shah', avatarUrl: null }}
          onToggleLike={noop}
          onDelete={noop}
          onReply={noop}
          isSubmittingReply={false}
          onHashtagClick={noop}
        />,
      );
      await user.click(screen.getByRole('button', { name: 'Reply' }));
      expect(box()).toHaveFocus();
      expect(screen.getByText('PS')).toBeInTheDocument();
    });

    it('closes when focus leaves it before anything was typed', async () => {
      const user = userEvent.setup();
      render(
        <CommentItem
          comment={makeComment({ id: 5 })}
          currentUserId="someone-else"
          currentUser={{ fullName: 'Priya Shah', avatarUrl: null }}
          onToggleLike={noop}
          onDelete={noop}
          onReply={noop}
          isSubmittingReply={false}
          onHashtagClick={noop}
        />,
      );
      await user.click(screen.getByRole('button', { name: 'Reply' }));
      await user.click(document.body);
      expect(box()).toBeNull();
    });

    it('stays open after leaving it once something was typed, even when it was cleared again', async () => {
      const user = userEvent.setup();
      render(
        <CommentItem
          comment={makeComment({ id: 5 })}
          currentUserId="someone-else"
          currentUser={{ fullName: 'Priya Shah', avatarUrl: null }}
          onToggleLike={noop}
          onDelete={noop}
          onReply={noop}
          isSubmittingReply={false}
          onHashtagClick={noop}
        />,
      );
      await user.click(screen.getByRole('button', { name: 'Reply' }));
      await user.type(box() as HTMLElement, 'a');
      await user.clear(box() as HTMLElement);
      await user.click(document.body);
      expect(box()).not.toBeNull();
    });

    it('has a red X that closes it while empty, and the send button once there is text', async () => {
      const user = userEvent.setup();
      render(
        <CommentItem
          comment={makeComment({ id: 5 })}
          currentUserId="someone-else"
          currentUser={{ fullName: 'Priya Shah', avatarUrl: null }}
          onToggleLike={noop}
          onDelete={noop}
          onReply={noop}
          isSubmittingReply={false}
          onHashtagClick={noop}
        />,
      );
      await user.click(screen.getByRole('button', { name: 'Reply' }));
      expect(screen.queryByRole('button', { name: 'Post' })).toBeNull();
      const cancel = screen.getByRole('button', { name: 'Cancel reply' });
      expect(cancel).toHaveClass('text-text-danger');
      await user.type(box() as HTMLElement, 'x');
      expect(screen.queryByRole('button', { name: 'Cancel reply' })).toBeNull();
      expect(screen.getByRole('button', { name: 'Post' })).toHaveClass('rounded-full');
      await user.clear(box() as HTMLElement);
      await user.click(screen.getByRole('button', { name: 'Cancel reply' }));
      expect(box()).toBeNull();
    });

    it('sends on Enter', async () => {
      const user = userEvent.setup();
      const onReply = vi.fn();
      render(
        <CommentItem
          comment={makeComment({ id: 5 })}
          currentUserId="someone-else"
          currentUser={{ fullName: 'Priya Shah', avatarUrl: null }}
          onToggleLike={noop}
          onDelete={noop}
          onReply={onReply}
          isSubmittingReply={false}
          onHashtagClick={noop}
        />,
      );
      await user.click(screen.getByRole('button', { name: 'Reply' }));
      await user.type(box() as HTMLElement, 'On enter{Enter}');
      expect(onReply).toHaveBeenCalledWith(5, 'On enter');
      expect(box()).toBeNull();
    });
  });

  it('shows the full date and time of the comment on hover of its timestamp', () => {
    render(
      <CommentItem
        comment={makeComment({ createdAt: '2025-03-05T14:30:00Z' })}
        currentUserId="someone-else"
        onToggleLike={noop}
        onDelete={noop}
        onReply={noop}
        isSubmittingReply={false}
        onHashtagClick={noop}
      />,
    );
    const title =
      screen.getByText('Mar 5, 2025', { selector: 'span[title]' }).getAttribute('title') ?? '';
    expect(title).toMatch(/2025/);
    expect(title).toMatch(/Mar/);
  });

  it('shows the like count right after the timestamp', () => {
    render(
      <CommentItem
        comment={makeComment({ id: 5 })}
        currentUserId="someone-else"
        currentUser={{ fullName: 'Priya Shah', avatarUrl: null }}
        onToggleLike={noop}
        onDelete={noop}
        onReply={noop}
        isSubmittingReply={false}
        onHashtagClick={noop}
      />,
    );
    const like = screen.getByRole('button', { name: 'Like comment' });
    const time = screen.getByText(/ago|now/i);
    expect(time.compareDocumentPosition(like) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(time.parentElement).toContainElement(like);
    expect(screen.getByRole('button', { name: 'Reply' }).parentElement).not.toContainElement(like);
  });

  it('lists the replies newest first', () => {
    const at = (minutesAgo: number) => new Date(Date.now() - minutesAgo * 60 * 1000).toISOString();
    render(
      <CommentItem
        comment={makeComment({
          id: 1,
          replies: [
            makeComment({ id: 2, parentCommentId: 1, content: 'oldest reply', createdAt: at(30) }),
            makeComment({ id: 4, parentCommentId: 1, content: 'newest reply', createdAt: at(5) }),
            makeComment({ id: 3, parentCommentId: 1, content: 'middle reply', createdAt: at(15) }),
          ],
        })}
        currentUserId="someone-else"
        onToggleLike={noop}
        onDelete={noop}
        onReply={noop}
        isSubmittingReply={false}
        onHashtagClick={noop}
      />,
    );
    const order = ['newest reply', 'middle reply', 'oldest reply'].map((text) =>
      screen.getByText(text),
    );
    expect(
      order[0].compareDocumentPosition(order[1]) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(
      order[1].compareDocumentPosition(order[2]) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  });

  it('does not show Reply for a comment that is itself a reply', () => {
    render(
      <CommentItem
        comment={makeComment({ parentCommentId: 1 })}
        currentUserId="someone-else"
        onToggleLike={noop}
        onDelete={noop}
        onReply={noop}
        isSubmittingReply={false}
        onHashtagClick={noop}
      />,
    );
    expect(screen.queryByRole('button', { name: 'Reply' })).not.toBeInTheDocument();
  });

  it('renders nested replies recursively, without their own Reply button', () => {
    const comment = makeComment({
      id: 1,
      replies: [
        makeComment({ id: 2, userFullName: 'Priya Shah', parentCommentId: 1, content: 'Agreed!' }),
      ],
    });
    render(
      <CommentItem
        comment={comment}
        currentUserId="someone-else"
        onToggleLike={noop}
        onDelete={noop}
        onReply={noop}
        isSubmittingReply={false}
        onHashtagClick={noop}
      />,
    );
    expect(screen.getByText('Priya Shah')).toBeInTheDocument();
    expect(screen.getByText('Agreed!')).toBeInTheDocument();
    // Only the root comment gets a Reply button, not its nested reply.
    expect(screen.getAllByRole('button', { name: 'Reply' })).toHaveLength(1);
  });

  it('renders a hashtag inside comment content as a clickable button', async () => {
    const user = userEvent.setup();
    const onHashtagClick = vi.fn();
    render(
      <CommentItem
        comment={makeComment({ content: 'Same time next week? #fridayrun' })}
        currentUserId="someone-else"
        onToggleLike={noop}
        onDelete={noop}
        onReply={noop}
        isSubmittingReply={false}
        onHashtagClick={onHashtagClick}
      />,
    );
    await user.click(screen.getByRole('button', { name: '#fridayrun' }));
    expect(onHashtagClick).toHaveBeenCalledWith('#fridayrun');
  });

  it('passes onHashtagClick down to nested replies too', async () => {
    const user = userEvent.setup();
    const onHashtagClick = vi.fn();
    const comment = makeComment({
      id: 1,
      replies: [
        makeComment({
          id: 2,
          userFullName: 'Priya Shah',
          parentCommentId: 1,
          content: 'Same tag: #fridayrun',
        }),
      ],
    });
    render(
      <CommentItem
        comment={comment}
        currentUserId="someone-else"
        onToggleLike={noop}
        onDelete={noop}
        onReply={noop}
        isSubmittingReply={false}
        onHashtagClick={onHashtagClick}
      />,
    );
    await user.click(screen.getByRole('button', { name: '#fridayrun' }));
    expect(onHashtagClick).toHaveBeenCalledWith('#fridayrun');
  });

  // CLIENT-SESSION-13 — SESSION_SYSTEM entries.
  describe('a SESSION_SYSTEM comment', () => {
    const systemComment = () =>
      makeComment({
        commentType: 'SESSION_SYSTEM',
        content: 'Priya Shah joined the session',
        userFullName: 'Priya Shah',
      });

    it('renders the server-templated content verbatim', () => {
      render(
        <CommentItem
          comment={systemComment()}
          currentUserId="someone-else"
          onToggleLike={noop}
          onDelete={noop}
          onReply={noop}
          isSubmittingReply={false}
        />,
      );
      expect(screen.getByText('Priya Shah joined the session')).toBeInTheDocument();
    });

    it('offers no like, reply, or options control — the server rejects all three on a system entry', () => {
      render(
        <CommentItem
          comment={systemComment()}
          currentUserId="someone-else"
          onToggleLike={noop}
          onDelete={noop}
          onReply={noop}
          isSubmittingReply={false}
        />,
      );
      expect(screen.queryByRole('button', { name: /like comment/i })).not.toBeInTheDocument();
      expect(screen.queryByRole('button', { name: 'Reply' })).not.toBeInTheDocument();
      expect(screen.queryByRole('button', { name: 'Comment options' })).not.toBeInTheDocument();
    });

    it('shows no options menu even when the caller is the nominal author (the session creator)', () => {
      // SESSION-21 authors system entries as `session.getCreatedBy()`, so the creator viewing
      // their own session would otherwise pass CommentItem's `isOwnComment` check and be
      // offered Delete — which `deleteComment` rejects before the ownership check.
      const comment = systemComment();
      render(
        <CommentItem
          comment={comment}
          currentUserId={comment.userId}
          onToggleLike={noop}
          onDelete={noop}
          onReply={noop}
          isSubmittingReply={false}
        />,
      );
      expect(screen.queryByRole('button', { name: 'Comment options' })).not.toBeInTheDocument();
    });

    it('does not render an author name or avatar initials — it must not read as that person speaking', () => {
      render(
        <CommentItem
          comment={systemComment()}
          currentUserId="someone-else"
          onToggleLike={noop}
          onDelete={noop}
          onReply={noop}
          isSubmittingReply={false}
        />,
      );
      // The name appears only inside the server-templated sentence, never as a separate byline.
      expect(screen.queryByText('Priya Shah')).not.toBeInTheDocument();
      expect(screen.queryByText('PS')).not.toBeInTheDocument();
    });

    it('leaves a USER comment completely unaffected', () => {
      render(
        <CommentItem
          comment={makeComment()}
          currentUserId="someone-else"
          onToggleLike={noop}
          onDelete={noop}
          onReply={noop}
          isSubmittingReply={false}
        />,
      );
      expect(screen.getByText('Marcus Lee')).toBeInTheDocument();
      expect(screen.getByRole('button', { name: /like comment/i })).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Reply' })).toBeInTheDocument();
    });
  });

  describe('system entries by code (CLIENT-GL-51)', () => {
    const coded = (overrides: Partial<Comment> = {}) =>
      makeComment({
        commentType: 'SESSION_SYSTEM',
        content: 'Priya Shah has updated the result',
        systemCode: 'SESSION_RECORDS_UPDATED',
        systemParams: { name: 'Priya Shah' },
        ...overrides,
      });
    const show = (comment: Comment) =>
      render(
        <CommentItem
          comment={comment}
          currentUserId="someone-else"
          onToggleLike={noop}
          onDelete={noop}
          onReply={noop}
          isSubmittingReply={false}
        />,
      );

    it('shows the sentence for the code, not the stored content', () => {
      show(coded({ content: 'STORED ENGLISH' }));
      expect(screen.getByText('Priya Shah has updated the result')).toBeInTheDocument();
      expect(screen.queryByText('STORED ENGLISH')).not.toBeInTheDocument();
    });

    it('shows the stored content for an old entry without a code', () => {
      show(coded({ systemCode: undefined, systemParams: undefined, content: 'Priya Shah joined the session' }));
      expect(screen.getByText('Priya Shah joined the session')).toBeInTheDocument();
    });

    it('shows the stored content for a code from a newer server', () => {
      show(coded({ systemCode: 'SOMETHING_NEW', content: 'Something new happened' }));
      expect(screen.getByText('Something new happened')).toBeInTheDocument();
    });

    // CLIENT-SESSION-51: a host's field change is drawn as a system line, in the viewer's language.
    it('draws a field change as a system line with its sentence, and no user-comment controls', () => {
      show(
        coded({
          content: 'STORED ENGLISH',
          systemCode: 'SESSION_FEE_CHANGED',
          systemParams: {
            name: 'Priya Shah',
            oldFeeType: 'FREE',
            oldFeeAmountVnd: '',
            newFeeType: 'FIXED',
            newFeeAmountVnd: '50000',
          },
        }),
      );
      expect(screen.getByText('Priya Shah changed the fee from "Free" to "50 000 ₫"')).toBeInTheDocument();
      expect(screen.queryByText('STORED ENGLISH')).not.toBeInTheDocument();
      expect(screen.queryByRole('button')).not.toBeInTheDocument();
    });

    it('shows the stored content when a field change lacks a value it needs', () => {
      show(coded({ content: 'Priya Shah changed the duration', systemCode: 'SESSION_DURATION_CHANGED', systemParams: { name: 'Priya Shah' } }));
      expect(screen.getByText('Priya Shah changed the duration')).toBeInTheDocument();
    });
  });

  describe('timestamp (CLIENT-GL-51)', () => {
    beforeEach(() => {
      vi.useFakeTimers({ toFake: ['Date'] });
      vi.setSystemTime(new Date(2026, 10, 17, 12, 0));
    });
    afterEach(() => {
      vi.useRealTimers();
    });
    const daysAgo = (days: number, extraMs = 0) => new Date(Date.now() - days * 86_400_000 - extraMs).toISOString();
    const show = (createdAt: string) =>
      render(
        <CommentItem
          comment={makeComment({ createdAt })}
          currentUserId="someone-else"
          onToggleLike={noop}
          onDelete={noop}
          onReply={noop}
          isSubmittingReply={false}
        />,
      );

    it('stays relative up to and including 7 days', () => {
      show(daysAgo(7));
      expect(screen.getByText('7d ago')).toBeInTheDocument();
    });

    it('shows the date, without the year, once it is more than 7 days old in the current year; the hover has date and time', () => {
      show(new Date(2026, 10, 9, 21, 30).toISOString()); // the clock is pinned to 2026-11-17 below
      const stamp = screen.getByText('Nov 9');
      expect(screen.queryByText(/d ago/)).not.toBeInTheDocument();
      expect(stamp.getAttribute('title')).toMatch(/2026/);
      expect(stamp.getAttribute('title')).toMatch(/\d{1,2}:\d{2}/);
    });

    it('keeps the year for an earlier year', () => {
      show(new Date(2025, 10, 3, 9, 0).toISOString());
      expect(screen.getByText('Nov 3, 2025')).toBeInTheDocument();
    });
  });
});
