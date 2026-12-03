package com.sportconnect.session.record

import com.sportconnect.session.api.dto.RankingStatus
import com.sportconnect.session.api.dto.SessionStatus
import spock.lang.Shared
import spock.lang.Specification

/** SESSION-88: the transitions of a record's stored ranked-game status, as a table. */
class RecordStatusRulesSpec extends Specification {

    @Shared UUID a = UUID.randomUUID()
    @Shared UUID b = UUID.randomUUID()
    @Shared UUID c = UUID.randomUUID()
    @Shared UUID d = UUID.randomUUID()

    def "a SCHEDULED session takes only ranked games, any other open status takes both: #status ranked=#ranked"() {
        expect:
        RecordStatusRules.mayLog(status, ranked) == allowed

        where:
        status                   | ranked | allowed
        SessionStatus.SCHEDULED  | true   | true
        SessionStatus.SCHEDULED  | false  | false
        SessionStatus.ONGOING    | true   | true
        SessionStatus.ONGOING    | false  | true
        SessionStatus.COMPLETED  | true   | true
        SessionStatus.COMPLETED  | false  | true
    }

    def "a content edit sends a ranked game back to where it started, a normal game stays normal: #current logged ranked=#ranked"() {
        expect:
        RecordStatusRules.afterContentChange(current, ranked) == expected

        where:
        current                 | ranked | expected
        RankingStatus.NORMAL    | false  | RankingStatus.NORMAL
        RankingStatus.PREPARED  | true   | RankingStatus.PREPARED
        RankingStatus.VERIFIED  | true   | RankingStatus.PREPARED
        RankingStatus.PROPOSED  | false  | RankingStatus.PROPOSED
        RankingStatus.VERIFIED  | false  | RankingStatus.PROPOSED
    }

    def "a game becomes VERIFIED only when every named player confirmed, and a normal game never"() {
        expect:
        RecordStatusRules.afterConfirmation(current, named as Set, confirmed as Set) == expected

        where:
        current                 | named        | confirmed       | expected
        RankingStatus.PROPOSED  | [a, b]       | [a, b]          | RankingStatus.VERIFIED
        RankingStatus.PREPARED  | [a, b]       | [a, b]          | RankingStatus.VERIFIED
        RankingStatus.PREPARED  | [a, b]       | [a, b, c]       | RankingStatus.VERIFIED
        RankingStatus.PROPOSED  | [a, b, c, d] | [a, b, c]       | RankingStatus.PROPOSED
        RankingStatus.PROPOSED  | [a, b]       | []              | RankingStatus.PROPOSED
        RankingStatus.PROPOSED  | []           | []              | RankingStatus.PROPOSED
        RankingStatus.NORMAL    | [a, b]       | [a, b]          | RankingStatus.NORMAL
    }

    def "only a named player may change a ranked game, and a game that names nobody has the ordinary rule"() {
        expect:
        RecordStatusRules.mayChangeRanked([a, b] as Set, a)
        !RecordStatusRules.mayChangeRanked([a, b] as Set, c)
        RecordStatusRules.mayChangeRanked([] as Set, c)
    }

    def "two games have the same sides when they have the same two groups of players, in any order"() {
        expect:
        RecordStatusRules.sameSides(stored, submitted) == same

        where:
        stored         | submitted      | same
        [[a, b], [c, d]] | [[a, b], [c, d]] | true
        [[a, b], [c, d]] | [[d, c], [b, a]] | true    // the other group first, any order inside
        [[a, b], [c, d]] | [[a, c], [b, d]] | false   // the sides were mixed up
        [[a, b], [c, d]] | [[a, b], [c]]    | false   // a player was dropped
        [[a, b], [c, d]] | [[a, b]]         | false
        [[a], [b]]       | [[a], [c]]       | false
    }
}
