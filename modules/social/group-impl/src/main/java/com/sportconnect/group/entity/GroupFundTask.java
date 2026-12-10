package com.sportconnect.group.entity;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;
import org.hibernate.annotations.CreationTimestamp;
import org.hibernate.annotations.UpdateTimestamp;

import java.time.Instant;
import java.time.LocalDate;
import java.util.UUID;

/**
 * B29: one fund task (an InFlow, an OutFlow request or a direct expense). B29 creates the table and the entity and moves and counts
 * rows; B30 writes them and defines the action values. {@code assigneeId} is null only for a direct expense. Rows are never deleted.
 */
@Entity
@Table(name = "group_fund_tasks")
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class GroupFundTask {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "group_id", nullable = false, updatable = false)
    private Long groupId;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, updatable = false)
    private GroupFundTaskKind kind;

    @Column(name = "author_id", nullable = false)
    private UUID authorId;

    @Column(name = "assignee_id")
    private UUID assigneeId;

    @Column(nullable = false)
    private long amount;

    private String message;

    private LocalDate deadline;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false)
    private GroupFundTaskStatus status;

    @Column(name = "author_action")
    private String authorAction;

    @Column(name = "author_comment")
    private String authorComment;

    @Column(name = "assignee_action")
    private String assigneeAction;

    @Column(name = "assignee_comment")
    private String assigneeComment;

    @Column(name = "is_direct", nullable = false)
    private boolean direct;

    @Column(name = "verified_at")
    private Instant verifiedAt;

    @CreationTimestamp
    @Column(name = "created_at", nullable = false, updatable = false)
    private Instant createdAt;

    @UpdateTimestamp
    @Column(name = "updated_at", nullable = false)
    private Instant updatedAt;

    @Override
    public boolean equals(Object o) {
        if (this == o) return true;
        if (!(o instanceof GroupFundTask)) return false;
        GroupFundTask that = (GroupFundTask) o;
        return id != null && id.equals(that.getId());
    }

    @Override
    public int hashCode() {
        return getClass().hashCode();
    }
}
