import type { InfiniteData, QueryClient, QueryKey } from '@tanstack/react-query';
import { feedKeys } from './queryKeys';
import type { Post } from './types';

// A page of any post feed: the classic Spring page (group, hashtag and profile feeds, which carry
// `numberOfElements` / `totalElements`) or the home feed's cursor page (FEED-15, which does not).
type FeedPageShape = { content: Post[]; numberOfElements?: number; totalElements?: number };
type FeedInfiniteData = InfiniteData<FeedPageShape>;

// The second segment of every feedKeys.* key that actually holds Post-shaped
// InfiniteData (personalFeed/groupFeed/hashtagPosts, plus profile's
// myPosts — PROFILE-2, built off feedKeys.all specifically so it's a member
// of this family). Every other feedKeys.*-prefixed entry (comments,
// userGroups, publicGroups, joinRequests, ...) shares the same
// `['feed', ...]` prefix but holds a different shape — either a plain
// Page<T> (no `.pages`, would throw if treated as InfiniteData) or, for
// `comments`, InfiniteData<PageResponse<Comment>>. Comment also has `id`/
// `likeCount`/`isLikedByCurrentUser` fields (both Post and Comment use their
// own independent `GenerationType.IDENTITY` column, so a Post id and a
// Comment id routinely collide numerically), so matching on the whole
// `feed` prefix wouldn't just risk a crash — it'd risk silently flipping
// like-state on, or deleting, a same-numbered comment instead of the post.
const POST_FEED_TAGS: ReadonlySet<string> = new Set(['personal', 'group', 'hashtag', 'my-posts']);

function isPostFeedQueryKey(queryKey: QueryKey): boolean {
  return queryKey[0] === feedKeys.all[0] && typeof queryKey[1] === 'string' && POST_FEED_TAGS.has(queryKey[1]);
}

/**
 * Runtime discriminator between a real `Post` and a same-shaped-enough
 * `Comment` (both carry `id`/`likeCount`/`isLikedByCurrentUser`) — only
 * `Post` carries `postType`. `isPostFeedQueryKey` above is what actually
 * prevents a Comment from reaching this code today; this is defense-in-depth
 * so a future re-broadening of that predicate degrades to a no-op skip
 * instead of silently mistransforming a same-numbered comment again.
 */
function isPost(item: { id: number | string }): item is Post {
  return 'postType' in item;
}

/** A page without the post; keeps `numberOfElements` right on a page that carries it (a cursor page has none). */
function withoutPost(page: FeedPageShape, postId: string): FeedPageShape {
  const content = page.content.filter((post) => !(post.id === postId && isPost(post)));
  return page.numberOfElements === undefined ? { ...page, content } : { ...page, content, numberOfElements: content.length };
}

/**
 * Applies `transformPost` to every cached page of every currently-mounted
 * Post-feed query (personalFeed, groupFeed, hashtagPosts), returning postId
 * unchanged if not found on that page. Used by useLikePost/useUnlikePost's
 * optimistic onMutate so a like flip is reflected in whichever feed view(s)
 * currently have this post rendered, without needing to know which specific
 * feed is mounted. Deliberately narrower than `feedKeys.all` — see
 * `isPostFeedQueryKey`'s comment for why matching that whole prefix is unsafe.
 *
 * FEED-12: also patches `feedKeys.post(postId)` directly — that query holds
 * a single `Post`, not `InfiniteData`, so it can't go through the
 * `setQueriesData` call above; without this, liking a post from a cold
 * `/posts/:id` load wouldn't flip until the next background invalidate.
 */
export function updatePostInFeedCaches(
  queryClient: QueryClient,
  postId: string,
  transformPost: (post: Post) => Post,
): void {
  queryClient.setQueriesData<FeedInfiniteData>(
    { predicate: (query) => isPostFeedQueryKey(query.queryKey) },
    (data) => {
      if (!data) return data;
      return {
        ...data,
        pages: data.pages.map((page) => ({
          ...page,
          content: page.content.map((post) =>
            post.id === postId && isPost(post) ? transformPost(post) : post,
          ),
        })),
      };
    },
  );
  queryClient.setQueryData<Post>(feedKeys.post(postId), (post) =>
    post !== undefined ? transformPost(post) : post,
  );
}

/**
 * Scans every currently-mounted Post-feed query (personalFeed, groupFeed,
 * hashtagPosts) for a post with this id. Used as `usePost`'s `initialData`
 * (FEED-12) so opening the comment dialog for a post the feed has already
 * loaded seeds the dedicated single-post query instantly instead of always
 * re-fetching — only a post outside every mounted cache (paginated further
 * than scrolled, or a cold direct `/posts/:id` load) triggers a real fetch.
 */
export function findPostInFeedCaches(queryClient: QueryClient, postId: string): Post | undefined {
  const queries = queryClient.getQueriesData<FeedInfiniteData>({
    predicate: (query) => isPostFeedQueryKey(query.queryKey),
  });
  for (const [, data] of queries) {
    if (!data) continue;
    for (const page of data.pages) {
      const found = page.content.find((post) => post.id === postId && isPost(post));
      if (found !== undefined) return found;
    }
  }
  return undefined;
}

/**
 * Removes postId from every cached page of every Post-feed query.
 * Used by useDeletePost's optimistic onMutate — the acceptance criterion is
 * "removes it from the visible list without a full refetch", so this splices
 * the cache directly rather than waiting on invalidate+refetch. Same
 * Post-feed-only scoping as updatePostInFeedCaches above, and for the same
 * reason.
 */
export function removePostFromFeedCaches(queryClient: QueryClient, postId: string): void {
  queryClient.setQueriesData<FeedInfiniteData>(
    { predicate: (query) => isPostFeedQueryKey(query.queryKey) },
    (data) => {
      if (!data) return data;
      return {
        ...data,
        pages: data.pages.map((page) => ({
          ...page,
          ...withoutPost(page, postId),
        })),
      };
    },
  );
}

/**
 * Prepends `post` to the first cached page of the feed query (or, given a key prefix such as
 * `feedKeys.personalFeeds()`, of every query under it: FEED-15 keeps one personal feed per sport pill)
 * (unlike updatePostInFeedCaches/removePostFromFeedCaches, which touch every
 * mounted feed query — a newly created post belongs to exactly one feed:
 * personalFeed for a USER_FEED post, groupFeed(groupId) for a GROUP_POST).
 * No-ops if that query has no cached data yet (nothing mounted to update).
 * Used by useCreatePost's onSuccess so the acceptance criterion ("prepend
 * without a full refetch") holds even though — unlike the like/delete
 * mutations — there's nothing to do optimistically in onMutate: the real
 * post (id, createdAt, etc.) only exists once the server responds.
 */
export function prependPostToFeedCache(
  queryClient: QueryClient,
  queryKey: readonly unknown[],
  post: Post,
): void {
  queryClient.setQueriesData<FeedInfiniteData>({ queryKey }, (data) => prependedTo(data, post));
}

/** `data` with `post` first on its first page, counters bumped on a page that has them. */
function prependedTo(data: FeedInfiniteData | undefined, post: Post): FeedInfiniteData | undefined {
  if (!data) return data;
  const [firstPage, ...restPages] = data.pages;
  if (!firstPage) return data;
  return {
    ...data,
    pages: [
      {
        ...firstPage,
        content: [post, ...firstPage.content],
        ...(firstPage.numberOfElements !== undefined ? { numberOfElements: firstPage.numberOfElements + 1 } : {}),
        ...(firstPage.totalElements !== undefined ? { totalElements: firstPage.totalElements + 1 } : {}),
      },
      ...restPages,
    ],
  };
}

/** Snapshot of every feed-shaped query's cached data, for rollback on mutation error. */
export function snapshotFeedCaches(queryClient: QueryClient): [readonly unknown[], unknown][] {
  return queryClient.getQueriesData({ queryKey: feedKeys.all });
}

/** Restores a snapshot taken by snapshotFeedCaches — used in onError. */
export function restoreFeedCaches(
  queryClient: QueryClient,
  snapshot: [readonly unknown[], unknown][],
): void {
  for (const [queryKey, data] of snapshot) {
    queryClient.setQueryData(queryKey, data);
  }
}
