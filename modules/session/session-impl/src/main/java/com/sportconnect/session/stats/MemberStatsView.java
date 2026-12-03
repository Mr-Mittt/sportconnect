package com.sportconnect.session.stats;

import java.time.Instant;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.UUID;

/**
 * SESSION-87 (owner, 2026-12-03: "only query the needed data (column), not prioritize the entity sharing"): what a <b>read</b> of a member's
 * statistics row selects: the member, the {@code stats} document and when the row changed. A reader (the statistics list, one member's
 * detail, a leaderboard build) never loads {@code history} or {@code h2h}, which can be large; the entity ({@link MemberStatsRow}) is the unit
 * of a write, and a row that is going to be written is read as the entity.
 *
 * <p>A record on purpose: the repositories select it with a constructor expression, and a class the entities implement would not be treated as
 * a projection by Spring Data (the entity would already be an instance of it), which is how the first build of this failed.
 */
public record MemberStatsView(UUID userId, Map<String, Object> stats, Instant updatedAt) {

    /** A member with no row yet: nothing counted, no change time. */
    public static MemberStatsView blank(UUID userId) {
        return new MemberStatsView(userId, new LinkedHashMap<>(), null);
    }

    /** The same columns of a loaded row (for a caller that already holds the entity). */
    public static MemberStatsView of(MemberStatsRow row) {
        return new MemberStatsView(row.getUserId(), row.getStats(), row.getUpdatedAt());
    }
}
