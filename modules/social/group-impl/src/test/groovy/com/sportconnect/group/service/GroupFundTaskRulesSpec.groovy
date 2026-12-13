package com.sportconnect.group.service

import com.sportconnect.group.entity.GroupFundTask
import com.sportconnect.group.entity.GroupFundTaskKind
import com.sportconnect.group.entity.GroupFundTaskStatus
import com.sportconnect.group.service.GroupFundTaskRules.Action
import spock.lang.Specification
import spock.lang.Unroll

import java.time.Instant

/**
 * B30 + CLIENT-GROUP-FUND-2: the pure rules table (who may do what, from which state, how a verify moves the balance, the default deadline).
 * Owner, 2026-12-11: the author cancels or re-prices a task only while the assignee has not answered; a declined task the author accepts
 * ends CANCELLED; a contribution is authored by the member and judged by the Treasurer.
 */
class GroupFundTaskRulesSpec extends Specification {

    static final UUID AUTHOR = UUID.fromString("00000000-0000-0000-0000-000000000001")
    static final UUID ASSIGNEE = UUID.fromString("00000000-0000-0000-0000-000000000002")
    static final UUID OTHER = UUID.fromString("00000000-0000-0000-0000-000000000003")

    private static GroupFundTask task(GroupFundTaskKind kind, GroupFundTaskStatus status, String assigneeAction = null,
                                      UUID author = AUTHOR, UUID assignee = ASSIGNEE) {
        GroupFundTask.builder().kind(kind).status(status).authorId(author).assigneeId(assignee).amount(500L)
                .assigneeAction(assigneeAction).build()
    }

    private static List<String> actions(GroupFundTask t, UUID caller) {
        GroupFundTaskRules.allowedActions(t, caller)*.name()
    }

    @Unroll
    def "an InFlow #state offers #expectedAuthor to its author (the Treasurer) and #expectedAssignee to its assignee"() {
        given:
        def t = task(GroupFundTaskKind.IN, GroupFundTaskStatus.valueOf(status), assigneeAction)

        expect:
        actions(t, AUTHOR) == expectedAuthor
        actions(t, ASSIGNEE) == expectedAssignee
        actions(t, OTHER).isEmpty()

        where:
        state                  | status      | assigneeAction | expectedAuthor                          | expectedAssignee
        "fresh and OPEN"       | "OPEN"      | null           | ["VERIFY", "CANCEL", "REMIND", "EDIT"]  | ["DONE", "DECLINE"]
        "rejected back to OPEN"| "OPEN"      | "DONE"         | ["VERIFY", "REMIND", "EDIT"]            | ["DONE", "DECLINE"]
        "DONE"                 | "DONE"      | "DONE"         | ["VERIFY", "REJECT", "EDIT"]            | ["REMIND"]
        "DECLINED"             | "DECLINED"  | "DECLINED"     | ["VERIFY", "REJECT", "EDIT"]            | []
        "VERIFIED"             | "VERIFIED"  | "DONE"         | []                                      | []
        "CANCELLED"            | "CANCELLED" | "DECLINED"     | []                                      | []
    }

    @Unroll
    def "a request (OutFlow) #state offers #expectedAuthor to the member who made it and #expectedAssignee to the Treasurer"() {
        given:
        def t = task(GroupFundTaskKind.OUT, GroupFundTaskStatus.valueOf(status), assigneeAction)

        expect:
        actions(t, AUTHOR) == expectedAuthor
        actions(t, ASSIGNEE) == expectedAssignee

        where:
        state                   | status     | assigneeAction | expectedAuthor                     | expectedAssignee
        "fresh and OPEN"        | "OPEN"     | null           | ["CANCEL", "REMIND", "EDIT"]       | ["DONE", "DECLINE"]
        "reopened after a reject"| "OPEN"    | "DECLINED"     | ["REMIND", "EDIT"]                 | ["DONE", "DECLINE"]
        "DONE"                  | "DONE"     | "DONE"         | ["VERIFY", "REJECT", "EDIT"]       | ["REMIND"]
        "DECLINED"              | "DECLINED" | "DECLINED"     | ["VERIFY", "REJECT", "EDIT"]       | []
    }

    @Unroll
    def "a contribution #state offers #expectedMember to the member and #expectedTreasurer to the Treasurer"() {
        given: "the member is the author and the Treasurer the assignee"
        def t = task(GroupFundTaskKind.CONTRIBUTION, GroupFundTaskStatus.valueOf(status), assigneeAction)

        expect:
        actions(t, AUTHOR) == expectedMember
        actions(t, ASSIGNEE) == expectedTreasurer

        where:
        state                       | status      | assigneeAction | expectedMember                  | expectedTreasurer
        "just made (DONE)"          | "DONE"      | null           | ["CANCEL", "REMIND", "EDIT"]    | ["DECLINE", "VERIFY"]
        "declined by the Treasurer" | "DECLINED"  | "DECLINED"     | ["VERIFY", "REJECT"]            | []
        "sent back DONE by a reject"| "DONE"      | "DECLINED"     | ["REMIND"]                      | ["DECLINE", "VERIFY"]
        "VERIFIED"                  | "VERIFIED"  | "VERIFIED"     | []                              | []
        "CANCELLED"                 | "CANCELLED" | null           | []                              | []
    }

    def "the author cannot cancel a task once the assignee has answered it, even after a reject sent it back to OPEN"() {
        expect:
        GroupFundTaskRules.statusAllows(Action.CANCEL, task(GroupFundTaskKind.IN, GroupFundTaskStatus.OPEN))
        !GroupFundTaskRules.statusAllows(Action.CANCEL, task(GroupFundTaskKind.IN, GroupFundTaskStatus.OPEN, "DONE"))
        !GroupFundTaskRules.statusAllows(Action.CANCEL, task(GroupFundTaskKind.IN, GroupFundTaskStatus.DONE, "DONE"))
        !GroupFundTaskRules.statusAllows(Action.CANCEL, task(GroupFundTaskKind.OUT, GroupFundTaskStatus.DECLINED, "DECLINED"))
    }

    def "a task is fresh only while the assignee has not answered"() {
        expect:
        GroupFundTaskRules.isFresh(task(GroupFundTaskKind.OUT, GroupFundTaskStatus.OPEN))
        !GroupFundTaskRules.isFresh(task(GroupFundTaskKind.OUT, GroupFundTaskStatus.OPEN, "DECLINED"))
    }

    def "an OutFlow cannot be verified from OPEN by its author, an InFlow can"() {
        expect:
        !GroupFundTaskRules.statusAllows(Action.VERIFY, task(GroupFundTaskKind.OUT, GroupFundTaskStatus.OPEN))
        GroupFundTaskRules.statusAllows(Action.VERIFY, task(GroupFundTaskKind.IN, GroupFundTaskStatus.OPEN))
    }

    def "a task whose author is its assignee can be verified from OPEN whatever its kind, and offers no reminder"() {
        given:
        def out = task(GroupFundTaskKind.OUT, GroupFundTaskStatus.OPEN, null, AUTHOR, AUTHOR)
        def in_ = task(GroupFundTaskKind.IN, GroupFundTaskStatus.DONE, "DONE", AUTHOR, AUTHOR)

        expect:
        GroupFundTaskRules.isSelfTask(out)
        GroupFundTaskRules.statusAllows(Action.VERIFY, out)
        !GroupFundTaskRules.statusAllows(Action.REMIND, out)
        !GroupFundTaskRules.statusAllows(Action.REMIND, in_)
        actions(out, AUTHOR).containsAll(["DONE", "DECLINE", "VERIFY", "CANCEL", "EDIT"])
        !actions(out, AUTHOR).contains("REMIND")
    }

    @Unroll
    def "verifying a #kind from #status moves the balance by #delta"() {
        expect:
        GroupFundTaskRules.balanceDelta(task(GroupFundTaskKind.valueOf(kind), GroupFundTaskStatus.valueOf(status))) == delta

        where:
        kind           | status     | delta
        "IN"           | "OPEN"     | 500L
        "IN"           | "DONE"     | 500L
        "IN"           | "DECLINED" | 0L
        "OUT"          | "DONE"     | -500L
        "OUT"          | "DECLINED" | 0L
        "CONTRIBUTION" | "DONE"     | 500L
        "CONTRIBUTION" | "DECLINED" | 0L
    }

    def "a verify from DECLINED only accepts the decline, from any other status it is a real verify"() {
        expect:
        GroupFundTaskRules.verifyAcceptsDecline(task(GroupFundTaskKind.IN, GroupFundTaskStatus.DECLINED))
        GroupFundTaskRules.verifyAcceptsDecline(task(GroupFundTaskKind.CONTRIBUTION, GroupFundTaskStatus.DECLINED))
        !GroupFundTaskRules.verifyAcceptsDecline(task(GroupFundTaskKind.IN, GroupFundTaskStatus.DONE))
        !GroupFundTaskRules.verifyAcceptsDecline(task(GroupFundTaskKind.CONTRIBUTION, GroupFundTaskStatus.DONE))
    }

    def "a reject sends a task back to OPEN, and a declined contribution back to DONE"() {
        expect:
        GroupFundTaskRules.rejectTarget(task(GroupFundTaskKind.IN, GroupFundTaskStatus.DONE)) == GroupFundTaskStatus.OPEN
        GroupFundTaskRules.rejectTarget(task(GroupFundTaskKind.OUT, GroupFundTaskStatus.DECLINED)) == GroupFundTaskStatus.OPEN
        GroupFundTaskRules.rejectTarget(task(GroupFundTaskKind.CONTRIBUTION, GroupFundTaskStatus.DECLINED)) == GroupFundTaskStatus.DONE
    }

    def "the default deadline is the last millisecond of the month in Vietnam, including at a month boundary in UTC"() {
        expect:
        // 2026-12-31 18:00 UTC is already 2027-01-01 01:00 in Vietnam, so its month is January
        GroupFundTaskRules.defaultDeadline(Instant.parse("2026-12-31T18:00:00Z")) == Instant.parse("2027-01-31T16:59:59.999Z")
        GroupFundTaskRules.defaultDeadline(Instant.parse("2026-12-10T05:00:00Z")) == Instant.parse("2026-12-31T16:59:59.999Z")
        GroupFundTaskRules.defaultDeadline(Instant.parse("2028-02-10T05:00:00Z")) == Instant.parse("2028-02-29T16:59:59.999Z")
    }
}
