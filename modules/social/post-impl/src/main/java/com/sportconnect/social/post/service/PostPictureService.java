package com.sportconnect.social.post.service;

import com.sportconnect.common.exception.BadRequestException;
import com.sportconnect.group.api.service.GroupService;
import com.sportconnect.media.api.model.MediaPurpose;
import com.sportconnect.media.api.model.MediaVariant;
import com.sportconnect.media.api.service.MediaService;
import com.sportconnect.social.post.api.dto.CreatePostRequest;
import com.sportconnect.social.post.api.dto.PostMediaResponse;
import com.sportconnect.social.post.api.dto.PostType;
import com.sportconnect.social.post.entity.Post;
import com.sportconnect.social.post.entity.PostMedia;
import com.sportconnect.user.api.service.UserFriendService;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Component;

/**
 * B13: everything a post does with pictures, kept out of {@link PostServiceImpl}. A picture is an uploaded picture of the media
 * module; the post keeps only its id ({@code post_media.media_id}) and every URL is resolved at read time.
 *
 * <p><b>The bucket rule (owner, 2026-12-25).</b> A post's pictures are <i>private</i> when it is a {@code GROUP_POST}, or a
 * {@code USER_FEED} post with no sport; they are <i>public</i> when a {@code USER_FEED} post has a sport. The rule follows the
 * sport only, never the post's {@code visibility}. {@link #arePrivate} is the one place that says so; both the write path (which
 * bucket to move a picture to) and the read path (who may see it) use it.
 *
 * <p><b>Who sees a private picture:</b> the author; for a {@code USER_FEED} post a friend of the author; for a {@code GROUP_POST} a
 * member of the group. Everyone else gets the post without its pictures. A public picture goes to whoever may read the post.
 *
 * <p><b>Transactions.</b> {@link #alignBuckets} calls {@link MediaService#changeBucket}, which suspends the caller's transaction, so
 * it runs <i>before</i> the post's own transaction (never after a {@code claim} of the same picture inside one). {@link #replace} and
 * {@link #releaseAll} claim and release inside the post's transaction, which they join.
 */
@Component
@RequiredArgsConstructor
public class PostPictureService {

    /** The most pictures one post can carry. */
    public static final int MAX_PICTURES = 10;

    /**
     * The purposes a post picture may have been uploaded with. The row's purpose records the audience the composer had at upload; a
     * move to the other bucket leaves it as it was, so a claim accepts either.
     */
    private static final Set<MediaPurpose> POST_PURPOSES = Set.of(MediaPurpose.POST_PUBLIC, MediaPurpose.POST_PRIVATE);

    private final MediaService mediaService;
    private final UserFriendService userFriendService;
    private final GroupService groupService;

    /**
     * The bucket rule: are this post's pictures private? A {@code GROUP_POST} always; a {@code USER_FEED} post when it has no sport.
     * Other types carry no pictures, so the answer for them does not matter (it is {@code true}, the safe one).
     */
    public static boolean arePrivate(PostType postType, Long sportId) {
        return postType != PostType.USER_FEED || sportId == null;
    }

    /** Only these types may carry pictures. */
    public static boolean carriesPictures(PostType postType) {
        return postType == PostType.USER_FEED || postType == PostType.GROUP_POST;
    }

    /**
     * Checks what a request says about pictures, before anything is written, and returns the ids in order. Returns {@code null} when
     * the request has no {@code mediaIds} at all (on an edit that means "leave the pictures as they are"); an empty list means
     * "none".
     *
     * <p>Refused: raw {@code mediaUrls} (nothing legitimate sends them; {@code POST_MEDIA_NOT_ALLOWED}), pictures on a type that
     * carries none, such as {@code GROUP_BROADCAST} (same code), a null or repeated id (same code), and more than
     * {@value #MAX_PICTURES} ids ({@code POST_MEDIA_LIMIT}). A post type that can never be created or edited is left for the caller's
     * own check to refuse with its own code.
     */
    public List<UUID> validate(PostType postType, CreatePostRequest request) {
        if (request.getMediaUrls() != null && !request.getMediaUrls().isEmpty()) {
            throw new BadRequestException("POST_MEDIA_NOT_ALLOWED", "Pictures are attached by mediaIds, not by URL",
                    Map.of("reason", "mediaUrls"));
        }
        List<UUID> ids = request.getMediaIds();
        if (ids == null) {
            return null;
        }
        if (ids.isEmpty()) {
            return List.of();
        }
        if (postType == PostType.GROUP_BROADCAST) {
            throw new BadRequestException("POST_MEDIA_NOT_ALLOWED", "A broadcast cannot carry pictures",
                    Map.of("reason", "postType", "postType", postType.name()));
        }
        if (!carriesPictures(postType)) {
            return ids; // a type the caller refuses on its own (GROUP_SYSTEM, a thread anchor, ...)
        }
        if (ids.size() > MAX_PICTURES) {
            throw new BadRequestException("POST_MEDIA_LIMIT", "A post can have at most " + MAX_PICTURES + " pictures",
                    Map.of("max", MAX_PICTURES));
        }
        Set<UUID> seen = new HashSet<>();
        for (UUID id : ids) {
            if (id == null || !seen.add(id)) {
                throw new BadRequestException("POST_MEDIA_NOT_ALLOWED", "A picture can be attached once, by its id",
                        Map.of("reason", "duplicate"));
            }
        }
        return List.copyOf(ids);
    }

    /**
     * Moves each picture to the bucket the post's rule says (a no-op for one that is already there). Runs <b>outside</b> any
     * transaction of the caller. A failure stops at that picture and propagates (media's own coded exception, or a 503
     * {@code MEDIA_STORAGE_UNAVAILABLE} when the object store failed); the pictures moved before it stay moved, which is why a failed
     * edit runs this again for the post as it was saved.
     */
    public void alignBuckets(UUID ownerId, List<UUID> mediaIds, boolean toPublic) {
        for (UUID mediaId : mediaIds) {
            mediaService.changeBucket(mediaId, ownerId, toPublic);
        }
    }

    /**
     * Makes the post's pictures exactly {@code wanted}, in that order (inside the post's transaction). A picture no longer wanted is
     * released (the media sweep deletes its files later); a new one is claimed for the author, accepting either post purpose; one that
     * stays only takes its new place. Rows from before B13 (a raw URL, no {@code media_id}) are left alone.
     */
    public void replace(Post post, UUID ownerId, List<UUID> wanted) {
        Map<UUID, PostMedia> current = new HashMap<>();
        for (PostMedia row : post.getMedia()) {
            if (row.getMediaId() != null) {
                current.put(row.getMediaId(), row);
            }
        }
        Set<UUID> keep = new LinkedHashSet<>(wanted);
        for (Map.Entry<UUID, PostMedia> entry : new ArrayList<>(current.entrySet())) {
            if (!keep.contains(entry.getKey())) {
                mediaService.release(entry.getKey());
                post.getMedia().remove(entry.getValue());
            }
        }
        int order = 0;
        for (UUID mediaId : wanted) {
            PostMedia row = current.get(mediaId);
            if (row == null) {
                mediaService.claim(mediaId, ownerId, POST_PURPOSES);
                post.addMedia(PostMedia.builder().mediaId(mediaId).mediaType("image").displayOrder(order).build());
            } else {
                row.setDisplayOrder(order);
            }
            order++;
        }
    }

    /** A deleted post lets go of its pictures (inside the post's transaction); the media sweep deletes the files. */
    public void releaseAll(Post post) {
        for (PostMedia row : post.getMedia()) {
            if (row.getMediaId() != null) {
                mediaService.release(row.getMediaId());
            }
        }
    }

    /** The media ids a post holds, in order (a legacy row has none). Needs the post's media list to be loadable (an open transaction). */
    public List<UUID> mediaIdsOf(Post post) {
        List<UUID> ids = new ArrayList<>();
        for (PostMedia row : post.getMedia()) {
            if (row.getMediaId() != null) {
                ids.add(row.getMediaId());
            }
        }
        return ids;
    }

    /**
     * The pictures of a whole page of posts, as the response shape, for one viewer ({@code null} for an anonymous reader).
     *
     * <p>Flow: decide per post whether the viewer may see its pictures (see the class comment); collect the ids of the ones that may
     * be shown; two batched {@link MediaService#getUrls} calls (full and thumb) for the whole page, so no per-post lookup; build each
     * post's list in its stored order. The viewer's friends and member groups are read at most once, and only when the page holds a
     * private picture of someone else's post. A picture whose URL the media module cannot give (released, deleted) is left out. A
     * legacy row keeps the URLs it was stored with. Posts with no pictures are absent from the map.
     */
    public Map<Long, List<PostMediaResponse>> resolve(List<Post> posts, UUID viewerId) {
        Map<Long, List<PostMedia>> shown = new HashMap<>();
        Set<UUID> ids = new HashSet<>();
        Set<UUID> friends = null;
        Set<Long> memberGroups = null;
        for (Post post : posts) {
            if (post.getMedia().isEmpty()) {
                continue;
            }
            boolean hasPicture = post.getMedia().stream().anyMatch(row -> row.getMediaId() != null);
            boolean allowed = true;
            if (hasPicture && arePrivate(post.getPostType(), post.getSportId())) {
                if (viewerId == null) {
                    allowed = false;
                } else if (!viewerId.equals(post.getUserId())) {
                    if (post.getPostType() == PostType.GROUP_POST) {
                        if (memberGroups == null) {
                            memberGroups = new HashSet<>(groupService.getActiveGroupIdsForMember(viewerId));
                        }
                        allowed = post.getGroupId() != null && memberGroups.contains(post.getGroupId());
                    } else if (post.getPostType() == PostType.USER_FEED) {
                        if (friends == null) {
                            friends = new HashSet<>(userFriendService.getAcceptedFriendIds(viewerId));
                        }
                        allowed = friends.contains(post.getUserId());
                    } else {
                        allowed = false;
                    }
                }
            }
            if (!allowed) {
                continue;
            }
            shown.put(post.getId(), post.getMedia());
            post.getMedia().forEach(row -> {
                if (row.getMediaId() != null) {
                    ids.add(row.getMediaId());
                }
            });
        }
        Map<UUID, String> full = ids.isEmpty() ? Map.of() : mediaService.getUrls(ids, MediaVariant.FULL);
        Map<UUID, String> thumb = ids.isEmpty() ? Map.of() : mediaService.getUrls(ids, MediaVariant.THUMB);

        Map<Long, List<PostMediaResponse>> result = new HashMap<>();
        shown.forEach((postId, rows) -> {
            List<PostMediaResponse> list = new ArrayList<>();
            for (PostMedia row : rows) {
                if (row.getMediaId() == null) {
                    list.add(PostMediaResponse.builder().id(row.getId()).mediaType(row.getMediaType()).mediaUrl(row.getMediaUrl())
                            .thumbnailUrl(row.getThumbnailUrl()).displayOrder(row.getDisplayOrder()).build());
                } else if (full.containsKey(row.getMediaId())) {
                    list.add(PostMediaResponse.builder().id(row.getId()).mediaType(row.getMediaType())
                            .mediaUrl(full.get(row.getMediaId())).thumbnailUrl(thumb.get(row.getMediaId()))
                            .displayOrder(row.getDisplayOrder()).build());
                }
            }
            if (!list.isEmpty()) {
                result.put(postId, list);
            }
        });
        return result;
    }
}
