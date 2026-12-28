package com.sportconnect.user.service;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.sportconnect.auth.api.service.KeycloakCredentialService;
import com.sportconnect.common.exception.BadRequestException;
import com.sportconnect.common.exception.ConflictException;
import com.sportconnect.common.exception.ForbiddenException;
import com.sportconnect.common.exception.ResourceNotFoundException;
import com.sportconnect.media.api.model.MediaPurpose;
import com.sportconnect.media.api.service.MediaService;
import com.sportconnect.user.api.dto.ChangeEmailRequest;
import com.sportconnect.user.api.dto.ConfirmationCodeResponse;
import com.sportconnect.user.api.dto.EmailVerificationResponse;
import com.sportconnect.user.api.dto.ConfirmationPurpose;
import com.sportconnect.user.api.dto.DisplayName;
import com.sportconnect.user.api.dto.ExternalIdentity;
import com.sportconnect.user.api.dto.ProvisionedUser;
import com.sportconnect.user.api.dto.UserAccessState;
import com.sportconnect.user.api.dto.FriendRequestResponse;
import com.sportconnect.user.api.dto.Gender;
import com.sportconnect.user.api.dto.LocationResponse;
import com.sportconnect.user.api.dto.PhoneStatus;
import com.sportconnect.sport.api.dto.UserSportProfileResponse;
import com.sportconnect.sport.api.service.UserSportProfileService;
import com.sportconnect.user.api.dto.UpdateProfileRequest;
import com.sportconnect.user.api.dto.UserFriendshipStatus;
import com.sportconnect.reference.api.dto.CountryResponse;
import com.sportconnect.reference.api.dto.RegionResponse;
import com.sportconnect.reference.api.service.ReferenceService;
import com.sportconnect.user.api.dto.UserInfoResponse;
import com.sportconnect.user.api.dto.UserResponse;
import com.sportconnect.user.api.dto.UserSummaryResponse;
import com.sportconnect.user.api.dto.UserSearchResponse;
import com.sportconnect.user.api.service.UserFriendService;
import com.sportconnect.user.api.service.UserService;
import com.sportconnect.user.entity.User;
import com.sportconnect.user.entity.UserPreference;
import com.sportconnect.user.repository.UserPreferenceRepository;
import com.sportconnect.user.repository.UserRepository;
import lombok.extern.slf4j.Slf4j;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.locationtech.jts.geom.Coordinate;
import org.locationtech.jts.geom.GeometryFactory;
import org.locationtech.jts.geom.Point;
import org.locationtech.jts.geom.PrecisionModel;
import org.springframework.data.redis.connection.stream.MapRecord;
import org.springframework.data.redis.connection.stream.StreamRecords;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.net.URI;
import java.net.URISyntaxException;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Collection;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Objects;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;
import java.util.stream.Collectors;

@Slf4j
@Service
public class UserServiceImpl implements UserService {

    /** U33: the shortest username (the DTO's {@code @Size(min = 3)}), re-checked after trimming. */
    private static final int MIN_USERNAME_LENGTH = 3;

    /** {@code users.username} column size. */
    private static final int USERNAME_MAX = 50;

    private final UserRepository userRepository;
    // U24: the password lives in Keycloak; confirming the caller and setting the new password go through these
    private final AccountConfirmationService accountConfirmation;
    private final KeycloakCredentialService keycloakCredentials;
    private final UserFriendService userFriendService;
    private final UserSportProfileService userSportProfileService;
    private final StringRedisTemplate stringRedisTemplate;
    private final ObjectMapper objectMapper;
    // U16: cross-domain, interface only (reference-api depends on common alone, so no bean cycle).
    private final ReferenceService referenceService;
    private final UserPreferenceRepository userPreferenceRepository;
    // A25: the per-request authentication gate reads through this; deactivate/reactivate evict it
    private final UserAccessStateCache accessStateCache;
    // A26: serialises the first sign-in of one subject (Postgres advisory lock; a no-op elsewhere)
    private final UserProvisioningLock provisioningLock;
    // U30: avatar and cover are uploaded pictures; claim, release and the CDN URL go through media-api (interface only)
    private final MediaService mediaService;
    private final GeometryFactory geometryFactory = new GeometryFactory(new PrecisionModel(), 4326);

    public UserServiceImpl(
            UserRepository userRepository,
            AccountConfirmationService accountConfirmation,
            KeycloakCredentialService keycloakCredentials,
            UserFriendService userFriendService,
            UserSportProfileService userSportProfileService,
            StringRedisTemplate stringRedisTemplate,
            ObjectMapper objectMapper,
            ReferenceService referenceService,
            UserPreferenceRepository userPreferenceRepository,
            UserAccessStateCache accessStateCache,
            UserProvisioningLock provisioningLock,
            MediaService mediaService) {
        this.mediaService = mediaService;
        this.accessStateCache = accessStateCache;
        this.provisioningLock = provisioningLock;
        this.referenceService = referenceService;
        this.userPreferenceRepository = userPreferenceRepository;
        this.userRepository = userRepository;
        this.accountConfirmation = accountConfirmation;
        this.keycloakCredentials = keycloakCredentials;
        this.userFriendService = userFriendService;
        this.userSportProfileService = userSportProfileService;
        this.stringRedisTemplate = stringRedisTemplate;
        this.objectMapper = objectMapper;
    }

    // services/chat (the first non-Java service in this repo) consumes this stream to keep its
    // own local authorization cache in sync — see services/chat/docs/SYNC_DESIGN.md.
    private static final String DOMAIN_EVENTS_STREAM = "sportconnect:domain-events";
    private static final int DOMAIN_EVENT_SCHEMA_VERSION = 1;

    /**
     * Publishes one domain-change event to {@link #DOMAIN_EVENTS_STREAM} for services/chat to
     * consume. Never lets a publish failure break the domain operation it's attached to — chat's
     * cold-start bootstrap exists precisely to recover from a gap like a transient Redis outage,
     * so this only logs and moves on rather than rolling back or rethrowing.
     */
    private void publishDomainEvent(String eventType, Object payload) {
        try {
            Map<String, String> fields = new LinkedHashMap<>();
            fields.put("event_id", UUID.randomUUID().toString());
            fields.put("event_type", eventType);
            fields.put("schema_version", String.valueOf(DOMAIN_EVENT_SCHEMA_VERSION));
            fields.put("occurred_at", Instant.now().toString());
            fields.put("payload", objectMapper.writeValueAsString(payload));

            MapRecord<String, String, String> record = StreamRecords.newRecord()
                    .ofMap(fields)
                    .withStreamKey(DOMAIN_EVENTS_STREAM);
            stringRedisTemplate.opsForStream().add(record);
        } catch (Exception e) {
            log.warn("Failed to publish domain event {} for chat sync: {}", eventType, e.getMessage());
        }
    }

    @Override
    @Transactional(readOnly = true)
    public UserResponse getUserById(UUID userId) {
        User user = userRepository.findByIdAndIsActiveTrue(userId)
                .orElseThrow(() -> new ResourceNotFoundException("User", "id", userId));
        return toUserResponse(user);
    }

    @Override
    @Transactional(readOnly = true)
    public UserResponse getActiveUserForUpdate(UUID userId) {
        User user = userRepository.findByIdAndIsActiveTrueForShare(userId)
                .orElseThrow(() -> new ResourceNotFoundException("User", "id", userId));
        return toUserResponse(user);
    }

    @Override
    @Transactional(readOnly = true)
    public Map<UUID, UserResponse> getUsersByIds(List<UUID> userIds) {
        // U16: intentionally NOT resolved (GeoNames.NONE) — see the interface Javadoc. The ids are still set.
        return userRepository.findAllById(userIds).stream()
                .collect(Collectors.toMap(User::getId, user -> toUserResponse(user, GeoNames.NONE)));
    }

    /** {@inheritDoc} Same one-query, no-active-filter contract as {@link #getUsersByIds}, narrowed to the DTO. */
    @Override
    @Transactional(readOnly = true)
    public Map<UUID, UserSummaryResponse> getUserSummariesByIds(List<UUID> userIds) {
        return userRepository.findAllById(userIds).stream()
                .collect(Collectors.toMap(User::getId, user -> UserSummaryResponse.builder()
                        .id(user.getId())
                        .fullName(user.getFullName())
                        .avatarUrl(user.getAvatarUrl())
                        .build()));
    }

    /** {@inheritDoc} */
    @Override
    @Transactional(readOnly = true)
    public Set<UUID> getActiveUserIds(Collection<UUID> userIds) {
        if (userIds == null || userIds.isEmpty()) {
            return Set.of();
        }
        return new HashSet<>(userRepository.findActiveIdsByIdIn(userIds));
    }

    @Override
    @Transactional(readOnly = true)
    public Map<UUID, Long> getRegionIdsByUserIds(Collection<UUID> userIds) {
        if (userIds == null || userIds.isEmpty()) {
            return Map.of();
        }
        Map<UUID, Long> regions = new HashMap<>();
        userRepository.findRegionsByIdIn(userIds).forEach(row -> regions.put(row.userId(), row.regionId()));
        return regions;
    }

    /** {@inheritDoc} Takes the row lock {@link #updateProfile} takes when a region changes, so the two are serialised (A26). */
    @Override
    @Transactional
    public Long getRegionIdForUpdate(UUID userId) {
        return userRepository.findByIdForUpdate(userId).map(User::getRegionId).orElse(null);
    }

    @Override
    @Transactional(readOnly = true)
    public UserResponse getUserByEmail(String email) {
        if (isBlank(email)) {
            throw new ResourceNotFoundException("User", "email", email);
        }
        User user = userRepository.findByEmailAndIsActiveTrue(email)
                .orElseThrow(() -> new ResourceNotFoundException("User", "email", email));
        return toUserResponse(user);
    }

    @Override
    @Transactional(readOnly = true)
    public UserResponse getUserByUsername(String username) {
        User user = userRepository.findByUsernameAndIsActiveTrue(username)
                .orElseThrow(() -> new ResourceNotFoundException("User", "username", username));
        return toUserResponse(user);
    }

    /**
     * {@inheritDoc}
     *
     * <p>Cross-domain: calls {@code sport-api}'s active-only
     * {@link UserSportProfileService#getUserProfiles(UUID)} once and maps to sport ids. No
     * {@code sorted()} — {@code getUserProfiles} gives no order guarantee and the client sorts for
     * display; {@code distinct()} is defensive only (one profile per {@code (userId, sportId)} is
     * already enforced). Returns {@code activeSportIds = []} for a user with no active profiles.
     */
    @Override
    @Transactional(readOnly = true)
    public UserInfoResponse toPublicUserInfo(UserResponse user) {
        List<Long> activeSportIds = userSportProfileService.getUserProfiles(user.getId()).stream()
                .map(UserSportProfileResponse::getSportId)
                .distinct()
                .toList();
        return UserInfoResponse.of(user, activeSportIds);
    }

    @Override
    @Transactional
    public UserResponse updateProfile(UUID userId, UUID callerId, UpdateProfileRequest request) {
        if (!userId.equals(callerId)) {
            throw new ForbiddenException("USER_PROFILE_NOT_OWNED", "You can only update your own profile", null);
        }

        // U30: a request that changes a picture takes the row lock first. Two saves of one user that both replace the avatar would
        // otherwise read the same old media id, release it twice and leave the other save's picture attached with nothing pointing at
        // it. The second save waits here and then sees the first one's result. The active check is the same either way.
        // A26: a request that may change the region takes the same lock, so it runs one after the other with a new sport profile
        // copying this user's region onto its row (getRegionIdForUpdate); see applyGeoSelection.
        boolean picturesChange = request.getAvatarMediaId() != null || request.getCoverMediaId() != null
                || Boolean.TRUE.equals(request.getRemoveAvatar()) || Boolean.TRUE.equals(request.getRemoveCover())
                || request.getCountryId() != null || request.getRegionId() != null
                || Boolean.TRUE.equals(request.getClearCountry());
        User user = (picturesChange
                ? userRepository.findByIdForUpdate(userId).filter(found -> Boolean.TRUE.equals(found.getIsActive()))
                : userRepository.findByIdAndIsActiveTrue(userId))
                .orElseThrow(() -> new ResourceNotFoundException("User", "id", userId));

        // U32: a first name that is sent must not be blank (null still means "unchanged"). Checked before anything is
        // touched, after the ownership and active checks, so a refused request saves nothing. The value is not trimmed.
        if (request.getFirstName() != null && isBlank(request.getFirstName())) {
            throw new BadRequestException("FIRST_NAME_REQUIRED", "First name must not be blank", null);
        }
        // U33: the names and the username are stored trimmed (null still means "unchanged"). A username that is too short
        // once trimmed ("ab  " passes the DTO's length rule at 4) gets the same 400 the length rule gives.
        String newFirstName = trimOrNull(request.getFirstName());
        String newLastName = trimOrNull(request.getLastName());
        String newUsername = trimOrNull(request.getUsername());
        if (newUsername != null && newUsername.length() < MIN_USERNAME_LENGTH) {
            throw new BadRequestException("VALIDATION_FAILED", "Validation failed",
                    Map.<String, Object>of("fields", Map.of("username", "Username must be between 3 and 50 characters")));
        }

        // U30: both pictures are decided before any field is touched, so a refused one saves nothing.
        PictureEdit avatarEdit = resolvePicture(request.getAvatarMediaId(), request.getRemoveAvatar(), request.getAvatarUrl(),
                user.getAvatarUrl(), user.getAvatarMediaId());
        PictureEdit coverEdit = resolvePicture(request.getCoverMediaId(), request.getRemoveCover(), request.getCoverUrl(),
                user.getCoverUrl(), user.getCoverMediaId());

        // U16: validated first so a bad selection fails before any other field is touched.
        applyGeoSelection(user, request);
        // U20: same reasoning - validated before any field is touched, so a bad gender saves nothing.
        String resolvedGender = resolveGender(request.getGender());
        // U23/U25: same reasoning - the phone is classified and checked before any field is touched. null skips the field,
        // a blank value clears it. U34: a number that does not parse is refused with INVALID_PHONE_NUMBER (400) and saves
        // nothing, except the one the account already holds as INVALID (a legacy row from U25), re-sent unchanged, so such an
        // account can still save its other fields. A user with no email still cannot clear their only phone.
        boolean phoneProvided = request.getPhoneNumber() != null;
        PhoneNumbers.Classified resolvedPhone = null;
        if (phoneProvided) {
            resolvedPhone = PhoneNumbers.classify(request.getPhoneNumber());
            if (resolvedPhone != null && resolvedPhone.status() == PhoneStatus.INVALID) {
                boolean legacyResent = user.getPhoneStatus() == PhoneStatus.INVALID
                        && resolvedPhone.number().equals(user.getPhoneNumber());
                if (!legacyResent) {
                    throw PhoneNumbers.invalid();
                }
            } else if (resolvedPhone == null && isBlank(user.getEmail())) {
                throw new BadRequestException("IDENTIFIER_REQUIRED", "An account needs an email or a phone number", null);
            }
            if (resolvedPhone != null && resolvedPhone.status() == PhoneStatus.VALID
                    && !resolvedPhone.number().equals(user.getPhoneNumber())) {
                requirePhoneFree(resolvedPhone.number(), userId);
            }
        }

        // Captured before mutation so the publish below only fires when a field services/chat
        // actually displays (name/username/avatar) really changed — not on every profile save.
        String previousFirstName = user.getFirstName();
        String previousLastName = user.getLastName();
        String previousUsername = user.getUsername();
        String previousAvatarUrl = user.getAvatarUrl();

        if (newFirstName != null) {
            user.setFirstName(newFirstName);
        }
        if (newLastName != null) {
            user.setLastName(newLastName);
        }
        if (newUsername != null) {
            user.setUsername(newUsername);
        }
        if (phoneProvided) {
            applyPhone(user, resolvedPhone);
        }
        if (request.getDateOfBirth() != null) {
            user.setDateOfBirth(request.getDateOfBirth());
        }
        if (request.getGender() != null) {
            user.setGender(resolvedGender);
        }
        if (request.getBio() != null) {
            user.setBio(request.getBio());
        }
        applyPictures(user, userId, avatarEdit, coverEdit);
        if (request.getLocation() != null) {
            Point point = geometryFactory.createPoint(
                new Coordinate(request.getLocation().getLongitude(), request.getLocation().getLatitude())
            );
            user.setLocation(point);
        }
        if (request.getCity() != null) {
            user.setCity(request.getCity());
        }
        if (request.getHeightCm() != null) {
            if (request.getHeightCm() < 50 || request.getHeightCm() > 300) {
                throw new BadRequestException("HEIGHT_OUT_OF_RANGE", "heightCm must be between 50 and 300", Map.of("min", 50, "max", 300));
            }
            user.setHeightCm(request.getHeightCm());
        }
        if (request.getWeightKg() != null) {
            if (request.getWeightKg().compareTo(BigDecimal.valueOf(20)) < 0
                    || request.getWeightKg().compareTo(BigDecimal.valueOf(300)) > 0) {
                throw new BadRequestException("WEIGHT_OUT_OF_RANGE", "weightKg must be between 20 and 300", Map.of("min", 20, "max", 300));
            }
            user.setWeightKg(request.getWeightKg());
        }
        if (request.getShoeSizeMm() != null) {
            if (request.getShoeSizeMm() < 10 || request.getShoeSizeMm() > 500) {
                throw new BadRequestException("SHOE_SIZE_OUT_OF_RANGE", "shoeSizeMm must be between 10 and 500", Map.of("min", 10, "max", 500));
            }
            user.setShoeSizeMm(request.getShoeSizeMm());
        }

        User savedUser = saveUserFlushed(user);

        boolean displayableFieldChanged = !Objects.equals(previousFirstName, savedUser.getFirstName())
                || !Objects.equals(previousLastName, savedUser.getLastName())
                || !Objects.equals(previousUsername, savedUser.getUsername())
                || !Objects.equals(previousAvatarUrl, savedUser.getAvatarUrl());
        if (displayableFieldChanged) {
            publishDomainEvent("user.profile_updated", Map.of(
                    "user_id", userId.toString(),
                    "full_name", savedUser.getFullName(),
                    "username", savedUser.getUsername() != null ? savedUser.getUsername() : "",
                    "avatar_url", savedUser.getAvatarUrl() != null ? savedUser.getAvatarUrl() : ""));
        }

        log.info("Updated profile for user: {}", userId);
        return toUserResponse(savedUser);
    }

    /**
     * Soft delete ({@code isActive=false}). {@code findByIdForUpdate} takes an exclusive row lock held until the transaction
     * commits, so a concurrent re-activation or self-deactivation of the same user waits for this one and then observes
     * the new state instead of racing ahead on stale data (U12). No session call is made (A28): the per-request gate
     * refuses the user from the next request on, and a refresh ends the Keycloak session.
     */
    @Override
    @Transactional
    public void deleteUser(UUID userId) {
        User user = userRepository.findByIdForUpdate(userId)
                .orElseThrow(() -> new ResourceNotFoundException("User", "id", userId));
        deactivate(user);
        log.info("Soft deleted user: {}", userId);
    }

    /**
     * U22, U24: the caller deactivates their own account. Same row lock as {@link #deleteUser}; a deactivated caller gets
     * the same not-found as {@link #changePassword}. The caller is confirmed first (current password asked of Keycloak, or
     * the emailed code), and a failed confirmation leaves everything untouched. The lock is held across that check, which
     * can take a Keycloak round trip; it blocks only this one user's row.
     */
    @Override
    @Transactional
    public void deactivateOwnAccount(UUID userId, String currentPassword, String verificationCode) {
        User user = userRepository.findByIdForUpdate(userId)
                .filter(User::getIsActive)
                .orElseThrow(() -> new ResourceNotFoundException("User", "id", userId));

        accountConfirmation.confirm(userId, ConfirmationPurpose.DEACTIVATE, currentPassword, verificationCode);

        deactivate(user);
        log.info("User deactivated their own account: {}", userId);
    }

    /**
     * U24: emails the caller a confirmation code for {@code purpose}, in their language (stored preference, else their
     * country's, else English). Not transactional: it writes only to Redis and hands the email to the async sender.
     */
    @Override
    public ConfirmationCodeResponse sendConfirmationCode(UUID userId, ConfirmationPurpose purpose) {
        User user = userRepository.findByIdAndIsActiveTrue(userId)
                .orElseThrow(() -> new ResourceNotFoundException("User", "id", userId));
        if (purpose == ConfirmationPurpose.NEW_EMAIL) {
            // Mailed to the address being proven, by sendNewEmailCode only; here it would go to the current address.
            throw new BadRequestException("VALIDATION_FAILED", "This code is requested with the new email address",
                    Map.of("fields", Map.of("purpose", "must not be NEW_EMAIL")));
        }
        return accountConfirmation.sendCode(userId, user.getEmail(), purpose, findPreferredLanguageCode(userId));
    }

    /**
     * {@inheritDoc}
     *
     * <p>Flow: the caller is checked active; the address is trimmed and lowercased; the same address as the current one is
     * refused, then an address another account holds ({@code users} table and Keycloak by the A35 key); only then is the code
     * bound to that exact address and mailed to it. Not transactional: Redis, Keycloak and the async sender only.
     */
    @Override
    public ConfirmationCodeResponse sendNewEmailCode(UUID userId, String newEmail) {
        User user = userRepository.findByIdAndIsActiveTrue(userId)
                .orElseThrow(() -> new ResourceNotFoundException("User", "id", userId));
        String address = lowercaseAddress(newEmail);
        requireNewAddress(user, address);
        return accountConfirmation.sendNewEmailCode(userId, address, findPreferredLanguageCode(userId));
    }

    /**
     * {@inheritDoc}
     *
     * <p>Flow, under the user's row lock: active check; same-address check; the caller's proof (password or the
     * {@code CHANGE_EMAIL} code); the new mailbox's code; the duplicate check again (it may have been taken since the code was
     * sent); then Keycloak is changed first (the step that can be refused) and the database copy follows, with the Google
     * avatar cleared. If the database write fails after Keycloak changed, the account holds the new address in Keycloak
     * only; nothing is rolled back there, and the same change repeated (a new code to the new address) completes it,
     * because the user's own account is never a duplicate of itself. Pending codes and the cooldown are dropped last.
     */
    @Override
    @Transactional
    public void changeEmail(UUID userId, ChangeEmailRequest request) {
        User user = userRepository.findByIdForUpdate(userId)
                .filter(User::getIsActive)
                .orElseThrow(() -> new ResourceNotFoundException("User", "id", userId));
        String address = lowercaseAddress(request.getNewEmail());
        if (isCurrentMailbox(user, address)) {
            throw new BadRequestException("NEW_EMAIL_SAME_AS_CURRENT", "This is already the email address of the account", null);
        }

        // Both proofs are checked, not spent: a refusal below must not cost the user a code they typed correctly. Success
        // spends them all (purgeAfterEmailChange).
        accountConfirmation.check(userId, ConfirmationPurpose.CHANGE_EMAIL, request.getCurrentPassword(), request.getVerificationCode());
        accountConfirmation.checkNewEmail(userId, address, request.getNewEmailCode());
        try {
            requireNewAddress(user, address);
            accountConfirmation.replaceEmailInKeycloak(userId, address);
        } catch (ConflictException e) {
            // The address is taken (now, or by a race): its code is useless, the user must pick and verify another address.
            // The caller's own proof stays valid for that second attempt.
            accountConfirmation.discardNewEmailCode(userId);
            throw e;
        }

        user.setEmail(address);
        user.setIsEmailVerified(true);
        boolean googleAvatarCleared = isGoogleImageUrl(user.getAvatarUrl());
        if (googleAvatarCleared) {
            user.setAvatarUrl(null);
        }
        // Unlinked from Google: a later Google sign-in on the new address may use the picture again (A36's once-only flag).
        user.setGoogleAvatarCheckedAt(null);
        try {
            userRepository.saveAndFlush(user);
        } catch (RuntimeException e) {
            log.error("Keycloak holds the new email of user {} but the database copy could not be written; repeating the change completes it", userId, e);
            throw e;
        }
        if (googleAvatarCleared) {
            publishDomainEvent("user.profile_updated", Map.of(
                    "user_id", userId.toString(),
                    "full_name", user.getFullName(),
                    "username", user.getUsername() != null ? user.getUsername() : "",
                    "avatar_url", ""));
        }
        accountConfirmation.purgeAfterEmailChange(userId);
        accessStateCache.evictAfterCommit(userId);
        log.info("User {} changed their email address", userId);
    }

    /** Trimmed and lowercased, the form Keycloak stores and {@code users.email} holds; the bean validation already ran. */
    private static String lowercaseAddress(String raw) {
        if (raw == null || raw.isBlank()) {
            throw new BadRequestException("VALIDATION_FAILED", "New email is required",
                    Map.of("fields", Map.of("newEmail", "New email is required")));
        }
        return raw.trim().toLowerCase(Locale.ROOT);
    }

    /**
     * ACCOUNT-7: whether {@code address} is the account's own mailbox by the A35 key, which covers the identical address
     * (the key lowercases every domain) and a re-spelling of it (dots or {@code +tag} on a Gmail address,
     * {@code googlemail.com}). Such a "change" would send a code to the mailbox the account already has and still unlink
     * Google. An account with no email (phone only) has no mailbox to match.
     */
    private boolean isCurrentMailbox(User user, String address) {
        String current = user.getEmail();
        return current != null && accountConfirmation.isSameMailbox(current, address);
    }

    /** The address must differ from the caller's own mailbox and be held by nobody else, in the database or in Keycloak. */
    private void requireNewAddress(User user, String address) {
        if (isCurrentMailbox(user, address)) {
            throw new BadRequestException("NEW_EMAIL_SAME_AS_CURRENT", "This is already the email address of the account", null);
        }
        if (userRepository.existsByEmail(address) || accountConfirmation.isEmailRegisteredElsewhere(user.getId(), address)) {
            throw new ConflictException("EMAIL_ALREADY_REGISTERED", "This email address is already registered", null);
        }
    }

    /**
     * {@inheritDoc}
     *
     * <p>Keycloak is asked first whether the email is already verified (a link opened in another tab, or the user's
     * first Google sign-in), because the app's copy only follows at sign-in and refresh: if it is, the copy is updated and
     * nothing is sent. Otherwise one mail per resend interval. Not transactional: Keycloak and Redis are the only
     * resources besides the single write in {@link #markEmailVerified}.
     */
    @Override
    public EmailVerificationResponse sendEmailVerification(UUID userId) {
        User user = userRepository.findByIdAndIsActiveTrue(userId)
                .orElseThrow(() -> new ResourceNotFoundException("User", "id", userId));
        if (isBlank(user.getEmail())) {
            throw new BadRequestException("VERIFICATION_EMAIL_UNAVAILABLE", "This account has no email to verify", null);
        }
        if (accountConfirmation.isEmailVerifiedInKeycloak(userId)) {
            markEmailVerified(userId);
            return EmailVerificationResponse.builder().alreadyVerified(true).resendAfterSeconds(0).build();
        }
        long wait = accountConfirmation.sendVerificationEmail(userId, user.getEmail());
        return EmailVerificationResponse.builder().alreadyVerified(false).resendAfterSeconds(wait).build();
    }

    @Override
    @Transactional
    public void markEmailVerified(UUID userId) {
        userRepository.findByIdAndIsActiveTrue(userId)
                .filter(user -> !Boolean.TRUE.equals(user.getIsEmailVerified()))
                .ifPresent(user -> {
                    user.setIsEmailVerified(true);
                    userRepository.save(user);
                });
    }

    /**
     * Flips {@code isActive} off; the caller already holds the row lock. No session call is needed (A28): the per-request
     * gate refuses the user from the next request on, and a refresh ends the Keycloak session (A25, A26).
     */
    private void deactivate(User user) {
        user.setIsActive(false);
        userRepository.save(user);
        accessStateCache.evictAfterCommit(user.getId());
    }

    @Override
    @Transactional(readOnly = true)
    public boolean existsByEmail(String email) {
        return !isBlank(email) && userRepository.existsByEmail(email);
    }

    /**
     * {@inheritDoc}
     *
     * <p>Flow: one query for the stored preferences, one for the users that have none, one reference lookup for their
     * countries; every candidate language is then checked once per distinct code, not once per user.
     */
    @Override
    @Transactional(readOnly = true)
    public Map<UUID, String> findPreferredLanguageCodes(Collection<UUID> userIds) {
        if (userIds.isEmpty()) {
            return Map.of();
        }
        Map<UUID, String> candidates = new HashMap<>();
        userPreferenceRepository.findByUserIdIn(userIds)
                .forEach(preference -> candidates.put(preference.getUserId(), preference.getLanguage()));
        Map<UUID, User> usersWithoutPreference = userRepository
                .findAllById(userIds.stream().filter(id -> !candidates.containsKey(id)).collect(Collectors.toList()))
                .stream()
                .collect(Collectors.toMap(User::getId, user -> user));
        Set<Long> countryIds = usersWithoutPreference.values().stream()
                .map(User::getCountryId)
                .filter(Objects::nonNull)
                .collect(Collectors.toSet());
        Map<Long, CountryResponse> countriesById = countryIds.isEmpty()
                ? Map.of()
                : referenceService.getCountriesByIds(countryIds);
        usersWithoutPreference.forEach((id, user) -> {
            CountryResponse country = user.getCountryId() == null ? null : countriesById.get(user.getCountryId());
            if (country != null && country.getDefaultLanguageCode() != null) {
                candidates.put(id, country.getDefaultLanguageCode());
            }
        });
        Map<String, Boolean> activeByCode = new HashMap<>();
        Map<UUID, String> result = new HashMap<>();
        candidates.forEach((id, code) -> {
            if (code != null && activeByCode.computeIfAbsent(code, referenceService::isActiveLanguage)) {
                result.put(id, code);
            }
        });
        return result;
    }

    @Override
    @Transactional(readOnly = true)
    public Optional<String> findPreferredLanguageCode(UUID userId) {
        Optional<String> stored = userPreferenceRepository.findByUserId(userId)
                .map(UserPreference::getLanguage)
                .filter(referenceService::isActiveLanguage);
        if (stored.isPresent()) {
            return stored;
        }
        return userRepository.findById(userId)
                .map(User::getCountryId)
                .map(countryId -> referenceService.getCountriesByIds(List.of(countryId)).get(countryId))
                .map(CountryResponse::getDefaultLanguageCode)
                .filter(referenceService::isActiveLanguage);
    }

    @Override
    @Transactional(readOnly = true)
    public boolean existsByUsername(String username) {
        return userRepository.existsByUsername(username);
    }

    /** U33: {@code value} without whitespace at either end, or {@code null} when it is null (a blank one becomes {@code ""}). */
    private static String trimOrNull(String value) {
        return value == null ? null : value.trim();
    }

    private static boolean isBlank(String value) {
        return value == null || value.isBlank();
    }

    /**
     * U25: writes a classified phone (or clears it). Re-sending the number the user already has keeps a VERIFIED status;
     * any other change is only as trusted as its own classification, because a changed number was never proven.
     */
    private static void applyPhone(User user, PhoneNumbers.Classified phone) {
        if (phone == null) {
            user.setPhoneNumber(null);
            user.setPhoneStatus(null);
            return;
        }
        boolean sameVerified = user.getPhoneStatus() == PhoneStatus.VERIFIED
                && phone.status() == PhoneStatus.VALID
                && phone.number().equals(user.getPhoneNumber());
        user.setPhoneNumber(phone.number());
        user.setPhoneStatus(sameVerified ? PhoneStatus.VERIFIED : phone.status());
    }

    /**
     * U23: fails with {@code PHONE_ALREADY_USED} (409) when another account already holds this E.164 number.
     * A {@code null} phone is always free. {@code excludeUserId} lets a profile update re-send the caller's own number.
     */
    private void requirePhoneFree(String phone, UUID excludeUserId) {
        if (phone == null) {
            return;
        }
        boolean taken = excludeUserId == null
                ? userRepository.existsByPhoneNumber(phone)
                : userRepository.existsByPhoneNumberAndIdNot(phone, excludeUserId);
        if (taken) {
            throw phoneAlreadyUsed();
        }
    }

    private static ConflictException emailAlreadyRegistered() {
        return new ConflictException("EMAIL_ALREADY_REGISTERED", "Email already registered", null);
    }

    private static ConflictException phoneAlreadyUsed() {
        return new ConflictException("PHONE_ALREADY_USED", "This phone number is already used by another account", null);
    }

    /**
     * U23: saves and flushes inside the caller's transaction so a unique-constraint race on {@code phone_number}
     * (two requests passing {@link #requirePhoneFree} together) surfaces here as {@code PHONE_ALREADY_USED}, not as a
     * 500 at commit time. Any other integrity violation is rethrown unchanged.
     */
    private User saveUserFlushed(User user) {
        try {
            User saved = userRepository.save(user);
            userRepository.flush();
            return saved;
        } catch (DataIntegrityViolationException e) {
            Throwable root = e.getMostSpecificCause();
            String detail = root != null && root.getMessage() != null ? root.getMessage().toLowerCase() : "";
            if (detail.contains("uq_users_phone_number")) {
                throw phoneAlreadyUsed();
            }
            if (detail.contains("email")) {
                throw emailAlreadyRegistered();
            }
            throw e;
        }
    }

    /**
     * U20: validates the {@code gender} part of a profile update. Callers apply the result only when the request's
     * gender is non-null ({@code null} = skip).
     *
     * @param requested the raw {@code UpdateProfileRequest.gender}
     * @return the {@link Gender} name to store; {@code null} for the empty string (clear) or for a {@code null}
     *         request (nothing to store)
     * @throws BadRequestException if non-empty and not exactly one of {@link Gender}'s names (case-sensitive)
     */
    private String resolveGender(String requested) {
        if (requested == null || requested.isEmpty()) {
            return null;
        }
        return Gender.fromWire(requested)
                .map(Gender::name)
                .orElseThrow(() -> new BadRequestException("GENDER_INVALID", "gender must be one of: MALE, FEMALE", Map.of("allowed", List.of("MALE", "FEMALE"))));
    }

    /**
     * U16: applies the country/region part of a profile update. Nothing to do unless the request names a country
     * or a region. A present {@code countryId} makes {@code regionId} <em>replace</em> the stored region (absent =
     * cleared); a lone {@code regionId} is validated against the stored country; U35: {@code clearCountry} clears country, region
     * and location. The rules themselves live in
     * {@link ReferenceService#requireValidSelection}, which throws {@code BadRequestException}.
     */
    private void applyGeoSelection(User user, UpdateProfileRequest request) {
        if (Boolean.TRUE.equals(request.getClearCountry())) {
            // U35: an explicit clear; naming a country, a region or a location in the same request is a conflict.
            if (request.getCountryId() != null || request.getRegionId() != null || request.getLocation() != null) {
                throw new BadRequestException("COUNTRY_CHANGE_CONFLICT",
                        "Send either a country, a region or a location, or the clear flag, not both", null);
            }
            Long previousRegionId = user.getRegionId();
            user.setCountryId(null);
            user.setRegionId(null);
            user.setLocation(null);
            user.setCountry(null); // the old free-text country (U16) would otherwise show as the country again
            syncProfileRegion(user, previousRegionId);
            return;
        }
        if (request.getCountryId() == null && request.getRegionId() == null) {
            return;
        }
        Long countryId = request.getCountryId() != null ? request.getCountryId() : user.getCountryId();
        referenceService.requireValidSelection(countryId, request.getRegionId());
        Long previousRegionId = user.getRegionId();
        user.setCountryId(countryId);
        user.setRegionId(request.getRegionId());
        syncProfileRegion(user, previousRegionId);
    }

    /**
     * A26: copies a changed region onto the user's sport profile rows, in this same transaction (the region change and the copy
     * commit or roll back together, so the per-region count never drifts). Nothing is written when the region did not change.
     * {@code updateProfile} holds the user's row lock here (it takes it for any geo change), the lock a new profile's
     * {@code getRegionIdForUpdate} waits on.
     */
    private void syncProfileRegion(User user, Long previousRegionId) {
        if (Objects.equals(previousRegionId, user.getRegionId())) {
            return;
        }
        int rows = userSportProfileService.updateRegionForUser(user.getId(), user.getRegionId());
        log.info("Region of user {} changed {} -> {}: {} sport profile row(s) updated", user.getId(), previousRegionId,
                user.getRegionId(), rows);
    }

    /** {@inheritDoc} Takes the row lock {@link #deleteUser} takes, so a re-activation cannot interleave with a deactivation. */
    @Override
    @Transactional
    public UserResponse reactivateUser(UUID userId) {
        User user = userRepository.findByIdForUpdate(userId)
                .orElseThrow(() -> new ResourceNotFoundException("User", "id", userId));
        if (!user.getIsActive()) {
            user.setIsActive(true);
            userRepository.save(user);
            accessStateCache.evictAfterCommit(user.getId());
            log.info("Re-activated user: {}", user.getId());
        }
        return toUserResponse(user);
    }

    /** What one request does to one picture (avatar or cover): nothing, a new uploaded picture, or removal. */
    private record PictureEdit(PictureAction action, UUID mediaId) {
        static final PictureEdit NONE = new PictureEdit(PictureAction.NONE, null);
    }

    private enum PictureAction { NONE, SET, REMOVE }

    /**
     * U30: decides what a request does to one picture, before anything is changed. A {@code mediaId} together with the remove flag is
     * {@code MEDIA_CHANGE_CONFLICT}; a raw URL is accepted only when it equals the stored one (a blank stored value equals ""), so an
     * edit that does not touch the picture can echo it. The stored media id again is nothing to do (claiming it would fail as already
     * used). Removing a picture that is not there is nothing to do.
     */
    private PictureEdit resolvePicture(UUID mediaId, Boolean remove, String rawUrl, String storedUrl, UUID storedMediaId) {
        boolean removing = Boolean.TRUE.equals(remove);
        if (mediaId != null && removing) {
            throw new BadRequestException("MEDIA_CHANGE_CONFLICT", "Send either a new picture or the remove flag, not both", null);
        }
        if (rawUrl != null && !Objects.toString(storedUrl, "").equals(rawUrl)) {
            throw new BadRequestException("MEDIA_RAW_URL_NOT_ALLOWED",
                    "A picture is set by uploading it, not by sending a URL", null);
        }
        if (mediaId != null) {
            return mediaId.equals(storedMediaId) ? PictureEdit.NONE : new PictureEdit(PictureAction.SET, mediaId);
        }
        if (removing && (storedMediaId != null || !isBlank(storedUrl))) {
            return new PictureEdit(PictureAction.REMOVE, null);
        }
        return PictureEdit.NONE;
    }

    /**
     * U30: applies the two decided picture edits. A new picture is claimed for the caller (it must be theirs, confirmed and unused),
     * the previous uploaded picture of that field is released, and the public CDN URL of the new one is stored with its id; both
     * URLs come from one {@code getUrls} call. A removal releases the previous uploaded picture and clears the id and the URL (a
     * Google or legacy URL has no media id, only the URL goes). {@code claim} and {@code release} join this transaction, so a
     * failure anywhere in the save undoes them with it.
     */
    private void applyPictures(User user, UUID userId, PictureEdit avatar, PictureEdit cover) {
        List<UUID> claimed = new ArrayList<>(2);
        if (avatar.action() == PictureAction.SET) {
            mediaService.claim(avatar.mediaId(), userId, MediaPurpose.USER_AVATAR);
            claimed.add(avatar.mediaId());
        }
        if (cover.action() == PictureAction.SET) {
            mediaService.claim(cover.mediaId(), userId, MediaPurpose.USER_COVER);
            claimed.add(cover.mediaId());
        }
        Map<UUID, String> urls = claimed.isEmpty() ? Map.of() : mediaService.getUrls(claimed);
        if (avatar.action() != PictureAction.NONE) {
            releaseIfUploaded(user.getAvatarMediaId());
            user.setAvatarMediaId(avatar.mediaId());
            user.setAvatarUrl(avatar.action() == PictureAction.SET ? urlOf(urls, avatar.mediaId()) : null);
        }
        if (cover.action() != PictureAction.NONE) {
            releaseIfUploaded(user.getCoverMediaId());
            user.setCoverMediaId(cover.mediaId());
            user.setCoverUrl(cover.action() == PictureAction.SET ? urlOf(urls, cover.mediaId()) : null);
        }
    }

    private void releaseIfUploaded(UUID previousMediaId) {
        if (previousMediaId != null) {
            mediaService.release(previousMediaId);
        }
    }

    /** The claim just succeeded, so a missing URL is a bug in the media module, not a user error. */
    private static String urlOf(Map<UUID, String> urls, UUID mediaId) {
        String url = urls.get(mediaId);
        if (url == null) {
            throw new IllegalStateException("No URL for the claimed picture " + mediaId);
        }
        return url;
    }

    /**
     * {@inheritDoc}
     *
     * <p>Flow: the row lock serialises two first sign-ins of one user, so only one of them sees an unset flag. The flag is
     * set in every case, then the avatar is filled when it is empty and the picture is acceptable. A change reaches the
     * chat service as the usual {@code user.profile_updated} event.
     */
    @Override
    @Transactional
    public UserResponse applyGoogleAvatarOnce(UUID userId, String pictureUrl) {
        User user = userRepository.findByIdForUpdate(userId)
                .orElseThrow(() -> new ResourceNotFoundException("User", "id", userId));
        if (user.getGoogleAvatarCheckedAt() != null) {
            return toUserResponse(user);
        }
        user.setGoogleAvatarCheckedAt(Instant.now());
        boolean fill = isBlank(user.getAvatarUrl()) && isGoogleImageUrl(pictureUrl);
        if (fill) {
            user.setAvatarUrl(pictureUrl.trim());
        }
        User saved = userRepository.save(user);
        if (fill) {
            publishDomainEvent("user.profile_updated", Map.of(
                    "user_id", userId.toString(),
                    "full_name", saved.getFullName(),
                    "username", saved.getUsername() != null ? saved.getUsername() : "",
                    "avatar_url", saved.getAvatarUrl()));
            log.info("Used the Google picture as the avatar of user {}", userId);
        }
        return toUserResponse(saved);
    }

    /** A36: https, a Google image host (googleusercontent.com or a subdomain, no port or credentials), within the column. */
    static boolean isGoogleImageUrl(String url) {
        if (url == null || url.isBlank() || url.length() > 500) {
            return false;
        }
        try {
            URI uri = new URI(url.trim());
            String host = uri.getHost();
            return "https".equals(uri.getScheme()) && uri.getUserInfo() == null && uri.getPort() == -1 && host != null
                    && (host.equals("googleusercontent.com") || host.endsWith(".googleusercontent.com"));
        } catch (URISyntaxException e) {
            return false;
        }
    }

    /**
     * {@inheritDoc}
     *
     * <p>Flow: the per-subject advisory lock is taken first (a concurrent first sign-in of the same subject waits there
     * and then finds the row); an existing row wins (returned untouched); otherwise the identifier rules apply
     * (email or phone, phone normalised and free), the email must be free, and the row is saved and flushed inside this
     * transaction so a lost race surfaces here as a {@code DataIntegrityViolationException} (primary key) or a coded
     * 409 (email, phone) instead of at commit time.
     */
    @Override
    @Transactional
    public ProvisionedUser provisionExternalUser(ExternalIdentity identity) {
        provisioningLock.acquire(identity.getId());
        Optional<User> existing = userRepository.findById(identity.getId());
        if (existing.isPresent()) {
            return new ProvisionedUser(toUserResponse(existing.get()), false);
        }

        // U25: the Keycloak account already exists, so a phone that does not parse cannot be refused (a 400 would lock the
        // user out of the app for good). It is stored as typed with status INVALID; the client shows a hint in Account Settings.
        PhoneNumbers.Classified phone = PhoneNumbers.classify(identity.getPhoneNumber());
        boolean usablePhone = phone != null && phone.status() != PhoneStatus.INVALID;
        String email = isBlank(identity.getEmail()) ? null : identity.getEmail().trim();
        if (email == null && !usablePhone) {
            throw new BadRequestException("IDENTIFIER_REQUIRED", "An email or a phone number is required", null);
        }
        if (email != null && userRepository.existsByEmail(email)) {
            throw emailAlreadyRegistered();
        }
        if (usablePhone) {
            requirePhoneFree(phone.number(), null);
        }

        String firstName = blankToNull(identity.getFirstName());
        String lastName = blankToNull(identity.getLastName());
        if (firstName == null && lastName == null && !isBlank(identity.getFullName())) {
            String[] parts = identity.getFullName().trim().split("\\s+", 2);
            firstName = parts[0];
            lastName = parts.length > 1 ? parts[1] : null;
        }

        // A32: the register page's country / region / location, untrusted: a bad value is dropped, never a failure.
        Long[] zone = usableZone(identity);

        User user = User.builder()
                .id(identity.getId())
                .email(email)
                .firstName(firstName)
                .lastName(lastName)
                .username(availableUsername(identity.getUsername(), identity.getId()))
                .phoneNumber(phone == null ? null : phone.number())
                .phoneStatus(phone == null ? null : phone.status())
                .countryId(zone[0])
                .regionId(zone[1])
                .location(usableLocation(identity))
                .isEmailVerified(identity.isEmailVerified())
                .isActive(true)
                .build();
        // A37: no role is attached here any more. Roles live in Keycloak (the realm default role USER is what every new
        // account holds) and reach the backend in the access token.

        User saved = saveUserFlushed(user);
        String language = resolveActiveLanguage(identity.getLanguageCode());
        if (language != null) {
            userPreferenceRepository.save(UserPreference.builder().userId(saved.getId()).language(language).build());
        }
        log.info("Provisioned user {} from the identity provider", saved.getId());
        return new ProvisionedUser(toUserResponse(saved), true);
    }

    /**
     * A32: the {@code [countryId, regionId]} of {@code identity} that may be stored, {@code null} for a part that may not.
     *
     * <p>The claims come from the Keycloak register page, where the account already exists by the time they arrive, so a
     * bad value cannot be rejected the way {@link #createUser} rejects one (a 400 would strand a signed-up user). The
     * rule keeps what is valid: an unknown or inactive country drops both; a valid country with an unknown, inactive or
     * foreign region keeps the country; a region without a country is dropped. Uses
     * {@link ReferenceService#isValidSelection}, not the throwing form: a caught exception from the reference service's
     * transactional proxy would still mark this transaction rollback-only. The client opens its profile-completion
     * dialog for a user left without a country (AUTH-16), which is how the user learns of a drop.
     */
    private Long[] usableZone(ExternalIdentity identity) {
        Long countryId = identity.getCountryId();
        Long regionId = identity.getRegionId();
        if (countryId == null) {
            if (regionId != null) {
                log.info("Ignored a region claim without a country for subject {}", identity.getId());
            }
            return new Long[] {null, null};
        }
        if (!referenceService.isValidSelection(countryId, null)) {
            log.info("Ignored an unknown or inactive country claim for subject {}", identity.getId());
            return new Long[] {null, null};
        }
        if (regionId != null && !referenceService.isValidSelection(countryId, regionId)) {
            log.info("Ignored a region claim not valid for its country for subject {}", identity.getId());
            regionId = null;
        }
        return new Long[] {countryId, regionId};
    }

    /** A32: the claimed location as a WGS 84 point (X = longitude), only when both coordinates are present and in range. */
    private Point usableLocation(ExternalIdentity identity) {
        Double latitude = identity.getLatitude();
        Double longitude = identity.getLongitude();
        if (latitude == null && longitude == null) {
            return null;
        }
        if (latitude == null || longitude == null
                || latitude < -90 || latitude > 90 || longitude < -180 || longitude > 180) {
            log.info("Ignored an incomplete or out-of-range location claim for subject {}", identity.getId());
            return null;
        }
        return geometryFactory.createPoint(new Coordinate(longitude, latitude));
    }

    private static String blankToNull(String value) {
        return isBlank(value) ? null : value.trim();
    }

    /**
     * The wanted username cut to the column size, or with the subject's first characters appended when it is taken;
     * null if none was given. A value containing '@' or that is a phone number is treated as none: the realm's username is the
     * identifier the user registered with (A27: the email, or the E.164 phone of a phone-only account), so the
     * token's {@code preferred_username} can be either, and {@code users.username} is shown to other users.
     */
    private String availableUsername(String wanted, UUID id) {
        String base = blankToNull(wanted);
        if (base == null || base.contains("@") || PhoneNumbers.classify(base).status() == PhoneStatus.VALID) {
            return null;
        }
        if (base.length() > USERNAME_MAX) {
            base = base.substring(0, USERNAME_MAX);
        }
        if (!userRepository.existsByUsername(base)) {
            return base;
        }
        String suffix = "-" + id.toString().substring(0, 6);
        return base.substring(0, Math.min(base.length(), USERNAME_MAX - suffix.length())) + suffix;
    }

    /** {@code vi} or {@code vi-VN} to an active language code, else null (the preference is optional). */
    private String resolveActiveLanguage(String locale) {
        String code = blankToNull(locale);
        if (code == null) {
            return null;
        }
        if (referenceService.isActiveLanguage(code)) {
            return code;
        }
        int dash = code.indexOf('-');
        String primary = dash > 0 ? code.substring(0, dash) : null;
        return primary != null && referenceService.isActiveLanguage(primary) ? primary : null;
    }

    @Override
    public Optional<UserAccessState> getAccessState(UUID userId) {
        Optional<UserAccessState> cached = accessStateCache.get(userId);
        if (cached.isPresent()) {
            return cached;
        }
        Optional<UserAccessState> loaded = userRepository.findById(userId).map(user -> new UserAccessState(
                Boolean.TRUE.equals(user.getIsActive())));
        loaded.ifPresent(state -> accessStateCache.put(userId, state));
        return loaded;
    }

    @Override
    @Transactional
    public void updateLastLogin(UUID userId) {
        User user = userRepository.findById(userId)
                .orElseThrow(() -> new ResourceNotFoundException("User", "id", userId));
        user.setLastLoginAt(Instant.now());
        userRepository.save(user);
    }

    /**
     * U24: confirms the caller (current password asked of Keycloak, or the emailed code), then sets the new password in
     * Keycloak through its admin API. Nothing is stored here: the backend keeps no password. Not transactional, there is
     * no database write.
     */
    @Override
    public void changePassword(UUID userId, String currentPassword, String verificationCode, String newPassword) {
        userRepository.findByIdAndIsActiveTrue(userId)
                .orElseThrow(() -> new ResourceNotFoundException("User", "id", userId));

        accountConfirmation.confirm(userId, ConfirmationPurpose.CHANGE_PASSWORD, currentPassword, verificationCode);

        keycloakCredentials.setPassword(userId, newPassword);
        log.info("Changed password for user: {}", userId);
    }

    @Override
    @Transactional(readOnly = true)
    public Page<UserSearchResponse> searchUsers(UUID callerId, String keyword, Pageable pageable) {
        if (keyword == null || keyword.trim().length() < 2) {
            throw new BadRequestException("SEARCH_KEYWORD_TOO_SHORT", "Search keyword must be at least 2 characters", Map.of("min", 2));
        }

        // SESSION-GL-64: the app's one name rule (first/last name, word-start, accent-insensitive), see UserNameSearch.
        Page<User> users = userRepository.searchAll(callerId, keyword.trim(), pageable);

        Set<UUID> friendIds = new HashSet<>(userFriendService.getAcceptedFriendIds(callerId));
        Set<UUID> pendingSentTo = userFriendService.getPendingSentRequests(callerId).stream()
                .map(FriendRequestResponse::getReceiverId)
                .collect(Collectors.toSet());
        Set<UUID> pendingReceivedFrom = userFriendService.getPendingReceivedRequests(callerId).stream()
                .map(FriendRequestResponse::getSenderId)
                .collect(Collectors.toSet());

        // U16: resolve every country name on the page with ONE reference lookup, before the per-row map (N+1 rule).
        GeoNames geoNames = resolveGeoNames(users.getContent());

        return users.map(user -> UserSearchResponse.builder()
                .id(user.getId())
                .fullName(buildFullName(user))
                .username(user.getUsername())
                .avatarUrl(user.getAvatarUrl())
                .city(user.getCity())
                .country(geoNames.countryName(user))
                .friendshipStatus(resolveFriendshipStatus(user.getId(), friendIds, pendingSentTo, pendingReceivedFrom))
                .build());
    }

    /** SESSION-GL-64: the hard ceiling of {@link #searchUserSummaries}, whatever size a caller asks for. */
    private static final int MAX_SUMMARY_SEARCH_SIZE = 100;

    @Override
    @Transactional(readOnly = true)
    public List<UserSummaryResponse> searchUserSummaries(Collection<UUID> scopeIds, String query, int size) {
        if (scopeIds == null || scopeIds.isEmpty() || size <= 0) {
            return List.of();
        }
        return userRepository.searchInScope(scopeIds, query, Math.min(size, MAX_SUMMARY_SEARCH_SIZE)).stream()
                .map(user -> UserSummaryResponse.builder()
                        .id(user.getId())
                        .fullName(searchDisplayName(user))
                        .avatarUrl(user.getAvatarUrl())
                        .build())
                .toList();
    }

    /** First and last name only (the search never returns a user with neither): a username, email or phone is not a name. */
    private static String searchDisplayName(User user) {
        String first = user.getFirstName() == null ? "" : user.getFirstName().trim();
        String last = user.getLastName() == null ? "" : user.getLastName().trim();
        return (first + " " + last).trim();
    }

    private UserFriendshipStatus resolveFriendshipStatus(
            UUID targetUserId, Set<UUID> friendIds, Set<UUID> pendingSentTo, Set<UUID> pendingReceivedFrom) {
        if (friendIds.contains(targetUserId)) {
            return UserFriendshipStatus.FRIENDS;
        }
        if (pendingSentTo.contains(targetUserId)) {
            return UserFriendshipStatus.PENDING_SENT;
        }
        if (pendingReceivedFrom.contains(targetUserId)) {
            return UserFriendshipStatus.PENDING_RECEIVED;
        }
        return UserFriendshipStatus.NONE;
    }

    private String buildFullName(User user) {
        String name = DisplayName.ofNames(user.getFirstName(), user.getLastName());
        if (name != null) {
            return name;
        }
        return user.getUsername() != null ? user.getUsername() : "Unknown";
    }

    /**
     * Country / region display names for a set of users, resolved from the reference domain. {@link #NONE} is
     * the "do not resolve" instance used by {@link #getUsersByIds}. The fallback is the legacy free text, so a user
     * whose text matched no country row (or who has not linked one) still shows what they typed.
     */
    private record GeoNames(Map<Long, CountryResponse> countries, Map<Long, RegionResponse> regions) {

        static final GeoNames NONE = new GeoNames(Map.of(), Map.of());

        /** Linked country's English name, else the legacy text, else {@code null}. */
        String countryName(User user) {
            CountryResponse country = user.getCountryId() != null ? countries.get(user.getCountryId()) : null;
            return country != null ? country.getName() : user.getCountry();
        }

        String regionName(User user) {
            RegionResponse region = user.getRegionId() != null ? regions.get(user.getRegionId()) : null;
            return region != null ? region.getName() : null;
        }
    }

    /**
     * One {@code getCountriesByIds} and one {@code getRegionsByIds} call for all the users, however many — and no
     * call at all when none has a link. The batch lookups include deactivated rows, so a user still shows the name
     * of a since-deactivated country or region.
     */
    private GeoNames resolveGeoNames(Collection<User> users) {
        Set<Long> countryIds = users.stream().map(User::getCountryId).filter(Objects::nonNull).collect(Collectors.toSet());
        Set<Long> regionIds = users.stream().map(User::getRegionId).filter(Objects::nonNull).collect(Collectors.toSet());
        if (countryIds.isEmpty() && regionIds.isEmpty()) {
            return GeoNames.NONE;
        }
        return new GeoNames(
                countryIds.isEmpty() ? Map.of() : referenceService.getCountriesByIds(countryIds),
                regionIds.isEmpty() ? Map.of() : referenceService.getRegionsByIds(regionIds));
    }

    /** Single-user mapping: resolves the names (at most two reference lookups). */
    private UserResponse toUserResponse(User user) {
        return toUserResponse(user, resolveGeoNames(List.of(user)));
    }

    private UserResponse toUserResponse(User user, GeoNames geoNames) {
        return UserResponse.builder()
                .id(user.getId())
                .email(user.getEmail())
                .firstName(user.getFirstName())
                .lastName(user.getLastName())
                .username(user.getUsername())
                .phoneNumber(user.getPhoneNumber())
                .phoneStatus(user.getPhoneStatus())
                .dateOfBirth(user.getDateOfBirth())
                .gender(user.getGender())
                .bio(user.getBio())
                .avatarUrl(user.getAvatarUrl())
                .coverUrl(user.getCoverUrl())
                .location(user.getLocation() != null ?
                    LocationResponse.of(user.getLocation().getY(), user.getLocation().getX()) : null)
                .city(user.getCity())
                .country(geoNames.countryName(user))
                .countryId(user.getCountryId())
                .regionId(user.getRegionId())
                .regionName(geoNames.regionName(user))
                .heightCm(user.getHeightCm())
                .weightKg(user.getWeightKg())
                .shoeSizeMm(user.getShoeSizeMm())
                .isEmailVerified(user.getIsEmailVerified())
                .isActive(user.getIsActive())
                // A37: roles come from the Keycloak access token and are set by the web layer on the caller's own responses.
                .roles(java.util.Set.of())
                .createdAt(user.getCreatedAt())
                .lastLoginAt(user.getLastLoginAt())
                .build();
    }
}
