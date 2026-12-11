package com.sportconnect.group.api.event;

/**
 * The routing keys of the join request and invitation outbox events (B21), shared by the producer ({@code group-impl}) and the consumer
 * ({@code notification-impl}). Shape {@code <domain>.<entity>.<action>} on the {@code sportconnect.events} topic exchange; every key is
 * also a notification type the client mirrors (CLIENT-GROUP-NOTIF-1). Payload: {@link GroupMembershipEvent}.
 */
public final class GroupMembershipEventTypes {

    /** Someone asked to join (to the owner and every admin). */
    public static final String JOIN_REQUEST_CREATED = "group.join_request.created";
    /** A join request was accepted: by an owner or admin, or automatically because an invitation or an approval met it (to the requester). */
    public static final String JOIN_REQUEST_APPROVED = "group.join_request.approved";
    /** A join request was declined (to the requester). */
    public static final String JOIN_REQUEST_REJECTED = "group.join_request.rejected";
    /** An invitation is waiting for the invitee's answer (to the invitee). */
    public static final String INVITATION_CREATED = "group.invitation.created";
    /** A member's invitation needs an owner or admin's approval (to the owner and every admin). */
    public static final String INVITATION_PENDING_APPROVAL = "group.invitation.pending_approval";
    /** The invitee joined (to every inviter). */
    public static final String INVITATION_ACCEPTED = "group.invitation.accepted";
    /** The invitee said no; {@link GroupMembershipEvent#getMessage()} is their reason when given (to every inviter). */
    public static final String INVITATION_DECLINED = "group.invitation.declined";
    /** An owner or admin declined the invitation before it reached the invitee (to every inviter). */
    public static final String INVITATION_DECLINED_BY_OWNER = "group.invitation.declined_by_owner";

    private GroupMembershipEventTypes() {
    }
}
