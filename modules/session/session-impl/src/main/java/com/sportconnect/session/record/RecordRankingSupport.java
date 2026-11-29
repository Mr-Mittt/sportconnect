package com.sportconnect.session.record;

import com.sportconnect.session.api.dto.RankingStatus;
import com.sportconnect.session.api.dto.RecordRankingDto;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Component;

import java.util.Comparator;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.stream.Collectors;

/**
 * SESSION-72, SESSION-88: who has confirmed a ranked record. The status itself is stored on the record (SESSION-88; SESSION-72
 * derived it on every read), so this only reads the confirmation rows. A confirmation counts only while its {@code revision}
 * equals the record's current one, so an edit makes confirmations stale with no write to them.
 */
@Component
@RequiredArgsConstructor
public class RecordRankingSupport {

    private final SessionRecordVerificationRepository verificationRepository;

    /**
     * The ranking block of each record, keyed by record id: who asked for it to be ranked and who has confirmed its current
     * content. One query for the confirmations of all the ranked records, none when none is ranked.
     */
    public Map<Long, RecordRankingDto> rankingFor(List<SessionRecord> records) {
        List<Long> rankedIds = records.stream()
                .filter(r -> r.getRankingStatus() != RankingStatus.NORMAL)
                .map(SessionRecord::getId)
                .toList();
        Map<Long, List<SessionRecordVerification>> byRecord = rankedIds.isEmpty() ? Map.of()
                : verificationRepository.findByRecordIdIn(rankedIds).stream()
                        .collect(Collectors.groupingBy(SessionRecordVerification::getRecordId));

        Map<Long, RecordRankingDto> result = new HashMap<>();
        for (SessionRecord record : records) {
            result.put(record.getId(), RecordRankingDto.builder()
                    .requestedBy(record.getRankingRequestedBy())
                    .confirmedBy(confirmedPlayers(record, byRecord.getOrDefault(record.getId(), List.of())))
                    .build());
        }
        return result;
    }

    /** The players whose confirmation counts for the record's current content, in the order they confirmed. */
    public List<UUID> confirmedPlayers(SessionRecord record, List<SessionRecordVerification> confirmations) {
        return confirmations.stream()
                .filter(c -> c.getRevision().equals(record.getRevision()))
                .sorted(Comparator.comparing(SessionRecordVerification::getVerifiedAt))
                .map(SessionRecordVerification::getUserId)
                .toList();
    }
}
