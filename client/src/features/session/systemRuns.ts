import type { Comment } from '@/features/feed/types';

/** One thing the thread draws: a comment as it is, or a run of consecutive system comments. */
export type ThreadItem =
  | { kind: 'comment'; comment: Comment }
  | {
      kind: 'run';
      /** The oldest comment's id: it does not change when a newer system comment joins the run, so an expanded run stays expanded. */
      key: number;
      /** Every system comment of the run, in list order. */
      comments: Comment[];
      /** The newest comment of the run (by `createdAt`): the collapsed block's label. */
      newest: Comment;
      /** How many comments the block hides behind its label: all of the run except the newest. */
      hiddenCount: number;
    };

const isSystem = (comment: Comment) => comment.commentType === 'SESSION_SYSTEM';

const time = (comment: Comment) => new Date(comment.createdAt).getTime();

/**
 * CLIENT-SESSION-79: groups two or more consecutive `SESSION_SYSTEM` comments of a thread into one run; a single system
 * comment and every user comment stay as they are. The run's label is its newest comment (by `createdAt`, not by position,
 * so it does not depend on the list's sort order); its key is its oldest comment's id, which does not change when a new
 * system comment joins the run, so an expanded run stays expanded.
 */
export function groupSystemRuns(comments: Comment[]): ThreadItem[] {
  const items: ThreadItem[] = [];
  let pending: Comment[] = [];
  const flush = () => {
    if (pending.length === 1) items.push({ kind: 'comment', comment: pending[0] });
    else if (pending.length > 1) {
      const byTime = [...pending].sort((a, b) => time(a) - time(b) || a.id - b.id);
      items.push({
        kind: 'run',
        key: byTime[0].id,
        comments: pending,
        newest: byTime[byTime.length - 1],
        hiddenCount: pending.length - 1,
      });
    }
    pending = [];
  };
  for (const comment of comments) {
    if (isSystem(comment)) {
      pending.push(comment);
    } else {
      flush();
      items.push({ kind: 'comment', comment });
    }
  }
  flush();
  return items;
}
