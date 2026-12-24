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
import com.sportconnect.session.service.SqlZoneResolver;
import com.sportconnect.sport.api.service.UserSportProfileService;
import com.sportconnect.user.api.dto.UserResponse;
import com.sportconnect.user.api.service.UserService;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.DateTimeException;
import java.time.Duration;
import java.time.Instant;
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

    /** The longest range a reminder may span: a day, with an hour of room for a daylight-saving one. */
    static final Duration MAX_RANGE = Duration.ofHours(25);

    /** How far ahead a {@code BEFORE} reminder may end. */
    static final Duration MAX_BEFORE_AHEAD = Duration.ofDays(90);

    private final SessionReminderRepository repository;
    private final ReminderCalendar calendar;
    private final UserSportProfileService userSportProfileService;
    private final LocationService locationService;
    private final UserService userService;
    private final SqlZoneResolver sqlZones;

    /**
     * Validates in this order, so a caller sees the first thing to fix: the area shape and the zone (technical 400s the client
     * never produces), the range for the mode ({@code SESSION_REMINDER_TIME_INVALID}), the place (venue sport rule, or the
     * profile region), whether the range has ended ({@code SESSION_REMINDER_DATE_PAST}), the sport profile, the cap. The server
     * fills the open end: {@code BEFORE} starts now, {@code AFTER} ends at the start of the next local day in the zone.
     */
    @Override
    @Transactional
    public SessionReminderResponse create(UUID userId, CreateSessionReminderRequest request) {
        requireAreaShape(request);
        ZoneId zone = parseZone(request.getZoneId());
        Instant now = calendar.now();
        Instant[] range = rangeOf(request, zone, now);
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
        if (!range[1].isAfter(now)) {
            throw new BadRequestException("SESSION_REMINDER_DATE_PAST", "The reminder has already ended", null);
        }
        if (!userSportProfileService.hasActiveProfileForActiveSport(userId, request.getSportId())) {
            throw new BadRequestException("SESSION_REMINDER_NO_SPORT_PROFILE",
                    "A reminder needs an active profile for its sport", null);
        }
        if (repository.countActive(userId, now) >= MAX_ACTIVE) {
            throw new ConflictException("SESSION_REMINDER_LIMIT_REACHED",
                    "You can keep at most " + MAX_ACTIVE + " active reminders", Map.of("max", MAX_ACTIVE));
        }
        SessionReminder saved = repository.save(SessionReminder.builder()
                .userId(userId)
                .sportId(request.getSportId())
                .areaType(request.getAreaType())
                .locationId(request.getAreaType() == ReminderAreaType.LOCATION ? request.getLocationId() : null)
                .timeMode(request.getTimeMode())
                .zoneId(zone.getId())
                .fromAt(range[0])
                .toAt(range[1])
                .build());
        log.info("Created session reminder {} for sport {} from {}", saved.getId(), saved.getSportId(), saved.getFromAt());
        return toResponse(saved);
    }

    @Override
    @Transactional(readOnly = true)
    public List<SessionReminderResponse> list(UUID userId) {
        return repository.findActive(userId, calendar.now()).stream().map(SessionReminderServiceImpl::toResponse).toList();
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

    /**
     * The caller's zone, with a legacy name converted to the zone the database knows ({@code Asia/Saigon} becomes {@code
     * Asia/Ho_Chi_Minh}, through the {@link SqlZoneResolver} the session queries already use), so the stored name is the one the
     * prune job compares; a value that is not a zone, or has no known equivalent, is a technical 400.
     */
    private ZoneId parseZone(String zoneId) {
        try {
            return sqlZones.toSqlZone(ZoneId.of(zoneId));
        } catch (DateTimeException e) {
            log.warn("Rejected invalid zoneId on a session reminder: {}", zoneId);
            throw new BadRequestException("zoneId is not a valid IANA zone id: " + zoneId);
        } catch (BadRequestException e) {
            throw new BadRequestException("zoneId is not supported: " + zoneId);
        }
    }

    /**
     * The range as {from, to} for the mode: WINDOW both given, from before to, at most {@link #MAX_RANGE}; BEFORE only {@code
     * toAt}, from now, at most {@link #MAX_BEFORE_AHEAD} ahead; AFTER only {@code fromAt}, to the start of the next local day in
     * {@code zone}. Anything else is {@code SESSION_REMINDER_TIME_INVALID}.
     */
    private static Instant[] rangeOf(CreateSessionReminderRequest request, ZoneId zone, Instant now) {
        Instant from = request.getFromAt();
        Instant to = request.getToAt();
        ReminderTimeMode mode = request.getTimeMode();
        boolean valid;
        switch (mode) {
            case WINDOW -> valid = from != null && to != null && from.isBefore(to)
                    && Duration.between(from, to).compareTo(MAX_RANGE) <= 0;
            case BEFORE -> {
                valid = from == null && to != null && Duration.between(now, to).compareTo(MAX_BEFORE_AHEAD) <= 0;
                from = now;
            }
            case AFTER -> {
                valid = from != null && to == null;
                if (valid) {
                    to = from.atZone(zone).toLocalDate().plusDays(1).atStartOfDay(zone).toInstant();
                }
            }
            default -> valid = false;
        }
        if (!valid) {
            throw new BadRequestException("SESSION_REMINDER_TIME_INVALID", "The reminder range is not valid for its mode",
                    Map.of("timeMode", mode.name()));
        }
        return new Instant[] {from, to};
    }

    private static SessionReminderResponse toResponse(SessionReminder reminder) {
        return SessionReminderResponse.builder()
                .id(reminder.getId())
                .sportId(reminder.getSportId())
                .areaType(reminder.getAreaType())
                .locationId(reminder.getLocationId())
                .timeMode(reminder.getTimeMode())
                .zoneId(reminder.getZoneId())
                .fromAt(reminder.getFromAt())
                .toAt(reminder.getToAt())
                .createdAt(reminder.getCreatedAt())
                .build();
    }
}
