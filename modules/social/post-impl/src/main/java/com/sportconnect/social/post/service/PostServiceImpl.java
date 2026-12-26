package com.sportconnect.social.post.service;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.sportconnect.common.dto.CursorPage;
import com.sportconnect.common.exception.BadRequestException;
import com.sportconnect.common.exception.ConflictException;
import com.sportconnect.common.exception.ForbiddenException;
import com.sportconnect.common.exception.NotFoundException;
import com.sportconnect.group.api.service.GroupService;
import com.sportconnect.reference.api.service.ReferenceService;
import com.sportconnect.social.post.access.PostGate;
import com.sportconnect.social.post.api.dto.CommentResponse;
import com.sportconnect.social.post.api.dto.CreatePostRequest;
import com.sportconnect.social.post.api.dto.PostLikeInfoResponse;
import com.sportconnect.social.post.api.dto.PostMediaResponse;
import com.sportconnect.social.post.api.dto.PostResponse;
import com.sportconnect.social.post.api.dto.PostType;
import com.sportconnect.social.post.api.dto.SystemCode;
import com.sportconnect.social.post.api.event.PostEventTypes;
import com.sportconnect.social.post.api.event.PostLikeRemovedEvent;
import com.sportconnect.social.post.api.event.PostLikedEvent;
import com.sportconnect.social.post.api.service.HashtagService;
import com.sportconnect.social.post.api.service.PostService;
import com.sportconnect.social.post.entity.Comment;
import com.sportconnect.social.post.entity.Post;
import com.sportconnect.social.post.entity.PostLike;
import com.sportconnect.social.post.repository.CommentRepository;
import com.sportconnect.social.post.repository.ActiveBroadcastTime;
import com.sportconnect.social.post.repository.ActiveBroadcastContent;
import com.sportconnect.social.post.repository.PostHashtagRepository;
import com.sportconnect.social.post.repository.PostLikeRepository;
import com.sportconnect.social.post.repository.PostRepository;
import com.sportconnect.sport.api.service.UserSportProfileService;
import com.sportconnect.user.api.dto.UserSummaryResponse;
import com.sportconnect.user.api.service.UserFriendService;
import com.sportconnect.user.api.service.UserService;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.locationtech.jts.geom.Coordinate;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.data.redis.core.script.RedisScript;
import org.locationtech.jts.geom.GeometryFactory;
import org.locationtech.jts.geom.Point;
import org.locationtech.jts.geom.PrecisionModel;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Pageable;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionTemplate;

import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.Collection;
import java.util.Collections;
import java.util.HashMap;
import java.util.List;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.UUID;
import java.util.function.BiFunction;
import java.util.function.Function;
import java.util.function.LongSupplier;
import java.util.stream.Collectors;

@Slf4j
@Service
@RequiredArgsConstructor
public class PostServiceImpl implements PostService {

    /** Largest page the home feed returns, whatever the caller asks for (B8). */
    private static final int MAX_FEED_PAGE_SIZE = 50;

    private static final RedisScript<Long> INCR_IF_EXISTS = RedisScript.of(
            "if redis.call('exists', KEYS[1]) == 1 then return redis.call('incr', KEYS[1]) end return nil",
            Long.class);

    private static final RedisScript<Long> DECR_IF_EXISTS = RedisScript.of(
            "if redis.call('exists', KEYS[1]) == 1 then return redis.call('decr', KEYS[1]) end return nil",
            Long.class);

    // getMyPosts ("my posts") is scoped to USER_FEED only — GROUP_POST/GROUP_BROADCAST belong to
    // a specific group's own feed, not a personal post history, and GROUP_SYSTEM/SESSION_POST are
    // internal anchors, never meant to be reachable via /api/posts/** as a real "post" at all (see
    // SESSION_POST's own doc comment in post-impl/CLAUDE.md).
    private static final List<PostType> USER_VISIBLE_POST_TYPES = List.of(PostType.USER_FEED);

    private final PostRepository postRepository;
    private final PostLikeRepository postLikeRepository;
    private final CommentRepository commentRepository;
    private final PostHashtagRepository postHashtagRepository;
    private final GroupService groupService;
    private final UserFriendService userFriendService;
    private final UserService userService;
    private final HashtagService hashtagService;
    private final StringRedisTemplate stringRedisTemplate;
    private final ObjectMapper objectMapper;
    private final PostGate postGate;
    private final PostOutboxWriter postOutboxWriter;
    private final ReferenceService referenceService;
    private final UserSportProfileService userSportProfileService;
    private final PostPictureService pictures;
    private final TransactionTemplate transactionTemplate;
    private final GeometryFactory geometryFactory = new GeometryFactory(new PrecisionModel(), 4326);

    /**
     * Creates a post. B13: not {@code @Transactional} itself. Its pictures are moved to the bucket the post's rule names
     * ({@link PostPictureService#arePrivate}) <b>before</b> the transaction opens (the media move must run outside a database
     * transaction and never after a claim of the same picture), then {@link #createPostInTransaction} runs in one transaction that
     * also claims them.
     */
    @Override
    public PostResponse createPost(UUID userId, CreatePostRequest request) {
        PostType postType = request.getPostType() != null ? request.getPostType() : PostType.USER_FEED;
        List<UUID> mediaIds = pictures.validate(postType, request);
        requireContentOrPictures(request, mediaIds != null && !mediaIds.isEmpty());
        if (mediaIds != null && !mediaIds.isEmpty() && PostPictureService.carriesPictures(postType)) {
            pictures.alignBuckets(userId, mediaIds, !PostPictureService.arePrivate(postType, request.getSportId()));
        }
        return transactionTemplate.execute(status -> createPostInTransaction(userId, request, postType, mediaIds));
    }

    /**
     * A post needs text or at least one picture (a picture-only post stores {@code ""}, the column is NOT NULL). Without either:
     * {@code POST_CONTENT_REQUIRED} (400). Normalizes a missing text to {@code ""} on the request.
     */
    private static void requireContentOrPictures(CreatePostRequest request, boolean hasPictures) {
        String content = request.getContent() == null ? "" : request.getContent();
        if (content.isBlank()) {
            if (!hasPictures) {
                throw new BadRequestException("POST_CONTENT_REQUIRED", "A post needs text or a picture", null);
            }
            content = "";
        }
        request.setContent(content);
    }

    private PostResponse createPostInTransaction(UUID userId, CreatePostRequest request, PostType postType, List<UUID> mediaIds) {
        Long groupId = request.getGroupId();

        if (postType == PostType.GROUP_SYSTEM) {
            throw new BadRequestException("POST_TYPE_NOT_CREATABLE", "GROUP_SYSTEM posts cannot be created directly", Map.of("postType", "GROUP_SYSTEM"));
        }
        if (postType != null && (postType.isThreadAnchor() || postType == PostType.SESSION_ANNOUNCEMENT)) {
            throw new BadRequestException("POST_TYPE_NOT_CREATABLE", postType + " posts cannot be created directly", Map.of("postType", postType.name()));
        }
        if (postType == PostType.USER_FEED && groupId != null) {
            throw new BadRequestException("POST_GROUP_NOT_ALLOWED", "USER_FEED posts cannot be associated with a group", null);
        }
        if ((postType == PostType.GROUP_POST || postType == PostType.GROUP_BROADCAST) && groupId == null) {
            throw new BadRequestException("POST_GROUP_ID_REQUIRED", "Group posts require a groupId", null);
        }
        if (postType == PostType.GROUP_POST && !groupService.isGroupMember(groupId, userId)) {
            throw new ForbiddenException("POST_GROUP_MEMBER_REQUIRED", "You must be a group member to post in this group", null);
        }
        if (postType == PostType.GROUP_BROADCAST && !groupService.canManagePosts(groupId, userId)) {
            throw new ForbiddenException("POST_BROADCAST_ADMIN_REQUIRED", "Only group owners and admins can create broadcast posts", null);
        }

        requireValidSportAndTarget(userId, postType, request);

        Instant broadcastEndTime = null;
        if (postType == PostType.GROUP_BROADCAST) {
            if (postRepository.existsActiveGroupBroadcast(groupId)) {
                throw new ConflictException("POST_BROADCAST_ALREADY_ACTIVE", "This group already has an active broadcast", null);
            }
            Instant now = Instant.now();
            broadcastEndTime = request.getBroadcastEndTime() != null
                    ? request.getBroadcastEndTime()
                    : now.plus(24, ChronoUnit.HOURS);
            if (!broadcastEndTime.isAfter(now)) {
                throw new BadRequestException("POST_BROADCAST_END_TIME_PAST", "broadcastEndTime must be in the future", null);
            }
        }

        // B28: a group post's sport is the group's, read here, never what the request carries (the client stopped sending it).
        Long sportId = postType == PostType.GROUP_POST || postType == PostType.GROUP_BROADCAST
                ? groupService.getGroupSportId(groupId)
                : request.getSportId();

        Post post = Post.builder()
                .userId(userId)
                .groupId(groupId)
                .postType(postType)
                .content(request.getContent())
                .locationName(request.getLocationName())
                .sportId(sportId)
                .targetCountryId(request.getTargetCountryId())
                .targetRegionId(request.getTargetRegionId())
                .visibility(request.getVisibility() != null ? request.getVisibility() : "public")
                .broadcastEndTime(broadcastEndTime)
                .build();

        if (request.getLatitude() != null && request.getLongitude() != null) {
            Point location = geometryFactory.createPoint(
                    new Coordinate(request.getLongitude(), request.getLatitude())
            );
            post.setLocation(location);
        }

        if (mediaIds != null && !mediaIds.isEmpty()) {
            pictures.replace(post, userId, mediaIds);
        }

        post = postRepository.save(post);
        hashtagService.extractAndSaveHashtags(post.getId(), request.getContent());
        log.info("Created post {} for user {}", post.getId(), userId);

        List<Post> single = List.of(post);
        return mapToResponse(post, userId, hashtagService.getTagsForPost(post.getId()),
                getUsersForPosts(single), pictures.resolve(single, userId));
    }

    @Override
    @Transactional
    public void createSystemPost(Long groupId, UUID authorUserId, String content, SystemCode systemCode,
                                 Map<String, String> systemParams) {
        Post post = Post.builder()
                .userId(authorUserId)
                .groupId(groupId)
                .postType(PostType.GROUP_SYSTEM)
                .sportId(groupService.getGroupSportId(groupId))
                .content(content)
                .systemCode(systemCode)
                .systemParams(systemParams)
                .visibility("public")
                .build();
        postRepository.save(post);
        log.info("Created GROUP_SYSTEM post for group {} authored by {}", groupId, authorUserId);
    }

    @Override
    @Transactional
    public boolean createSessionAnnouncementPost(UUID authorUserId, Long sessionId, Long sportId, Long countryId, Long regionId,
                                                 String title) {
        if (postRepository.existsBySourceSessionId(sessionId)) {
            return false;
        }
        // saveAndFlush: the unique key on source_session_id fires here, inside this call, when two calls for one session race.
        postRepository.saveAndFlush(Post.builder()
                .userId(authorUserId)
                .postType(PostType.SESSION_ANNOUNCEMENT)
                .sportId(sportId)
                .targetCountryId(countryId)
                .targetRegionId(regionId)
                .sourceSessionId(sessionId)
                .content("New session: " + title)
                .systemCode(SystemCode.SESSION_ANNOUNCED)
                .systemParams(Map.of("sessionId", String.valueOf(sessionId), "title", title))
                .visibility("public")
                .build());
        log.info("Created SESSION_ANNOUNCEMENT post for session {} authored by {}", sessionId, authorUserId);
        return true;
    }

    /** {@inheritDoc} One conditional UPDATE: a post already inactive is not matched, so a second call changes nothing. */
    @Override
    @Transactional
    public int deactivateSessionAnnouncementPosts(Collection<Long> sessionIds) {
        if (sessionIds == null || sessionIds.isEmpty()) {
            return 0;
        }
        int removed = postRepository.deactivateSessionAnnouncements(sessionIds);
        if (removed > 0) {
            log.info("Removed {} SESSION_ANNOUNCEMENT post(s) of {} ended session(s)", removed, sessionIds.size());
        }
        return removed;
    }

    @Override
    @Transactional
    public Long createSessionPost(UUID authorUserId, String content) {
        Post post = Post.builder()
                .userId(authorUserId)
                .groupId(null)
                .postType(PostType.SESSION_POST)
                .content(content)
                .visibility("private")
                .build();
        post = postRepository.save(post);
        log.info("Created SESSION_POST {} authored by {}", post.getId(), authorUserId);
        return post.getId();
    }

    /** {@inheritDoc} Same shape as {@link #createSessionPost}: no group, private, never in a feed (the season's gate decides access). */
    @Override
    @Transactional
    public Long createSeasonPost(UUID authorUserId, String content) {
        Post post = Post.builder()
                .userId(authorUserId)
                .groupId(null)
                .postType(PostType.SEASON_POST)
                .content(content)
                .visibility("private")
                .build();
        post = postRepository.save(post);
        log.info("Created SEASON_POST {} authored by {}", post.getId(), authorUserId);
        return post.getId();
    }

    @Override
    @Transactional(readOnly = true)
    public PostResponse getPostById(Long postId, UUID currentUserId) {
        Post post = postGate.require(postRepository.findById(postId).orElse(null), currentUserId,
                "POST_NOT_FOUND", "Post not found",
                "POST_FORBIDDEN", "You don't have access to this post");
        List<Post> single = List.of(post);
        return mapToResponse(post, currentUserId, hashtagService.getTagsForPost(post.getId()),
                getUsersForPosts(single), pictures.resolve(single, currentUserId));
    }

    @Override
    @Transactional(readOnly = true)
    public Map<Long, PostResponse> getPostsByIds(List<Long> postIds, UUID currentUserId) {
        if (postIds.isEmpty()) {
            return Map.of();
        }
        List<Post> posts = postRepository.findByIdInAndIsActiveTrue(postIds);
        Map<Long, List<String>> hashtagsByPostId = getHashtagsForPosts(posts);
        Map<UUID, UserSummaryResponse> usersById = getUsersForPosts(posts);
        Map<Long, List<PostMediaResponse>> mediaByPostId = pictures.resolve(posts, currentUserId);
        return posts.stream().collect(Collectors.toMap(
                Post::getId,
                post -> mapToResponse(post, currentUserId, hashtagsByPostId.getOrDefault(post.getId(), List.of()),
                        usersById, mediaByPostId)));
    }

    @Override
    @Transactional(readOnly = true)
    public CursorPage<PostResponse> getMyPosts(UUID userId, Long topId, Long bottomId, int size) {
        return loadCursorPage(userId, topId, bottomId, size,
                page -> postRepository.findOwnNewest(userId, USER_VISIBLE_POST_TYPES, page),
                (top, page) -> postRepository.findOwnNewerThan(userId, USER_VISIBLE_POST_TYPES, top, page),
                (bottom, page) -> postRepository.findOwnOlderThan(userId, USER_VISIBLE_POST_TYPES, bottom, page));
    }

    @Override
    @Transactional(readOnly = true)
    public CursorPage<PostResponse> getPersonalizedFeed(UUID callerId, Long topId, Long bottomId, Long sportId,
            Long countryId, Long regionId, int size) {
        requireValidCursor(topId, bottomId);

        List<UUID> friendIds = userFriendService.getAcceptedFriendIds(callerId);
        List<Long> groupIds = groupService.getGroupIdsBySportProfiles(callerId);

        // JPQL IN() with empty collections is invalid — use sentinel values that match nothing
        List<UUID> safeFriendIds = friendIds.isEmpty() ? List.of(new UUID(0, 0)) : friendIds;
        List<Long> safeGroupIds = groupIds.isEmpty() ? List.of(-1L) : groupIds;
        boolean filterBySport = sportId != null;
        long sport = filterBySport ? sportId : 0L;
        // B9: the community source is on when a country or a region is sent. Country 0 means no country condition (a region on
        // its own); region 0 matches no region, so a country on its own gets only the posts aimed at the whole country.
        boolean filterCommunity = countryId != null || regionId != null;
        long community = countryId != null ? countryId : 0L;
        long region = regionId != null ? regionId : 0L;

        return loadCursorPage(callerId, topId, bottomId, size,
                page -> postRepository.findFeedNewest(callerId, safeFriendIds, safeGroupIds,
                        filterBySport, sport, filterCommunity, community, region, page),
                (top, page) -> postRepository.findFeedNewerThan(callerId, safeFriendIds, safeGroupIds,
                        filterBySport, sport, filterCommunity, community, region, top, page),
                (bottom, page) -> postRepository.findFeedOlderThan(callerId, safeFriendIds, safeGroupIds,
                        filterBySport, sport, filterCommunity, community, region, bottom, page));
    }

    @Override
    @Transactional(readOnly = true)
    public CursorPage<PostResponse> getGroupPosts(Long groupId, UUID currentUserId, Long topId, Long bottomId, int size) {
        if (currentUserId == null || !groupService.isGroupMember(groupId, currentUserId)) {
            throw new ForbiddenException("POST_GROUP_MEMBER_REQUIRED", "You must be a group member to view posts", null);
        }
        return loadCursorPage(currentUserId, topId, bottomId, size,
                page -> postRepository.findGroupNewest(groupId, page),
                (top, page) -> postRepository.findGroupNewerThan(groupId, top, page),
                (bottom, page) -> postRepository.findGroupOlderThan(groupId, bottom, page));
    }

    /** B8/B10: a cursor is both markers or none, and the top is not below the bottom. */
    private static void requireValidCursor(Long topId, Long bottomId) {
        if ((topId == null) != (bottomId == null) || (topId != null && topId < bottomId)) {
            throw new BadRequestException("POST_FEED_CURSOR_INVALID",
                    "topId and bottomId must be sent together, with topId not below bottomId",
                    Map.of("topId", String.valueOf(topId), "bottomId", String.valueOf(bottomId)));
        }
    }

    /**
     * B8/B10: the one place a newest/older id cursor is read, shared by the home feed, a group's posts and the caller's own posts, so
     * they cannot drift apart. Each reader passes three fetchers over its own sources, each given a {@code PageRequest} of one row more
     * than it needs (to learn {@code hasMore}): the newest posts, the posts newer than a top id (oldest first), and the posts older than
     * a bottom id (newest first).
     *
     * <p>No cursor: the newest {@code size} posts. With a cursor, the posts newer than {@code topId} come first (the ones closest to it
     * listed newest first), and when they fill the page the rest waits; otherwise the page is topped up from the posts older than
     * {@code bottomId}. The response carries the largest and smallest id the client then holds.
     */
    private CursorPage<PostResponse> loadCursorPage(UUID callerId, Long topId, Long bottomId, int size,
            Function<Pageable, List<Post>> newest,
            BiFunction<Long, Pageable, List<Post>> newerThan,
            BiFunction<Long, Pageable, List<Post>> olderThan) {
        requireValidCursor(topId, bottomId);
        int pageSize = Math.max(1, Math.min(size, MAX_FEED_PAGE_SIZE));

        List<Post> pagePosts;
        boolean hasMore;
        if (topId == null) {
            List<Post> rows = newest.apply(PageRequest.of(0, pageSize + 1));
            hasMore = rows.size() > pageSize;
            pagePosts = hasMore ? rows.subList(0, pageSize) : rows;
        } else {
            // Posts newer than the top come first, the ones closest to the top (oldest of them) first.
            List<Post> newer = newerThan.apply(topId, PageRequest.of(0, pageSize + 1));
            if (newer.size() >= pageSize) {
                List<Post> taken = new ArrayList<>(newer.subList(0, pageSize));
                Collections.reverse(taken);
                pagePosts = taken;
                hasMore = newer.size() > pageSize || !olderThan.apply(bottomId, PageRequest.of(0, 1)).isEmpty();
            } else {
                int remaining = pageSize - newer.size();
                List<Post> older = olderThan.apply(bottomId, PageRequest.of(0, remaining + 1));
                hasMore = older.size() > remaining;
                List<Post> merged = new ArrayList<>(pageSize);
                for (int i = newer.size() - 1; i >= 0; i--) {
                    merged.add(newer.get(i));
                }
                merged.addAll(hasMore ? older.subList(0, remaining) : older);
                pagePosts = merged;
            }
        }

        Map<Long, List<String>> hashtagsByPostId = getHashtagsForPosts(pagePosts);
        Map<UUID, UserSummaryResponse> usersById = getUsersForPosts(pagePosts);
        Map<Long, List<PostMediaResponse>> mediaByPostId = pictures.resolve(pagePosts, callerId);
        List<PostResponse> content = pagePosts.stream()
                .map(post -> mapToResponse(post, callerId,
                        hashtagsByPostId.getOrDefault(post.getId(), List.of()), usersById, mediaByPostId))
                .toList();

        Long nextTop = topId;
        Long nextBottom = bottomId;
        for (Post post : pagePosts) {
            nextTop = nextTop == null ? post.getId() : Math.max(nextTop, post.getId());
            nextBottom = nextBottom == null ? post.getId() : Math.min(nextBottom, post.getId());
        }
        return new CursorPage<>(content, nextTop, nextBottom, hasMore);
    }

    /**
     * B9: the sport and community-target rules of a new post, run before anything is written.
     *
     * <p>Flow, for a {@code USER_FEED} post: (1) a post that names a sport needs the author to hold an active profile for that
     * active sport ({@code POST_SPORT_PROFILE_REQUIRED}, the same rule {@code GroupServiceImpl.createGroup} applies); (2) a
     * community target (a country, or a country and a region) is allowed only on a public post that has a sport
     * ({@code POST_TARGET_NOT_ALLOWED}), because the feed shows community posts only when public and sport-tagged; (3) the pair is
     * then checked by {@link ReferenceService#requireValidSelection} (its own coded 400s: region without country, unknown country,
     * region not in that country). For every other post type a target is refused ({@code POST_TARGET_NOT_ALLOWED}) and the sport is
     * not checked here (group posts keep their existing behaviour).
     *
     * <p>The server stores exactly what is sent and never fills a target itself, so a target the client cleared stays cleared.
     */
    private void requireValidSportAndTarget(UUID userId, PostType postType, CreatePostRequest request) {
        boolean hasTarget = request.getTargetCountryId() != null || request.getTargetRegionId() != null;
        if (postType != PostType.USER_FEED) {
            if (hasTarget) {
                throw new BadRequestException("POST_TARGET_NOT_ALLOWED",
                        "Only a public post on your own feed can be aimed at a country or region", Map.of("postType", postType.name()));
            }
            return;
        }
        requireActiveSportProfile(userId, request.getSportId());
        if (!hasTarget) {
            return;
        }
        String visibility = request.getVisibility() != null ? request.getVisibility() : "public";
        if (!"public".equals(visibility) || request.getSportId() == null) {
            throw new BadRequestException("POST_TARGET_NOT_ALLOWED",
                    "A post can be aimed at a country or region only when it is public and has a sport", null);
        }
        referenceService.requireValidSelection(request.getTargetCountryId(), request.getTargetRegionId());
    }

    /** B9: a post that names a sport needs the author's active profile for that (active) sport; a sportless post needs nothing. */
    private void requireActiveSportProfile(UUID userId, Long sportId) {
        if (sportId != null && !userSportProfileService.hasActiveProfileForActiveSport(userId, sportId)) {
            throw new BadRequestException("POST_SPORT_PROFILE_REQUIRED",
                    "You need an active profile for this sport to post about it", Map.of("sportId", sportId));
        }
    }

    /** What an edit needs to know about the post as it was before, read in one short transaction. */
    private record EditBase(PostType postType, UUID authorId, Long sportId, List<UUID> mediaIds) {
    }

    private EditBase readEditBase(Long postId) {
        return transactionTemplate.execute(status -> postRepository.findByIdAndIsActiveTrue(postId)
                .map(post -> new EditBase(post.getPostType(), post.getUserId(), post.getSportId(), pictures.mediaIdsOf(post)))
                .orElse(null));
    }

    /**
     * Edits a post. B13: not {@code @Transactional} itself, for the reason {@link #createPost} is not. Flow: read the post as it is;
     * check what the request says about pictures; when the author's pictures may have to change bucket (a new list, or a sport change
     * that flips the audience) move them <b>before</b> the transaction; then {@link #updatePostInTransaction} runs with the post row
     * locked and refuses with {@code 409 POST_CHANGED_RETRY} when the post's sport or pictures changed since this read (another edit
     * got there first), because the moves assumed that state. When anything fails after a move began, the post's pictures are moved
     * again to the bucket of the post as it is saved (best effort, logged on failure) and the original error is rethrown.
     */
    @Override
    public PostResponse updatePost(Long postId, UUID userId, CreatePostRequest request) {
        EditBase base = readEditBase(postId);
        if (base == null) {
            throw new NotFoundException("POST_NOT_FOUND", "Post not found", null);
        }
        List<UUID> wanted = pictures.validate(base.postType(), request);
        if (PostPictureService.carriesPictures(base.postType()) && base.authorId().equals(userId)) {
            Long newSportId = base.postType() == PostType.USER_FEED ? request.getSportId() : base.sportId();
            boolean flips = PostPictureService.arePrivate(base.postType(), base.sportId())
                    != PostPictureService.arePrivate(base.postType(), newSportId);
            List<UUID> toAlign = wanted != null ? wanted : (flips ? base.mediaIds() : List.of());
            if (!toAlign.isEmpty()) {
                try {
                    pictures.alignBuckets(userId, toAlign, !PostPictureService.arePrivate(base.postType(), newSportId));
                    EditBase fixedBase = base;
                    return transactionTemplate.execute(status -> updatePostInTransaction(postId, userId, request, wanted, fixedBase));
                } catch (RuntimeException e) {
                    realignAfterFailure(postId, userId);
                    throw e;
                }
            }
        }
        EditBase withoutMoves = null; // nothing was moved, so there is no state the edit must still match
        return transactionTemplate.execute(status -> updatePostInTransaction(postId, userId, request, wanted, withoutMoves));
    }

    /** B13: after a failed edit, puts the saved post's pictures back in the bucket its saved state names. Never throws. */
    private void realignAfterFailure(Long postId, UUID userId) {
        try {
            EditBase now = readEditBase(postId);
            if (now != null && now.authorId().equals(userId) && !now.mediaIds().isEmpty()) {
                pictures.alignBuckets(userId, now.mediaIds(), !PostPictureService.arePrivate(now.postType(), now.sportId()));
            }
        } catch (RuntimeException e) {
            log.warn("Could not move the pictures of post {} back after a failed edit: {}", postId, e.toString());
        }
    }

    private PostResponse updatePostInTransaction(Long postId, UUID userId, CreatePostRequest request, List<UUID> wanted, EditBase assumed) {
        Post post = postRepository.findByIdAndIsActiveTrueForUpdate(postId)
                .orElseThrow(() -> new NotFoundException("POST_NOT_FOUND", "Post not found", null));

        if (post.getPostType() == PostType.GROUP_SYSTEM) {
            throw new BadRequestException("POST_TYPE_NOT_EDITABLE", "GROUP_SYSTEM posts cannot be edited", Map.of("postType", "GROUP_SYSTEM"));
        }
        if (post.getPostType() == PostType.SESSION_ANNOUNCEMENT) {
            throw new BadRequestException("POST_TYPE_NOT_EDITABLE", "SESSION_ANNOUNCEMENT posts cannot be edited", Map.of("postType", "SESSION_ANNOUNCEMENT"));
        }
        if (post.getPostType().isThreadAnchor()) {
            throw new BadRequestException("POST_TYPE_NOT_EDITABLE", post.getPostType() + " posts cannot be edited", Map.of("postType", post.getPostType().name()));
        }

        boolean isCreator = post.getUserId().equals(userId);
        boolean isBroadcastModerator = post.getPostType() == PostType.GROUP_BROADCAST
                && post.getGroupId() != null
                && groupService.canManagePosts(post.getGroupId(), userId);

        if (!isCreator && !isBroadcastModerator) {
            throw new ForbiddenException("POST_EDIT_FORBIDDEN", "You can only update your own posts", null);
        }

        if (assumed != null && (!Objects.equals(post.getSportId(), assumed.sportId())
                || !pictures.mediaIdsOf(post).equals(assumed.mediaIds()))) {
            throw new ConflictException("POST_CHANGED_RETRY", "The post was changed by another edit; reload it and try again", null);
        }
        if (post.getPostType() == PostType.USER_FEED && request.getSportId() != null
                && !request.getSportId().equals(post.getSportId())) {
            requireActiveSportProfile(userId, request.getSportId());
        }
        boolean replacesPictures = wanted != null && isCreator;
        requireContentOrPictures(request, replacesPictures ? !wanted.isEmpty() : !pictures.mediaIdsOf(post).isEmpty());
        if (replacesPictures) {
            pictures.replace(post, userId, wanted);
        }
        post.setContent(request.getContent());
        post.setLocationName(request.getLocationName());
        // B28: a group post keeps the group's sport it was stamped with; only a USER_FEED post takes the request's.
        if (post.getPostType() == PostType.USER_FEED) {
            post.setSportId(request.getSportId());
        }

        if (request.getVisibility() != null) {
            post.setVisibility(request.getVisibility());
        }

        post = postRepository.save(post);
        log.info("Updated post {}", postId);

        List<Post> single = List.of(post);
        return mapToResponse(post, userId, hashtagService.getTagsForPost(post.getId()),
                getUsersForPosts(single), pictures.resolve(single, userId));
    }

    @Override
    @Transactional
    public void deletePost(Long postId, UUID userId) {
        Post post = postRepository.findByIdAndIsActiveTrue(postId)
                .orElseThrow(() -> new NotFoundException("POST_NOT_FOUND", "Post not found", null));

        if (post.getPostType() == PostType.GROUP_SYSTEM) {
            throw new BadRequestException("POST_TYPE_NOT_DELETABLE", "GROUP_SYSTEM posts cannot be deleted", Map.of("postType", "GROUP_SYSTEM"));
        }
        if (post.getPostType() == PostType.SESSION_ANNOUNCEMENT) {
            throw new BadRequestException("POST_TYPE_NOT_DELETABLE", "SESSION_ANNOUNCEMENT posts cannot be deleted", Map.of("postType", "SESSION_ANNOUNCEMENT"));
        }
        if (post.getPostType().isThreadAnchor()) {
            throw new BadRequestException("POST_TYPE_NOT_DELETABLE", post.getPostType() + " posts cannot be deleted", Map.of("postType", post.getPostType().name()));
        }

        boolean isOwner = post.getUserId().equals(userId);
        boolean isGroupModerator = post.getGroupId() != null &&
                groupService.canManagePosts(post.getGroupId(), userId);

        if (!isOwner && !isGroupModerator) {
            throw new ForbiddenException("POST_DELETE_FORBIDDEN", "You do not have permission to delete this post", null);
        }

        hashtagService.decrementHashtagsForPost(postId);
        post.setIsActive(false);
        pictures.releaseAll(post); // B13: the media sweep deletes the files later
        postRepository.save(post);
        stringRedisTemplate.delete(CommentPreviewCacheKey.of(postId));
        log.info("Deleted post {}", postId);
    }

    @Override
    @Transactional
    public void likePost(Long postId, UUID userId) {
        Post post = postGate.require(postRepository.findById(postId).orElse(null), userId,
                "POST_NOT_FOUND", "Post not found",
                "POST_FORBIDDEN", "You don't have access to this post");
        doLikePost(postId, userId);
        recordLikeEvent(post, userId, true);
    }

    @Override
    @Transactional
    public void likeSessionPost(Long postId, UUID userId) {
        requireSessionPost(postId);
        doLikePost(postId, userId);
    }

    private void doLikePost(Long postId, UUID userId) {
        if (postLikeRepository.existsByPostIdAndUserId(postId, userId)) {
            throw new ConflictException("POST_ALREADY_LIKED", "You have already liked this post", null);
        }

        PostLike like = PostLike.builder()
                .postId(postId)
                .userId(userId)
                .build();

        postLikeRepository.save(like);
        stringRedisTemplate.execute(INCR_IF_EXISTS, List.of("post:" + postId + ":likes"));
        log.info("User {} liked post {}", userId, postId);
    }

    @Override
    @Transactional
    public void unlikePost(Long postId, UUID userId) {
        Post post = postGate.require(postRepository.findById(postId).orElse(null), userId,
                "POST_NOT_FOUND", "Post not found",
                "POST_FORBIDDEN", "You don't have access to this post");
        doUnlikePost(postId, userId);
        recordLikeEvent(post, userId, false);
    }

    @Override
    @Transactional
    public void unlikeSessionPost(Long postId, UUID userId) {
        requireSessionPost(postId);
        doUnlikePost(postId, userId);
    }

    private void doUnlikePost(Long postId, UUID userId) {
        if (!postLikeRepository.existsByPostIdAndUserId(postId, userId)) {
            throw new ConflictException("POST_NOT_LIKED", "You have not liked this post", null);
        }

        postLikeRepository.deleteByPostIdAndUserId(postId, userId);
        stringRedisTemplate.execute(DECR_IF_EXISTS, List.of("post:" + postId + ":likes"));
        log.info("User {} unliked post {}", userId, postId);
    }

    /**
     * B7: writes the notification outbox row of a like (or of taking it back), in the caller's transaction. Called only from the public
     * {@link #likePost} and {@link #unlikePost}: the session bypass methods share {@code doLikePost} but stay silent here, because a
     * {@code SESSION_POST} knows nothing about its session (A17); {@code session-impl} writes its own event for those (SESSION-96).
     * Nothing is written for a like of one's own post, nor for a {@code GROUP_SYSTEM} post (nobody wrote it: its nominal author is
     * the member who joined).
     */
    private void recordLikeEvent(Post post, UUID actorId, boolean created) {
        if (post.getUserId().equals(actorId) || post.getPostType() == PostType.GROUP_SYSTEM
                || post.getPostType() == PostType.SESSION_ANNOUNCEMENT) {
            return;
        }
        if (created) {
            postOutboxWriter.record(PostEventTypes.POST_LIKE_CREATED, PostLikedEvent.builder()
                    .postId(post.getId()).actorId(actorId).recipientUserId(post.getUserId()).build());
        } else {
            postOutboxWriter.record(PostEventTypes.POST_LIKE_REMOVED, PostLikeRemovedEvent.builder()
                    .postId(post.getId()).actorId(actorId).recipientUserId(post.getUserId()).build());
        }
    }

    /**
     * {@inheritDoc}
     *
     * <p>Flow: one {@code SELECT DISTINCT user_id} over the post's active user comments ({@code CommentRepository}); no per-comment call.
     */
    @Override
    @Transactional(readOnly = true)
    public List<UUID> getDistinctCommenterIds(Long postId) {
        return commentRepository.findDistinctActiveUserCommentAuthors(postId);
    }

    /** SESSION-10/A17 bypass precheck — existence/active AND {@code postType == SESSION_POST}, no
     * {@code PostGate} call. Same shape and reasoning as {@code CommentServiceImpl}'s identically
     * named helper — kept as its own copy here rather than shared, consistent with how this
     * codebase always writes each domain's/class's own cross-cutting checks locally. */
    private void requireSessionPost(Long postId) {
        Post post = postRepository.findByIdAndIsActiveTrue(postId).orElse(null);
        if (post == null || !post.getPostType().isThreadAnchor()) {
            throw new NotFoundException("POST_NOT_FOUND", "Post not found", null);
        }
    }

    /**
     * Real batch DB query, not the per-post {@code getCount}-with-Redis-cache-fallback pattern
     * {@code mapToResponse} uses for a regular post's own like count — that Redis key is only
     * ever populated by a call through {@code getCount} itself, which nothing in the
     * {@code SESSION_POST} path ever reaches ({@code likeSessionPost}/{@code unlikeSessionPost}'s
     * {@code INCR_IF_EXISTS}/{@code DECR_IF_EXISTS} are no-ops against a key that was never
     * initialized), so a Redis-first lookup would silently read nothing for every session. A
     * direct grouped count avoids that gap entirely, at the cost of not sharing that cache — an
     * acceptable trade for a batch size bounded by one page of sessions. SESSION-14: like count
     * and caller-liked flag are resolved via one merged conditional-aggregation query
     * ({@link com.sportconnect.social.post.repository.PostLikeRepository
     * #countAndCallerLikedGroupedByPostIdIn}) instead of two separate queries against the same
     * table.
     */
    @Override
    public Map<Long, PostLikeInfoResponse> getSessionPostLikeInfo(List<Long> postIds, UUID currentUserId) {
        List<Long> distinctIds = postIds.stream().distinct().collect(Collectors.toList());
        if (distinctIds.isEmpty()) {
            return Collections.emptyMap();
        }

        List<Long> validIds = postRepository.findByIdInAndIsActiveTrue(distinctIds).stream()
                .filter(post -> post.getPostType().isThreadAnchor())
                .map(Post::getId)
                .collect(Collectors.toList());
        if (validIds.isEmpty()) {
            return Collections.emptyMap();
        }

        Map<Long, Long> likeCounts = new HashMap<>();
        Map<Long, Boolean> likedByCurrentUser = new HashMap<>();
        for (Object[] row : postLikeRepository.countAndCallerLikedGroupedByPostIdIn(validIds, currentUserId)) {
            Long postId = (Long) row[0];
            likeCounts.put(postId, (Long) row[1]);
            Long callerLikedSum = (Long) row[2];
            likedByCurrentUser.put(postId, callerLikedSum != null && callerLikedSum > 0);
        }

        return validIds.stream().collect(Collectors.toMap(
                id -> id,
                id -> PostLikeInfoResponse.builder()
                        .likeCount(likeCounts.getOrDefault(id, 0L))
                        .isLikedByCurrentUser(likedByCurrentUser.getOrDefault(id, false))
                        .build()));
    }

    private List<CommentResponse> getPreviewComments(Long postId) {
        String key = CommentPreviewCacheKey.of(postId);
        Set<String> cached = stringRedisTemplate.opsForZSet().reverseRange(key, 0, 2);
        if (cached != null && !cached.isEmpty()) {
            List<CommentResponse> result = new ArrayList<>();
            for (String json : cached) {
                try {
                    result.add(objectMapper.readValue(json, CommentResponse.class));
                } catch (JsonProcessingException e) {
                    log.warn("Failed to deserialize preview comment for post {}: {}", postId, e.getMessage());
                }
            }
            return result;
        }
        // cache miss — load from DB and populate Redis
        List<Comment> top3 = commentRepository
                .findTop3ByPostIdAndIsActiveTrueAndParentCommentIdIsNullOrderByCreatedAtDesc(postId);
        for (Comment c : top3) {
            try {
                CommentResponse preview = CommentResponse.builder()
                        .id(c.getId())
                        .postId(c.getPostId())
                        .userId(c.getUserId())
                        .content(c.getContent())
                        .parentCommentId(null)
                        .likeCount(getCount("comment:" + c.getId() + ":likes",
                                () -> 0L))
                        .replyCount(0L)
                        .isLikedByCurrentUser(false)
                        .replies(Collections.emptyList())
                        .createdAt(c.getCreatedAt())
                        .updatedAt(c.getUpdatedAt())
                        .build();
                double score = c.getCreatedAt().toEpochMilli();
                stringRedisTemplate.opsForZSet().add(key, objectMapper.writeValueAsString(preview), score);
            } catch (JsonProcessingException e) {
                log.warn("Failed to populate preview cache for post {}: {}", postId, e.getMessage());
            }
        }
        return top3.stream()
                .map(c -> CommentResponse.builder()
                        .id(c.getId())
                        .postId(c.getPostId())
                        .userId(c.getUserId())
                        .content(c.getContent())
                        .parentCommentId(null)
                        .likeCount(getCount("comment:" + c.getId() + ":likes", () -> 0L))
                        .replyCount(0L)
                        .isLikedByCurrentUser(false)
                        .replies(Collections.emptyList())
                        .createdAt(c.getCreatedAt())
                        .updatedAt(c.getUpdatedAt())
                        .build())
                .collect(Collectors.toList());
    }

    private long getCount(String key, LongSupplier dbFallback) {
        String val = stringRedisTemplate.opsForValue().get(key);
        if (val != null) return Math.max(0L, Long.parseLong(val));
        long count = dbFallback.getAsLong();
        stringRedisTemplate.opsForValue().set(key, String.valueOf(count));
        return count;
    }

    /**
     * Shared by every {@code mapToResponse} call site (paginated and single-item alike) to batch
     * the per-post hashtag lookup into one query per page/batch instead of one per post (was the
     * N+1 fixed in A6 — see {@code post-impl/docs/BACKLOG_MVP.md}). Single-item call sites pass a
     * singleton {@code List.of(post)} rather than maintaining a separate unbatched code path.
     */
    private Map<Long, List<String>> getHashtagsForPosts(List<Post> posts) {
        List<Long> postIds = posts.stream()
                .map(Post::getId)
                .distinct()
                .collect(Collectors.toList());
        return postIds.isEmpty() ? Map.of() : hashtagService.getTagsForPosts(postIds);
    }

    /**
     * Batches the cross-domain author lookup for a page/batch of posts (A9 — see
     * {@code post-impl/docs/BACKLOG_MVP.md}). Same shape as {@code getHashtagsForPosts} and the
     * exact convention {@code CommentServiceImpl.mapToResponse} already established: even
     * single-item call sites route through this (with a singleton list) rather than calling
     * {@code userService.getUserById} directly, so there's one code path, not two.
     */
    private Map<UUID, UserSummaryResponse> getUsersForPosts(List<Post> posts) {
        List<UUID> userIds = posts.stream()
                .map(Post::getUserId)
                .distinct()
                .collect(Collectors.toList());
        return userIds.isEmpty() ? Map.of() : userService.getUserSummariesByIds(userIds);
    }

    /**
     * Pure mapper — no DB/cross-domain calls for author (pre-resolved by the caller via
     * {@code getUsersForPosts}). {@code userFullName} falls back to {@code "Unknown User"} if the
     * author isn't found (e.g. a hard-deleted account — same fallback {@code
     * CommentServiceImpl.mapToResponse} uses, kept consistent across both mappers). {@code
     * shareCount} is hardcoded to 0 — post-sharing itself is unimplemented (deferred to V1's C6);
     * this only fixes the field being null instead of a real count. {@code mediaByPostId} (B13) is the page's pictures, already
     * resolved and already filtered for the reader. No sport name is resolved here
     * (A12) — {@code sportId} is the only sport reference on the wire; the client resolves it
     * locally against its own cached sports list rather than the backend joining a name in.
     */
    private PostResponse mapToResponse(Post post, UUID currentUserId, List<String> hashtags,
                                        Map<UUID, UserSummaryResponse> usersById,
                                        Map<Long, List<PostMediaResponse>> mediaByPostId) {
        // B13: resolved once for the whole page by PostPictureService.resolve (batched URLs; private pictures left out for a reader
        // who is not the author, a friend or a member)
        List<PostMediaResponse> mediaResponses = mediaByPostId.getOrDefault(post.getId(), List.of());

        long likeCount = getCount("post:" + post.getId() + ":likes", () -> postLikeRepository.countByPostId(post.getId()));
        long commentCount = getCount("post:" + post.getId() + ":comments", () -> commentRepository.countByPostIdAndIsActiveTrue(post.getId()));
        boolean isLiked = currentUserId != null &&
                         postLikeRepository.existsByPostIdAndUserId(post.getId(), currentUserId);

        Double latitude = null;
        Double longitude = null;
        // B11: the exact coordinates are for a signed-in reader only. An anonymous reader (the public shared-link read)
        // gets the place name, never the point a member posted from.
        if (currentUserId != null && post.getLocation() != null) {
            latitude = post.getLocation().getY();
            longitude = post.getLocation().getX();
        }

        UserSummaryResponse author = usersById.get(post.getUserId());
        String userFullName = author != null ? author.getFullName() : "Unknown User";
        String userAvatarUrl = author != null ? author.getAvatarUrl() : null;

        return PostResponse.builder()
                .id(post.getId())
                .userId(post.getUserId())
                .userFullName(userFullName)
                .userAvatarUrl(userAvatarUrl)
                .postType(post.getPostType())
                .groupId(post.getGroupId())
                .content(post.getContent())
                .latitude(latitude)
                .longitude(longitude)
                .locationName(post.getLocationName())
                .sportId(post.getSportId())
                .targetCountryId(post.getTargetCountryId())
                .targetRegionId(post.getTargetRegionId())
                .visibility(post.getVisibility())
                .media(mediaResponses)
                .hashtags(hashtags)
                .previewComments(getPreviewComments(post.getId()))
                .likeCount(likeCount)
                .commentCount(commentCount)
                .shareCount(0L)
                .isLikedByCurrentUser(isLiked)
                .systemCode(post.getSystemCode())
                .systemParams(post.getSystemParams())
                .createdAt(post.getCreatedAt())
                .updatedAt(post.getUpdatedAt())
                .broadcastEndTime(post.getBroadcastEndTime())
                .build();
    }

    @Override
    @Transactional(readOnly = true)
    public Page<PostResponse> getPostsByHashtag(String tag, UUID currentUserId, Pageable pageable) {
        String normalizedTag = tag.toLowerCase().trim();
        List<Long> memberGroupIds = currentUserId != null
                ? groupService.getGroupIdsForMember(currentUserId)
                : List.of();
        List<Long> safeGroupIds = memberGroupIds.isEmpty() ? List.of(-1L) : memberGroupIds;
        Page<Post> postsPage = postHashtagRepository.findPostsByHashtag(normalizedTag, safeGroupIds, pageable);
        Map<Long, List<String>> hashtagsByPostId = getHashtagsForPosts(postsPage.getContent());
        Map<UUID, UserSummaryResponse> usersById = getUsersForPosts(postsPage.getContent());
        Map<Long, List<PostMediaResponse>> mediaByPostId = pictures.resolve(postsPage.getContent(), currentUserId);
        return postsPage.map(post -> mapToResponse(post, currentUserId,
                hashtagsByPostId.getOrDefault(post.getId(), List.of()), usersById, mediaByPostId));
    }

    @Override
    @Transactional(readOnly = true)
    public Page<PostResponse> getActiveBroadcasts(UUID callerId, Pageable pageable) {
        List<Long> groupIds = groupService.getGroupIdsBySportProfiles(callerId);
        List<Long> safeGroupIds = groupIds.isEmpty() ? List.of(-1L) : groupIds;
        Page<Post> postsPage = postRepository.findActiveBroadcasts(safeGroupIds, pageable);
        Map<Long, List<String>> hashtagsByPostId = getHashtagsForPosts(postsPage.getContent());
        Map<UUID, UserSummaryResponse> usersById = getUsersForPosts(postsPage.getContent());
        Map<Long, List<PostMediaResponse>> mediaByPostId = pictures.resolve(postsPage.getContent(), callerId);
        return postsPage.map(post -> mapToResponse(post, callerId,
                hashtagsByPostId.getOrDefault(post.getId(), List.of()), usersById, mediaByPostId));
    }

    /** B26: how many group ids go into one query (PostgreSQL allows 32,767 bind parameters; 1,000 keeps every list far below it). */
    static final int BROADCAST_LOOKUP_CHUNK = 1000;

    @Override
    @Transactional(readOnly = true)
    public Map<Long, Instant> getActiveBroadcastCreatedAt(List<Long> groupIds) {
        if (groupIds == null || groupIds.isEmpty()) {
            return Map.of();
        }
        Map<Long, Instant> newestPerGroup = new LinkedHashMap<>();
        for (int from = 0; from < groupIds.size(); from += BROADCAST_LOOKUP_CHUNK) {
            List<Long> chunk = groupIds.subList(from, Math.min(from + BROADCAST_LOOKUP_CHUNK, groupIds.size()));
            // The guard, per chunk: only public, active groups are ever looked up (this read has no caller).
            List<Long> publicGroupIds = groupService.getPublicActiveGroupIds(chunk);
            if (publicGroupIds.isEmpty()) {
                continue;
            }
            for (ActiveBroadcastTime row : postRepository.findActiveBroadcastTimesByGroupIds(publicGroupIds)) {
                newestPerGroup.putIfAbsent(row.groupId(), row.createdAt()); // rows arrive newest first
            }
        }
        return newestPerGroup;
    }

    @Override
    @Transactional(readOnly = true)
    public Map<Long, String> getActiveBroadcastContents(List<Long> groupIds) {
        if (groupIds == null || groupIds.isEmpty()) {
            return Map.of();
        }
        // The guard: this read has no caller and leaves the membership gate, so only public, active groups are ever looked up.
        List<Long> publicGroupIds = groupService.getPublicActiveGroupIds(groupIds);
        if (publicGroupIds.isEmpty()) {
            return Map.of();
        }
        Map<Long, String> newestPerGroup = new LinkedHashMap<>();
        for (ActiveBroadcastContent broadcast : postRepository.findActiveBroadcastContentsByGroupIds(publicGroupIds)) {
            newestPerGroup.putIfAbsent(broadcast.groupId(), broadcast.content()); // rows arrive newest first
        }
        return newestPerGroup;
    }

    @Override
    @Transactional
    public PostResponse updateBroadcastEndTime(Long postId, UUID callerId, Instant newEndTime) {
        Post post = postRepository.findByIdAndIsActiveTrue(postId)
                .orElseThrow(() -> new NotFoundException("POST_NOT_FOUND", "Post not found", null));

        if (post.getPostType() != PostType.GROUP_BROADCAST) {
            throw new BadRequestException("POST_NOT_BROADCAST", "Only GROUP_BROADCAST posts have an end time", null);
        }

        boolean isModerator = post.getGroupId() != null &&
                groupService.canManagePosts(post.getGroupId(), callerId);
        if (!isModerator) {
            throw new ForbiddenException("POST_BROADCAST_ADMIN_REQUIRED", "Only group owners and admins can extend a broadcast", null);
        }

        if (!newEndTime.isAfter(Instant.now())) {
            throw new BadRequestException("POST_BROADCAST_END_TIME_PAST", "broadcastEndTime must be in the future", null);
        }

        post.setBroadcastEndTime(newEndTime);
        post = postRepository.save(post);
        log.info("Updated broadcast end time for post {}", postId);

        List<Post> single = List.of(post);
        return mapToResponse(post, callerId, hashtagService.getTagsForPost(post.getId()),
                getUsersForPosts(single), pictures.resolve(single, callerId));
    }
}
