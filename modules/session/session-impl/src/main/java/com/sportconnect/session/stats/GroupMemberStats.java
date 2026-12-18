package com.sportconnect.session.stats;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.IdClass;
import jakarta.persistence.Table;
import jakarta.persistence.Version;
import lombok.AllArgsConstructor;
import lombok.EqualsAndHashCode;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;
import org.hibernate.annotations.JdbcTypeCode;
import org.hibernate.type.SqlTypes;

import java.io.Serializable;
import java.time.Instant;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;

/**
 * SESSION-53: one member's statistics in one sport over the games of one group's sessions (all games, counted once more per
 * group). {@code stats} is {@code {counters, groupings}}, {@code history} the pointers; read and written by
 * {@link GroupStatsDoc}.
 */
@Entity
@Table(name = "group_member_stats")
@IdClass(GroupMemberStats.Key.class)
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
public class GroupMemberStats implements MemberStatsRow {

    @Id
    @Column(name = "group_id", nullable = false)
    private Long groupId;

    @Id
    @Column(name = "user_id", nullable = false)
    private UUID userId;

    @Id
    @Column(name = "sport_id", nullable = false)
    private Long sportId;

    @JdbcTypeCode(SqlTypes.JSON)
    @Column(name = "stats", columnDefinition = "jsonb", nullable = false)
    private Map<String, Object> stats = new LinkedHashMap<>();

    @JdbcTypeCode(SqlTypes.JSON)
    @Column(name = "history", columnDefinition = "jsonb", nullable = false)
    private List<Object> history = new ArrayList<>();

    @JdbcTypeCode(SqlTypes.JSON)
    @Column(name = "h2h", columnDefinition = "jsonb", nullable = false)
    private Map<String, Object> h2h = new LinkedHashMap<>();

    /**
     * SESSION-105: the counters and groupings of the games of sessions that ended on or after the group's reset date (the same shape as
     * {@code stats}; null: nothing counted since the reset, or no reset). Read by the board and the statistics screens while a reset is set.
     */
    @JdbcTypeCode(SqlTypes.JSON)
    @Column(name = "current_stats", columnDefinition = "jsonb")
    private Map<String, Object> currentStats;

    /** SESSION-105: the reset run whose recount has already handled this row (skipped on a retry). */
    @Column(name = "reset_token")
    private Long resetToken;

    @Version
    @Column(name = "version")
    private Integer version;

    @Column(name = "updated_at", nullable = false)
    private Instant updatedAt = Instant.now();

    public GroupMemberStats(Long groupId, UUID userId, Long sportId) {
        this.groupId = groupId;
        this.userId = userId;
        this.sportId = sportId;
    }

    /** The composite primary key. */
    @Getter
    @Setter
    @NoArgsConstructor
    @AllArgsConstructor
    @EqualsAndHashCode
    public static class Key implements Serializable {
        private Long groupId;
        private UUID userId;
        private Long sportId;
    }
}
