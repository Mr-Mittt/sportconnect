package com.sportconnect.session.service;

import com.sportconnect.location.api.dto.LocationResponse;
import com.sportconnect.location.api.service.LocationService;
import com.sportconnect.session.entity.Session;
import com.sportconnect.session.api.dto.ParticipantStatus;
import com.sportconnect.session.api.dto.SessionStatus;
import com.sportconnect.session.repository.SessionParticipantRepository;
import com.sportconnect.session.repository.SessionRepository;
import com.sportconnect.social.post.api.service.PostService;
import com.sportconnect.user.api.dto.UserResponse;
import com.sportconnect.user.api.service.UserService;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.stereotype.Component;

import java.util.List;
import java.util.Optional;

/**
 * SESSION-100 — the rule behind the announcement post, evaluated when the post is about to be made (not when the session
 * was scheduled): a post is created only for a {@code SCHEDULED}, public, standalone session that still has an open slot, whose
 * host is still active, and for which a region is known: the session location's, else the host's own. Otherwise nothing is
 * created and the outcome says why (logged). Region and sport come from the session, never from the client.
 */
@Slf4j
@Component
@RequiredArgsConstructor
public class SessionAnnouncer {

    /** What {@link #announce} did; the reason a post was not made, for the log and the tests. */
    public enum Outcome { CREATED, ALREADY_ANNOUNCED, SESSION_NOT_FOUND, NOT_SCHEDULED, NOT_PUBLIC, GROUP_SESSION, NO_SPORT, NO_OPEN_SLOT, HOST_INACTIVE, NO_REGION }

    private final SessionRepository sessionRepository;
    private final SessionParticipantRepository sessionParticipantRepository;
    private final LocationService locationService;
    private final UserService userService;
    private final PostService postService;

    public Outcome announce(Long sessionId) {
        Outcome outcome = decideAndCreate(sessionId);
        if (outcome == Outcome.CREATED) {
            log.info("Announced session {}", sessionId);
        } else {
            log.debug("Session {} not announced: {}", sessionId, outcome);
        }
        return outcome;
    }

    private Outcome decideAndCreate(Long sessionId) {
        Optional<Session> found = sessionRepository.findById(sessionId);
        if (found.isEmpty()) {
            return Outcome.SESSION_NOT_FOUND;
        }
        Session session = found.get();
        if (session.getStatus() != SessionStatus.SCHEDULED) {
            return Outcome.NOT_SCHEDULED;
        }
        if (session.getGroupId() != null) {
            return Outcome.GROUP_SESSION;
        }
        if (!Boolean.TRUE.equals(session.getIsPublic())) {
            return Outcome.NOT_PUBLIC;
        }
        if (session.getSportId() == null) {
            return Outcome.NO_SPORT;
        }
        long joined = sessionParticipantRepository.countBySessionIdAndStatus(sessionId, ParticipantStatus.JOINED);
        int capacity = session.getCapacity() != null ? session.getCapacity() : 0;
        int initialSlot = session.getInitialSlot() != null ? session.getInitialSlot() : 0;
        if (capacity - initialSlot - joined <= 0) {
            return Outcome.NO_OPEN_SLOT;
        }
        // A new interaction on the host's behalf: a deactivated host announces nothing (CLAUDE.md, account lifecycle).
        if (!userService.getActiveUserIds(List.of(session.getCreatedBy())).contains(session.getCreatedBy())) {
            return Outcome.HOST_INACTIVE;
        }
        long[] region = regionOf(session);
        if (region == null) {
            return Outcome.NO_REGION;
        }
        try {
            boolean created = postService.createSessionAnnouncementPost(session.getCreatedBy(), sessionId, session.getSportId(),
                    region[0], region[1], session.getTitle());
            return created ? Outcome.CREATED : Outcome.ALREADY_ANNOUNCED;
        } catch (DataIntegrityViolationException e) {
            // two announcements for one session raced; the unique key let one through
            return Outcome.ALREADY_ANNOUNCED;
        }
    }

    /** {countryId, regionId} of the session's location when it carries both, else the host's own; null when neither does. */
    private long[] regionOf(Session session) {
        if (session.getLocationId() != null) {
            LocationResponse location = locationService.getLocationsByIds(List.of(session.getLocationId())).get(session.getLocationId());
            if (location != null && location.getCountryId() != null && location.getRegionId() != null) {
                return new long[] {location.getCountryId(), location.getRegionId()};
            }
        }
        UserResponse host = userService.getUserById(session.getCreatedBy());
        if (host != null && host.getCountryId() != null && host.getRegionId() != null) {
            return new long[] {host.getCountryId(), host.getRegionId()};
        }
        return null;
    }
}
