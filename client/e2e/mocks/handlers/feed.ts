import { http, HttpResponse, type HttpHandler } from 'msw';
import type { ApiResponse } from '../../../src/shared/types/api.ts';
import type {
  Comment,
  CreateCommentPayload,
  CreatePostPayload,
  Post,
} from '../../../src/features/feed/types.ts';
import {
  mockBasketballPost,
  mockBroadcastPost,
  mockComment,
  mockExpiredBroadcastPost,
  mockGroupPost,
  mockPageResponse,
  mockPost,
  mockUser,
} from '../fixtures.ts';
import { hoursFromNow } from '../../../src/shared/lib/mockClock.ts';
import { consumeCreatePostFailOnce, getOverrides } from '../overrides.ts';
import { createSessionStore, sessionIdFromRequest } from '../sessionStore.ts';
import { deleteSessionCommentIfPresent } from './sessions.ts';
import { groupSportIdInSession } from './groups.ts';
import { mockPostPictureUrl } from './media.ts';

function apiResponse<T>(data: T, message = 'Success'): ApiResponse<T> {
  return { success: true, message, data, timestamp: new Date().toISOString() };
}

function apiError(message: string, errorCode?: string, errorParams?: Record<string, unknown>): ApiResponse<null> {
  return {
    success: false,
    message,
    data: null,
    timestamp: new Date().toISOString(),
    ...(errorCode ? { errorCode } : {}),
    ...(errorParams ? { errorParams } : {}),
  };
}

interface FeedSession {
  // A small in-memory fake backend, not a fixed responder — FEED-1's
  // optimistic like/unlike/delete mutations always reconcile via a
  // background invalidate+refetch of GET /posts/feed (onSettled). A
  // stateless GET handler would clobber the optimistic UI state the instant
  // that refetch lands (confirmed: this exact bug was caught in
  // useHomeFeedData's own Vitest suite before this handler was made
  // stateful). A real backend would show the like as persisted on refetch,
  // so this fixture needs to too.
  postsState: Post[];
  // FEED-10: kept separate from postsState — the real personal feed never
  // blends in GROUP_BROADCAST posts (see usePersonalFeed's own doc comment),
  // so mixing these into postsState would inflate every existing spec's
  // article-count assertions. `mockExpiredBroadcastPost` exists here so the
  // /posts/broadcast handler below has a genuine second candidate to exclude
  // by expiry, not just a hardcoded single-item response.
  broadcastsState: Post[];
  // FEED-2's comment threads, keyed by postId — same "small stateful fake
  // backend, not a fixed responder" reasoning as postsState above (comment
  // mutations reconcile via invalidate+refetch too).
  commentsState: Record<number, Comment[]>;
}

function defaultFeedSession(): FeedSession {
  return {
    postsState: [mockPost, mockGroupPost, mockBasketballPost],
    broadcastsState: [mockBroadcastPost, mockExpiredBroadcastPost],
    commentsState: { [mockPost.id]: [mockComment] },
  };
}

// MSW-1: one Node process serves every Playwright test concurrently, so this
// state is keyed per-session (see sessionStore.ts) instead of the plain
// module-level `let` it used to be — otherwise two tests running at the same
// time would corrupt each other's posts/comments.
const feedSessions = createSessionStore(defaultFeedSession);

function requireAuth(request: Request): Response | null {
  if (!request.headers.get('Authorization')) {
    return HttpResponse.json(apiError('Unauthorized'), { status: 401 });
  }
  return null;
}

function bumpPostCommentCount(session: FeedSession, postId: string, delta: number): void {
  session.postsState = session.postsState.map((post) =>
    post.id === postId ? { ...post, commentCount: Math.max(0, post.commentCount + delta) } : post,
  );
}

/** Locates a comment (root or one-level reply) across every post's thread. */
function locateComment(
  session: FeedSession,
  commentId: number,
): { postId: string; parentCommentId: number | null } | null {
  for (const [postIdKey, comments] of Object.entries(session.commentsState)) {
    for (const comment of comments) {
      if (comment.id === commentId) return { postId: postIdKey, parentCommentId: null };
      if (comment.replies.some((reply) => reply.id === commentId)) {
        return { postId: postIdKey, parentCommentId: comment.id };
      }
    }
  }
  return null;
}

function transformComment(
  session: FeedSession,
  postId: string,
  commentId: number,
  transform: (comment: Comment) => Comment,
): void {
  session.commentsState = {
    ...session.commentsState,
    [postId]: (session.commentsState[postId] ?? []).map((comment) => {
      if (comment.id === commentId) return transform(comment);
      if (comment.replies.some((reply) => reply.id === commentId)) {
        return {
          ...comment,
          replies: comment.replies.map((reply) =>
            reply.id === commentId ? transform(reply) : reply,
          ),
        };
      }
      return comment;
    }),
  };
}

// The page size of the cursor reads below (the real server's default).
const FEED_PAGE_SIZE = 20;

// B8/FEED-15: GET /api/posts/feed is read by id cursor and ordered by post id, newest first, like the
// real server: no cursor = the newest `size`; with `topId`/`bottomId` the posts newer than the top come
// first (closest to it first, listed newest first), then older ones; `sportId` keeps that sport and
// sportless posts. Ids are compared as BigInt, never as numbers (Snowflake ids).
function cursorFeedResponse(all: Post[], params: URLSearchParams) {
  const size = Math.max(1, Math.min(Number(params.get('size') ?? FEED_PAGE_SIZE), 50));
  const sportParam = params.get('sportId');
  const bySport =
    sportParam === null
      ? all
      : all.filter((post) => post.sportId === null || post.sportId === Number(sportParam));
  const newestFirst = [...bySport].sort((a, b) => (BigInt(b.id) > BigInt(a.id) ? 1 : -1));
  const topId = params.get('topId');
  const bottomId = params.get('bottomId');
  let content: Post[];
  let hasMore: boolean;
  if (topId === null || bottomId === null) {
    content = newestFirst.slice(0, size);
    hasMore = newestFirst.length > size;
  } else {
    const newer = newestFirst.filter((post) => BigInt(post.id) > BigInt(topId)).reverse(); // closest to the top first
    const older = newestFirst.filter((post) => BigInt(post.id) < BigInt(bottomId));
    if (newer.length >= size) {
      content = newer.slice(0, size).reverse();
      hasMore = newer.length > size || older.length > 0;
    } else {
      const remaining = size - newer.length;
      content = [...newer.reverse(), ...older.slice(0, remaining)];
      hasMore = older.length > remaining;
    }
  }
  let nextTop = topId;
  let nextBottom = bottomId;
  for (const post of content) {
    if (nextTop === null || BigInt(post.id) > BigInt(nextTop)) nextTop = post.id;
    if (nextBottom === null || BigInt(post.id) < BigInt(nextBottom)) nextBottom = post.id;
  }
  return { content, topId: nextTop, bottomId: nextBottom, hasMore };
}

/** CLIENT-SESSION-78: what the server writes for a public session's announcement (SESSION-100), the friend as host, sport Pickleball (3) like session 1. */
const mockSessionAnnouncementPost: Post = {
  ...mockBasketballPost,
  id: '900',
  postType: 'SESSION_ANNOUNCEMENT',
  content: 'New session: Friday doubles',
  hashtags: [],
  likeCount: 0,
  commentCount: 0,
  systemCode: 'SESSION_ANNOUNCED',
  systemParams: { sessionId: '1', title: 'Friday doubles' },
};

export const feedHandlers: HttpHandler[] = [
  http.get('/api/posts/feed', ({ request }) => {
    const unauthorized = requireAuth(request);
    if (unauthorized) return unauthorized;
    const sessionId = sessionIdFromRequest(request);
    // MSW-1: replaces apiErrors.ts's overrideFeedToError / emptyFeed.ts's
    // overrideFeedToEmpty — checked first, same precedence a worker.use()
    // override used to have over the base handler.
    if (getOverrides(sessionId).feedError) {
      return HttpResponse.json(apiError('Simulated feed failure'), { status: 500 });
    }
    const stored = getOverrides(sessionId).feedEmpty ? [] : feedSessions.get(sessionId).postsState;
    const posts = getOverrides(sessionId).sessionAnnouncement ? [...stored, mockSessionAnnouncementPost] : stored;
    return HttpResponse.json(
      apiResponse(cursorFeedResponse(posts, new URL(request.url).searchParams), 'Feed retrieved successfully'),
    );
  }),

  http.get('/api/posts/group/:groupId', ({ request, params }) => {
    const unauthorized = requireAuth(request);
    if (unauthorized) return unauthorized;
    const groupId = Number(params.groupId);
    const posts = feedSessions
      .get(sessionIdFromRequest(request))
      .postsState.filter((post) => post.groupId === groupId);
    // B10/FEED-17: read by the same id cursor as the home feed.
    return HttpResponse.json(
      apiResponse(cursorFeedResponse(posts, new URL(request.url).searchParams), 'Group posts retrieved successfully'),
    );
  }),

  http.get('/api/posts/hashtag/:tag', ({ request, params }) => {
    const unauthorized = requireAuth(request);
    if (unauthorized) return unauthorized;
    const tag = decodeURIComponent(params.tag as string);
    const posts = feedSessions
      .get(sessionIdFromRequest(request))
      .postsState.filter((post) => post.hashtags.includes(tag));
    return HttpResponse.json(apiResponse(mockPageResponse(posts), 'Posts retrieved successfully'));
  }),

  http.get('/api/posts/broadcast', ({ request }) => {
    const unauthorized = requireAuth(request);
    if (unauthorized) return unauthorized;
    const sessionId = sessionIdFromRequest(request);
    // MSW-1: replaces apiErrors.ts's overrideBroadcastsToError.
    if (getOverrides(sessionId).broadcastsError) {
      return HttpResponse.json(apiError('Simulated broadcasts failure'), { status: 500 });
    }
    // FEED-10: a genuine expiry filter (mirroring the real backend's
    // endpoint name/contract), not a hardcoded single-item array — proves
    // mockExpiredBroadcastPost's exclusion is real filtering, not just an
    // absent fixture.
    const now = new Date();
    const activeBroadcasts = feedSessions
      .get(sessionId)
      .broadcastsState.filter(
        (post) => post.broadcastEndTime === null || new Date(post.broadcastEndTime) > now,
      );
    return HttpResponse.json(
      apiResponse(mockPageResponse(activeBroadcasts), 'Active broadcasts retrieved successfully'),
    );
  }),

  // PROFILE-7: the `/profile` page's Posts tab (`useMyPosts`) — the caller's
  // own posts, read by id cursor like `/posts/feed` (B10). Filtering `postsState` by
  // `userId` alone is enough to match the real backend's contract here: this
  // fixture array only ever holds USER_FEED/GROUP_POST/GROUP_BROADCAST rows
  // (GROUP_SYSTEM/SESSION_POST live in sessions.ts's own state), so there's
  // nothing to additionally exclude the way the real `/posts/mine` does.
  // Must stay before the `:postId` catch-all below, same literal-segment-
  // first ordering rule as every other route in this handler array.
  http.get('/api/posts/mine', ({ request }) => {
    const unauthorized = requireAuth(request);
    if (unauthorized) return unauthorized;
    const sessionId = sessionIdFromRequest(request);
    const posts = feedSessions
      .get(sessionId)
      .postsState.filter((post) => post.userId === mockUser.id);
    // B10/FEED-17: read by the same id cursor as the home feed.
    return HttpResponse.json(
      apiResponse(cursorFeedResponse(posts, new URL(request.url).searchParams), 'Posts retrieved successfully'),
    );
  }),

  // FEED-12: must stay after every literal-segment /api/posts/* GET handler
  // above (feed, group/:groupId, hashtag/:tag, broadcast, mine) — msw matches
  // handlers in array order, and `:postId` would otherwise shadow those
  // literal routes (e.g. a request to /api/posts/feed would match `:postId`
  // first if this handler came before it).
  // CLIENT-SHARE-1 (B11): the read of a post and of its comments is public for a shared link, so no token is required here.
  http.get('/api/posts/:postId', ({ request, params }) => {
    const postId = String(params.postId);
    const post = feedSessions.get(sessionIdFromRequest(request)).postsState.find(
      (candidate) => candidate.id === postId,
    );
    if (!post) return HttpResponse.json(apiError('Post not found'), { status: 404 });
    return HttpResponse.json(apiResponse(post, 'Post retrieved successfully'));
  }),

  http.post('/api/posts/:postId/like', ({ request, params }) => {
    const unauthorized = requireAuth(request);
    if (unauthorized) return unauthorized;
    const postId = String(params.postId);
    const session = feedSessions.get(sessionIdFromRequest(request));
    // A18: the real backend answers a repeat like with 409 POST_ALREADY_LIKED (was 400).
    if (session.postsState.some((post) => post.id === postId && post.isLikedByCurrentUser)) {
      return HttpResponse.json(apiError("Already liked", "POST_ALREADY_LIKED"), { status: 409 });
    }
    session.postsState = session.postsState.map((post) =>
      post.id === postId
        ? { ...post, isLikedByCurrentUser: true, likeCount: post.likeCount + 1 }
        : post,
    );
    return HttpResponse.json(apiResponse(null, 'Post liked successfully'));
  }),

  http.delete('/api/posts/:postId/like', ({ request, params }) => {
    const unauthorized = requireAuth(request);
    if (unauthorized) return unauthorized;
    const postId = String(params.postId);
    const session = feedSessions.get(sessionIdFromRequest(request));
    if (session.postsState.some((post) => post.id === postId && !post.isLikedByCurrentUser)) {
      return HttpResponse.json(apiError("Not currently liked", "POST_NOT_LIKED"), { status: 409 });
    }
    session.postsState = session.postsState.map((post) =>
      post.id === postId
        ? { ...post, isLikedByCurrentUser: false, likeCount: Math.max(0, post.likeCount - 1) }
        : post,
    );
    return HttpResponse.json(apiResponse(null, 'Post unliked successfully'));
  }),

  http.delete('/api/posts/:postId', ({ request, params }) => {
    const unauthorized = requireAuth(request);
    if (unauthorized) return unauthorized;
    const postId = String(params.postId);
    const session = feedSessions.get(sessionIdFromRequest(request));
    session.postsState = session.postsState.filter((post) => post.id !== postId);
    return HttpResponse.json(apiResponse(null, 'Post deleted successfully'));
  }),

  http.post('/api/posts', async ({ request }) => {
    const unauthorized = requireAuth(request);
    if (unauthorized) return unauthorized;
    const sessionId = sessionIdFromRequest(request);
    // MSW-1: replaces failCreatePostOnce.ts's overrideCreatePostToFailOnce —
    // consumed on read, so only the next create-post call is affected.
    if (consumeCreatePostFailOnce(sessionId)) {
      return HttpResponse.json(apiError('Simulated post-creation failure'), { status: 500 });
    }
    const body = (await request.json()) as CreatePostPayload;
    // B13 / CLIENT-MEDIA-4: text or at least one picture, like the server (`POST_CONTENT_REQUIRED`).
    if (!body.content && !(body.mediaIds && body.mediaIds.length > 0)) {
      return HttpResponse.json(apiError('A post needs text or a picture', 'POST_CONTENT_REQUIRED'), { status: 400 });
    }
    // Mirrors PostServiceImpl.createPost's own cross-field validation: an
    // omitted postType defaults to USER_FEED, which then can't carry a
    // groupId. Without this check here, a client bug that forgets to send
    // postType: 'GROUP_POST' for a group post silently "succeeds" against
    // MSW while 400ing against the real backend (found once, for the Groups
    // page's composer — see useGroupsPageData.ts's createPost).
    const postType = body.postType ?? 'USER_FEED';
    if (postType === 'USER_FEED' && body.groupId != null) {
      return HttpResponse.json(
        apiError('USER_FEED posts cannot be associated with a group'),
        { status: 400 },
      );
    }
    // B13, like the real server: at most 10 pictures, and none on a broadcast.
    const mediaIds = body.mediaIds ?? [];
    if (mediaIds.length > 10) {
      return HttpResponse.json(apiError('Too many pictures', 'POST_MEDIA_LIMIT', { max: 10 }), { status: 400 });
    }
    if (mediaIds.length > 0 && postType === 'GROUP_BROADCAST') {
      return HttpResponse.json(apiError('Pictures not allowed', 'POST_MEDIA_NOT_ALLOWED'), { status: 400 });
    }
    const created: Post = {
      ...mockPost,
      id: `${Date.now()}000000`,
      media: mediaIds.map((mediaId, index) => ({
        id: Date.now() + index,
        mediaType: 'image' as const,
        mediaUrl: mockPostPictureUrl(mediaId),
        thumbnailUrl: mockPostPictureUrl(mediaId, true),
        displayOrder: index,
      })),
      content: body.content,
      // C13: like the real server, a created post is made now, and the time is an instant (with a Z), never the fixture's date.
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      postType,
      groupId: body.groupId ?? null,
      // B28, like the real server: a group post takes its group's sport and ignores the request's; a personal post keeps the sport the composer tagged (the page's active pill), else the fixture's, so it stays visible under its own pill.
      sportId:
        (postType === 'GROUP_POST' || postType === 'GROUP_BROADCAST') && body.groupId != null
          ? (groupSportIdInSession(sessionId, body.groupId) ?? mockPost.sportId)
          : (body.sportId ?? mockPost.sportId),
      targetCountryId: body.targetCountryId ?? null,
      targetRegionId: body.targetRegionId ?? null,
      visibility: body.visibility ?? 'public',
      hashtags: [],
      likeCount: 0,
      commentCount: 0,
      isLikedByCurrentUser: false,
      // Real backend default (FEED-7): omitted broadcastEndTime -> now+24h.
      broadcastEndTime: postType === 'GROUP_BROADCAST' ? hoursFromNow(24) : null,
    };
    const session = feedSessions.get(sessionId);
    session.postsState = [created, ...session.postsState];
    // A GROUP_BROADCAST is still a regular post in its group's own feed
    // (postsState above) AND surfaces on the broadcasts rail — mirrors the
    // real backend's dual visibility, same reasoning broadcastsState was
    // split out for (FEED-10).
    if (postType === 'GROUP_BROADCAST') {
      session.broadcastsState = [created, ...session.broadcastsState];
    }
    return HttpResponse.json(apiResponse(created, 'Post created successfully'), { status: 201 });
  }),

  http.get('/api/posts/:postId/comments', ({ request, params }) => {
    const postId = String(params.postId);
    const session = feedSessions.get(sessionIdFromRequest(request));
    return HttpResponse.json(
      apiResponse(mockPageResponse(session.commentsState[postId] ?? []), 'Comments retrieved successfully'),
    );
  }),

  http.post('/api/posts/:postId/comments', async ({ request, params }) => {
    const unauthorized = requireAuth(request);
    if (unauthorized) return unauthorized;
    const postId = String(params.postId);
    const body = (await request.json()) as CreateCommentPayload;
    if (!body.content) {
      return HttpResponse.json(apiError('Validation failed'), { status: 400 });
    }
    const created: Comment = {
      id: Date.now(),
      postId,
      commentType: 'USER',
      userId: mockUser.id,
      userFullName: `${mockUser.firstName} ${mockUser.lastName}`,
      userAvatarUrl: mockUser.avatarUrl,
      content: body.content,
      parentCommentId: body.parentCommentId ?? null,
      likeCount: 0,
      replyCount: 0,
      isLikedByCurrentUser: false,
      replies: [],
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };

    const session = feedSessions.get(sessionIdFromRequest(request));
    if (body.parentCommentId === undefined) {
      session.commentsState = {
        ...session.commentsState,
        [postId]: [created, ...(session.commentsState[postId] ?? [])],
      };
      bumpPostCommentCount(session, postId, 1);
    } else {
      session.commentsState = {
        ...session.commentsState,
        [postId]: (session.commentsState[postId] ?? []).map((comment) =>
          comment.id === body.parentCommentId
            ? { ...comment, replyCount: comment.replyCount + 1, replies: [...comment.replies, created] }
            : comment,
        ),
      };
    }
    return HttpResponse.json(apiResponse(created, 'Comment created successfully'), { status: 201 });
  }),

  http.delete('/api/posts/comments/:commentId', ({ request, params }) => {
    const unauthorized = requireAuth(request);
    if (unauthorized) return unauthorized;
    const commentId = Number(params.commentId);
    const session = feedSessions.get(sessionIdFromRequest(request));
    const located = locateComment(session, commentId);
    if (!located) {
      // CLIENT-SESSION-8: the real backend's DELETE /api/posts/comments/{commentId} is
      // genuinely shared between feed comments and session comments (SESSION-10's
      // SESSION_POST reuse) — this comment id might belong to a session's thread instead.
      if (deleteSessionCommentIfPresent(sessionIdFromRequest(request), commentId)) {
        return HttpResponse.json(apiResponse(null, 'Comment deleted successfully'));
      }
      return HttpResponse.json(apiError('Comment not found'), { status: 404 });
    }

    if (located.parentCommentId === null) {
      session.commentsState = {
        ...session.commentsState,
        [located.postId]: (session.commentsState[located.postId] ?? []).filter(
          (comment) => comment.id !== commentId,
        ),
      };
      bumpPostCommentCount(session, located.postId, -1);
    } else {
      session.commentsState = {
        ...session.commentsState,
        [located.postId]: (session.commentsState[located.postId] ?? []).map((comment) =>
          comment.id === located.parentCommentId
            ? {
                ...comment,
                replyCount: Math.max(0, comment.replyCount - 1),
                replies: comment.replies.filter((reply) => reply.id !== commentId),
              }
            : comment,
        ),
      };
    }
    return HttpResponse.json(apiResponse(null, 'Comment deleted successfully'));
  }),

  http.post('/api/posts/comments/:commentId/like', ({ request, params }) => {
    const unauthorized = requireAuth(request);
    if (unauthorized) return unauthorized;
    const commentId = Number(params.commentId);
    const session = feedSessions.get(sessionIdFromRequest(request));
    const located = locateComment(session, commentId);
    if (!located) return HttpResponse.json(apiError('Comment not found'), { status: 404 });
    transformComment(session, located.postId, commentId, (comment) => ({
      ...comment,
      isLikedByCurrentUser: true,
      likeCount: comment.likeCount + 1,
    }));
    return HttpResponse.json(apiResponse(null, 'Comment liked successfully'));
  }),

  http.delete('/api/posts/comments/:commentId/like', ({ request, params }) => {
    const unauthorized = requireAuth(request);
    if (unauthorized) return unauthorized;
    const commentId = Number(params.commentId);
    const session = feedSessions.get(sessionIdFromRequest(request));
    const located = locateComment(session, commentId);
    if (!located) return HttpResponse.json(apiError('Comment not found'), { status: 404 });
    transformComment(session, located.postId, commentId, (comment) => ({
      ...comment,
      isLikedByCurrentUser: false,
      likeCount: Math.max(0, comment.likeCount - 1),
    }));
    return HttpResponse.json(apiResponse(null, 'Comment unliked successfully'));
  }),
];

/**
 * Test-only seed — lets a spec replace one session's postsState wholesale
 * (e.g. FEED-10's large paginated fixture) before it starts, while every
 * other handler above (like/unlike/comment/create/delete) keeps operating on
 * the same session's array unchanged. MSW-1: reached via the mock server's
 * `/__mock/sessions/:id/seed-paginated-feed` admin route (overrides.ts),
 * replacing the old addInitScript + dynamic-import + worker.use() mechanism.
 */
export function seedPostsState(sessionId: string, posts: Post[]): void {
  feedSessions.get(sessionId).postsState = posts;
}

/** Test-only reset — used by the mock server's `/__mock/sessions/:id/reset`. */
export function resetFeedSession(sessionId: string): void {
  feedSessions.reset(sessionId);
}
