package com.sportconnect.user.api.service;

import com.sportconnect.user.api.dto.ChangeEmailRequest;
import com.sportconnect.user.api.dto.ConfirmationCodeResponse;
import com.sportconnect.user.api.dto.EmailVerificationResponse;
import com.sportconnect.user.api.dto.ConfirmationPurpose;
import com.sportconnect.user.api.dto.ExternalIdentity;
import com.sportconnect.user.api.dto.ProvisionedUser;
import com.sportconnect.user.api.dto.UserAccessState;
import com.sportconnect.user.api.dto.UpdateProfileRequest;
import com.sportconnect.user.api.dto.UserInfoResponse;
import com.sportconnect.user.api.dto.UserResponse;
import com.sportconnect.user.api.dto.UserSummaryResponse;
import com.sportconnect.user.api.dto.UserSearchResponse;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;

import java.util.Collection;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;

/**
 * User service interface
 */
public interface UserService {

    /**
     * Get user by ID
     */
    UserResponse getUserById(UUID userId);

    /**
     * U12: same "active user or not found" contract as {@link #getUserById}, but takes a shared
     * row lock ({@code PESSIMISTIC_READ}) held for the caller's whole transaction, so a concurrent
     * deactivation ({@code deleteUser}'s exclusive lock on the same row) blocks this instead of
     * racing it. Only needed on a path that decides whether to mint new credentials for the user
     * (today: {@code AuthServiceImpl.refreshToken()}) — everywhere else, the plain unlocked
     * {@link #getUserById} is correct and cheaper.
     */
    UserResponse getActiveUserForUpdate(UUID userId);

    /**
     * Batch lookup by ID. Missing ids are simply absent from the returned map — no exception is thrown,
     * mirroring a plain findAllById() semantics. <strong>Deactivated accounts are included</strong> (there is no
     * active filter; the implementation never had one): a caller that must leave deactivated users out reads
     * {@link UserResponse#getIsActive()} itself (SESSION-66 does).
     *
     * <p><strong>U16 — display names are deliberately not resolved here.</strong> Each {@link UserResponse} carries
     * {@code countryId} and {@code regionId}, but {@code country} is only the legacy free text and
     * {@code regionName} is {@code null}. This is the hot cross-domain batch call behind the feed, comments, group
     * and session lists (Discover included), none of which shows a country; resolving names here would add up to
     * two reference-domain queries to every one of them. A caller that does need names should collect the ids and
     * call {@code ReferenceService.getCountriesByIds} / {@code getRegionsByIds} once, or use a single-user read.
     */
    Map<UUID, UserResponse> getUsersByIds(List<UUID> userIds);

    /**
     * U18 — the same batch-by-id contract as {@link #getUsersByIds} (one query, unknown ids simply absent, no
     * exception, deactivated accounts included: this is the lookup for *showing* a user, so a deactivated author or
     * actor still has a real name; for a new interaction use {@link #getActiveUserIds}, see CLAUDE.md § Account
     * lifecycle), narrowed to {@link UserSummaryResponse} ({@code id}/{@code fullName}/{@code avatarUrl}).
     * Prefer this over {@link #getUsersByIds} at any call site that only resolves a display name and avatar —
     * which is every current cross-domain caller (post/comment authors, group members, session
     * creators/participants, notification actors). No reference-domain or other cross-domain call is added by
     * using this instead — both methods cost exactly one {@code userRepository} query.
     */
    Map<UUID, UserSummaryResponse> getUserSummariesByIds(List<UUID> userIds);

    /**
     * SESSION-66 — which of the given ids belong to an <em>active</em> account. One query that selects only the ids
     * ({@code WHERE id IN (...) AND is_active = true}), so no user row is loaded or mapped: the cheap way to drop
     * deactivated accounts from a list of ids. Ids with no account and deactivated ids are simply absent from the
     * result; no exception is thrown. An empty (or null) input returns an empty set without querying. This is the
     * lookup for a <em>new interaction</em> (inviting, sharing, tagging, adding): never use it to resolve a name to
     * show, a deactivated user's name must still display (see {@link #getUserSummariesByIds} and CLAUDE.md § Account
     * lifecycle). Backed by the partial index {@code idx_users_active_id} (V093).
     */
    Set<UUID> getActiveUserIds(Collection<UUID> userIds);

    /**
     * SESSION-111 — the profile region of each given user that has one, as {@code userId -> regionId}. One query that selects
     * only the two columns (no user row is loaded or mapped). A user with no account or no region is simply absent; a deactivated
     * account is <em>not</em> filtered out, so combine it with {@link #getActiveUserIds} for a new interaction. An empty (or
     * null) input returns an empty map without querying. Used to match a "my region" session reminder against a venue's region.
     */
    Map<UUID, Long> getRegionIdsByUserIds(Collection<UUID> userIds);

    /**
     * A26 — the profile region of one user, read under the user's row lock ({@code SELECT ... FOR UPDATE}) that is held until the
     * caller's transaction ends. A new sport profile copies this value onto its own row, and {@link #updateProfile} takes the same
     * lock when a region changes, so a profile insert and a region change of one user run one after the other: the insert
     * either reads the new region, or it commits first and the region change then rewrites its row. Must be called inside a
     * transaction (it joins the caller's). Returns {@code null} for an unknown user or one with no region; a deactivated
     * account is not filtered out (the caller's own gate has already run).
     */
    Long getRegionIdForUpdate(UUID userId);

    /**
     * Get an active user by email. U23: {@code email} is optional on an account, so a {@code null} or blank value
     * never matches (it is not looked up as "users with no email").
     *
     * @throws com.sportconnect.common.exception.ResourceNotFoundException if no active account has this email
     */
    UserResponse getUserByEmail(String email);

    /**
     * Get user by username
     */
    UserResponse getUserByUsername(String username);

    /**
     * U15: the PII-free public view ({@link UserInfoResponse}) of an already-loaded user, enriched
     * with {@code activeSportIds} — the ids of the sports that user holds an <em>active</em>
     * {@code UserSportProfile} for.
     *
     * <p>Flow: one cross-domain read via {@code sport-api}'s
     * {@code UserSportProfileService.getUserProfiles(userId)} (active-only), mapped to sport ids.
     * Takes the resolved {@link UserResponse} rather than an id so the three lookup controller
     * endpoints (by id / email / username) don't pay a second user read.
     *
     * <p>Exists so a caller rendering another user's sport pills gets just the sport-id list —
     * name and icon are client-local — without the full non-owner sport-profile read that A22
     * deliberately removed. {@code activeSportIds} is never null ({@code []} when the user has no
     * active profiles); order is unspecified.
     */
    UserInfoResponse toPublicUserInfo(UserResponse user);

    /**
     * Update user profile. Caller may only update their own profile.
     *
     * <p>Validation runs before any field is applied, so a rejected request saves nothing: the country/region
     * selection (U16, {@code 400}) and {@code gender} (U20). {@code gender} must be exactly one of
     * {@link com.sportconnect.user.api.dto.Gender}'s names ({@code MALE}, {@code FEMALE}) - anything else, including
     * lower-case, is a {@code BadRequestException}; {@code null} skips the field and the empty string clears it.
     *
     * <p>{@code phoneNumber} (U23, U25) is classified before any field is applied: {@code null} skips it, a blank value
     * clears it (and its status). A number that parses is stored as E.164 (default region VN) with status {@code VALID} and
     * checked against other accounts; re-sending the caller's own number is not a conflict, and keeps {@code VERIFIED}. One
     * that does not parse is saved <em>as typed</em> with status {@code INVALID} - never a 400 - and is not unique or an
     * identifier. Clearing the phone of an account that has no email, or replacing it with an {@code INVALID} one, is
     * refused ({@code IDENTIFIER_REQUIRED}), since the account would be left with no identifier.
     *
     * <p>{@code firstName} (U32): {@code null} leaves it unchanged; a value that is sent but blank (empty or only spaces)
     * is refused ({@code FIRST_NAME_REQUIRED}) and nothing is saved. An account that already has no first name can still
     * save its other fields. The stored value is not trimmed.
     *
     * <p>{@code firstName}, {@code lastName} and {@code username} (U33) are stored trimmed; a username that is shorter than
     * 3 characters once trimmed is refused with the same {@code VALIDATION_FAILED} the length rule gives. {@code phoneNumber}
     * is trimmed by its own classification. U34: a phone that does not parse is refused with {@code 400 INVALID_PHONE_NUMBER}
     * (saving nothing), except the phone the account already holds with status {@code INVALID} re-sent unchanged (a legacy row).
     *
     * @throws com.sportconnect.common.exception.BadRequestException on an invalid gender, geo selection or physical stat,
     *         a blank first name ({@code FIRST_NAME_REQUIRED}), or clearing the only identifier ({@code IDENTIFIER_REQUIRED})
     * @throws com.sportconnect.common.exception.ConflictException {@code PHONE_ALREADY_USED} when another account holds the number
     * @throws com.sportconnect.common.exception.ForbiddenException if {@code callerId} is not {@code userId}
     */
    UserResponse updateProfile(UUID userId, UUID callerId, UpdateProfileRequest request);

    /**
     * Soft delete user
     */
    void deleteUser(UUID userId);

    /**
     * Self-service deactivation (U22, U24). Takes the same exclusive row lock as {@link #deleteUser}, requires the account
     * to still be active, confirms the caller with exactly one proof (their current password, asked of Keycloak, or the
     * code emailed for {@link ConfirmationPurpose#DEACTIVATE}), then deactivates exactly like {@code deleteUser}. The
     * account stays recoverable through the A26 re-activation flow.
     *
     * @throws com.sportconnect.common.exception.ResourceNotFoundException if the account does not exist or is already deactivated
     * @throws com.sportconnect.common.exception.BadRequestException with {@code CONFIRMATION_REQUIRED} (neither or both
     *         proofs), {@code CURRENT_PASSWORD_INCORRECT}, or a {@code VERIFICATION_CODE_*} code (nothing changes)
     * @throws com.sportconnect.common.exception.TooManyRequestsException with {@code PASSWORD_ATTEMPTS_EXCEEDED}
     * @throws com.sportconnect.common.exception.ServiceUnavailableException when Keycloak or the code store is down
     */
    void deactivateOwnAccount(UUID userId, String currentPassword, String verificationCode);

    /**
     * U24: emails the caller a one-time code (6 digits, valid 15 minutes) that confirms {@code purpose} in place of the
     * current password. A new code replaces the previous one for that purpose; another request within 60 seconds is
     * refused. The text is in the caller's language (stored preference, else their country's, else English).
     *
     * @return the resend wait and the code's lifetime, in seconds
     * @throws com.sportconnect.common.exception.ResourceNotFoundException if the account does not exist or is deactivated
     * @throws com.sportconnect.common.exception.BadRequestException with {@code VERIFICATION_EMAIL_UNAVAILABLE} when the account has no email
     * @throws com.sportconnect.common.exception.TooManyRequestsException with {@code VERIFICATION_RESEND_TOO_SOON} ({@code seconds})
     * @throws com.sportconnect.common.exception.ServiceUnavailableException when the code store is down
     */
    ConfirmationCodeResponse sendConfirmationCode(UUID userId, ConfirmationPurpose purpose);

    /**
     * A33: asks Keycloak to email the caller its verification link. Verifying is optional (an unverified account works as
     * normal), so this is a request, never a gate. If Keycloak already holds the email as verified nothing is sent and
     * {@code users.is_email_verified} is brought in line ({@code alreadyVerified}). Another request within 60 seconds is
     * refused.
     *
     * @throws com.sportconnect.common.exception.ResourceNotFoundException if the account does not exist or is deactivated
     * @throws com.sportconnect.common.exception.BadRequestException with {@code VERIFICATION_EMAIL_UNAVAILABLE} when the account has no email
     * @throws com.sportconnect.common.exception.TooManyRequestsException with {@code VERIFICATION_RESEND_TOO_SOON} ({@code seconds})
     * @throws com.sportconnect.common.exception.ServiceUnavailableException when Keycloak or the cooldown store is down
     */
    EmailVerificationResponse sendEmailVerification(UUID userId);

    /**
     * A33: records that the user's email is verified ({@code users.is_email_verified = true}). Idempotent, and a no-op
     * for an unknown or deactivated user. It only ever sets the flag: Keycloak is the source of truth and the flag
     * is never turned back off here.
     */
    void markEmailVerified(UUID userId);


    /**
     * Check if user exists by email. U23: {@code false} for a {@code null} or blank value.
     */
    boolean existsByEmail(String email);

    /**
     * The language to write to this user in when no UI is involved (A10: the password-reset email), as an
     * <em>active</em> reference language code. Includes deactivated users; returns only a code, no profile data.
     *
     * <p>Order: the user's stored {@code UserPreference.language} when it is an active language; otherwise the
     * default language of the user's country ({@code countries.default_language_code}) when that is active.
     * Empty when neither applies (no preference row and no country or default, or the stored languages were
     * deactivated), leaving the caller to pick its own fallback. A preference row, once created, always carries a
     * language (the entity defaults it to {@code en}), so a user who has opened their preferences without choosing
     * is treated as having chosen {@code en}.
     *
     * @return an active {@code languages.code}, or empty
     */
    Optional<String> findPreferredLanguageCode(UUID userId);

    /**
     * SESSION-49: {@link #findPreferredLanguageCode} for many users at once, so a caller that resolves a language per
     * item (the group-session generation job) makes one lookup instead of one per item. Same order and the same
     * rules; a user for whom none applies has no entry in the map. Ids that are not users are skipped.
     *
     * @return the active language code per user id; never null
     */
    Map<UUID, String> findPreferredLanguageCodes(Collection<UUID> userIds);

    /**
     * Check if user exists by username
     */
    boolean existsByUsername(String username);

    /**
     * A26: re-activates a deactivated account by id (the Keycloak sign-in knows the subject, not an email, and a phone-only
     * account has none). An already active account is returned unchanged. Evicts the cached access state after commit, so
     * the next request sees the account as active at once.
     *
     * @throws com.sportconnect.common.exception.ResourceNotFoundException if no such user
     */
    UserResponse reactivateUser(UUID userId);

    /**
     * A36: the first Google sign-in of an account may give it the Google picture as its avatar. Runs once per user: the
     * first call records that the check happened (whatever it decided), every later call returns the user unchanged.
     * The picture is used only when the account has no avatar yet and the URL is https on a Google image host
     * ({@code googleusercontent.com}) and fits the column; anything else is ignored, never an error.
     *
     * @param pictureUrl the token's {@code picture} claim, untrusted; may be null
     * @return the user as it is after the call (with the new avatar when one was set)
     * @throws com.sportconnect.common.exception.ResourceNotFoundException if no such user
     */
    UserResponse applyGoogleAvatarOnce(UUID userId, String pictureUrl);

    /**
     * A26: the first-sign-in provisioning. Returns the existing account when {@code identity.id} (the Keycloak
     * {@code sub}) already has a row, otherwise creates it with {@code users.id = sub} and the default {@code USER} role.
     * An existing account is returned as it is, active or not, and is <em>not</em> re-synced from the identity: after the
     * first sign-in our database owns the profile.
     *
     * <p>On creation: the username is {@code preferred_username} (cut to 50 characters, with a {@code -<sub prefix>}
     * suffix when taken); first and last name come from the given and family names, else from splitting the full name;
     * the phone is classified like every other phone (U23, U25: one that does not parse is stored as typed with status
     * {@code INVALID}, never refused, because the Keycloak account already exists); the language becomes the preference only when it is an active
     * language; {@code is_email_verified} follows the token. There is no password hash (Keycloak holds the credential).
     *
     * <p>A32: the register page's country, region and location arrive as optional claims and are stored on the new row only,
     * each part dropped (logged, never a failure) when invalid: an unknown or inactive country drops the region too, a region
     * not in its country is dropped alone, coordinates are kept only as an in-range pair. The Keycloak account already exists
     * when they arrive, so a 400 here would strand a signed-up user.
     *
     * @return the account and whether this call created it (A28: the caller sends the welcome email once, on {@code true})
     * @throws com.sportconnect.common.exception.BadRequestException {@code IDENTIFIER_REQUIRED} (no email and no usable
     *         phone; an {@code INVALID} phone is not usable)
     * @throws com.sportconnect.common.exception.ConflictException {@code PHONE_ALREADY_USED}, {@code EMAIL_ALREADY_REGISTERED}
     * @throws org.springframework.dao.DataIntegrityViolationException when two first sign-ins for the same subject race and
     *         this one loses on the primary key; the caller re-reads the account
     */
    ProvisionedUser provisionExternalUser(ExternalIdentity identity);

    /**
     * A25: the per-request authentication gate. Resolves a token subject to whether the account may act, from a
     * short-lived cache (evicted when the account is deactivated or reactivated) with the
     * database as the fallback, so it keeps answering when Redis is down. A37: it carries no roles; those come from the
     * verified Keycloak token.
     *
     * <p>Includes deactivated accounts (that is the point: the caller turns {@code isActive == false} into a 401).
     * Empty means no such user, e.g. a valid Keycloak identity that has not been provisioned yet.
     */
    Optional<UserAccessState> getAccessState(UUID userId);

    /**
     * Update user's last login timestamp
     */
    void updateLastLogin(UUID userId);

    /**
     * Self-service password change (U24). Confirms the caller with exactly one proof (their current password, asked of
     * Keycloak, or the code emailed for {@link ConfirmationPurpose#CHANGE_PASSWORD}), then sets {@code newPassword} in
     * Keycloak, the only place a password lives. Other sessions are left as they are.
     *
     * @throws com.sportconnect.common.exception.ResourceNotFoundException if the account does not exist or is deactivated
     * @throws com.sportconnect.common.exception.BadRequestException with {@code CONFIRMATION_REQUIRED},
     *         {@code CURRENT_PASSWORD_INCORRECT}, a {@code VERIFICATION_CODE_*} code, or {@code NEW_PASSWORD_REJECTED}
     *         (the realm's password rules refuse the value); nothing changes
     * @throws com.sportconnect.common.exception.TooManyRequestsException with {@code PASSWORD_ATTEMPTS_EXCEEDED}
     * @throws com.sportconnect.common.exception.ServiceUnavailableException when Keycloak or the code store is down
     */
    void changePassword(UUID userId, String currentPassword, String verificationCode, String newPassword);

    /**
     * U26, step 1 of an email change: checks that {@code newEmail} is free and emails a one-time code (6 digits, valid 15
     * minutes) to it, to prove the caller can read that mailbox. Nothing is changed. The code works only for that exact
     * address; a new request replaces the pending code, at most once per 60 seconds and a fixed number per day.
     *
     * @return the resend wait and the code's lifetime, in seconds
     * @throws com.sportconnect.common.exception.ResourceNotFoundException if the account does not exist or is deactivated
     * @throws com.sportconnect.common.exception.BadRequestException with {@code NEW_EMAIL_SAME_AS_CURRENT}
     * @throws com.sportconnect.common.exception.ConflictException with {@code EMAIL_ALREADY_REGISTERED} when another
     *         account holds the address (the A35 rule: dots, {@code +tag} and {@code googlemail.com} of a Gmail address count)
     * @throws com.sportconnect.common.exception.TooManyRequestsException with {@code VERIFICATION_RESEND_TOO_SOON}
     *         ({@code seconds}) or {@code NEW_EMAIL_CODE_LIMIT_REACHED} ({@code seconds})
     * @throws com.sportconnect.common.exception.ServiceUnavailableException when Keycloak or the code store is down
     */
    ConfirmationCodeResponse sendNewEmailCode(UUID userId, String newEmail);

    /**
     * U26, step 2: moves the caller's account to {@code request.newEmail}. The caller proves themselves with exactly one of
     * their current password or the {@link ConfirmationPurpose#CHANGE_EMAIL} code (mailed to the current address), and the
     * new mailbox with the {@link ConfirmationPurpose#NEW_EMAIL} code. Then Keycloak holds the new address as verified (with
     * its A35 key, and as the username when that was the old address), every identity provider link (Google) is removed,
     * a Google picture used as the avatar is cleared, {@code users.email} follows, and every pending code of the caller
     * is dropped. See {@code KeycloakCredentialService#replaceEmail} for the Keycloak half.
     *
     * @throws com.sportconnect.common.exception.ResourceNotFoundException if the account does not exist or is deactivated
     * @throws com.sportconnect.common.exception.BadRequestException with {@code NEW_EMAIL_SAME_AS_CURRENT},
     *         {@code CONFIRMATION_REQUIRED}, {@code CURRENT_PASSWORD_INCORRECT} or a {@code VERIFICATION_CODE_*} code;
     *         nothing changes
     * @throws com.sportconnect.common.exception.ConflictException with {@code EMAIL_ALREADY_REGISTERED}
     * @throws com.sportconnect.common.exception.TooManyRequestsException with {@code PASSWORD_ATTEMPTS_EXCEEDED}
     * @throws com.sportconnect.common.exception.ServiceUnavailableException when Keycloak or the code store is down
     */
    void changeEmail(UUID userId, ChangeEmailRequest request);

    /**
     * Search other active users by name, enriched with the caller's friendship status toward each result. keyword is
     * required (minimum 2 characters). SESSION-GL-64: this is the app's one name-search rule (see
     * {@link #searchUserSummaries}): first and last name only, word-start, accent- and case-insensitive; the username is
     * no longer searched. The caller is never in the result; the response shape is unchanged.
     */
    Page<UserSearchResponse> searchUsers(UUID callerId, String keyword, Pageable pageable);

    /**
     * SESSION-GL-64 — the app's one user name search, narrowed to a caller-supplied scope. Matching: only the first and
     * last name are searched; each typed word must begin a name (or a later word of it), never the middle of a word;
     * case and accents are ignored ("tuan" finds "Tuấn", "dang" finds "Đặng"); several words must all match, in any
     * order. Active users only; a user with neither a first nor a last name is never returned. Every caller adds its own
     * scope (the people of a session thread, a group's members, a friend list) instead of writing its own matching.
     *
     * <p>Flow: one database query over {@code scopeIds} ordered best match first (a name beginning with the first typed
     * word, then the rest, each by first name, last name, id), cut to {@code size}; no per-row calls. The summary's
     * {@code fullName} is the first and last name only, never a username, email or phone.
     *
     * @param scopeIds the ids to search among; {@code null} or empty returns nothing
     * @param query    the typed text; {@code null} or blank matches every named user of the scope
     * @param size     the most results wanted; zero or negative returns nothing, the call never returns more than 100
     * @return the matches, best first; never {@code null}
     */
    List<UserSummaryResponse> searchUserSummaries(Collection<UUID> scopeIds, String query, int size);
}
