import { describe, expect, it } from 'vitest';
import type { Comment } from '@/features/feed/types';
import { groupSystemRuns } from './systemRuns';

function comment(id: number, type: Comment['commentType'], createdAt: string): Comment {
  return {
    id,
    postId: '1',
    commentType: type,
    userId: 'u',
    userFullName: 'U',
    userAvatarUrl: null,
    content: `c${id}`,
    parentCommentId: null,
    likeCount: 0,
    replyCount: 0,
    isLikedByCurrentUser: false,
    replies: [],
    createdAt,
    updatedAt: createdAt,
  };
}
const sys = (id: number, minute: number) =>
  comment(id, 'SESSION_SYSTEM', `2026-12-01T10:0${minute}:00Z`);
const user = (id: number, minute: number) => comment(id, 'USER', `2026-12-01T10:0${minute}:00Z`);

describe('groupSystemRuns', () => {
  it('leaves a single system comment and every user comment as they are', () => {
    const items = groupSystemRuns([user(5, 5), sys(4, 4), user(3, 3), sys(2, 2)]);
    expect(items.map((item) => item.kind)).toEqual(['comment', 'comment', 'comment', 'comment']);
  });

  it('collapses two or more consecutive system comments into one run labelled by the newest, hiding all but it', () => {
    const items = groupSystemRuns([sys(4, 4), sys(3, 3), sys(2, 2), user(1, 1)]);
    expect(items).toHaveLength(2);
    const run = items[0];
    if (run.kind !== 'run') throw new Error('expected a run');
    expect(run.newest.id).toBe(4);
    expect(run.hiddenCount).toBe(2);
    expect(run.comments.map((c) => c.id)).toEqual([4, 3, 2]);
  });

  it('labels the run with the newest by time whatever the list order', () => {
    const items = groupSystemRuns([sys(2, 2), sys(3, 3)]);
    const run = items[0];
    if (run.kind !== 'run') throw new Error('expected a run');
    expect(run.newest.id).toBe(3);
  });

  it('a user comment splits two runs', () => {
    const items = groupSystemRuns([sys(6, 6), sys(5, 5), user(4, 4), sys(3, 3), sys(2, 2)]);
    expect(items.map((item) => item.kind)).toEqual(['run', 'comment', 'run']);
  });

  it('keeps the run key (the oldest comment) when a newer system comment joins it', () => {
    const before = groupSystemRuns([sys(3, 3), sys(2, 2)])[0];
    const after = groupSystemRuns([sys(4, 4), sys(3, 3), sys(2, 2)])[0];
    if (before.kind !== 'run' || after.kind !== 'run') throw new Error('expected runs');
    expect(after.key).toBe(before.key);
    expect(after.newest.id).toBe(4);
    expect(after.hiddenCount).toBe(2);
  });
});
