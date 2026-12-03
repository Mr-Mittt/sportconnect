package com.sportconnect.session.api.dto;

/**
 * SESSION-72, SESSION-88: where a record stands as a ranked game. Stored on the record (SESSION-88; SESSION-72 derived it on
 * every read) and changed only under the record's row lock.
 *
 * <ul>
 *   <li>{@code NORMAL}: a normal game. Counted as a normal game.</li>
 *   <li>{@code PREPARED}: logged as a ranked game ({@code isRanked}), waiting for the confirmation of the players named in it; it
 *       may have no score yet. Ignored by the statistics job.</li>
 *   <li>{@code PROPOSED}: a normal game that a named player proposed to become a ranked game, waiting for confirmation. Counted
 *       as a normal game.</li>
 *   <li>{@code VERIFIED}: every player named in the record confirmed its current content. Counted as a ranked game when its
 *       score is valid, ignored otherwise.</li>
 * </ul>
 */
public enum RankingStatus {
    NORMAL,
    PREPARED,
    PROPOSED,
    VERIFIED;

    /** A ranked game in the sense of the lists: any status but {@link #NORMAL}. */
    public boolean isRankedGame() {
        return this != NORMAL;
    }
}
