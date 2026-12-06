package com.sportconnect.session.api.dto;

import com.sportconnect.location.api.dto.LocationResponse;
import com.fasterxml.jackson.databind.annotation.JsonSerialize;
import com.fasterxml.jackson.databind.ser.std.ToStringSerializer;
import io.swagger.v3.oas.annotations.media.Schema;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

import java.time.Instant;

import java.util.Map;
import java.util.UUID;

@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class SessionResponse {

    private Long id;

    /** SESSION-10/A17 — the id of this session's companion SESSION_POST (post-impl), created
     * synchronously at session-creation time, unconditionally invisible via {@code
     * /api/posts/**}. The client never uses this id directly — comments/likes go through this
     * module's own session-scoped endpoints ({@code /api/sessions/{sessionId}/comments...},
     * {@code /api/sessions/{sessionId}/like}), which resolve it internally. */
    @JsonSerialize(using = ToStringSerializer.class)
    @Schema(type = "string", description = "The id of the session's companion post. A Snowflake id: a string on the wire, because it is above JavaScript's safe integer range (C11).")
    private Long postId;

    private Long groupId;

    private SessionType sessionType;

    private UUID createdBy;

    private String createdByFullName;

    private Long sportId;

    private String sportName;

    private String title;

    private String description;

    private LocationResponse location;

    private String locationNote;

    /** SESSION-33: a raw UTC instant, e.g. {@code "2026-09-20T00:00:00Z"} — no timezone
     * information is or needs to be attached; every client renders it in its own local zone. */
    private Instant scheduledStart;

    private Instant scheduledEndAt;

    private SessionStatus status;

    private String cancelReason;

    private UUID cancelledBy;

    private String cancelledByFullName;

    private Instant cancelledAt;

    /** Real JOINED SessionParticipant rows + initialSlot — not a raw participant-table count. */
    private Long participantCount;

    private Integer capacity;

    /** The initialSlot value folded into participantCount above — exposed separately so a future
     * edit screen can show/update it on its own, same as capacity/feeType. */
    private Integer initialSlot;

    private FeeType feeType;

    private Long feeAmountVnd;

    private Boolean autoApprove;

    /** SESSION-69 — {@code false}: a private standalone session, or any group-linked one (members only). */
    private Boolean isPublic;

    /** SESSION-46 — informational per-gender open slots; null = not specified. */
    private Integer maleSlots;

    private Integer femaleSlots;

    /** SESSION-46 — 1 (for fun) to 10 (competitive). */
    private Integer gameMood;

    /** SESSION-46 — free-text fee note; null = none. */
    private String feeNote;

    /** The calling user's own SessionParticipant row for this session (SESSION-9) — null if they
     * have none. userFullName/userAvatarUrl are left unset here (the caller already knows their
     * own identity); only status/rejectReason/createdAt/id are meaningful. Drives the client's
     * Join/Accept/Decline/Cancel/Leave button on both the session card and SessionDetailModal:
     * null or LEFT -> Join, INVITED -> Accept/Decline, REQUESTED -> Cancel, JOINED -> Leave. */
    private SessionParticipantResponse callerParticipation;

    /** Like state of this session's own SESSION_POST anchor (SESSION-10 "post-ship addition" —
     * {@code likeSession}/{@code unlikeSession}), batch-resolved via
     * {@code PostService.getSessionPostLikeInfo}. Never null — 0/false for a session whose
     * postId somehow doesn't resolve (shouldn't happen; postId is set once at creation and
     * never changes). */
    private Long likeCount;

    private Boolean isLikedByCurrentUser;

    /** SESSION-23 — this session's stored structured attributes, keyed by attribute path from the
     * sport's session attribute schema (A17). Already filtered against that schema at write time,
     * so every entry here is one the schema accepted. {@code null} if the session carries none;
     * an empty map if they were explicitly cleared. Rendering is the client's job
     * (CLIENT-SESSION-15/16), pairing each path with its label via the resolved schema
     * (CLIENT-SESSION-14). */
    private Map<String, Object> attributes;

    private Instant createdAt;

    private Instant updatedAt;
}
