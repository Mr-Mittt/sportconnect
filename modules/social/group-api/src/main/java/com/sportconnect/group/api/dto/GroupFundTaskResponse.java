package com.sportconnect.group.api.dto;

import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

/**
 * B30: one fund task as its author or assignee sees it. {@code kind} is {@code IN} or {@code OUT}; {@code status} is one of
 * {@code OPEN, DONE, DECLINED, VERIFIED, CANCELLED}; the two action fields hold the last action of each party
 * ({@code assigneeAction}: {@code DONE} or {@code DECLINED}; {@code authorAction}: {@code VERIFIED}, {@code ACCEPTED} (verified
 * with no money, from a declined task), {@code REJECTED} or {@code CANCELLED}). {@code actions} lists what the caller may do now
 * (any of {@code DONE, DECLINE, VERIFY, REJECT, CANCEL, REMIND, EDIT}), computed on the server. Names are a display lookup: a
 * deactivated person keeps a real name.
 */
@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class GroupFundTaskResponse {
    private Long id;
    private String kind;
    private String status;
    private long amount;
    private String message;
    private Instant deadline;
    private UUID authorId;
    private String authorName;
    private UUID assigneeId;
    private String assigneeName;
    private String authorAction;
    private String authorComment;
    private String assigneeAction;
    private String assigneeComment;
    private boolean direct;
    private Instant verifiedAt;
    private Instant createdAt;
    private Instant updatedAt;
    private List<String> actions;
}
