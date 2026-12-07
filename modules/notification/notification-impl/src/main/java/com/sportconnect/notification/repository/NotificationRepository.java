package com.sportconnect.notification.repository;

import com.sportconnect.notification.entity.Notification;
import java.util.Optional;
import java.util.UUID;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface NotificationRepository extends JpaRepository<Notification, Long> {

    Page<Notification> findByRecipientUserIdOrderByUpdatedAtDesc(UUID recipientUserId, Pageable pageable);

    long countByRecipientUserIdAndIsReadFalse(UUID recipientUserId);

    /** The open (unread) aggregation group for a given key, if one exists — see {@code Notification}'s Javadoc. */
    Optional<Notification> findByRecipientUserIdAndTypeAndEntityTypeAndEntityIdAndIsReadFalse(
            UUID recipientUserId, String type, String entityType, String entityId);

    /**
     * NTF-8: hard-deletes every already-read notification of one recipient in a single statement (a derived
     * {@code deleteBy...} would load each row and delete it on its own). Unread rows and other recipients' rows are
     * never matched. Returns how many rows went.
     */
    @Modifying(flushAutomatically = true, clearAutomatically = true)
    @Query("delete from Notification n where n.recipientUserId = :recipientUserId and n.isRead = true")
    int deleteReadByRecipientUserId(@Param("recipientUserId") UUID recipientUserId);

    /** The key of a like notification row, shared by the two native statements below (the Postgres test runs these exact strings). */
    String LIKE_ROW_KEY = "n.recipient_user_id = :recipientUserId AND n.type = :type AND n.entity_type = :entityType AND n.entity_id = :entityId";

    /**
     * NTF-9: creates the like notification row for the key when there is none, as a closed placeholder (read, count 0) that
     * {@code recordLikeEvent} immediately locks and fills in the same transaction. {@code WHERE NOT EXISTS} makes it a no-op
     * when the row is there, and {@code ON CONFLICT DO NOTHING} (the partial unique index of V125) makes it a no-op for the loser of
     * a race, instead of an error that would mark the transaction rollback-only (the {@code ProcessedMessageRepository} precedent).
     */
    String INSERT_LIKE_ROW_IF_ABSENT = "INSERT INTO notifications (recipient_user_id, type, entity_type, entity_id, actor_count, is_read, created_at, updated_at) "
            + "SELECT :recipientUserId, :type, :entityType, :entityId, 0, TRUE, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP "
            + "WHERE NOT EXISTS (SELECT 1 FROM notifications n WHERE " + LIKE_ROW_KEY + ") ON CONFLICT DO NOTHING";

    @Modifying
    @Query(value = INSERT_LIKE_ROW_IF_ABSENT, nativeQuery = true)
    int insertLikeRowIfAbsent(@Param("recipientUserId") UUID recipientUserId, @Param("type") String type,
            @Param("entityType") String entityType, @Param("entityId") String entityId);

    /** NTF-9: locks the like notification row of the key until the transaction ends and returns its id (null when there is none). */
    String LOCK_LIKE_ROW = "SELECT n.id FROM notifications n WHERE " + LIKE_ROW_KEY + " FOR UPDATE";

    @Query(value = LOCK_LIKE_ROW, nativeQuery = true)
    Long lockLikeRow(@Param("recipientUserId") UUID recipientUserId, @Param("type") String type,
            @Param("entityType") String entityType, @Param("entityId") String entityId);

    /**
     * NTF-9: one like taken back. A bulk statement on purpose: it bypasses {@code @UpdateTimestamp}, so {@code updated_at} (the sort key of
     * the bell) does not move, and it is atomic ({@code count - 1} in the database, never a read-modify-write), so two removals at once
     * cannot lose one. Never goes below 0.
     */
    @Modifying(flushAutomatically = true, clearAutomatically = true)
    @Query("update Notification n set n.actorCount = n.actorCount - 1 where n.recipientUserId = :recipientUserId and n.type = :type "
            + "and n.entityType = :entityType and n.entityId = :entityId and n.actorCount > 0")
    int decrementLikeCount(@Param("recipientUserId") UUID recipientUserId, @Param("type") String type,
            @Param("entityType") String entityType, @Param("entityId") String entityId);

    /** NTF-9: deletes the like notification of the key once its count is 0 (every like taken back). */
    @Modifying(flushAutomatically = true, clearAutomatically = true)
    @Query("delete from Notification n where n.recipientUserId = :recipientUserId and n.type = :type "
            + "and n.entityType = :entityType and n.entityId = :entityId and n.actorCount <= 0")
    int deleteEmptyLikeRow(@Param("recipientUserId") UUID recipientUserId, @Param("type") String type,
            @Param("entityType") String entityType, @Param("entityId") String entityId);
}
