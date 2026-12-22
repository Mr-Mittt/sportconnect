package com.sportconnect.feedback.entity;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import java.time.Instant;
import java.util.UUID;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

/**
 * One feedback message (FEEDBACK-1). Written once by submit and never changed or deleted; the admin list reads it through a
 * projection, not this entity. {@code userId} is a plain id, not a relation (cross-domain rule).
 */
@Entity
@Table(name = "feedback")
@Getter
@Setter
@NoArgsConstructor
public class Feedback {

    @Id
    private UUID id;

    @Column(name = "user_id", nullable = false)
    private UUID userId;

    @Column(nullable = false, length = 2000)
    private String message;

    @Column(name = "page_path", nullable = false, length = 200)
    private String pagePath;

    @Column(name = "created_at", nullable = false)
    private Instant createdAt;
}
