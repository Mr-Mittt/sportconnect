package com.sportconnect.group.api.event;

/**
 * The routing keys of the group fund outbox events (B31), shared by the producer ({@code group-impl}) and the consumer
 * ({@code notification-impl}) so a key is spelled in one place. Shape {@code <domain>.<entity>.<action>}, published on the
 * {@code sportconnect.events} topic exchange. Every key is also a notification type the client mirrors (CLIENT-GROUP-FUND-3).
 */
public final class GroupFundEventTypes {

    /** A task was created for someone: an InFlow to its assignee, a member's request to the Treasurer. */
    public static final String TASK_ASSIGNED = "group.fund.task.assigned";
    /** The assignee marked the task done (to the author). */
    public static final String TASK_DONE = "group.fund.task.done";
    /** The assignee declined the task (to the author). */
    public static final String TASK_DECLINED = "group.fund.task.declined";
    /** The author verified the task (to the assignee). */
    public static final String TASK_VERIFIED = "group.fund.task.verified";
    /** The author rejected the assignee's done (to the assignee). */
    public static final String TASK_REJECTED = "group.fund.task.rejected";
    /** The author cancelled the task (to the assignee). */
    public static final String TASK_CANCELLED = "group.fund.task.cancelled";
    /** One party reminded the other: the author an {@code OPEN} task, the assignee a {@code DONE} one. */
    public static final String TASK_REMINDED = "group.fund.task.reminded";
    /** The author edited the task (to the assignee); {@link GroupFundTaskEvent#getReset()} tells whether it went back to {@code OPEN}. */
    public static final String TASK_EDITED = "group.fund.task.edited";
    /** The Treasurer changed and tasks moved to the new one (to the new Treasurer, with {@link GroupFundTaskEvent#getMovedCount()}). */
    public static final String TASK_TRANSFERRED = "group.fund.task.transferred";

    private GroupFundEventTypes() {
    }
}
