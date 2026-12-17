package com.sportconnect.group.service

import com.sportconnect.group.api.event.GroupMembershipEvent
import com.sportconnect.group.repository.GroupInvitationInviterRepository
import com.sportconnect.group.repository.GroupMemberRepository
import spock.lang.Specification
import spock.lang.Subject

/** B21: who is told, one row per recipient, never the actor. */
class GroupMembershipEventPublisherSpec extends Specification {

    GroupOutboxWriter outbox = Mock()
    GroupMemberRepository memberRepository = Mock()
    GroupInvitationInviterRepository inviterRepository = Mock()

    @Subject
    GroupMembershipEventPublisher publisher = new GroupMembershipEventPublisher(outbox, memberRepository, inviterRepository)

    /** every row written, as [eventType, payload] */
    List<List> written = []

    def setup() {
        outbox.record(_, _) >> { String type, Object payload -> written << [type, payload] }
    }

    UUID owner = UUID.randomUUID()
    UUID admin = UUID.randomUUID()
    UUID requester = UUID.randomUUID()
    UUID inviter = UUID.randomUUID()
    UUID coInviter = UUID.randomUUID()
    UUID invitee = UUID.randomUUID()

    private List<UUID> recipients() { written.collect { ((GroupMembershipEvent) it[1]).recipientUserId } }

    def "a new join request writes one row for the owner and one for each admin, from one manager query"() {
        given:
        memberRepository.findManagerUserIds(7L) >> [owner, admin]

        when:
        publisher.joinRequestCreated(7L, 3L, requester)

        then:
        written*.get(0) == ["group.join_request.created", "group.join_request.created"]
        recipients() == [owner, admin]
        written.every { ((GroupMembershipEvent) it[1]).actorId == requester && ((GroupMembershipEvent) it[1]).groupId == 7L
                && ((GroupMembershipEvent) it[1]).joinRequestId == 3L }
    }

    def "an owner or admin who is the one acting is not told about their own invitation request"() {
        given:
        memberRepository.findManagerUserIds(7L) >> [owner, admin]

        when:
        publisher.invitationPendingApproval(7L, 4L, admin)

        then:
        written*.get(0) == ["group.invitation.pending_approval"]
        recipients() == [owner]
        ((GroupMembershipEvent) written[0][1]).invitationId == 4L
    }

    def "a join request decision is told to the requester, approved or rejected"() {
        when:
        publisher.joinRequestDecided(approved, 7L, 3L, requester, admin, null)

        then:
        written*.get(0) == [key]
        recipients() == [requester]
        ((GroupMembershipEvent) written[0][1]).actorId == admin

        where:
        approved | key
        true     | "group.join_request.approved"
        false    | "group.join_request.rejected"
    }

    // B36: the reviewer's reason is the notification message of a decline; an approval never carries one
    def "a declined join request carries the reviewer's reason as the message, an approval carries none"() {
        when:
        publisher.joinRequestDecided(approved, 7L, 3L, requester, admin, "Group is full")

        then:
        ((GroupMembershipEvent) written[0][1]).message == expected

        where:
        approved | expected
        false    | "Group is full"
        true     | null
    }

    def "a sent invitation is told to the invitee"() {
        when:
        publisher.invitationSent(7L, 4L, invitee, admin)

        then:
        written*.get(0) == ["group.invitation.created"]
        recipients() == [invitee]
        ((GroupMembershipEvent) written[0][1]).actorId == admin
        ((GroupMembershipEvent) written[0][1]).invitationId == 4L
    }

    def "an answer is told to every inviter on the invitation (original and co-inviters) with the reason, never to the actor"() {
        given:
        inviterRepository.findInviterIds(4L) >> [inviter, coInviter, invitee]

        when:
        publisher.invitationAnswered("group.invitation.declined", 7L, 4L, invitee, "not for me")

        then:
        recipients() == [inviter, coInviter]
        written.every { ((GroupMembershipEvent) it[1]).message == "not for me" && it[0] == "group.invitation.declined" }
    }
}
