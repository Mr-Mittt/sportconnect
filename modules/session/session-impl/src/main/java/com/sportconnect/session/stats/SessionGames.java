package com.sportconnect.session.stats;

import com.sportconnect.session.entity.Session;
import com.sportconnect.session.entity.SessionParticipant;
import com.sportconnect.session.api.dto.ParticipantStatus;
import com.sportconnect.session.api.dto.RankingStatus;
import com.sportconnect.session.record.RecordFacts;
import com.sportconnect.session.record.SessionPlayerEligibility;
import com.sportconnect.session.record.RecordTypeReader;
import com.sportconnect.session.record.SessionRecord;
import com.sportconnect.session.record.SessionRecordRepository;
import com.sportconnect.session.repository.SessionParticipantRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Component;

import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.stream.Collectors;

/**
 * SESSION-55 (extracted from {@link SessionStatsProcessor}): reads one completed session's games the way the statistics engine counts
 * them, so the engine and a season (which counts a session on its own, at finalise or when a session is linked) read exactly the same games.
 *
 * <p>A record is a <b>game</b> when the sport's reader says it is valid and countable (an outcome), and every player named in it is still
 * {@code JOINED} or, in a group session, a member of the group (SESSION-94, {@link SessionPlayerEligibility}); any other record is
 * <b>ignored</b> with the reason. SESSION-88: what the record says about its own ranking decides the
 * rest, from its stored status: {@code NORMAL} and {@code PROPOSED} games count as normal games, {@code PREPARED} games are ignored
 * (reason {@code PREPARED}), and a {@code VERIFIED} game is a <b>ranking game</b> when it is rankable; one with no score at all is ignored
 * (reason {@code VERIFIED_NO_SCORE}), and one that cannot be ranked for another reason (sides of different size) counts as a normal
 * game. Reads only; it writes nothing and takes no lock.
 */
@Component
@RequiredArgsConstructor
public class SessionGames {

    /** A counted-to-be game: the record, what the reader made of it, and whether it is a ranking game. */
    public record Game(SessionRecord record, RecordFacts facts, boolean ranking) {
    }

    /** A record that is not counted, with the reason the job's {@code result} shows. */
    public record Ignored(Long recordId, String reason) {
    }

    /** What reading a session gave: its games, the ignored records, the {@code JOINED} players, and whether it has no records at all. */
    public record Read(List<Game> games, List<Ignored> ignored, Set<UUID> joined, boolean noRecords) {
    }

    private final SessionRecordRepository recordRepository;
    private final SessionParticipantRepository participantRepository;
    private final SessionPlayerEligibility eligibility;

    /**
     * Reads the session's records through the reader of the sport's schema.
     *
     * @param schema the sport's result schema; {@code reader} is the reader {@code RecordReaders} chose for it
     */
    public Read read(Session session, Map<String, Object> schema, RecordTypeReader reader) {
        return read(session, schema, reader, null);
    }

    /**
     * SESSION-94: reads records that were counted before, for taking them back out of a season. <b>Who the players are now is not
     * checked</b>: a player who has since left the group must still have the numbers subtracted.
     *
     * @param countedRecordIds the records the season's ledger says it counted
     */
    public Read readCounted(Session session, Map<String, Object> schema, RecordTypeReader reader, Set<Long> countedRecordIds) {
        return read(session, schema, reader, countedRecordIds);
    }

    private Read read(Session session, Map<String, Object> schema, RecordTypeReader reader, Set<Long> countedRecordIds) {
        Long sessionId = session.getId();
        List<SessionRecord> records = recordRepository.findBySessionIdOrderByIdAsc(sessionId);
        Set<UUID> joined = participantRepository.findBySessionIdAndStatusIn(sessionId, List.of(ParticipantStatus.JOINED))
                .stream().map(SessionParticipant::getUserId).collect(Collectors.toSet());

        if (countedRecordIds != null) {
            records = records.stream().filter(record -> countedRecordIds.contains(record.getId())).toList();
        }
        List<RecordFacts> read = records.stream().map(record -> reader.read(schema, record.getData())).toList();
        Set<UUID> eligible = joined;
        if (countedRecordIds == null) {
            // one membership lookup for the whole session, made only when someone named has not joined
            Set<UUID> named = new HashSet<>();
            read.stream().filter(RecordFacts::valid).forEach(facts -> named.addAll(facts.players()));
            eligible = eligibility.mayBeCounted(session, named, joined);
        }
        String notEligible = session.getGroupId() == null ? "PLAYER_NOT_JOINED" : "PLAYER_NOT_MEMBER";

        List<Game> games = new ArrayList<>();
        List<Ignored> ignored = new ArrayList<>();
        for (int i = 0; i < records.size(); i++) {
            SessionRecord record = records.get(i);
            RecordFacts facts = read.get(i);
            RankingStatus status = record.getRankingStatus();
            if (!facts.valid()) {
                ignored.add(new Ignored(record.getId(), facts.invalidReason()));
            } else if (status == RankingStatus.PREPARED) {
                ignored.add(new Ignored(record.getId(), "PREPARED"));
            } else if (!facts.countable()) {
                ignored.add(new Ignored(record.getId(), facts.notCountableReason()));
            } else if (countedRecordIds == null && !eligible.containsAll(facts.players())) {
                ignored.add(new Ignored(record.getId(), notEligible));
            } else if (status == RankingStatus.VERIFIED && "NO_SCORE".equals(facts.notRankableReason())) {
                // Confirmed by everyone but never scored: nothing to rank, and (owner, SESSION-88) it is not counted as a normal game either.
                ignored.add(new Ignored(record.getId(), "VERIFIED_NO_SCORE"));
            } else {
                // A ranking game is a VERIFIED one that is rankable (every named player confirmed its current content, and it has a score
                // and equal sides). A VERIFIED game with another obstacle to ranking (sides of different size) and a PROPOSED game
                // still count as normal games.
                games.add(new Game(record, facts, status == RankingStatus.VERIFIED && facts.rankable()));
            }
        }
        return new Read(games, ignored, joined, records.isEmpty());
    }
}
