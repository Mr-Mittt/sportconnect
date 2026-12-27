package com.sportconnect.notification.entity;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import java.time.Instant;
import java.util.UUID;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;
import org.hibernate.annotations.CreationTimestamp;

/**
 * NTF-10: one browser push subscription. The {@code endpoint} (the push service's URL for that browser) is unique and is the
 * identity; {@code p256dh} and {@code auth} are the browser's keys the message is encrypted to. {@code userId} is an id only,
 * no foreign key (domain-owned table). Rows are written by an insert-if-absent plus an update (see
 * {@code WebPushSubscriptionRepository}), never through {@code save}, so the entity is read-only in practice.
 */
@Entity
@Table(name = "web_push_subscriptions")
@Getter
@Setter
@NoArgsConstructor
public class WebPushSubscription {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "user_id", nullable = false)
    private UUID userId;

    @Column(nullable = false, length = 1000)
    private String endpoint;

    @Column(nullable = false)
    private String p256dh;

    @Column(nullable = false)
    private String auth;

    /** {@code en} or {@code vi}: the language of the push text; {@code null} when the browser did not say. */
    @Column(length = 10)
    private String locale;

    @CreationTimestamp
    @Column(name = "created_at", nullable = false, updatable = false)
    private Instant createdAt;

    @Column(name = "updated_at", nullable = false)
    private Instant updatedAt;
}
