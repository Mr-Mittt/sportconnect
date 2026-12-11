package com.sportconnect.group.api.event;

import java.util.UUID;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

/**
 * Outbox payload of every {@link GroupFundEventTypes} key (B31): {@code actorId} did something in the fund of {@code groupId} that
 * {@code recipientUserId} must hear about. The recipient is fixed when the event is written (the other party of the task at that
 * moment). Never written when the actor and the recipient are the same person. One shape for all keys; the optional fields belong to one
 * key each.
 */
@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class GroupFundTaskEvent {

    private Long groupId;
    /** The task; null for {@link GroupFundEventTypes#TASK_TRANSFERRED}. */
    private Long taskId;
    private UUID actorId;
    private UUID recipientUserId;
    /** {@code IN} or {@code OUT}; null for a transfer. */
    private String kind;
    /** The task's amount at that moment; null for a transfer. */
    private Long amount;
    /** Only {@link GroupFundEventTypes#TASK_EDITED}: true when the edit sent a {@code DONE} or {@code DECLINED} task back to {@code OPEN}. */
    private Boolean reset;
    /** Only {@link GroupFundEventTypes#TASK_TRANSFERRED}: how many tasks moved to the new Treasurer. */
    private Integer movedCount;
}
