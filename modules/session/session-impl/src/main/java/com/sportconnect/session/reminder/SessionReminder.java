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
import java.util.UUID;

/**
 * SESSION-110 — a player's reminder for a future session: a sport, a place (one saved venue, or the player's profile region
 * read at match time), a time range stored as two instants. A row that exists is active until {@code toAt} passes; the daily prune job
 * then deletes it. {@code userId}, {@code sportId} and {@code locationId} are plain ids (other domains), no foreign keys.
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

    @Enumerated(EnumType.STRING)
    @Column(name = "time_mode", nullable = false, length = 10)
    private ReminderTimeMode timeMode;

    /** The IANA zone the range was set in (the venue's, or the player's); the prune job cleans the app zone's reminders only. */
    @Column(name = "zone_id", nullable = false, length = 64)
    private String zoneId;

    /** Start of the range (inclusive), an instant, as the client built it. */
    @Column(name = "from_at", nullable = false)
    private Instant fromAt;

    /** End of the range, an instant. A reminder is active while this is in the future. */
    @Column(name = "to_at", nullable = false)
    private Instant toAt;


    @CreationTimestamp
    @Column(name = "created_at", nullable = false, updatable = false)
    private Instant createdAt;
}
