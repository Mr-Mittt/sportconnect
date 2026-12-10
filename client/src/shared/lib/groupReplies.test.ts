import { describe, expect, it } from 'vitest';
import type { Comment } from '@/features/feed/types';
import { groupReplies } from './groupReplies';

function reply(id: number, userId: string, second: number): Comment {
  const at = new Date(Date.UTC(2026, 11, 1, 10, 0, second)).toISOString();
  return {
    id,
    postId: '1',
    commentType: 'USER',
    userId,
    userFullName: userId,
    userAvatarUrl: null,
    content: `r${id}`,
    parentCommentId: 99,
    likeCount: 0,
    replyCount: 0,
    isLikedByCurrentUser: false,
    replies: [],
    createdAt: at,
    updatedAt: at,
  };
}

const shape = (groups: ReturnType<typeof groupReplies>) =>
  groups.map((group) =>
    group.lines.map((line) => [line.head.id, ...line.followUps.map((f) => f.id)]),
  );

describe('groupReplies', () => {
  it('one reply is one group with one line', () => {
    expect(shape(groupReplies([reply(1, 'a', 0)]))).toEqual([[[1]]]);
  });

  it('consecutive replies of one user are one group (one avatar), newest line first', () => {
    // displayed newest first: 3 (t=300), 2 (t=100), 1 (t=0); more than 30 s apart: three lines
    expect(shape(groupReplies([reply(3, 'a', 300), reply(2, 'a', 100), reply(1, 'a', 0)]))).toEqual(
      [[[3], [2], [1]]],
    );
  });

  it('replies within 30 s of the first of the burst share a line: the first written is the head, the rest follow oldest first', () => {
    expect(shape(groupReplies([reply(3, 'a', 20), reply(2, 'a', 10), reply(1, 'a', 0)]))).toEqual([
      [[1, 2, 3]],
    ]);
  });

  it('measures the window from the first reply of the burst, not from the previous one (a chain of spam does not stretch it)', () => {
    // 0, 25, 50: the third is 50 s after the first, so it starts a new line
    expect(shape(groupReplies([reply(3, 'a', 50), reply(2, 'a', 25), reply(1, 'a', 0)]))).toEqual([
      [[3], [1, 2]],
    ]);
  });

  it('another user between two replies of one user splits the group', () => {
    expect(shape(groupReplies([reply(3, 'a', 20), reply(2, 'b', 10), reply(1, 'a', 0)]))).toEqual([
      [[3]],
      [[2]],
      [[1]],
    ]);
  });
});
