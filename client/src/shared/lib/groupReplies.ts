import type { Comment } from '@/features/feed/types';

/** Replies of one person written within this long of the first of them share one header (spam does not stack hearts or names). */
export const REPLY_MERGE_WINDOW_MS = 30_000;

/** One header line: the head reply (the first written; its like is the line's heart) and the later ones, oldest first. */
export interface ReplyLine {
  head: Comment;
  followUps: Comment[];
}

/** Consecutive replies of one user: drawn with a single avatar. `lines` are in display order (newest first). */
export interface ReplyGroup {
  key: number;
  lines: ReplyLine[];
}

const time = (comment: Comment) => new Date(comment.createdAt).getTime();

/**
 * CLIENT-SESSION-79: groups a comment's replies (given in display order, newest first). Consecutive replies of the same user
 * form a group; inside it, replies within `REPLY_MERGE_WINDOW_MS` of the first one of their burst form one line. A
 * different user's reply ends the group, so the same person speaking again later gets a new group and a new avatar.
 */
export function groupReplies(replies: Comment[]): ReplyGroup[] {
  const groups: Comment[][] = [];
  for (const reply of replies) {
    const last = groups[groups.length - 1];
    if (last !== undefined && last[0].userId === reply.userId) last.push(reply);
    else groups.push([reply]);
  }
  return groups.map((members) => {
    const chronological = [...members].sort((a, b) => time(a) - time(b) || a.id - b.id);
    const bursts: Comment[][] = [];
    for (const reply of chronological) {
      const current = bursts[bursts.length - 1];
      if (current !== undefined && time(reply) - time(current[0]) <= REPLY_MERGE_WINDOW_MS)
        current.push(reply);
      else bursts.push([reply]);
    }
    return {
      key: chronological[0].id,
      lines: bursts.reverse().map((burst) => ({ head: burst[0], followUps: burst.slice(1) })),
    };
  });
}
