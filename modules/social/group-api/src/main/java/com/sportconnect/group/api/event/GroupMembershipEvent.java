package com.sportconnect.group.api.event;

import java.util.UUID;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

/**
 * Outbox payload of every {@link GroupMembershipEventTypes} key (B21): {@code actorId} did something about a join request or an
 * invitation of {@code groupId} that {@code recipientUserId} must hear about. One row per recipient, the recipient fixed when the row is
 * written. Never written when the actor and the recipient are the same person.
 */
@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class GroupMembershipEvent {

    private Long groupId;
    private UUID actorId;
    private UUID recipientUserId;
    /** The join request, for the {@code join_request} keys. */
    private Long joinRequestId;
    /** The invitation, for the {@code invitation} keys. */
    private Long invitationId;
    /** Only {@link GroupMembershipEventTypes#INVITATION_DECLINED}: the invitee's reason; null otherwise. */
    private String message;
}
