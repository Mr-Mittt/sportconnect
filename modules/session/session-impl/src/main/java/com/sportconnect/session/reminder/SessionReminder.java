package com.sportconnect.session.reminder;

import com.sportconnect.session.api.dto.ReminderAreaType;
import com.sportconnect.session.api.dto.ReminderTimeMode;
import jakarta.persistence.Column;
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

import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalTime;
import java.util.UUID;

/**
 * SESSION-110 — a player's reminder for a future session: a sport, a place (one saved venue, or the player's profile region
 * read at match time), a local date and a time rule. A row that exists is active; it lapses by date and the daily prune job
 * deletes it. {@code userId}, {@code sportId} and {@code locationId} are plain ids (other domains), no foreign keys.
 */
@Entity
@Table(name = "session_reminders")
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class SessionReminder {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "user_id", nullable = false)
    private UUID userId;

    @Column(name = "sport_id", nullable = false)
    private Long sportId;

    @Enumerated(EnumType.STRING)
    @Column(name = "area_type", nullable = false, length = 20)
    private ReminderAreaType areaType;

    /** Set for {@code LOCATION}, null for {@code PROFILE_REGION} (a check constraint in V138). */
    @Column(name = "location_id")
    private Long locationId;

    /** Local date; read in the zone of the session's location when a session is matched (SESSION-111). */
    @Column(name = "remind_date", nullable = false)
    private LocalDate remindDate;

    @Enumerated(EnumType.STRING)
    @Column(name = "time_mode", nullable = false, length = 10)
    private ReminderTimeMode timeMode;

    @Column(name = "time_from")
    private LocalTime timeFrom;

    @Column(name = "time_to")
    private LocalTime timeTo;

    @CreationTimestamp
    @Column(name = "created_at", nullable = false, updatable = false)
    private Instant createdAt;
}
