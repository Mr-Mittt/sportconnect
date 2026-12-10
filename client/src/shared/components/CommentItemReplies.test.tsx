import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import type { Comment } from '@/features/feed/types';
import { CommentItem } from './CommentItem';

function make(overrides: Partial<Comment> & Pick<Comment, 'id'>): Comment {
  const at = new Date(Date.UTC(2026, 11, 1, 10, 0, 0)).toISOString();
  return {
    postId: '1',
    commentType: 'USER',
    userId: 'u-parent',
    userFullName: 'Parent Person',
    userAvatarUrl: null,
    content: `content ${overrides.id}`,
    parentCommentId: null,
    likeCount: 0,
    replyCount: 0,
    isLikedByCurrentUser: false,
    replies: [],
    createdAt: at,
    updatedAt: at,
    ...overrides,
  };
}

function reply(id: number, userId: string, name: string, second: number): Comment {
  const at = new Date(Date.UTC(2026, 11, 1, 10, 0, second)).toISOString();
  return make({
    id,
    userId,
    userFullName: name,
    parentCommentId: 1,
    createdAt: at,
    updatedAt: at,
    content: `reply ${id}`,
  });
}

const noop = () => {};
function renderParent(
  replies: Comment[],
  extra: Partial<React.ComponentProps<typeof CommentItem>> = {},
) {
  return render(
    <CommentItem
      comment={make({ id: 1, replies })}
      currentUserId="u-me"
      currentUser={{ fullName: 'Me', avatarUrl: null }}
      onToggleLike={noop}
      onDelete={noop}
      onReply={noop}
      isSubmittingReply={false}
      {...extra}
    />,
  );
}

describe('CommentItem replies (CLIENT-SESSION-79)', () => {
  it('draws the replies and the open reply box in one block, with no gap between replies and no border', async () => {
    renderParent([reply(2, 'u-a', 'Ann', 100), reply(3, 'u-b', 'Ben', 0)]);
    await userEvent.setup().click(screen.getByRole('button', { name: 'Reply' }));
    const block = screen.getByTestId('replies-block');
    expect(block.className).not.toContain('border');
    expect(block.className).not.toContain('p-2');
    expect(within(block).getByText('reply 2')).toBeInTheDocument();
    expect(within(block).getByText('reply 3')).toBeInTheDocument();
    expect(
      within(block).getByRole('textbox', { name: /Reply to Parent Person/ }),
    ).toBeInTheDocument();
    // no gap between two replies; the one gap is under the composer
    expect(block.children[1].className).not.toContain('gap-');
  });

  it('has no block at all for a comment without replies and with a closed reply box', () => {
    renderParent([]);
    expect(screen.queryByTestId('replies-block')).not.toBeInTheDocument();
  });

  it('consecutive replies of one user share one avatar; each line keeps its own header', () => {
    // newest first, 100 s apart: three lines of one group
    renderParent([
      reply(4, 'u-a', 'Ann', 200),
      reply(3, 'u-a', 'Ann', 100),
      reply(2, 'u-a', 'Ann', 0),
    ]);
    const block = screen.getByTestId('replies-block');
    expect(within(block).getAllByText('Ann')).toHaveLength(3);
    // one initials avatar for the group
    expect(within(block).getAllByText('A')).toHaveLength(1);
  });

  it('replies of one user within 30 s of the first share one header, texts stacked oldest first, one heart', () => {
    renderParent([
      reply(4, 'u-a', 'Ann', 20),
      reply(3, 'u-a', 'Ann', 10),
      reply(2, 'u-a', 'Ann', 0),
    ]);
    const block = screen.getByTestId('replies-block');
    expect(within(block).getAllByText('Ann')).toHaveLength(1);
    expect(within(block).getAllByTestId('reply-follow-up')).toHaveLength(2);
    const text = block.textContent ?? '';
    expect(text.indexOf('reply 2')).toBeLessThan(text.indexOf('reply 3'));
    expect(text.indexOf('reply 3')).toBeLessThan(text.indexOf('reply 4'));
    // only the head reply has a like button
    expect(within(block).getAllByRole('button', { name: /like comment/i })).toHaveLength(1);
  });

  it('a reply of someone else in between splits the group: a new header and a new avatar', () => {
    renderParent([
      reply(4, 'u-a', 'Ann', 20),
      reply(3, 'u-b', 'Ben', 10),
      reply(2, 'u-a', 'Ann', 0),
    ]);
    const block = screen.getByTestId('replies-block');
    expect(within(block).getAllByText('Ann')).toHaveLength(2);
    expect(within(block).queryAllByTestId('reply-follow-up')).toHaveLength(0);
  });

  it('the caller keeps a delete on a later reply of a merged line', async () => {
    const onDelete = vi.fn();
    renderParent([reply(3, 'u-me', 'Me', 10), reply(2, 'u-me', 'Me', 0)], { onDelete });
    const user = userEvent.setup();
    const followUp = screen.getByTestId('reply-follow-up');
    await user.click(within(followUp).getByRole('button', { name: 'Comment options' }));
    await user.click(await screen.findByText('Delete'));
    expect(onDelete).toHaveBeenCalledWith(expect.objectContaining({ id: 3 }));
  });
});
