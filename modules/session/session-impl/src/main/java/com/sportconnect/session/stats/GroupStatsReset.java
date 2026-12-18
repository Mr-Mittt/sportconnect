package com.sportconnect.session.stats;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

import java.time.Instant;
import java.util.UUID;

/**
 * SESSION-105: one group's leaderboard reset, one row per group (no history: the group's system post is the audit trail).
 *
 * <p>{@code appliedAt} is the instant the members' {@code current_stats} reflect (null: no reset, the board is the all-time board);
 * {@code targetAt} is the instant being applied while {@code state} is {@code PENDING} or {@code FAILED}; {@code clearing} says the target is
 * "no reset". {@code token} identifies the run (it is stamped on each member row the recount has handled, so a retried batch skips them),
 * {@code cursorUser} is the last member the recount finished. The statistics engine share-locks this row while it counts a group session and
 * skips a {@code PENDING} group; the request flips it with a compare-and-set.
 */
@Entity
@Table(name = "group_stats_reset")
@Getter
@Setter
@NoArgsConstructor
public class GroupStatsReset {

    /** What the reads report as {@code resetState}. */
    public enum State {
        READY, PENDING, FAILED
    }

    @Id
    @Column(name = "group_id")
    private Long groupId;

    @Column(name = "applied_at")
    private Instant appliedAt;

    @Column(name = "target_at")
    private Instant targetAt;

    @Column(name = "clearing", nullable = false)
    private boolean clearing;

    @Column(name = "rebuild", nullable = false)
    private boolean rebuild;

    @Enumerated(EnumType.STRING)
    @Column(name = "state", nullable = false, length = 10)
    private State state = State.READY;

    @Column(name = "token", nullable = false)
    private long token;

    @Column(name = "attempts", nullable = false)
    private int attempts;

    @Column(name = "next_attempt_at")
    private Instant nextAttemptAt;

    @Column(name = "cursor_user")
    private UUID cursorUser;

    @Column(name = "last_error", length = 500)
    private String lastError;

    @Column(name = "updated_at", nullable = false)
    private Instant updatedAt = Instant.now();

    public GroupStatsReset(Long groupId) {
        this.groupId = groupId;
    }
}
