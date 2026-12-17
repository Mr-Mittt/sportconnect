package com.sportconnect.group.service;

import com.sportconnect.group.api.event.GroupMembershipEvent;
import com.sportconnect.group.api.event.GroupMembershipEventTypes;
import com.sportconnect.group.repository.GroupInvitationInviterRepository;
import com.sportconnect.group.repository.GroupMemberRepository;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Set;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Component;

/**
 * B21: decides who hears about a join request or an invitation and writes one outbox row per recipient, in the <em>caller's</em>
 * transaction (through {@link GroupOutboxWriter}), so a refused or rolled-back step announces nothing. Kept out of
 * {@code GroupServiceImpl} so the recipient rules live in one place and that class only gains the calls.
 *
 * <p>The recipients are fixed when the rows are written: the owner and admins (one query) or the inviters of the invitation (one query).
 * Nobody is ever told about their own action, so the actor is dropped from every audience.
 */
@Component
@RequiredArgsConstructor
public class GroupMembershipEventPublisher {

    private final GroupOutboxWriter outbox;
    private final GroupMemberRepository memberRepository;
    private final GroupInvitationInviterRepository inviterRepository;

    /** A new {@code pending} join request: the owner and every admin are told. */
    public void joinRequestCreated(Long groupId, Long joinRequestId, UUID requesterId) {
        writeAll(GroupMembershipEventTypes.JOIN_REQUEST_CREATED, memberRepository.findManagerUserIds(groupId),
                groupId, requesterId, joinRequestId, null, null);
    }

    /**
     * A join request was accepted or declined (by a reviewer, or automatically): the requester is told. {@code reason} (B36) is the
     * reviewer's optional text for a decline and rides as the notification message; an approval never carries one, whatever is passed.
     */
    public void joinRequestDecided(boolean approved, Long groupId, Long joinRequestId, UUID requesterId, UUID reviewerId, String reason) {
        writeAll(approved ? GroupMembershipEventTypes.JOIN_REQUEST_APPROVED : GroupMembershipEventTypes.JOIN_REQUEST_REJECTED,
                List.of(requesterId), groupId, reviewerId, joinRequestId, null, approved ? null : reason);
    }

    /** An invitation just became {@code pending_user}: the invitee is told. {@code actorId} is who sent or approved it. */
    public void invitationSent(Long groupId, Long invitationId, UUID inviteeId, UUID actorId) {
        writeAll(GroupMembershipEventTypes.INVITATION_CREATED, List.of(inviteeId), groupId, actorId, null, invitationId, null);
    }

    /** A member's invitation waits at {@code pending_owner}: the owner and every admin are told (the inviter is not, they know). */
    public void invitationPendingApproval(Long groupId, Long invitationId, UUID inviterId) {
        writeAll(GroupMembershipEventTypes.INVITATION_PENDING_APPROVAL, memberRepository.findManagerUserIds(groupId),
                groupId, inviterId, null, invitationId, null);
    }

    /**
     * The invitation was answered (accepted, declined by the invitee, or declined by the owner): every inviter on it is told, the
     * original one and the co-inviters, in one query. {@code message} is the invitee's reason for {@code INVITATION_DECLINED}.
     */
    public void invitationAnswered(String eventType, Long groupId, Long invitationId, UUID actorId, String message) {
        writeAll(eventType, inviterRepository.findInviterIds(invitationId), groupId, actorId, null, invitationId, message);
    }

    private void writeAll(String eventType, List<UUID> recipients, Long groupId, UUID actorId, Long joinRequestId,
                          Long invitationId, String message) {
        Set<UUID> audience = new LinkedHashSet<>(recipients);
        audience.remove(actorId);
        for (UUID recipient : audience) {
            outbox.record(eventType, GroupMembershipEvent.builder()
                    .groupId(groupId).actorId(actorId).recipientUserId(recipient)
                    .joinRequestId(joinRequestId).invitationId(invitationId).message(message).build());
        }
    }
}
