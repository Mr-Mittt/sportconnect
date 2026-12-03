package com.sportconnect.session.stats

import com.sportconnect.common.exception.BadRequestException
import com.sportconnect.group.api.service.GroupMemberNumberService
import com.sportconnect.session.record.RecordFacts.Outcome
import com.sportconnect.user.api.dto.UserSummaryResponse
import com.sportconnect.user.api.service.UserService
import spock.lang.Specification
import spock.lang.Subject

/**
 * SESSION-76: one member's head-to-head turned into the four answers. The ids asked about are looked up without ever allocating a number,
 * the numbers of the page are turned back into users in one batch, the lists are sorted by games then wins then number (numerically), a
 * page is validated, a draws number only shows when the entry has one, and the cap flag says when the list may be incomplete.
 */
class HeadToHeadReaderSpec extends Specification {

    static final Long GROUP = 7L
    static final Long SPORT = 1L

    GroupMemberNumberService memberNumbers = Mock()
    UserService userService = Mock()

    @Subject
    HeadToHeadReader reader = new HeadToHeadReader(memberNumbers, userService)

    UUID me = UUID.fromString('00000000-0000-0000-0000-000000000001')
    UUID u2 = UUID.fromString('00000000-0000-0000-0000-000000000002')
    UUID u3 = UUID.fromString('00000000-0000-0000-0000-000000000003')
    UUID u4 = UUID.fromString('00000000-0000-0000-0000-000000000004')
    UUID u9 = UUID.fromString('00000000-0000-0000-0000-000000000009')
    UUID u10 = UUID.fromString('00000000-0000-0000-0000-000000000010')
    UUID u11 = UUID.fromString('00000000-0000-0000-0000-000000000011')

    def setup() {
        userService.getUserSummariesByIds(_) >> { List args ->
            args[0].collectEntries { id -> [(id): UserSummaryResponse.builder().id(id).fullName('N' + id.toString()[-2..-1]).avatarUrl(null).build()] }
        }
    }

    MemberH2hDoc doc(Closure fill) {
        def doc = MemberH2hDoc.read([:])
        fill(doc)
        doc
    }

    def "opponents: most games first, then most wins, then the lowest number, one page with the total"() {
        given: "member 1 against 2 (3 games, 1 win), 3 (3 games, 2 wins), 4 (1 game), 9 (3 games, 2 wins: ties with 3), 10 (1 game)"
        def doc = doc { d ->
            [[2, 'WIN'], [2, 'LOSS'], [2, 'LOSS'], [3, 'WIN'], [3, 'WIN'], [3, 'LOSS'], [4, 'WIN'], [9, 'WIN'], [9, 'WIN'], [9, 'LOSS'], [10, 'LOSS']]
                    .each { n, o -> d.addGame(1, [1], [n], Outcome.valueOf(o), false) }
        }

        when:
        def first = reader.opponents(GROUP, SPORT, me, doc, 0, 3)
        def second = reader.opponents(GROUP, SPORT, me, doc, 1, 3)

        then:
        1 * memberNumbers.getUserIdsByMemberNumbers(GROUP, { it as Set == [3, 9, 2] as Set }) >> [(3): u3, (9): u9, (2): u2]
        1 * memberNumbers.getUserIdsByMemberNumbers(GROUP, { it as Set == [4, 10] as Set }) >> [(4): u4, (10): u10]
        first.total() == 5
        first.items()*.opponent()*.id() == [u3, u9, u2]          // 3 and 9 tie on 3 games and 2 wins: the lower number first, then 2
        first.items()[0].record().wins() == 2L
        first.items()[0].record().losses() == 1L
        first.items()[0].record().games() == 3L
        first.items()[0].record().draws() == null
        first.player().id() == me
        second.items()*.opponent()*.id() == [u4, u10]            // one game each: the win first
        second.items()[0].record().wins() == 1L
    }

    def "opponents of a member with no games is an empty page, and asks nothing of the number service"() {
        when:
        def answer = reader.opponents(GROUP, SPORT, me, MemberH2hDoc.read(null), 0, 20)

        then:
        0 * memberNumbers._
        answer.items().isEmpty()
        answer.total() == 0
        answer.player().id() == me
    }

    def "a number nobody has is left out of the page but still counted in the total"() {
        given:
        def doc = doc { d -> d.addGame(1, [1], [2], Outcome.WIN, false); d.addGame(1, [1], [3], Outcome.WIN, false) }

        when:
        def answer = reader.opponents(GROUP, SPORT, me, doc, 0, 20)

        then:
        1 * memberNumbers.getUserIdsByMemberNumbers(GROUP, _) >> [(2): u2]
        answer.items()*.opponent()*.id() == [u2]
        answer.total() == 2
    }

    def "a draws number is shown only for an entry that has one"() {
        given:
        def doc = doc { d -> d.addGame(1, [1], [2], Outcome.WIN, true); d.addGame(1, [1], [2], Outcome.DRAW, true) }

        when:
        def answer = reader.opponents(GROUP, SPORT, me, doc, 0, 20)

        then:
        1 * memberNumbers.getUserIdsByMemberNumbers(GROUP, _) >> [(2): u2]
        answer.items()[0].record().draws() == 1L
        answer.items()[0].record().games() == 2L
    }

    def "a bad page or size is a 400 before anything is read"() {
        when:
        reader.opponents(GROUP, SPORT, me, MemberH2hDoc.read(null), page, size)

        then:
        thrown(BadRequestException)
        0 * memberNumbers._
        0 * userService._

        where:
        page | size
        -1   | 20
        0    | 0
        0    | 51
    }

    def "player against player: the number is looked up without allocating, the record is from the member's side, null when they never met"() {
        given:
        def doc = doc { d -> d.addGame(1, [1], [2], Outcome.LOSS, false) }

        when:
        def met = reader.against(GROUP, SPORT, me, u2, doc)
        def never = reader.against(GROUP, SPORT, me, u3, doc)
        def nobody = reader.against(GROUP, SPORT, me, u4, doc)
        def self = reader.against(GROUP, SPORT, me, me, doc)

        then:
        1 * memberNumbers.findMemberNumbers(GROUP, [u2]) >> [(u2): 2]
        1 * memberNumbers.findMemberNumbers(GROUP, [u3]) >> [(u3): 3]
        1 * memberNumbers.findMemberNumbers(GROUP, [u4]) >> [:]          // no number: has never played in the group
        1 * memberNumbers.findMemberNumbers(GROUP, [me]) >> [(me): 1]
        0 * memberNumbers.getMemberNumbers(*_)                          // a read never allocates
        met.record().wins() == 0L
        met.record().losses() == 1L
        met.opponent().id() == u2
        never.record() == null
        nobody.record() == null
        self.record() == null
    }

    def "pairs: the partner's opposing pairs, most games first, ties by wins, then pair keys ordered by number not as text"() {
        given: "with partner 2: 3.4 twice (2 wins), 10.11 once (a win), 9.10 once (a win): the last two tie on games and wins"
        def doc = doc { d ->
            d.addGame(1, [1, 2], [10, 11], Outcome.WIN, false)
            d.addGame(1, [1, 2], [10, 9], Outcome.WIN, false)
            d.addGame(1, [1, 2], [3, 4], Outcome.WIN, false)
            d.addGame(1, [1, 2], [3, 4], Outcome.WIN, false)
        }

        when:
        def answer = reader.pairs(GROUP, SPORT, me, u2, doc, 0, 20)

        then:
        1 * memberNumbers.findMemberNumbers(GROUP, [u2]) >> [(u2): 2]
        1 * memberNumbers.getUserIdsByMemberNumbers(GROUP, { it as Set == [3, 4, 10, 11, 9] as Set }) >> [(3): u3, (4): u4, (9): u9, (10): u10, (11): u11]
        answer.total() == 3
        answer.capped() == false
        // 3.4 (2 games), then 9.10 before 10.11 (compared as numbers: as text "10.11" would come first)
        answer.items().collect { it.opposing().collect { p -> p.id() } } == [[u3, u4], [u9, u10], [u10, u11]]
        answer.items()[0].record().wins() == 2L
        answer.partner().id() == u2
    }

    def "pairs with a partner the member never played with, or with a partner that has no number, are empty"() {
        when:
        def noGames = reader.pairs(GROUP, SPORT, me, u3, doc { d -> d.addGame(1, [1, 2], [3, 4], Outcome.WIN, false) }, 0, 20)
        def noNumber = reader.pairs(GROUP, SPORT, me, u4, doc { d -> d.addGame(1, [1, 2], [3, 4], Outcome.WIN, false) }, 0, 20)

        then:
        1 * memberNumbers.findMemberNumbers(GROUP, [u3]) >> [(u3): 3]
        1 * memberNumbers.findMemberNumbers(GROUP, [u4]) >> [:]
        0 * memberNumbers.getUserIdsByMemberNumbers(*_)
        noGames.items().isEmpty() && noGames.total() == 0
        noNumber.items().isEmpty() && noNumber.total() == 0
    }

    def "the cap flag is on when the member's row holds its 1,000 entries"() {
        given:
        def doc = doc { d ->
            (0..<MemberH2hDoc.MAX_PAIRS).each { i -> d.addGame(1, [1, 2], [10 + i, 5000], Outcome.WIN, false) }
        }

        when:
        def pairs = reader.pairs(GROUP, SPORT, me, u2, doc, 0, 1)
        def pair = reader.pairAgainst(GROUP, SPORT, me, u2, u3, u4, doc)

        then:
        1 * memberNumbers.findMemberNumbers(GROUP, [u2]) >> [(u2): 2]
        1 * memberNumbers.getUserIdsByMemberNumbers(GROUP, _) >> [:]
        1 * memberNumbers.findMemberNumbers(GROUP, [u2, u3, u4]) >> [(u2): 2, (u3): 3, (u4): 4]
        pairs.capped() && pairs.total() == MemberH2hDoc.MAX_PAIRS
        pair.capped()
        pair.record() == null
    }

    def "pair against pair: either order of the opposing players, the record from the member's and partner's side, null when never met"() {
        given:
        def doc = doc { d -> d.addGame(1, [1, 2], [3, 4], Outcome.WIN, false); d.addGame(1, [1, 2], [4, 3], Outcome.LOSS, false) }

        when:
        def one = reader.pairAgainst(GROUP, SPORT, me, u2, u4, u3, doc)
        def other = reader.pairAgainst(GROUP, SPORT, me, u2, u9, u3, doc)

        then:
        1 * memberNumbers.findMemberNumbers(GROUP, [u2, u4, u3]) >> [(u2): 2, (u4): 4, (u3): 3]
        1 * memberNumbers.findMemberNumbers(GROUP, [u2, u9, u3]) >> [(u2): 2, (u3): 3]          // u9 has no number
        one.record().wins() == 1L && one.record().losses() == 1L && one.record().games() == 2L
        one.opposing()*.id() == [u4, u3]                    // in the order asked
        one.capped() == false
        other.record() == null
    }

    def "a pair that cannot have been played has no record: the member among the opponents, the partner among them, the same player twice, or the member as partner"() {
        given:
        def doc = doc { d -> d.addGame(1, [1, 2], [3, 4], Outcome.WIN, false) }
        memberNumbers.findMemberNumbers(GROUP, _) >> [(me): 1, (u2): 2, (u3): 3, (u4): 4]

        expect:
        reader.pairAgainst(GROUP, SPORT, me, u2, me, u3, doc).record() == null
        reader.pairAgainst(GROUP, SPORT, me, u2, u2, u3, doc).record() == null
        reader.pairAgainst(GROUP, SPORT, me, u2, u3, u3, doc).record() == null
        reader.pairAgainst(GROUP, SPORT, me, me, u3, u4, doc).record() == null
        reader.pairAgainst(GROUP, SPORT, me, u2, u3, u4, doc).record() != null          // the one that was played
    }
}
