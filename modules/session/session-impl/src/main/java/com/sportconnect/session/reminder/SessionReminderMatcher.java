package com.sportconnect.session.reminder;

import com.sportconnect.location.api.dto.LocationResponse;
import com.sportconnect.location.api.service.LocationService;
import com.sportconnect.session.api.dto.ReminderAreaType;
import com.sportconnect.session.api.dto.ReminderTimeMode;
import com.sportconnect.session.api.dto.SessionStatus;
import com.sportconnect.session.entity.Session;
import com.sportconnect.session.repository.SessionRepository;
import com.sportconnect.user.api.service.UserService;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.data.domain.PageRequest;
import org.springframework.stereotype.Component;

import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;

/**
 * SESSION-111 — finds the players whose reminders (SESSION-110) fit a session that has just become {@code SCHEDULED} and writes one
 * {@code session.reminder.matched} outbox row for each, in chunks.
 *
 * <p>The session is re-read and must still be {@code SCHEDULED} and public (it needs a sport and a venue); whether it is standalone
 * is deliberately not asked, so a public group session works as soon as its generator publishes the trigger. A reminder fits when
 * its sport is the session's, its range fits the session's start and end as its mode says ({@link
 * SessionReminderRepository#findMatchingUsers}), and its place is this venue or the player's profile region equal to the venue's
 * region (a null on either side is no match). The match is made once, at the transition: a reminder created later never matches an
 * older session, and the trigger has no retry (see {@link SessionReminderMatchListener}).
 *
 * <p>Per chunk of {@link #CHUNK} players (keyset-paged by user id, at most {@link #MAX_CHUNKS} chunks, so one session can notify at
 * most 100,000 players and then stops with a warning): the host is dropped, deactivated accounts are dropped ({@code
 * getActiveUserIds}, a new interaction), the profile regions of the players that matched only by region are read in one batch, and
 * every player is notified once however many reminders match.
 */
@Slf4j
@Component
@RequiredArgsConstructor
public class SessionReminderMatcher {

    static final int CHUNK = 500;
    static final int MAX_CHUNKS = 200;
    private static final UUID FIRST = new UUID(0L, 0L);

    private final SessionRepository sessionRepository;
    private final SessionReminderRepository reminderRepository;
    private final SessionReminderMatchWriter writer;
    private final LocationService locationService;
    private final UserService userService;

    /** @return how many players were notified (outbox rows written); 0 when the session no longer qualifies */
    public int match(Long sessionId) {
        Optional<Session> found = sessionRepository.findById(sessionId);
        if (found.isEmpty()) {
            return 0;
        }
        Session session = found.get();
        if (session.getStatus() != SessionStatus.SCHEDULED || !Boolean.TRUE.equals(session.getIsPublic())
                || session.getSportId() == null || session.getLocationId() == null) {
            log.debug("Session {} does not qualify for reminder matching", sessionId);
            return 0;
        }
        Long venueRegionId = locationService.getLocation(session.getLocationId()).getRegionId();
        Instant start = session.getScheduledStart();
        Instant end = session.effectiveEnd();
        UUID host = session.getCreatedBy();

        int notified = 0;
        UUID after = FIRST;
        for (int chunk = 0; chunk < MAX_CHUNKS; chunk++) {
            List<SessionReminderMatchRow> rows = reminderRepository.findMatchingUsers(session.getSportId(), session.getLocationId(),
                    start, end, after, ReminderAreaType.LOCATION, ReminderAreaType.PROFILE_REGION, ReminderTimeMode.WINDOW,
                    ReminderTimeMode.BEFORE, ReminderTimeMode.AFTER, PageRequest.of(0, CHUNK));
            if (rows.isEmpty()) {
                break;
            }
            after = rows.get(rows.size() - 1).userId();
            List<UUID> recipients = recipientsOf(rows, host, venueRegionId);
            if (!recipients.isEmpty()) {
                writer.write(sessionId, host, recipients);
                notified += recipients.size();
            }
            if (rows.size() < CHUNK) {
                break;
            }
            if (chunk == MAX_CHUNKS - 1) {
                log.warn("Reminder matching for session {} stopped after {} chunks; later players are not notified", sessionId, MAX_CHUNKS);
            }
        }
        if (notified > 0) {
            log.info("Session {} matched {} reminder(s): {} player(s) notified", sessionId, notified, notified);
        }
        return notified;
    }

    /** The players of one chunk to notify: not the host, an active account, and a venue match or a region equal to the venue's. */
    private List<UUID> recipientsOf(List<SessionReminderMatchRow> rows, UUID host, Long venueRegionId) {
        List<SessionReminderMatchRow> candidates = rows.stream().filter(r -> !r.userId().equals(host)).toList();
        if (candidates.isEmpty()) {
            return List.of();
        }
        Set<UUID> active = userService.getActiveUserIds(candidates.stream().map(SessionReminderMatchRow::userId).toList());
        List<UUID> regionOnly = candidates.stream()
                .filter(r -> active.contains(r.userId()) && !r.matchesVenue() && r.matchesRegion())
                .map(SessionReminderMatchRow::userId).toList();
        Map<UUID, Long> regions = venueRegionId == null || regionOnly.isEmpty()
                ? Map.of() : userService.getRegionIdsByUserIds(regionOnly);
        List<UUID> recipients = new ArrayList<>();
        for (SessionReminderMatchRow row : candidates) {
            if (!active.contains(row.userId())) {
                continue;
            }
            boolean sameRegion = venueRegionId != null && venueRegionId.equals(regions.get(row.userId()));
            if (row.matchesVenue() || (row.matchesRegion() && sameRegion)) {
                recipients.add(row.userId());
            }
        }
        return recipients;
    }
}
