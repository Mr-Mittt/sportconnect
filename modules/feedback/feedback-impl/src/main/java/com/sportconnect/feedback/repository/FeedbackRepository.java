package com.sportconnect.feedback.repository;

import com.sportconnect.feedback.entity.Feedback;
import java.time.Instant;
import java.util.List;
import java.util.UUID;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface FeedbackRepository extends JpaRepository<Feedback, UUID> {

    /** The send times of one user's messages since {@code cutoff}, oldest first: the rate limit's count and its wait. */
    @Query("SELECT f.createdAt FROM Feedback f WHERE f.userId = :userId AND f.createdAt > :cutoff ORDER BY f.createdAt ASC")
    List<Instant> findCreatedAtSince(@Param("userId") UUID userId, @Param("cutoff") Instant cutoff);

    /** The admin list: newest first, id as the tie-breaker so a page boundary is stable. */
    @Query(value = "SELECT new com.sportconnect.feedback.repository.FeedbackListRow(f.id, f.userId, f.message, f.pagePath, f.createdAt) "
            + "FROM Feedback f ORDER BY f.createdAt DESC, f.id ASC",
            countQuery = "SELECT COUNT(f) FROM Feedback f")
    Page<FeedbackListRow> findAdminRows(Pageable pageable);
}
