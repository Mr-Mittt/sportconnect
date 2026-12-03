package com.sportconnect.session.stats

import com.fasterxml.jackson.databind.ObjectMapper
import com.sportconnect.session.record.RecordFacts.Outcome
import spock.lang.Specification

/**
 * SESSION-87 (owner, 2026-12-03): one member's head-to-head. Every game of one or two players a side counts against each opposing player
 * ({@code opp}); a game of two against two also counts with the member's partner against the opposing pair ({@code pairs}), capped per member.
 * Values are from the member's own side; the cap drops the least recently played pair.
 */
class MemberH2hDocSpec extends Specification {

    def empty() { MemberH2hDoc.read([:]) }

    def "a single against a single counts once, against that opponent, from the member's side"() {
        given:
        def doc = empty()

        when:
        def recorded = doc.addGame(1, [1], [2], Outcome.WIN, false)

        then:
        recorded
        doc.against(2) == [1L, 0L, 1L] as long[]
        doc.against(1) == null
        doc.pairs().isEmpty()
        doc.seq() == 1
    }

    def "a win and a loss are the member's own, the second number is the losses"() {
        given:
        def doc = empty()

        when:
        doc.addGame(1, [1], [2], Outcome.WIN, false)
        doc.addGame(1, [1], [2], Outcome.LOSS, false)
        doc.addGame(1, [1], [2], Outcome.LOSS, false)

        then:
        doc.against(2) == [1L, 2L, 3L] as long[]
    }

    def "one against two counts against each of the two opponents and makes no pair entry"() {
        given:
        def doc = empty()

        when:
        doc.addGame(1, [1], [2, 3], Outcome.WIN, false)

        then:
        doc.against(2) == [1L, 0L, 1L] as long[]
        doc.against(3) == [1L, 0L, 1L] as long[]
        doc.pairCount() == 0
    }

    def "doubles count against each opponent and with the partner against the opposing pair, the pair key smaller number first"() {
        given:
        def doc = empty()

        when:
        doc.addGame(1, [1, 5], [9, 3], Outcome.WIN, false)
        doc.addGame(1, [5, 1], [3, 9], Outcome.LOSS, false)

        then:
        doc.against(3) == [1L, 1L, 2L] as long[]
        doc.against(9) == [1L, 1L, 2L] as long[]
        doc.withPartnerAgainst(5, [3, 9]) == [1L, 1L, 2L] as long[]
        doc.withPartnerAgainst(5, [9, 3]) == [1L, 1L, 2L] as long[]
        doc.pairCount() == 1
        doc.pairs().keySet() == [5] as Set
        doc.pairs()[5].keySet() == ['3.9'] as Set
    }

    def "a team of three or more adds nothing and does not advance the running number"() {
        given:
        def doc = empty()

        expect:
        !doc.addGame(1, [1, 2, 3], [4, 5, 6], Outcome.WIN, false)
        !doc.addGame(1, [1], [4, 5, 6], Outcome.WIN, false)
        !doc.addGame(1, [1, 2, 3], [4], Outcome.WIN, false)
        doc.isEmpty()
        doc.seq() == 0
    }

    def "a game with no outcome adds nothing"() {
        given:
        def doc = empty()

        expect:
        !doc.addGame(1, [1], [2], Outcome.NONE, false)
        doc.isEmpty()
    }

    def "a draw is kept only for a sport that allows draws, with the draws number before the game number"() {
        given:
        def doc = empty()

        expect: "not allowed: not recorded"
        !doc.addGame(1, [1], [2], Outcome.DRAW, false)
        doc.isEmpty()

        when: "allowed"
        doc.addGame(1, [1], [2], Outcome.WIN, true)
        doc.addGame(1, [1], [2], Outcome.DRAW, true)

        then:
        doc.against(2) == [1L, 0L, 1L, 2L] as long[]
    }

    def "an entry stored without draws gains the draws number when the sport starts allowing them"() {
        given:
        def doc = MemberH2hDoc.read([seq: 4, opp: ['2': [3, 1, 4]]])

        when:
        doc.addGame(1, [1], [2], Outcome.DRAW, true)

        then:
        doc.against(2) == [3L, 1L, 1L, 5L] as long[]
    }

    def "the last game number of an entry is the member's running game number"() {
        given:
        def doc = empty()

        when:
        doc.addGame(1, [1], [2], Outcome.WIN, false)
        doc.addGame(1, [1], [3], Outcome.WIN, false)
        doc.addGame(1, [1], [2], Outcome.WIN, false)

        then:
        doc.against(2)[2] == 3L
        doc.against(3)[1 + 1] == 2L
        doc.seq() == 3
    }

    def "the column round trips through its map, and an empty document is an empty map"() {
        given:
        def doc = empty()
        doc.addGame(1, [1, 5], [9, 3], Outcome.WIN, false)
        doc.addGame(1, [1], [2], Outcome.LOSS, false)

        when:
        def map = doc.toMap()
        def again = MemberH2hDoc.read(new ObjectMapper().readValue(new ObjectMapper().writeValueAsString(map), Map))

        then:
        again.toMap() == map
        again.against(2) == [0L, 1L, 2L] as long[]
        again.withPartnerAgainst(5, [3, 9]) == [1L, 0L, 1L] as long[]
        empty().toMap() == [:]
        MemberH2hDoc.read(null).toMap() == [:]
    }

    def "a damaged column reads as no games, entry by entry"() {
        expect:
        MemberH2hDoc.read([seq: 'x', opp: ['2': 'oops', 'zz': [1, 1, 1], '3': [1, 2, 3]], pairs: ['4': 'oops']]).against(3) == [1L, 2L, 3L] as long[]
        MemberH2hDoc.read([opp: 'oops', pairs: 'oops']).isEmpty()
    }

    def "past the cap the least recently played pair is dropped, the others and the player entries stay"() {
        given:
        def doc = empty()

        when: "1,001 different opposing pairs, one game each, the first one played first"
        (0..MemberH2hDoc.MAX_PAIRS).each { i ->
            doc.addGame(1, [1, 2], [10 + i, 5000], Outcome.WIN, false)
        }

        then:
        doc.pairCount() == MemberH2hDoc.MAX_PAIRS
        doc.withPartnerAgainst(2, [10, 5000]) == null
        doc.withPartnerAgainst(2, [11, 5000]) != null
        doc.withPartnerAgainst(2, [10 + MemberH2hDoc.MAX_PAIRS, 5000]) != null
        doc.against(10) != null
    }

    def "playing an old pair again makes it recent, so a different pair is dropped at the cap"() {
        given:
        def doc = empty()
        (0..<MemberH2hDoc.MAX_PAIRS).each { i -> doc.addGame(1, [1, 2], [10 + i, 5000], Outcome.WIN, false) }

        when: "the oldest pair is played again, then one new pair pushes the count over the cap"
        doc.addGame(1, [1, 2], [10, 5000], Outcome.LOSS, false)
        doc.addGame(1, [1, 2], [9000, 5000], Outcome.WIN, false)

        then:
        doc.withPartnerAgainst(2, [10, 5000]) != null
        doc.withPartnerAgainst(2, [11, 5000]) == null
        doc.pairCount() == MemberH2hDoc.MAX_PAIRS
    }

    def "size guard: a member who faced 1,000 pairs and 20,000 players keeps a column within a few hundred kilobytes"() {
        given:
        def doc = empty()
        (0..<20000).each { i -> doc.addGame(1, [1], [100 + i], Outcome.WIN, false) }
        (0..<MemberH2hDoc.MAX_PAIRS).each { i -> doc.addGame(1, [1, 2], [100000 + i, 200000 + i], Outcome.WIN, false) }

        expect:
        new ObjectMapper().writeValueAsString(doc.toMap()).length() < 1_000_000
    }

    def "subtract takes a contribution back out, never below zero, and drops an entry left with none"() {
        given: "the real row holds three games against 2 and one doubles game; the removed session added two of the first"
        def row = empty()
        3.times { row.addGame(1, [1], [2], Outcome.WIN, false) }
        row.addGame(1, [1, 5], [9, 3], Outcome.WIN, false)
        def gone = empty()
        2.times { gone.addGame(1, [1], [2], Outcome.WIN, false) }
        gone.addGame(1, [1, 5], [9, 3], Outcome.WIN, false)

        when:
        row.subtract(gone)

        then:
        row.against(2)[0] == 1L
        row.against(3) == null          // the doubles game was the only game against 3 and 9
        row.against(9) == null
        row.pairCount() == 0
        row.pairs().isEmpty()
    }

    def "subtract of more than the row holds leaves zero, never negative, and drops the entry"() {
        given:
        def row = empty()
        row.addGame(1, [1], [2], Outcome.WIN, false)
        def gone = empty()
        3.times { gone.addGame(1, [1], [2], Outcome.WIN, false) }

        when:
        row.subtract(gone)

        then:
        row.against(2) == null
    }

    def "a team's counted size is one or two"() {
        expect:
        MemberH2hDoc.isCountedTeam([1])
        MemberH2hDoc.isCountedTeam([1, 2])
        !MemberH2hDoc.isCountedTeam([])
        !MemberH2hDoc.isCountedTeam([1, 2, 3])
        !MemberH2hDoc.isCountedTeam(null)
    }
}
