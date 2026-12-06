import type { CursorPage, PageResponse } from './types';

/**
 * Derives the next Spring Data page number from the previous page's own
 * `last`/`number` fields — never a client-side counter. Shared by every
 * infinite-query hook in this feature (useGroupFeed, usePostsByHashtag) so the
 * pagination contract lives in exactly one place. The personal feed is read by
 * id cursor instead (`getNextFeedCursor`).
 */
export function getNextPageParam<T>(lastPage: PageResponse<T>): number | undefined {
  return lastPage.last ? undefined : lastPage.number + 1;
}

/** What the next feed request sends: the largest and smallest post id already loaded (FEED-15). */
export interface FeedCursor {
  topId: string;
  bottomId: string;
}

/** Orders two Snowflake ids (decimal strings) numerically, without ever converting them to a `number`. */
export function compareIds(a: string, b: string): number {
  const x = BigInt(a);
  const y = BigInt(b);
  return x < y ? -1 : x > y ? 1 : 0;
}

/**
 * The cursor for the next "load more", computed from **every loaded page**: the largest and the smallest
 * post id held, compared as `BigInt`. The server then returns what is newer than the top first, then what
 * is older than the bottom, so nothing is repeated or skipped. `undefined` when the last page says there
 * is nothing more, or nothing is loaded yet.
 */
export function getNextFeedCursor<T extends { id: string }>(
  lastPage: CursorPage<T>,
  allPages: ReadonlyArray<CursorPage<T>>,
): FeedCursor | undefined {
  if (!lastPage.hasMore) return undefined;
  let top: string | undefined;
  let bottom: string | undefined;
  for (const page of allPages) {
    for (const item of page.content) {
      if (top === undefined || compareIds(item.id, top) > 0) top = item.id;
      if (bottom === undefined || compareIds(item.id, bottom) < 0) bottom = item.id;
    }
  }
  return top === undefined || bottom === undefined ? undefined : { topId: top, bottomId: bottom };
}

/**
 * Flattens the loaded feed pages into one list, dropping a repeated post (first one wins). A background
 * refetch of an infinite query re-requests every page with the cursor it first had, so a post created
 * meanwhile can come back on two pages; showing it twice would be wrong.
 */
export function flattenFeedPages<T extends { id: string }>(
  pages: ReadonlyArray<{ content: T[] }> | undefined,
): T[] {
  if (!pages) return [];
  const seen = new Set<string>();
  const out: T[] = [];
  for (const page of pages) {
    for (const item of page.content) {
      if (seen.has(item.id)) continue;
      seen.add(item.id);
      out.push(item);
    }
  }
  return out;
}
