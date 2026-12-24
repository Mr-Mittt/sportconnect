package com.sportconnect.social.post.api.service;

import com.sportconnect.common.dto.CursorPage;
import com.sportconnect.social.post.api.dto.CreatePostRequest;
import com.sportconnect.social.post.api.dto.PostLikeInfoResponse;
import com.sportconnect.social.post.api.dto.PostResponse;
import com.sportconnect.social.post.api.dto.SystemCode;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;

import java.time.Instant;
import java.util.Collection;
import java.util.List;
import java.util.Map;
import java.util.UUID;

public interface PostService {

    PostResponse createPost(UUID userId, CreatePostRequest request);

    /**
     * Creates a {@code GROUP_SYSTEM} post directly, bypassing {@link #createPost}'s validation.
     * Not reachable via the public {@code POST /api/posts} endpoint — {@code createPost} rejects
     * caller-supplied {@code postType == GROUP_SYSTEM} outright, since a self-authored "system"
     * post could otherwise be used to impersonate the system or fabricate a social-graph claim
     * (e.g. a fake "invited by" mention). Intended only for {@code GroupServiceImpl} to call when
     * a new member joins a group (B9). SESSION-GL-63: {@code systemCode} and {@code systemParams} are stored next to the
     * English {@code content} so the client can show the post in the user's language.
     */
    void createSystemPost(Long groupId, UUID authorUserId, String content, SystemCode systemCode,
                          Map<String, String> systemParams);

    /**
     * SESSION-100: creates the {@code SESSION_ANNOUNCEMENT} post of a scheduled public session, authored by its host, public,
     * tagged with the session's {@code sportId} and aimed at {@code countryId}/{@code regionId} (both required: it reaches the Home
     * feed through the community branch). Stores {@code sessionId} and {@code title} as the params of
     * {@code SystemCode.SESSION_ANNOUNCED}, next to an English sentence. At most one per session: a second call for the same
     * {@code sessionId} creates nothing and returns {@code false} (a unique key backs this when two calls race). Not reachable
     * through {@code POST /api/posts} (the type is not creatable). No access check of its own: {@code session-impl} has decided.
     *
     * @return {@code true} when a post was created, {@code false} when one already existed for the session
     */
    boolean createSessionAnnouncementPost(UUID authorUserId, Long sessionId, Long sportId, Long countryId, Long regionId, String title);

    /**
     * SESSION-113: removes the announcement posts of sessions that have started, been cancelled or completed (a soft delete, like
     * {@code deletePost}: the post leaves every feed and stays as a row, so the one-per-session key still holds and a post is never
     * made again for that session). Only {@code SESSION_ANNOUNCEMENT} posts are touched; the session's companion
     * {@code SESSION_POST} thread is not. One statement for all the ids, no per-session call. A session with no post, or one already
     * removed, is skipped, so a repeated or concurrent call is harmless. No access check of its own: {@code session-impl} has decided.
     *
     * @return how many posts were removed
     */
    int deactivateSessionAnnouncementPosts(Collection<Long> sessionIds);

    /**
     * Creates a {@code SESSION_POST} directly, bypassing {@link #createPost}'s validation. Not
     * reachable via the public {@code POST /api/posts} endpoint — {@code createPost} rejects
     * caller-supplied {@code postType == SESSION_POST} outright, same spoofing guard as {@code
     * GROUP_SYSTEM}. Intended only for {@code SessionServiceImpl.createSession} to call, inline in
     * the same transaction, so a session and its comment-thread anchor are created or rolled back
     * together. The post is never {@code groupId}-scoped (even for a group-linked session) and
     * carries no {@code sessionId} — {@code post-impl} never needs to resolve which session a post
     * belongs to; {@code session-impl} holds the reverse link ({@code Session.postId}) and is the
     * side that resolves it (see {@code PostGate}'s {@code SESSION_POST} case, which calls back
     * into {@code session-api} with the post's own id). Returns the new post's id so the caller can
     * persist it as {@code Session.postId}.
     */
    Long createSessionPost(UUID authorUserId, String content);

    /** SESSION-55: creates the {@code SEASON_POST} anchor of a group season, the way {@link #createSessionPost} does for a session. */
    Long createSeasonPost(UUID authorUserId, String content);

    /**
     * Gated by {@code post-impl}'s {@code PostGate} (A14 —
     * {@code documentation/md/adr/RESOURCE_ACCESS_GATE_ADR.md}): throws {@code NotFoundException}
     * if the post doesn't exist, is soft-deleted, or its parent group is inactive; throws {@code
     * ForbiddenException} if it exists but {@code currentUserId} can't see it (non-member of a
     * group post, non-owner of a private/friends post they're not friends with).
     */
    PostResponse getPostById(Long postId, UUID currentUserId);

    /**
     * Batch equivalent of {@link #getPostById}, for callers resolving several posts by id at
     * once (e.g. a group's pinned posts) — avoids one query per post. Posts that don't exist or
     * are soft-deleted are silently absent from the result map rather than throwing, since a
     * caller resolving several ids at once typically wants to render what it can and skip the
     * rest (see {@code GroupServiceImpl.getPinnedPosts}).
     */
    Map<Long, PostResponse> getPostsByIds(List<Long> postIds, UUID currentUserId);
    
    /**
     * The caller's own {@code USER_FEED} posts, newest created first, by the same id cursor as {@link #getPersonalizedFeed} (B10): no
     * cursor is the newest {@code size}; {@code topId} and {@code bottomId} together bring the posts newer than the top first, then older
     * than the bottom. {@code size} is clamped to 1..50.
     *
     * @throws com.sportconnect.common.exception.BadRequestException {@code POST_FEED_CURSOR_INVALID} for one marker or {@code topId < bottomId}
     */
    CursorPage<PostResponse> getMyPosts(UUID userId, Long topId, Long bottomId, int size);
    
    /**
     * The caller's home feed, newest created first, read by id cursor (B8).
     *
     * <p>Sources: the caller's own {@code USER_FEED} posts (any visibility), friends' {@code USER_FEED}
     * posts that are {@code public} or {@code friends}, and {@code GROUP_POST}s of the caller's groups
     * that match one of their sport profiles, and (B9, only when {@code countryId} or {@code regionId} is sent) the community posts: active, public,
     * sport-tagged {@code USER_FEED} posts aimed at that country (the whole country, or {@code regionId}), or at that region when only {@code regionId} is sent. The order is the post id (a Snowflake id), so it is
     * creation order; {@code last_interaction_at} is no longer read.
     *
     * <p>With no cursor the newest {@code size} posts are returned. With a cursor ({@code topId} and
     * {@code bottomId} together: the largest and smallest ids the caller already holds) the posts
     * newer than {@code topId} come first (the ones closest to {@code topId}, listed newest first),
     * then, if the page is not full, posts older than {@code bottomId}, newest first. Sending back the
     * markers of what was loaded repeats and skips nothing.
     *
     * @param callerId the signed-in user
     * @param topId the largest id held, or null for the first load
     * @param bottomId the smallest id held; null exactly when {@code topId} is null
     * @param sportId when set, only posts of this sport and posts with no sport
     * @param countryId when set, adds the public posts aimed at this country; with neither countryId nor regionId there are no community posts
     * @param regionId with {@code countryId}: also the posts aimed at this region (the country-wide ones always come); alone: only the posts aimed at this region
     * @param size the page size; clamped to 1..50
     * @return the page and the markers to send next
     * @throws com.sportconnect.common.exception.BadRequestException {@code POST_FEED_CURSOR_INVALID}
     *         when only one marker is given or {@code topId < bottomId}
     */
    CursorPage<PostResponse> getPersonalizedFeed(UUID callerId, Long topId, Long bottomId, Long sportId, Long countryId,
            Long regionId, int size);
    
    /**
     * A group's posts, newest created first, by the same id cursor as {@link #getMyPosts} (B10). Members only.
     *
     * @throws com.sportconnect.common.exception.ForbiddenException {@code POST_GROUP_MEMBER_REQUIRED} for a non-member or no caller
     * @throws com.sportconnect.common.exception.BadRequestException {@code POST_FEED_CURSOR_INVALID} for a bad cursor
     */
    CursorPage<PostResponse> getGroupPosts(Long groupId, UUID currentUserId, Long topId, Long bottomId, int size);
    
    PostResponse updatePost(Long postId, UUID userId, CreatePostRequest request);
    
    void deletePost(Long postId, UUID userId);
    
    /** Same {@code PostGate} contract as {@link #getPostById} — gates on the post before recording the like. */
    void likePost(Long postId, UUID userId);

    /** Same {@code PostGate} contract as {@link #getPostById} — gates on the post before removing the like. */
    void unlikePost(Long postId, UUID userId);

    /**
     * SESSION-10/A17 — bypasses {@code PostGate} entirely, delegating to the same like logic
     * {@link #likePost} uses. Intended only for {@code SessionServiceImpl} to call, after it has
     * already done its own participant/group-member authorization via its own {@code SessionGate}
     * — a {@code SESSION_POST} is otherwise invisible via {@code /api/posts/**}. Throws {@code
     * NotFoundException} if {@code postId} doesn't resolve to an active {@code SESSION_POST} —
     * same {@code postType} check {@code CommentService}'s bypass methods use, and for the same
     * reason: without it, this method could like any post, not just a session's anchor. No
     * secondary-id cross-check is needed here (unlike {@code CommentService.likeSessionComment}'s
     * {@code commentId}) — {@code postId} is the only thing being acted on, and
     * {@code SessionServiceImpl} always passes its own resolved {@code session.getPostId()}.
     */
    void likeSessionPost(Long postId, UUID userId);

    /** Same bypass contract as {@link #likeSessionPost}. */
    void unlikeSessionPost(Long postId, UUID userId);

    /**
     * Batch equivalent of a per-post like lookup, for {@code session-impl}'s
     * {@code mapToResponses} to resolve every session's {@code SESSION_POST}
     * {@code likeCount}/{@code isLikedByCurrentUser} in one round trip instead of one call per
     * session (no-N+1 rule, applies across domain boundaries same as {@link #getPostsByIds}).
     * Bypasses {@code PostGate} same as {@link #likeSessionPost} — intended only for
     * {@code SessionServiceImpl} to call, after it has already resolved which sessions/postIds
     * it's mapping. Any {@code postId} that doesn't resolve to a real, active
     * {@code SESSION_POST} is silently absent from the result map (same "resolve what you can,
     * skip the rest" precedent as {@link #getPostsByIds}) — {@code currentUserId} may be
     * {@code null} (unauthenticated/system caller), in which case every entry's
     * {@code isLikedByCurrentUser} is {@code false}.
     */
    Map<Long, PostLikeInfoResponse> getSessionPostLikeInfo(List<Long> postIds, UUID currentUserId);

    Page<PostResponse> getPostsByHashtag(String tag, UUID currentUserId, Pageable pageable);

    Page<PostResponse> getActiveBroadcasts(UUID callerId, Pageable pageable);

    /**
     * B26: for each of the given groups, the <b>text</b> of its newest active broadcast (a {@code GROUP_BROADCAST} post that is active
     * and whose end time is still in the future), in one batched lookup. Only the text: the suggestions card shows no author and no
     * time. A group with no active broadcast is simply absent from the map.
     *
     * <p><b>This read leaves the membership gate on purpose</b> (owner decision, 2026-12-04: the broadcast of a <em>public</em>
     * group is visible to people who are not members yet, so it can invite them): it takes no caller. Because of that, it keeps
     * only the ids of groups that are public <em>and</em> active, asking the group domain once ({@code
     * GroupService.getPublicActiveGroupIds}); the broadcast of a private or inactive group is never returned, whoever passes its
     * id. It does not touch {@code PostGate}: {@code GET /api/posts/{id}}, the group feed and the comments stay members-only.
     *
     * <p>Flow: filter the ids to public active groups (one call), read the active broadcasts of those groups newest first (one
     * query, a projection of the group id and the text only), keep the newest per group. No user lookup.
     *
     * @param groupIds the groups to look up (null or empty gives an empty map)
     * @return group id to the text of its newest active broadcast; never null
     */
    Map<Long, String> getActiveBroadcastContents(List<Long> groupIds);

    /**
     * B26: for each of the given groups, <b>when</b> its newest active broadcast was created, and nothing else (two columns: no text,
     * no author). The light first step of "Groups you may want to join": the broadcasts decide the order over <em>every</em> eligible
     * group, whatever the number, and only the page that results is then filled in with {@link #getActiveBroadcastContents}. A group
     * with no active broadcast is absent from the map.
     *
     * <p>Same visibility rule as {@link #getActiveBroadcastContents}: no caller, so only the ids of public, active groups are looked
     * up (one {@code GroupService.getPublicActiveGroupIds} call per chunk). The ids are processed in chunks of 1,000 so the lists stay
     * inside the database's bind-parameter limit however many groups are eligible: a few queries, never one per group.
     *
     * @param groupIds the groups to look up (null or empty gives an empty map)
     * @return group id to the creation time of its newest active broadcast; never null
     */
    Map<Long, Instant> getActiveBroadcastCreatedAt(List<Long> groupIds);

    PostResponse updateBroadcastEndTime(Long postId, UUID callerId, Instant newEndTime);

    /**
     * B7: every distinct user who has written an active comment or reply on the post, in one batched query and as ids only (system
     * entries are not counted). Used by {@code notification-impl} to build the audience of a new comment, {post owner} plus these ids
     * minus the commenter, without one call per comment.
     *
     * <p><b>Leaves {@code PostGate} on purpose</b>: it takes no caller and returns ids, like {@link #getActiveBroadcastContents}; it is
     * not wired to any controller of this module. A post that does not exist or has no comments gives an empty list.
     *
     * @param postId the post
     * @return the distinct commenter ids, never null
     */
    List<UUID> getDistinctCommenterIds(Long postId);
}
