package com.sportconnect.media.repository;

import com.sportconnect.media.api.model.MediaPurpose;
import com.sportconnect.media.api.model.MediaStatus;
import com.sportconnect.media.entity.Media;
import com.sportconnect.media.entity.MediaBucket;
import java.time.Instant;
import java.util.Collection;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

/**
 * Every status change a request makes is one atomic {@code UPDATE ... WHERE status = <expected>}: the row count says who won, so
 * two requests racing for one picture never both succeed. The updates flush pending changes first but do not clear the
 * persistence context, because {@code claim} and {@code release} run inside another domain's transaction and must not detach
 * what that transaction has loaded.
 */
public interface MediaRepository extends JpaRepository<Media, UUID> {

    /** {@code PENDING} to {@code READY}; 0 when another confirm (or the sweep) got there first. */
    @Modifying(flushAutomatically = true)
    @Query("UPDATE Media m SET m.status = :ready, m.width = :width, m.height = :height, m.confirmedAt = :now, m.statusChangedAt = :now "
            + "WHERE m.id = :id AND m.status = :pending")
    int markReady(@Param("id") UUID id, @Param("width") int width, @Param("height") int height, @Param("now") Instant now,
                  @Param("pending") MediaStatus pending, @Param("ready") MediaStatus ready);

    /** {@code READY} to {@code ATTACHED}, only for the owner and the purpose; 0 when any of the four conditions fails. */
    @Modifying(flushAutomatically = true)
    @Query("UPDATE Media m SET m.status = :attached, m.statusChangedAt = :now "
            + "WHERE m.id = :id AND m.ownerUserId = :owner AND m.purpose = :purpose AND m.status = :ready")
    int claim(@Param("id") UUID id, @Param("owner") UUID owner, @Param("purpose") MediaPurpose purpose, @Param("now") Instant now,
              @Param("ready") MediaStatus ready, @Param("attached") MediaStatus attached);

    /** {@link #claim} for a picture whose purpose is any of {@code purposes} (B13). */
    @Modifying(flushAutomatically = true)
    @Query("UPDATE Media m SET m.status = :attached, m.statusChangedAt = :now "
            + "WHERE m.id = :id AND m.ownerUserId = :owner AND m.purpose IN :purposes AND m.status = :ready")
    int claimOneOf(@Param("id") UUID id, @Param("owner") UUID owner, @Param("purposes") Collection<MediaPurpose> purposes,
                   @Param("now") Instant now, @Param("ready") MediaStatus ready, @Param("attached") MediaStatus attached);

    /** {@code ATTACHED} to {@code RELEASED}; 0 when it was not attached. */
    @Modifying(flushAutomatically = true)
    @Query("UPDATE Media m SET m.status = :released, m.statusChangedAt = :now WHERE m.id = :id AND m.status = :attached")
    int release(@Param("id") UUID id, @Param("now") Instant now,
                @Param("attached") MediaStatus attached, @Param("released") MediaStatus released);

    /** An unused upload ({@code PENDING} or {@code READY}) to {@code RELEASED} with a reason; never touches an attached one. */
    @Modifying(flushAutomatically = true)
    @Query("UPDATE Media m SET m.status = :released, m.failureReason = :reason, m.statusChangedAt = :now "
            + "WHERE m.id = :id AND m.status IN :unused")
    int evict(@Param("id") UUID id, @Param("reason") String reason, @Param("now") Instant now,
              @Param("unused") Collection<MediaStatus> unused, @Param("released") MediaStatus released);

    /** MEDIA-6: every unused upload ({@code PENDING} or {@code READY}) of one owner and purpose to {@code RELEASED}; never an attached one. */
    @Modifying(flushAutomatically = true)
    @Query("UPDATE Media m SET m.status = :released, m.failureReason = :reason, m.statusChangedAt = :now "
            + "WHERE m.ownerUserId = :owner AND m.purpose = :purpose AND m.status IN :unused")
    int releaseAllUnused(@Param("owner") UUID owner, @Param("purpose") MediaPurpose purpose, @Param("reason") String reason,
                         @Param("now") Instant now, @Param("unused") Collection<MediaStatus> unused,
                         @Param("released") MediaStatus released);

    /** MEDIA-5: the upload cap counts per owner and purpose. */
    long countByOwnerUserIdAndPurposeAndStatusIn(UUID ownerUserId, MediaPurpose purpose, Collection<MediaStatus> statuses);

    /** The owner's ids of one purpose in one status, oldest first: what the eviction takes from. */
    @Query("SELECT m.id FROM Media m WHERE m.ownerUserId = :owner AND m.purpose = :purpose AND m.status = :status "
            + "ORDER BY m.createdAt ASC, m.id ASC")
    List<UUID> findIdsByOwnerAndPurposeAndStatusOldestFirst(@Param("owner") UUID owner, @Param("purpose") MediaPurpose purpose,
                                                            @Param("status") MediaStatus status, Pageable page);

    /**
     * MEDIA-5: switches a picture to the other bucket and remembers the old one for the sweep; 0 when it is no longer in {@code from}
     * or no longer movable (released, or deleted meanwhile). One compare-and-set, so two moves of one picture never both win.
     */
    @Modifying(flushAutomatically = true)
    @Query("UPDATE Media m SET m.bucket = :to, m.cleanupBucket = :from, m.statusChangedAt = :now "
            + "WHERE m.id = :id AND m.bucket = :from AND m.status IN :movable")
    int switchBucket(@Param("id") UUID id, @Param("from") MediaBucket from, @Param("to") MediaBucket to, @Param("now") Instant now,
                     @Param("movable") Collection<MediaStatus> movable);

    /** One batch query for a page of pictures: only id and bucket of those that can still be shown. */
    @Query("SELECT new com.sportconnect.media.repository.MediaUrlView(m.id, m.bucket) FROM Media m "
            + "WHERE m.id IN :ids AND m.status IN :shown")
    List<MediaUrlView> findUrlViews(@Param("ids") Collection<UUID> ids, @Param("shown") Collection<MediaStatus> shown);

    /**
     * The ids the sweep should look at, oldest first. An unlocked read: each id is locked and re-checked on its own in
     * {@link #findByIdForUpdateSkipLocked}, so a stale list only costs a skipped row.
     */
    @Query("SELECT m.id FROM Media m WHERE m.attempts < :maxAttempts AND ("
            + "(m.status = :pending AND m.statusChangedAt < :pendingBefore) "
            + "OR (m.status = :ready AND m.statusChangedAt < :readyBefore) "
            + "OR m.status = :released "
            + "OR (m.cleanupBucket IS NOT NULL AND m.statusChangedAt < :cleanupBefore)) ORDER BY m.statusChangedAt ASC, m.id ASC")
    List<UUID> findSweepCandidateIds(@Param("pending") MediaStatus pending, @Param("pendingBefore") Instant pendingBefore,
                                     @Param("ready") MediaStatus ready, @Param("readyBefore") Instant readyBefore,
                                     @Param("released") MediaStatus released, @Param("cleanupBefore") Instant cleanupBefore,
                                     @Param("maxAttempts") int maxAttempts, Pageable page);

    /**
     * The row, locked for the rest of the caller's transaction, or empty when it is gone or <b>locked by another runner</b>
     * ({@code FOR UPDATE SKIP LOCKED}). A native query on purpose: Hibernate's H2 dialect drops the skip-locked hint and emits a
     * plain {@code FOR UPDATE}, so a JPA lock hint would be tested on H2 as something PostgreSQL does not run (found in
     * SESSION-GROUP-10). It must run inside a transaction: a lock taken in autocommit is released at once.
     */
    @Query(value = "SELECT * FROM media WHERE id = :id FOR UPDATE SKIP LOCKED", nativeQuery = true)
    Optional<Media> findByIdForUpdateSkipLocked(@Param("id") UUID id);

    /** Purges finished rows older than the cutoff, at most {@code limit}; returns how many went. */
    @Modifying
    @Query(value = "DELETE FROM media WHERE id IN (SELECT id FROM media WHERE status = 'DELETED' AND status_changed_at < :before "
            + "ORDER BY status_changed_at LIMIT :limit)", nativeQuery = true)
    int purgeDeletedBefore(@Param("before") Instant before, @Param("limit") int limit);
}
