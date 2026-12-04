package com.sportconnect.group.service

import com.sportconnect.group.repository.SuggestedGroupCandidate
import spock.lang.Specification

import java.time.Instant

/** B26: the order of "Groups you may want to join" as a pure function (no database, no Spring). */
class SuggestedGroupOrderingSpec extends Specification {

    static final Instant T = Instant.parse("2026-12-01T00:00:00Z")

    private static SuggestedGroupCandidate c(long id, long createdSeconds) {
        new SuggestedGroupCandidate(id, T.plusSeconds(createdSeconds), 1L)
    }

    def "groups with a broadcast come before groups without one, whatever the age of the group"() {
        given: "group 1 is the oldest group but has a broadcast; group 2 is the newest group and has none"
        def candidates = [c(2, 1000), c(1, 1)]

        expect:
        SuggestedGroupOrdering.order(candidates, [(1L): T]).collect { it.id() } == [1L, 2L]
    }

    def "among broadcast groups the newest broadcast first; among the others the newest group first"() {
        given:
        def candidates = [c(1, 10), c(2, 20), c(3, 30), c(4, 40)]
        def broadcasts = [(1L): T.plusSeconds(500), (2L): T.plusSeconds(900)]

        expect: "2 (newer broadcast), 1, then 4 (newer group), 3"
        SuggestedGroupOrdering.order(candidates, broadcasts).collect { it.id() } == [2L, 1L, 4L, 3L]
    }

    def "the group id breaks a tie, so the order is the same on every request"() {
        given: "two groups with the same broadcast time, two others with the same creation time"
        def candidates = [c(5, 10), c(7, 10), c(2, 99), c(9, 99)]
        def broadcasts = [(5L): T.plusSeconds(500), (7L): T.plusSeconds(500)]

        expect: "higher id first inside each tie"
        SuggestedGroupOrdering.order(candidates, broadcasts).collect { it.id() } == [7L, 5L, 9L, 2L]
        SuggestedGroupOrdering.order(candidates.reverse(), broadcasts).collect { it.id() } == [7L, 5L, 9L, 2L]
    }

    def "an empty list stays empty and the input is not modified"() {
        given:
        def candidates = [c(1, 1), c(2, 2)]

        expect:
        SuggestedGroupOrdering.order([], [:]) == []
        SuggestedGroupOrdering.order(candidates, [:]).collect { it.id() } == [2L, 1L]
        candidates.collect { it.id() } == [1L, 2L]
    }
}
