package com.sportconnect.session.api.dto;

import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

import java.time.Instant;
import java.util.Map;
import java.util.UUID;

/**
 * SESSION-50: one recorded result of a session.
 */
@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class SessionRecordDto {

    private Long id;
    /** The payload as the client sent it; players, sides, winner and scores all live inside. */
    private Map<String, Object> data;
    private UUID createdBy;
    private Instant createdAt;
    private UUID updatedBy;
    private Instant updatedAt;
    /** SESSION-88: true when the game was logged as a ranked game; false for a normal game, also one that was proposed later. */
    private Boolean isRanked;
    /** SESSION-88: the stored ranked-game status ({@link RankingStatus}). */
    private RankingStatus status;
    /** SESSION-72: who asked for it to be ranked and who has confirmed it. */
    private RecordRankingDto ranking;
}
