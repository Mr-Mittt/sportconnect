package com.sportconnect.session.reminder;

import com.sportconnect.common.exception.BadRequestException;
import com.sportconnect.common.exception.ConflictException;
import com.sportconnect.common.exception.NotFoundException;
import com.sportconnect.location.api.dto.LocationResponse;
import com.sportconnect.location.api.service.LocationService;
import com.sportconnect.session.api.dto.CreateSessionReminderRequest;
import com.sportconnect.session.api.dto.ReminderAreaType;
import com.sportconnect.session.api.dto.ReminderTimeMode;
import com.sportconnect.session.api.dto.SessionReminderResponse;
import com.sportconnect.session.api.service.SessionReminderService;
import com.sportconnect.sport.api.service.UserSportProfileService;
import com.sportconnect.user.api.dto.UserResponse;
import com.sportconnect.user.api.service.UserService;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.DateTimeException;
import java.time.LocalDate;
import java.time.LocalTime;
import java.time.ZoneId;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.UUID;

/**
 * SESSION-110 — create, list and delete a player's session reminders. A deactivated caller never gets here: the request gate
 * (A25) refuses them on every authenticated path, so no extra check is made.
 */
@Slf4j
@Service
@RequiredArgsConstructor
public class SessionReminderServiceImpl implements SessionReminderService {

    /** Active reminders a player may hold. Soft: two creates at the same moment can reach one more, which is harmless. */
    static final int MAX_ACTIVE = 10;

    private final SessionReminderRepository repository;
    private final ReminderCalendar calendar;
    private final UserSportProfileService userSportProfileService;
    private final LocationService locationService;
    private final UserService userService;

    /**
     * Validates in this order, so a caller sees the first thing to fix: the area and time shape (a technical 400 the client
     * never produces, then {@code SESSION_REMINDER_TIME_INVALID}), the date, the sport profile, the cap, then the place (venue
     * sport rule, or the profile region). Saves and returns the reminder.
     */
    @Override
    @Transactional
    public SessionReminderResponse create(UUID userId, CreateSessionReminderRequest request) {
        requireAreaShape(request);
        requireTimeRule(request);
        ZoneId viewerZone = resolveZone(request.getViewerZoneId());
        if (request.getDate().isBefore(calendar.today(viewerZone))) {
            throw new BadRequestException("SESSION_REMINDER_DATE_PAST", "The reminder date is already past", null);
        }
        if (!userSportProfileService.hasActiveProfileForActiveSport(userId, request.getSportId())) {
            throw new BadRequestException("SESSION_REMINDER_NO_SPORT_PROFILE",
                    "A reminder needs an active profile for its sport", null);
        }
        if (repository.countActive(userId, calendar.today()) >= MAX_ACTIVE) {
            throw new ConflictException("SESSION_REMINDER_LIMIT_REACHED",
                    "You can keep at most " + MAX_ACTIVE + " active reminders", Map.of("max", MAX_ACTIVE));
        }
        if (request.getAreaType() == ReminderAreaType.LOCATION) {
            LocationResponse location = locationService.getLocation(request.getLocationId());
            if (!Objects.equals(location.getSportId(), request.getSportId())) {
                throw new BadRequestException("SESSION_LOCATION_SPORT_MISMATCH",
                        "locationId does not match the reminder's sport", null);
            }
        } else {
            UserResponse user = userService.getUserById(userId);
            if (user == null || user.getRegionId() == null) {
                throw new BadRequestException("SESSION_REMINDER_NO_REGION",
                        "A region reminder needs a region on your profile", null);
            }
        }
        SessionReminder saved = repository.save(SessionReminder.builder()
                .userId(userId)
                .sportId(request.getSportId())
                .areaType(request.getAreaType())
                .locationId(request.getAreaType() == ReminderAreaType.LOCATION ? request.getLocationId() : null)
                .remindDate(request.getDate())
                .timeMode(request.getTimeMode())
                .timeFrom(request.getTimeMode() == ReminderTimeMode.BEFORE ? null : request.getTimeFrom())
                .timeTo(request.getTimeMode() == ReminderTimeMode.AFTER ? null : request.getTimeTo())
                .build());
        log.info("Created session reminder {} for sport {} on {}", saved.getId(), saved.getSportId(), saved.getRemindDate());
        return toResponse(saved);
    }

    @Override
    @Transactional(readOnly = true)
    public List<SessionReminderResponse> list(UUID userId) {
        return repository.findActive(userId, calendar.today()).stream().map(SessionReminderServiceImpl::toResponse).toList();
    }

    @Override
    @Transactional
    public void delete(UUID userId, Long reminderId) {
        SessionReminder reminder = repository.findByIdAndUserId(reminderId, userId)
                .orElseThrow(() -> new NotFoundException("SESSION_REMINDER_NOT_FOUND", "Reminder not found", null));
        repository.delete(reminder);
    }

    /** {@code LOCATION} needs a venue; {@code PROFILE_REGION} must not carry one. A shape error only a hand-written call makes. */
    private static void requireAreaShape(CreateSessionReminderRequest request) {
        boolean hasLocation = request.getLocationId() != null;
        if (request.getAreaType() == ReminderAreaType.LOCATION && !hasLocation) {
            throw new BadRequestException("locationId is required for a LOCATION reminder");
        }
        if (request.getAreaType() == ReminderAreaType.PROFILE_REGION && hasLocation) {
            throw new BadRequestException("locationId must be omitted for a PROFILE_REGION reminder");
        }
    }

    /** WINDOW: both times, from before to. BEFORE: only {@code timeTo}. AFTER: only {@code timeFrom}. */
    private static void requireTimeRule(CreateSessionReminderRequest request) {
        LocalTime from = request.getTimeFrom();
        LocalTime to = request.getTimeTo();
        boolean valid = switch (request.getTimeMode()) {
            case WINDOW -> from != null && to != null && from.isBefore(to);
            case BEFORE -> from == null && to != null;
            case AFTER -> from != null && to == null;
        };
        if (!valid) {
            throw new BadRequestException("SESSION_REMINDER_TIME_INVALID", "The time rule is not valid for its mode",
                    Map.of("timeMode", request.getTimeMode().name()));
        }
    }

    /** The caller's zone, or the app's when none is given; a value that is not an IANA zone is a technical 400. */
    private ZoneId resolveZone(String viewerZoneId) {
        if (viewerZoneId == null || viewerZoneId.isBlank()) {
            return calendar.zone();
        }
        try {
            return ZoneId.of(viewerZoneId);
        } catch (DateTimeException e) {
            log.warn("Rejected invalid viewerZoneId on a session reminder: {}", viewerZoneId);
            throw new BadRequestException("viewerZoneId is not a valid IANA zone id: " + viewerZoneId);
        }
    }

    private static SessionReminderResponse toResponse(SessionReminder reminder) {
        return SessionReminderResponse.builder()
                .id(reminder.getId())
                .sportId(reminder.getSportId())
                .areaType(reminder.getAreaType())
                .locationId(reminder.getLocationId())
                .date(reminder.getRemindDate())
                .timeMode(reminder.getTimeMode())
                .timeFrom(reminder.getTimeFrom())
                .timeTo(reminder.getTimeTo())
                .createdAt(reminder.getCreatedAt())
                .build();
    }
}
