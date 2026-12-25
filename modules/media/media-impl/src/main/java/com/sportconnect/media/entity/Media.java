package com.sportconnect.media.entity;

import com.sportconnect.media.api.model.MediaPurpose;
import com.sportconnect.media.api.model.MediaStatus;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import java.time.Instant;
import java.util.UUID;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

/**
 * One uploaded picture (MEDIA-1). The row is the module's source of truth for where a picture is in its life; the objects in the
 * buckets follow it. Status changes made by requests are single compare-and-set updates in {@code MediaRepository}, never a
 * read-modify-write of this entity; only the sweep, which holds the row's lock, changes it directly.
 *
 * <p>{@code ownerUserId} is a plain id, not a relation (cross-domain rule).
 */
@Entity
@Table(name = "media")
@Getter
@Setter
@NoArgsConstructor
public class Media {

    @Id
    @GeneratedValue(strategy = GenerationType.UUID)
    private UUID id;

    @Column(name = "owner_user_id", nullable = false)
    private UUID ownerUserId;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 16)
    private MediaPurpose purpose;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 7)
    private MediaBucket bucket;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 10)
    private MediaStatus status;

    @Column(name = "content_type", nullable = false, length = 20)
    private String contentType;

    /** The declared size at upload-url; the stored {@code FULL} variant's size after confirm is not tracked, the original's is. */
    @Column(name = "size_bytes", nullable = false)
    private long sizeBytes;

    /** Pixels of the {@code FULL} variant; null until confirmed. */
    private Integer width;

    private Integer height;

    /** Failed object deletions by the sweep. */
    @Column(nullable = false)
    private int attempts;

    /** Why the row ended without being used: {@code EXPIRED}, {@code NEVER_ATTACHED} or {@code EVICTED}; null for a normal release. */
    @Column(name = "failure_reason", length = 20)
    private String failureReason;

    /**
     * MEDIA-5: the bucket a moved picture was in before {@code changeBucket}; its objects there are still to be deleted by the
     * sweep (after the grace period), which then clears this. Null for a picture that never moved.
     */
    @Enumerated(EnumType.STRING)
    @Column(name = "cleanup_bucket", length = 7)
    private MediaBucket cleanupBucket;

    @Column(name = "created_at", nullable = false)
    private Instant createdAt;

    @Column(name = "confirmed_at")
    private Instant confirmedAt;

    /** When the status last changed; the clock the sweep's rules read. */
    @Column(name = "status_changed_at", nullable = false)
    private Instant statusChangedAt;
}
