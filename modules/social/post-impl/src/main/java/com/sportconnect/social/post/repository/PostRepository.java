package com.sportconnect.social.post.repository;

import com.sportconnect.social.post.api.dto.PostType;
import com.sportconnect.social.post.entity.Post;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

import java.time.Instant;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

@Repository
public interface PostRepository extends JpaRepository<Post, Long> {

    Page<Post> findByUserIdAndPostTypeInAndIsActiveTrue(UUID userId, List<PostType> postTypes, Pageable pageable);

    Page<Post> findByGroupIdAndIsActiveTrue(Long groupId, Pageable pageable);
    
    Page<Post> findByIsActiveTrueOrderByCreatedAtDesc(Pageable pageable);
    
    Page<Post> findBySportIdAndIsActiveTrueOrderByCreatedAtDesc(Long sportId, Pageable pageable);
    
    Optional<Post> findByIdAndIsActiveTrue(Long id);

    List<Post> findByIdInAndIsActiveTrue(List<Long> ids);
    
    @Query("SELECT p FROM Post p WHERE p.isActive = true AND p.visibility = 'public' AND p.postType = com.sportconnect.social.post.api.dto.PostType.USER_FEED ORDER BY p.createdAt DESC")
    Page<Post> findPublicPosts(Pageable pageable);
    
    @Query("SELECT p FROM Post p WHERE p.userId IN :userIds AND p.isActive = true ORDER BY p.createdAt DESC")
    Page<Post> findByUserIds(@Param("userIds") List<UUID> userIds, Pageable pageable);

    @Query("""
            SELECT p FROM Post p WHERE p.isActive = true AND (
                (p.userId = :callerId AND p.postType = com.sportconnect.social.post.api.dto.PostType.USER_FEED)
                OR (p.userId IN :friendIds AND p.postType = com.sportconnect.social.post.api.dto.PostType.USER_FEED)
                OR (p.groupId IN :groupIds AND p.postType = com.sportconnect.social.post.api.dto.PostType.GROUP_POST)
            ) ORDER BY p.lastInteractionAt DESC
            """)
    Page<Post> findPersonalizedFeed(
            @Param("callerId") UUID callerId,
            @Param("friendIds") List<UUID> friendIds,
            @Param("groupIds") List<Long> groupIds,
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
            SELECT new com.sportconnect.social.post.repository.ActiveBroadcastView(
                       p.id, p.groupId, p.userId, p.content, p.createdAt, p.broadcastEndTime)
            FROM Post p
            WHERE p.groupId IN :groupIds
              AND p.postType = com.sportconnect.social.post.api.dto.PostType.GROUP_BROADCAST
              AND p.isActive = true
              AND p.broadcastEndTime > CURRENT_TIMESTAMP
            ORDER BY p.createdAt DESC, p.id DESC
            """)
    List<ActiveBroadcastView> findActiveBroadcastViewsByGroupIds(@Param("groupIds") List<Long> groupIds);

    /**
     * B26: when each group's active broadcast was created, newest first (ties by id), as a two-column projection. Same conditions and
     * the same index as {@link #findActiveBroadcastViewsByGroupIds}; the caller keeps the first row per group and passes at most 1,000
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
