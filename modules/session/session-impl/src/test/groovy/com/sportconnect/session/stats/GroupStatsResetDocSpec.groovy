package com.sportconnect.session.stats

import com.sportconnect.session.record.RecordFacts.Outcome
import spock.lang.Specification

/**
 * SESSION-105: the arithmetic the leaderboard-reset recount moves a member's {@code current} node with. The counters are sums and counts, so
 * adding a range of sessions and taking it out again is exact, and neither touches the history pointers or the head-to-head (those stay
 * all-time). Counter strings are the stored form: slot n is the stat with id n (games 1, wins 2).
 */
class GroupStatsResetDocSpec extends Specification {

    def stats = StatsCatalog.storedFor(StatsCatalog.forType('COMPETITIVE'), ['games', 'wins'])

    def "plus adds every key of either side and minus is its exact inverse"() {
        given:
        def a = StatsCounters.decode('3,2')
        def b = StatsCounters.decode('2,1')

        expect:
        a.plus(b).encode() == '5,3'
        a.plus(b).minus(b).encode() == a.encode()
        StatsCounters.decode('').plus(b).encode() == '2,1'
    }

    def "addCountersOf and subtractCountersOf move the counters and the partner entries and drop an entry the subtraction empties"() {
        given:
        def current = GroupStatsDoc.blank()
        current.counters().add(Outcome.WIN, [:], stats)
        current.group('PARTNER', '7').add(Outcome.WIN, [:], stats)
        def range = GroupStatsDoc.blank()
        range.counters().add(Outcome.LOSS, [:], stats)
        range.group('PARTNER', '8').add(Outcome.LOSS, [:], stats)

        when: 'a range is put back'
        current.addCountersOf(range)

        then:
        current.counters().value('games') == 2d
        current.counters().value('wins') == 1d
        current.groupings()['PARTNER'].keySet() == ['7', '8'] as Set

        when: 'the same range is taken out again'
        current.subtractCountersOf(range)

        then: 'back to what it was, and the entry the range alone held is gone'
        current.counters().value('games') == 1d
        current.groupings()['PARTNER'].keySet() == ['7'] as Set
    }

    def "subtractCountersOf leaves the history pointers and the head-to-head alone, unlike the season's subtract"() {
        given: 'a whole row with history and a head-to-head entry'
        def row = new GroupMemberStats(1L, UUID.randomUUID(), 1L)
        def doc = GroupStatsDoc.read(row)
        doc.counters().add(Outcome.WIN, [:], stats)
        doc.addPointer(42L, false)
        doc.h2h().addGame(1, [1], [2], Outcome.WIN, false)
        def range = GroupStatsDoc.blank()
        range.counters().add(Outcome.WIN, [:], stats)

        when:
        doc.subtractCountersOf(range)
        doc.writeTo(row)

        then:
        doc.counters().value('games') == 0d
        row.history == [StatsHistory.entry(42L, false)]
        !row.h2h.isEmpty()
    }

    def "encodeStats is the document the stats column stores and reads back the same"() {
        given:
        def doc = GroupStatsDoc.blank()
        doc.counters().add(Outcome.WIN, [:], stats)
        doc.group('PARTNER', '3').add(Outcome.WIN, [:], stats)

        when:
        def read = GroupStatsDoc.readCounters(new MemberStatsView(UUID.randomUUID(), doc.encodeStats(), null))

        then:
        read.counters().encode() == doc.counters().encode()
        read.groupings()['PARTNER']['3'].encode() == doc.group('PARTNER', '3').encode()
        GroupStatsDoc.blank().encodeStats().keySet() == ['counters'] as Set       // no empty groupings node
    }
}
