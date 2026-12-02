package com.sportconnect.session.entity;

import com.sportconnect.session.api.dto.FeeType;
import com.sportconnect.session.api.dto.GroupAudience;
import com.sportconnect.session.api.dto.SessionStatus;
import com.sportconnect.session.api.dto.SessionType;
import jakarta.persistence.Column;
import jakarta.persistence.Convert;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;
import org.hibernate.annotations.CreationTimestamp;
import org.hibernate.annotations.JdbcTypeCode;
import org.hibernate.annotations.UpdateTimestamp;
import org.hibernate.type.SqlTypes;

import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.List;
import java.util.Map;
import java.util.UUID;

@Entity
@Table(name = "sessions")
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class Session {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "group_id")
    private Long groupId;

    /** SESSION-37 — standalone (groupId null) vs group-linked, as a real stored column rather than
     * derived at query time. Not caller-supplied; SessionServiceImpl.createSession sets it from
     * {@code groupId == null}. Not settable via updateSession — a group session becoming
     * independently public is a real future feature, not built here. */
    @Column(name = "is_public", nullable = false)
    private Boolean isPublic;

    /** SESSION-10/A17 — id of this session's companion SESSION_POST (post-impl), created
     * synchronously in the same transaction as this session, used as the comment-thread anchor
     * for SessionDetailModal. No DB-level FK — cross-domain references are IDs only. */
    @Column(name = "post_id", nullable = false, unique = true)
    private Long postId;

    @Enumerated(EnumType.STRING)
    @Column(name = "session_type", nullable = false, length = 30)
    private SessionType sessionType;

    @Column(name = "created_by", nullable = false)
    private UUID createdBy;

    @Column(name = "sport_id", nullable = false)
    private Long sportId;

    @Column(nullable = false, length = 200)
    private String title;

    @Column(columnDefinition = "TEXT")
    private String description;

    /** SESSION-24: nullable — null means the creator hasn't set a location yet, which keeps the
     * session in {@code PREPARING} rather than {@code SCHEDULED}. */
    @Column(name = "location_id")
    private Long locationId;

    /** Free-text detail within the shared Location, e.g. "Court 3" or "North field" —
     * scoped to this one session, never written back to the shared Location row. */
    @Column(name = "location_note", length = 500)
    private String locationNote;

    @Column(name = "scheduled_start", nullable = false)
    private Instant scheduledStart;

    @Column(name = "scheduled_end_at")
    private Instant scheduledEndAt;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 20)
    @Builder.Default
    private SessionStatus status = SessionStatus.SCHEDULED;

    /** "Open slots" — informational/display only, never enforced by joinSession. 9999 is the
     * backfill sentinel for sessions predating this column (and auto-generated recurring
     * sessions, which have no capacity input) — see V040 migration. */
    @Column(nullable = false)
    @Builder.Default
    private Integer capacity = 9999;

    /** SESSION-24: nullable — null means the creator hasn't set a fee type yet, which keeps the
     * session in {@code PREPARING} rather than {@code SCHEDULED}. The {@code @Builder.Default}
     * only applies when {@code .feeType(...)} is never called on the builder; every call site here
     * calls it unconditionally (even with a null request value), so this default is effectively
     * unreachable in practice — kept for any future builder usage that genuinely omits the field. */
    @Enumerated(EnumType.STRING)
    @Column(name = "fee_type", length = 10)
    @Builder.Default
    private FeeType feeType = FeeType.FREE;

    /** Meaningful only when feeType == FIXED; SessionServiceImpl clears this to null otherwise. */
    @Column(name = "fee_amount_vnd")
    private Long feeAmountVnd;

    /** Participants the creator already accounts for outside the app (e.g. a team they brought
     * with them) — added on top of the real JOINED SessionParticipant count when SessionServiceImpl
     * reports participantCount. Never negative; 0 for every row predating this column. */
    @Column(name = "initial_slot", nullable = false)
    @Builder.Default
    private Integer initialSlot = 0;

    /** false = joinSession puts non-invited joiners into PENDING, awaiting creator/owner-admin
     * approval. Sessions predating this column backfilled to true (see V041 migration) so their
     * existing instant-join behavior didn't silently change. */
    @Column(name = "auto_approve", nullable = false)
    @Builder.Default
    private Boolean autoApprove = false;

    /** SESSION-46 — informational open slots for male players; never enforced by joinSession.
     * {@code maleSlots + femaleSlots <= capacity - initialSlot} (the rest mean "any gender").
     * Null = not specified. */
    @Column(name = "male_slots")
    private Integer maleSlots;

    /** SESSION-46 — same as {@link #maleSlots}, for female players. */
    @Column(name = "female_slots")
    private Integer femaleSlots;

    /** SESSION-46 — 1 (for fun) to 10 (competitive). Existing and generated sessions: 5. */
    @Column(name = "game_mood", nullable = false)
    @Builder.Default
    private Integer gameMood = 5;

    /** SESSION-46 — free-text note about the fee; allowed for every fee type and kept when the
     * fee type changes. Null = no note. */
    @Column(name = "fee_note", length = 300)
    private String feeNote;

    /** SESSION-23 — structured, sport-specific attributes for this session (e.g. "Balls provided?",
     * skill band). Keyed by the {@code /}-separated attribute path from the sport's session
     * attribute schema (A17). Written with replace semantics: {@code SessionServiceImpl} filters
     * each submitted map against that schema (dropping unknown/invalid/switched-off entries) and
     * stores the result wholesale — never merged onto the previous value. {@code null} = this
     * session carries no attributes; an empty map = every attribute was cleared. No DB-level FK to
     * the schema; the schema lives in the sport domain and is reached via {@code SportService}. */
    @JdbcTypeCode(SqlTypes.JSON)
    @Column(name = "attributes", columnDefinition = "jsonb")
    private Map<String, Object> attributes;

    /** SESSION-GROUP-1 — who a group session was made for (it decides only who is notified, never who can see or join).
     * Null for a standalone session and for a group session created before this column; read as ALL_MEMBERS. The members
     * of a SPECIFIC audience are {@link #groupAudienceUserIds}. */
    @Enumerated(EnumType.STRING)
    @Column(name = "group_audience", length = 20)
    private GroupAudience groupAudience;

    /** The members a {@code SPECIFIC} audience chose, kept on the session itself as comma-separated UUIDs (see
     * {@link UuidListConverter}; unique, enforced in Java before the save). Read only when the session is cancelled. Null or empty
     * for {@code ALL_MEMBERS}, for a standalone session and for a group session created before V098 whose audience was empty. */
    @Convert(converter = UuidListConverter.class)
    @Column(name = "group_audience_user_ids", columnDefinition = "TEXT")
    private List<UUID> groupAudienceUserIds;

    /** SESSION-GROUP-5 — the recurrence configuration this regular group session was generated from; null for a custom
     * session and for one generated before this column. No FK: a deleted recurrence leaves its sessions. */
    @Column(name = "recurrence_id")
    private Long recurrenceId;

    /** SESSION-GROUP-5 — the local date (in the location's timezone) of the slot a regular session was generated for;
     * with {@code recurrenceId} it is unique, the duplicate guard of the generator. */
    @Column(name = "occurrence_date")
    private LocalDate occurrenceDate;

    @Column(name = "cancel_reason", length = 500)
    private String cancelReason;

    @Column(name = "cancelled_by")
    private UUID cancelledBy;

    @Column(name = "cancelled_at")
    private LocalDateTime cancelledAt;

    @CreationTimestamp
    @Column(name = "created_at", nullable = false, updatable = false)
    private LocalDateTime createdAt;

    @UpdateTimestamp
    @Column(name = "updated_at")
    private LocalDateTime updatedAt;

    /**
     * SESSION-GROUP-12: a cancelled session always has an end. A session without a duration (a {@code PREPARING} draft, or any
     * session created without one) has no {@code scheduledEndAt}; when it is cancelled the end becomes its start, so a list
     * ordered or grouped by end time can place it. A session that has an end keeps it. Called by every path that cancels:
     * {@code SessionServiceImpl.cancelSession}, {@code SessionGenerationService.cancelUnpreparedSessions} and
     * {@code RegularSessionCanceller}.
     */
    public void endAtStartIfMissing() {
        if (scheduledEndAt == null) {
            scheduledEndAt = scheduledStart;
        }
    }

    /**
     * SESSION-91: the instant the session ends for a season's window: {@code scheduledEndAt}, or {@code scheduledStart} for a session that has no
     * end (the same rule as {@code COALESCE(scheduledEndAt, scheduledStart)} in the group lists).
     */
    public Instant effectiveEnd() {
        return scheduledEndAt != null ? scheduledEndAt : scheduledStart;
    }

    @Override
    public boolean equals(Object o) {
        if (this == o) return true;
        if (!(o instanceof Session)) return false;
        Session session = (Session) o;
        return id != null && id.equals(session.getId());
    }

    @Override
    public int hashCode() {
        return getClass().hashCode();
    }
}
