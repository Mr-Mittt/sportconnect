package com.sportconnect.social.post.repository;

import com.sportconnect.social.post.api.dto.PostType;
import com.sportconnect.social.post.entity.Post;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import jakarta.persistence.LockModeType;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

import java.time.Instant;
import java.util.Collection;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

@Repository
public interface PostRepository extends JpaRepository<Post, Long> {

    /**
     * B10: the caller's own posts of the given types, by id cursor. {@code Newest} is the first load, {@code NewerThan} the posts above the
     * top id (oldest first, so a page takes those closest to it), {@code OlderThan} the posts below the bottom id (newest first). Pass
     * {@code PageRequest.of(0, n)}.
     */
    @Query("SELECT p FROM Post p WHERE p.userId = :userId AND p.postType IN :postTypes AND p.isActive = true ORDER BY p.id DESC")
    List<Post> findOwnNewest(@Param("userId") UUID userId, @Param("postTypes") List<PostType> postTypes, Pageable pageable);

    @Query("SELECT p FROM Post p WHERE p.userId = :userId AND p.postType IN :postTypes AND p.isActive = true AND p.id > :topId ORDER BY p.id ASC")
    List<Post> findOwnNewerThan(@Param("userId") UUID userId, @Param("postTypes") List<PostType> postTypes, @Param("topId") long topId, Pageable pageable);

    @Query("SELECT p FROM Post p WHERE p.userId = :userId AND p.postType IN :postTypes AND p.isActive = true AND p.id < :bottomId ORDER BY p.id DESC")
    List<Post> findOwnOlderThan(@Param("userId") UUID userId, @Param("postTypes") List<PostType> postTypes, @Param("bottomId") long bottomId, Pageable pageable);

    /** B10: a group's posts (every type the group holds, as before), by id cursor; same three shapes as the own-posts reads above. */
    @Query("SELECT p FROM Post p WHERE p.groupId = :groupId AND p.isActive = true ORDER BY p.id DESC")
    List<Post> findGroupNewest(@Param("groupId") Long groupId, Pageable pageable);

    @Query("SELECT p FROM Post p WHERE p.groupId = :groupId AND p.isActive = true AND p.id > :topId ORDER BY p.id ASC")
    List<Post> findGroupNewerThan(@Param("groupId") Long groupId, @Param("topId") long topId, Pageable pageable);

    @Query("SELECT p FROM Post p WHERE p.groupId = :groupId AND p.isActive = true AND p.id < :bottomId ORDER BY p.id DESC")
    List<Post> findGroupOlderThan(@Param("groupId") Long groupId, @Param("bottomId") long bottomId, Pageable pageable);
    
    Page<Post> findByIsActiveTrueOrderByCreatedAtDesc(Pageable pageable);
    
    Page<Post> findBySportIdAndIsActiveTrueOrderByCreatedAtDesc(Long sportId, Pageable pageable);
    
    Optional<Post> findByIdAndIsActiveTrue(Long id);

    /** B13: the same read with the row locked until the transaction ends, so two edits of one post (and its pictures) run one after the other. */
    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("SELECT p FROM Post p WHERE p.id = :id AND p.isActive = true")
    Optional<Post> findByIdAndIsActiveTrueForUpdate(@Param("id") Long id);

    /** SESSION-100: whether a session already has its announcement post. A deactivated post counts: the unique key keeps one row per session. */
    boolean existsBySourceSessionId(Long sourceSessionId);

    /**
     * SESSION-113: deactivates the still-active {@code SESSION_ANNOUNCEMENT} posts of the given sessions in one statement. The
     * {@code isActive = true} condition makes a second run (another instance, a repeated event) change nothing.
     *
     * @return how many posts were deactivated
     */
    @Modifying
    @Query("UPDATE Post p SET p.isActive = false WHERE p.sourceSessionId IN :sessionIds AND p.isActive = true "
            + "AND p.postType = com.sportconnect.social.post.api.dto.PostType.SESSION_ANNOUNCEMENT")
    int deactivateSessionAnnouncements(@Param("sessionIds") Collection<Long> sessionIds);

    List<Post> findByIdInAndIsActiveTrue(List<Long> ids);
    
    @Query("SELECT p FROM Post p WHERE p.isActive = true AND p.visibility = 'public' AND p.postType = com.sportconnect.social.post.api.dto.PostType.USER_FEED ORDER BY p.createdAt DESC")
    Page<Post> findPublicPosts(Pageable pageable);
    
    @Query("SELECT p FROM Post p WHERE p.userId IN :userIds AND p.isActive = true ORDER BY p.createdAt DESC")
    Page<Post> findByUserIds(@Param("userIds") List<UUID> userIds, Pageable pageable);

    /**
     * What the home feed may show (B8): the caller's own {@code USER_FEED} posts (any visibility),
     * friends' {@code USER_FEED} posts that are {@code public} or {@code friends} (a friend's
     * {@code private} post never appears), and {@code GROUP_POST}s of the given groups. The optional
     * sport filter keeps posts of that sport and posts with no sport. No sport filter is
     * {@code :filterBySport = false} (with any {@code :sportId}), so no null is ever bound.
     */
    String FEED_SOURCES = """
            SELECT p FROM Post p WHERE p.isActive = true AND (
                (p.userId = :callerId AND p.postType = com.sportconnect.social.post.api.dto.PostType.USER_FEED)
                OR (p.userId IN :friendIds AND p.postType = com.sportconnect.social.post.api.dto.PostType.USER_FEED
                    AND p.visibility IN ('public', 'friends'))
                OR (p.groupId IN :groupIds AND p.postType = com.sportconnect.social.post.api.dto.PostType.GROUP_POST)
                OR (:filterCommunity = true AND p.postType IN (com.sportconnect.social.post.api.dto.PostType.USER_FEED,
                        com.sportconnect.social.post.api.dto.PostType.SESSION_ANNOUNCEMENT)
                    AND p.visibility = 'public' AND p.sportId IS NOT NULL
                    AND (:communityCountryId = 0L OR p.targetCountryId = :communityCountryId)
                    AND (p.targetRegionId = :communityRegionId OR (:communityCountryId <> 0L AND p.targetRegionId IS NULL)))
            ) AND (:filterBySport = false OR p.sportId IS NULL OR p.sportId = :sportId)
            """;

    /** The newest feed posts, newest first (first load, no cursor). Pass {@code PageRequest.of(0, n)}. */
    @Query(FEED_SOURCES + " ORDER BY p.id DESC")
    List<Post> findFeedNewest(
            @Param("callerId") UUID callerId,
            @Param("friendIds") List<UUID> friendIds,
            @Param("groupIds") List<Long> groupIds,
            @Param("filterBySport") boolean filterBySport,
            @Param("sportId") long sportId,
            @Param("filterCommunity") boolean filterCommunity,
            @Param("communityCountryId") long communityCountryId,
            @Param("communityRegionId") long communityRegionId,
            Pageable pageable);

    /** Feed posts newer than {@code topId}, <b>oldest first</b>, so the page takes those closest to the top. */
    @Query(FEED_SOURCES + " AND p.id > :topId ORDER BY p.id ASC")
    List<Post> findFeedNewerThan(
            @Param("callerId") UUID callerId,
            @Param("friendIds") List<UUID> friendIds,
            @Param("groupIds") List<Long> groupIds,
            @Param("filterBySport") boolean filterBySport,
            @Param("sportId") long sportId,
            @Param("filterCommunity") boolean filterCommunity,
            @Param("communityCountryId") long communityCountryId,
            @Param("communityRegionId") long communityRegionId,
            @Param("topId") long topId,
            Pageable pageable);

    /** Feed posts older than {@code bottomId}, newest first. */
    @Query(FEED_SOURCES + " AND p.id < :bottomId ORDER BY p.id DESC")
    List<Post> findFeedOlderThan(
            @Param("callerId") UUID callerId,
            @Param("friendIds") List<UUID> friendIds,
            @Param("groupIds") List<Long> groupIds,
            @Param("filterBySport") boolean filterBySport,
            @Param("sportId") long sportId,
            @Param("filterCommunity") boolean filterCommunity,
            @Param("communityCountryId") long communityCountryId,
            @Param("communityRegionId") long communityRegionId,
            @Param("bottomId") long bottomId,
            Pageable pageable);

    @Modifying
    @Query("UPDATE Post p SET p.lastInteractionAt = :now WHERE p.id = :postId")
    void updateLastInteractionAt(@Param("postId") Long postId, @Param("now") Instant now);

    @Query("""
            SELECT COUNT(p) > 0 FROM Post p
            WHERE p.groupId = :groupId
              AND p.postType = com.sportconnect.social.post.api.dto.PostType.GROUP_BROADCAST
              AND p.isActive = true
              AND p.broadcastEndTime > CURRENT_TIMESTAMP
            """)
    boolean existsActiveGroupBroadcast(@Param("groupId") Long groupId);

    @Query("""
            SELECT p FROM Post p
            WHERE p.groupId IN :groupIds
              AND p.postType = com.sportconnect.social.post.api.dto.PostType.GROUP_BROADCAST
              AND p.isActive = true
              AND p.broadcastEndTime > CURRENT_TIMESTAMP
            ORDER BY p.createdAt DESC
            """)
    Page<Post> findActiveBroadcasts(@Param("groupIds") List<Long> groupIds, Pageable pageable);

    /**
     * B26: every active broadcast of the given groups, newest first (ties by id), as a projection of only the columns the reduced
     * summary needs. A group has at most one active broadcast by rule ({@code existsActiveGroupBroadcast} gates the creation), but
     * nothing in the database enforces it, so the caller keeps the first row per group. One query for the whole list of groups,
     * served by {@code idx_posts_broadcast_active (group_id, broadcast_end_time)}.
     */
    @Query("""
            SELECT new com.sportconnect.social.post.repository.ActiveBroadcastContent(p.groupId, p.content)
            FROM Post p
            WHERE p.groupId IN :groupIds
              AND p.postType = com.sportconnect.social.post.api.dto.PostType.GROUP_BROADCAST
              AND p.isActive = true
              AND p.broadcastEndTime > CURRENT_TIMESTAMP
            ORDER BY p.createdAt DESC, p.id DESC
            """)
    List<ActiveBroadcastContent> findActiveBroadcastContentsByGroupIds(@Param("groupIds") List<Long> groupIds);

    /**
     * B26: when each group's active broadcast was created, newest first (ties by id), as a two-column projection. Same conditions and
     * the same index as {@link #findActiveBroadcastContentsByGroupIds}; the caller keeps the first row per group and passes at most 1,000
     * ids at a time.
     */
    @Query("""
            SELECT new com.sportconnect.social.post.repository.ActiveBroadcastTime(p.groupId, p.createdAt)
            FROM Post p
            WHERE p.groupId IN :groupIds
              AND p.postType = com.sportconnect.social.post.api.dto.PostType.GROUP_BROADCAST
              AND p.isActive = true
              AND p.broadcastEndTime > CURRENT_TIMESTAMP
            ORDER BY p.createdAt DESC, p.id DESC
            """)
    List<ActiveBroadcastTime> findActiveBroadcastTimesByGroupIds(@Param("groupIds") List<Long> groupIds);
}
