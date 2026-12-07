package com.sportconnect.social.post.repository;

import com.sportconnect.social.post.entity.Comment;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

@Repository
public interface CommentRepository extends JpaRepository<Comment, Long> {

    Optional<Comment> findByIdAndIsActiveTrue(Long id);

    Page<Comment> findByPostIdAndIsActiveTrueAndParentCommentIdIsNullOrderByCreatedAtDesc(Long postId, Pageable pageable);

    List<Comment> findTop3ByPostIdAndIsActiveTrueAndParentCommentIdIsNullOrderByCreatedAtDesc(Long postId);

    List<Comment> findByParentCommentIdAndIsActiveTrueOrderByCreatedAtAsc(Long parentCommentId);

    List<Comment> findByParentCommentIdInAndIsActiveTrueOrderByCreatedAtAsc(List<Long> parentCommentIds);

    long countByPostIdAndIsActiveTrue(Long postId);

    /**
     * B7: the distinct authors of the active user comments (roots and replies) of one post, in one query and as ids only. System entries
     * ({@code SESSION_SYSTEM}) are not a person speaking, so they are left out.
     */
    @Query("SELECT DISTINCT c.userId FROM Comment c WHERE c.postId = :postId AND c.isActive = true "
            + "AND c.commentType = com.sportconnect.social.post.api.dto.CommentType.USER")
    List<UUID> findDistinctActiveUserCommentAuthors(@Param("postId") Long postId);

    long countByParentCommentIdAndIsActiveTrue(Long parentCommentId);
}
