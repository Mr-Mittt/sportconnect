package com.sportconnect.session.season;

import com.sportconnect.session.api.dto.SessionStatus;

import java.time.Instant;

/**
 * SESSION-91: the two gates on a session in a season, pure so they can be tested without a database. Both read the session's <b>end time</b>
 * ({@link com.sportconnect.session.entity.Session#effectiveEnd()}: {@code scheduledEndAt}, or the start for a session that has no end) against
 * the season's half-open window {@code [startAt, endAt)}, for AUTO and MANUAL seasons alike (owner, 2026-12-02).
 *
 * <p><b>The adding gate</b> decides whether a session can be linked (MANUAL) or linked again (AUTO): its end lies in the window and its status is
 * {@code SCHEDULED}, {@code ONGOING} or {@code COMPLETED}. A {@code CANCELLED} session and a {@code PREPARING} draft are refused. <b>The counting
 * gate</b> decides whether the statistics count it: its end lies in the window and it is {@code COMPLETED}. A session linked while it was
 * scheduled and cancelled later keeps its link and simply no longer counts; one that moved out of the window keeps it too.
 */
public final class SeasonLinkRules {

    /** The reason of a cancelled session, in {@code SESSION_SEASON_SESSION_INVALID}'s {@code reason}. */
    public static final String REASON_CANCELLED = "CANCELLED";
    /** The reason of a {@code PREPARING} draft: it has no schedule yet. */
    public static final String REASON_NOT_SCHEDULED = "NOT_SCHEDULED";
    /** The reason of a session whose end time lies outside the season's window. */
    public static final String REASON_OUT_OF_RANGE = "OUT_OF_RANGE";

    private SeasonLinkRules() {
    }

    /**
     * The adding gate.
     *
     * @return {@code null} when the session may be added, else the {@code reason} of the refusal: {@link #REASON_CANCELLED},
     * {@link #REASON_NOT_SCHEDULED} or {@link #REASON_OUT_OF_RANGE} (the status is checked first, so a cancelled session outside the window says
     * {@code CANCELLED})
     */
    public static String addRefusal(Instant seasonStartAt, Instant seasonEndAt, SessionStatus status, Instant sessionEnd) {
        if (status == SessionStatus.CANCELLED) {
            return REASON_CANCELLED;
        }
        if (status == SessionStatus.PREPARING) {
            return REASON_NOT_SCHEDULED;
        }
        return SeasonDates.contains(seasonStartAt, seasonEndAt, sessionEnd) ? null : REASON_OUT_OF_RANGE;
    }

    /** The counting gate: the session is {@code COMPLETED} and its end lies in the window. */
    public static boolean counts(Instant seasonStartAt, Instant seasonEndAt, SessionStatus status, Instant sessionEnd) {
        return status == SessionStatus.COMPLETED && SeasonDates.contains(seasonStartAt, seasonEndAt, sessionEnd);
    }
}
