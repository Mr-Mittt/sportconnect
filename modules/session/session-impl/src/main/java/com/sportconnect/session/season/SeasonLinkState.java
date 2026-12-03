package com.sportconnect.session.season;

/**
 * SESSION-91 (V115): what a {@code group_season_sessions} row says about a session in a season. The state follows the season's mode and stays a
 * column so a row says what it is: a {@code MANUAL} season holds only {@link #LINKED} rows (a link is a row, an unlink deletes it), an
 * {@code AUTO} season holds only {@link #UNLINKED} rows (an unlink is a row, a re-link deletes it; no row means the session counts by range).
 */
public enum SeasonLinkState {

    /** A session of a MANUAL season that counts. */
    LINKED,

    /** A session of an AUTO season that the owner took out: it is not counted. */
    UNLINKED
}
