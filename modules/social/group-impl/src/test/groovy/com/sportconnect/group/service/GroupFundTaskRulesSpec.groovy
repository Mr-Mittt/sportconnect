package com.sportconnect.group.service

import com.sportconnect.group.entity.GroupFundTask
import com.sportconnect.group.entity.GroupFundTaskKind
import com.sportconnect.group.entity.GroupFundTaskStatus
import com.sportconnect.group.service.GroupFundTaskRules.Action
import spock.lang.Specification
import spock.lang.Unroll

import java.time.Instant

/** B30: the pure rules table (who may do what, from which status, how a verify moves the balance, the default deadline). */
class GroupFundTaskRulesSpec extends Specification {

    static final UUID AUTHOR = UUID.fromString("00000000-0000-0000-0000-000000000001")
    static final UUID ASSIGNEE = UUID.fromString("00000000-0000-0000-0000-000000000002")
    static final UUID OTHER = UUID.fromString("00000000-0000-0000-0000-000000000003")

    private static GroupFundTask task(GroupFundTaskKind kind, GroupFundTaskStatus status, UUID author = AUTHOR, UUID assignee = ASSIGNEE) {
        GroupFundTask.builder().kind(kind).status(status).authorId(author).assigneeId(assignee).amount(500L).build()
    }

    @Unroll
    def "an InFlow in #status offers #expectedAuthor to its author and #expectedAssignee to its assignee"() {
        given:
        def t = task(GroupFundTaskKind.IN, GroupFundTaskStatus.valueOf(status))

        expect:
        GroupFundTaskRules.allowedActions(t, AUTHOR)*.name() == expectedAuthor
        GroupFundTaskRules.allowedActions(t, ASSIGNEE)*.name() == expectedAssignee
        GroupFundTaskRules.allowedActions(t, OTHER).isEmpty()

        where:
        status     | expectedAuthor                                | expectedAssignee
        "OPEN"     | ["VERIFY", "CANCEL", "REMIND", "EDIT"]        | ["DONE", "DECLINE"]
        "DONE"     | ["VERIFY", "REJECT", "CANCEL", "EDIT"]        | ["REMIND"]
        "DECLINED" | ["VERIFY", "REJECT", "CANCEL", "EDIT"]        | []
        "VERIFIED" | []                                            | []
        "CANCELLED"| []                                            | []
    }

    def "an OutFlow cannot be verified from OPEN by its author, an InFlow can"() {
        expect:
        !GroupFundTaskRules.statusAllows(Action.VERIFY, task(GroupFundTaskKind.OUT, GroupFundTaskStatus.OPEN))
        GroupFundTaskRules.statusAllows(Action.VERIFY, task(GroupFundTaskKind.IN, GroupFundTaskStatus.OPEN))
    }

    def "a task whose author is its assignee can be verified from OPEN whatever its kind, and offers no reminder"() {
        given:
        def out = task(GroupFundTaskKind.OUT, GroupFundTaskStatus.OPEN, AUTHOR, AUTHOR)
        def in_ = task(GroupFundTaskKind.IN, GroupFundTaskStatus.DONE, AUTHOR, AUTHOR)

        expect:
        GroupFundTaskRules.isSelfTask(out)
        GroupFundTaskRules.statusAllows(Action.VERIFY, out)
        !GroupFundTaskRules.statusAllows(Action.REMIND, out)
        !GroupFundTaskRules.statusAllows(Action.REMIND, in_)
        GroupFundTaskRules.allowedActions(out, AUTHOR)*.name().containsAll(["DONE", "DECLINE", "VERIFY", "CANCEL", "EDIT"])
        !GroupFundTaskRules.allowedActions(out, AUTHOR)*.name().contains("REMIND")
    }

    @Unroll
    def "verifying a #kind from #status moves the balance by #delta and stores #action"() {
        given:
        def t = task(GroupFundTaskKind.valueOf(kind), GroupFundTaskStatus.valueOf(status))

        expect:
        GroupFundTaskRules.balanceDelta(t) == delta
        GroupFundTaskRules.verifyAuthorAction(t) == action

        where:
        kind  | status     | delta | action
        "IN"  | "OPEN"     | 500L  | "VERIFIED"
        "IN"  | "DONE"     | 500L  | "VERIFIED"
        "IN"  | "DECLINED" | 0L    | "ACCEPTED"
        "OUT" | "DONE"     | -500L | "VERIFIED"
        "OUT" | "DECLINED" | 0L    | "ACCEPTED"
    }

    def "only a declined-then-accepted entry is not counted"() {
        expect:
        GroupFundTaskRules.isCounted("VERIFIED")
        !GroupFundTaskRules.isCounted("ACCEPTED")
    }

    def "the default deadline is the last millisecond of the month in Vietnam, including at a month boundary in UTC"() {
        expect:
        // 2026-12-31 18:00 UTC is already 2027-01-01 01:00 in Vietnam, so its month is January
        GroupFundTaskRules.defaultDeadline(Instant.parse("2026-12-31T18:00:00Z")) == Instant.parse("2027-01-31T16:59:59.999Z")
        GroupFundTaskRules.defaultDeadline(Instant.parse("2026-12-10T05:00:00Z")) == Instant.parse("2026-12-31T16:59:59.999Z")
        GroupFundTaskRules.defaultDeadline(Instant.parse("2028-02-10T05:00:00Z")) == Instant.parse("2028-02-29T16:59:59.999Z")
    }
}
