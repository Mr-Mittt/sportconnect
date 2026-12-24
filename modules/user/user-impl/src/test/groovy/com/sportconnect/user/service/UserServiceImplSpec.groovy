package com.sportconnect.user.service

import com.sportconnect.media.api.service.MediaService
import com.fasterxml.jackson.databind.ObjectMapper
import com.sportconnect.common.exception.BadRequestException
import com.sportconnect.common.exception.ForbiddenException
import com.sportconnect.common.exception.ResourceNotFoundException
import com.sportconnect.reference.api.dto.CountryResponse
import com.sportconnect.reference.api.dto.RegionResponse
import com.sportconnect.reference.api.service.ReferenceService
import com.sportconnect.sport.api.dto.UserSportProfileResponse
import com.sportconnect.sport.api.service.UserSportProfileService
import com.sportconnect.user.api.dto.ConfirmationCodeResponse
import com.sportconnect.user.api.dto.ConfirmationPurpose
import com.sportconnect.user.api.dto.FriendRequestResponse
import com.sportconnect.user.api.dto.LocationRequest
import com.sportconnect.user.api.dto.UpdateProfileRequest
import com.sportconnect.user.api.dto.UserFriendshipStatus
import com.sportconnect.user.api.dto.UserResponse
import com.sportconnect.user.api.service.UserFriendService
import com.sportconnect.user.entity.User
import com.sportconnect.user.entity.UserPreference
import com.sportconnect.user.repository.UserPreferenceRepository
import com.sportconnect.user.repository.UserRegionRow
import com.sportconnect.user.repository.UserRepository
import org.locationtech.jts.geom.Coordinate
import org.locationtech.jts.geom.GeometryFactory
import org.locationtech.jts.geom.PrecisionModel
import org.springframework.data.domain.PageImpl
import org.springframework.data.domain.PageRequest
import org.springframework.data.redis.connection.stream.MapRecord
import org.springframework.data.redis.core.StreamOperations
import org.springframework.data.redis.core.StringRedisTemplate
import com.sportconnect.auth.api.service.KeycloakCredentialService
import spock.lang.Specification
import spock.lang.Subject

import java.time.LocalDate

class UserServiceImplSpec extends Specification {

    UserRepository userRepository = Mock()
    AccountConfirmationService accountConfirmation = Mock()
    KeycloakCredentialService keycloakCredentials = Mock()
    UserFriendService userFriendService = Mock()
    UserSportProfileService userSportProfileService = Mock()
    StringRedisTemplate stringRedisTemplate = Mock()
    ReferenceService referenceService = Mock()
    UserPreferenceRepository userPreferenceRepository = Mock()
    MediaService mediaService = Mock()
    // Real instance, not a Mock() — a pure value-converter with no side effects, and using the
    // real one lets tests assert on the actual serialized payload publishDomainEvent produces.
    ObjectMapper objectMapper = new ObjectMapper()
    GeometryFactory geometryFactory = new GeometryFactory(new PrecisionModel(), 4326)

    @Subject
    UserServiceImpl userService = new UserServiceImpl(userRepository, accountConfirmation, keycloakCredentials, userFriendService, userSportProfileService, stringRedisTemplate, objectMapper, referenceService, userPreferenceRepository, Mock(UserAccessStateCache), Mock(UserProvisioningLock), mediaService)

    def "getUserById should return user when found and active"() {
        given:
        def userId = UUID.randomUUID()
        def user = User.builder()
                .id(userId)
                .email("test@example.com")
                .firstName("John")
                .lastName("Doe")
                .username("johndoe")
                .isActive(true)
                .build()

        when:
        def result = userService.getUserById(userId)

        then:
        1 * userRepository.findByIdAndIsActiveTrue(userId) >> Optional.of(user)
        result.id == userId
        result.email == "test@example.com"
        result.firstName == "John"
        result.lastName == "Doe"
    }

    def "getUserById should throw exception when user not found"() {
        given:
        def userId = UUID.randomUUID()

        when:
        userService.getUserById(userId)

        then:
        1 * userRepository.findByIdAndIsActiveTrue(userId) >> Optional.empty()
        thrown(ResourceNotFoundException)
    }

    // U12: same contract as getUserById, but via the PESSIMISTIC_READ-locked query — used by
    // AuthServiceImpl.refreshToken() so a concurrent deactivation can't race it.
    def "getActiveUserForUpdate should return user when found and active"() {
        given:
        def userId = UUID.randomUUID()
        def user = User.builder()
                .id(userId)
                .email("test@example.com")
                .isActive(true)
                .build()

        when:
        def result = userService.getActiveUserForUpdate(userId)

        then:
        1 * userRepository.findByIdAndIsActiveTrueForShare(userId) >> Optional.of(user)
        result.id == userId
    }

    def "getActiveUserForUpdate should throw exception when user not found or inactive"() {
        given:
        def userId = UUID.randomUUID()

        when:
        userService.getActiveUserForUpdate(userId)

        then:
        1 * userRepository.findByIdAndIsActiveTrueForShare(userId) >> Optional.empty()
        thrown(ResourceNotFoundException)
    }

    def "getUserByEmail should return user when found"() {
        given:
        def email = "test@example.com"
        def user = User.builder()
                .id(UUID.randomUUID())
                .email(email)
                .username("testuser")
                .isActive(true)
                .build()

        when:
        def result = userService.getUserByEmail(email)

        then:
        1 * userRepository.findByEmailAndIsActiveTrue(email) >> Optional.of(user)
        result.email == email
    }

    def "getUserByEmail should throw exception when user not found"() {
        given:
        def email = "notfound@example.com"

        when:
        userService.getUserByEmail(email)

        then:
        1 * userRepository.findByEmailAndIsActiveTrue(email) >> Optional.empty()
        thrown(ResourceNotFoundException)
    }

    def "getUserByEmail should throw exception when user is soft-deleted"() {
        given:
        def email = "deleted@example.com"

        when:
        userService.getUserByEmail(email)

        then:
        1 * userRepository.findByEmailAndIsActiveTrue(email) >> Optional.empty()
        0 * userRepository.findByEmail(_)
        thrown(ResourceNotFoundException)
    }

    def "getUserByUsername should return user when found"() {
        given:
        def username = "johndoe"
        def user = User.builder()
                .id(UUID.randomUUID())
                .email("john@example.com")
                .username(username)
                .isActive(true)
                .build()

        when:
        def result = userService.getUserByUsername(username)

        then:
        1 * userRepository.findByUsernameAndIsActiveTrue(username) >> Optional.of(user)
        result.username == username
    }

    def "getUserByUsername should throw exception when user is soft-deleted"() {
        given:
        def username = "deleteduser"

        when:
        userService.getUserByUsername(username)

        then:
        1 * userRepository.findByUsernameAndIsActiveTrue(username) >> Optional.empty()
        0 * userRepository.findByUsername(_)
        thrown(ResourceNotFoundException)
    }

    // ---- U15: toPublicUserInfo ----

    def "toPublicUserInfo maps the user's active sport ids onto the PII-free response"() {
        given:
        def userId = UUID.randomUUID()
        def user = UserResponse.builder()
                .id(userId)
                .firstName("Target")
                .lastName("User")
                .username("target")
                .avatarUrl("https://example.com/a.png")
                .coverUrl("https://example.com/c.png")
                .bio("Weekend baller.")
                .build()

        when:
        def result = userService.toPublicUserInfo(user)

        then:
        1 * userSportProfileService.getUserProfiles(userId) >> [
                UserSportProfileResponse.builder().sportId(7L).build(),
                UserSportProfileResponse.builder().sportId(3L).build()
        ]
        result.id == userId
        result.fullName == "Target User"
        result.username == "target"
        result.bio == "Weekend baller."
        result.activeSportIds as Set == [7L, 3L] as Set
    }

    def "toPublicUserInfo returns an empty activeSportIds list when the user has no active profiles"() {
        given:
        def user = UserResponse.builder().id(UUID.randomUUID()).firstName("No").lastName("Sports").build()

        when:
        def result = userService.toPublicUserInfo(user)

        then:
        1 * userSportProfileService.getUserProfiles(user.id) >> []
        result.activeSportIds == []
    }

    def "toPublicUserInfo de-duplicates sport ids"() {
        given:
        def user = UserResponse.builder().id(UUID.randomUUID()).firstName("Dup").lastName("User").build()

        when:
        def result = userService.toPublicUserInfo(user)

        then:
        1 * userSportProfileService.getUserProfiles(user.id) >> [
                UserSportProfileResponse.builder().sportId(5L).build(),
                UserSportProfileResponse.builder().sportId(5L).build()
        ]
        result.activeSportIds == [5L]
    }

    def "UserInfoResponse.of(user) one-arg overload yields a non-null empty activeSportIds"() {
        expect:
        com.sportconnect.user.api.dto.UserInfoResponse
                .of(UserResponse.builder().id(UUID.randomUUID()).build())
                .activeSportIds == []
    }

    def "updateProfile should update all fields when provided"() {
        given:
        referenceService.getCountriesByIds(_) >> [:]
        referenceService.getRegionsByIds(_) >> [:]
        def userId = UUID.randomUUID()
        def user = User.builder()
                .id(userId)
                .email("old@example.com")
                .firstName("Old")
                .lastName("Name")
                .isActive(true)
                .build()

        def request = UpdateProfileRequest.builder()
                .firstName("New")
                .lastName("Name")
                .username("newusername")
                .phoneNumber("+84901234567")
                .dateOfBirth(LocalDate.of(1990, 1, 1))
                .gender("MALE")
                .bio("Updated bio")
                .city("New York")
                .countryId(7L)
                .regionId(80L)
                .build()

        when:
        def result = userService.updateProfile(userId, userId, request)

        then:
        1 * referenceService.requireValidSelection(7L, 80L)
        // A26: a request that sets a country or region takes the user's row lock (the plain active read is for requests that do not)
        1 * userRepository.findByIdForUpdate(userId) >> Optional.of(user)
        1 * userRepository.save(_) >> { User savedUser ->
            assert savedUser.firstName == "New"
            assert savedUser.lastName == "Name"
            assert savedUser.username == "newusername"
            assert savedUser.phoneNumber == "+84901234567"
            assert savedUser.gender == "MALE"
            assert savedUser.bio == "Updated bio"
            assert savedUser.city == "New York"
            assert savedUser.countryId == 7L
            assert savedUser.regionId == 80L
            return savedUser
        }
        result.firstName == "New"
    }

    // ---- A26: the owner's region is copied onto the user's sport profile rows, in the same transaction -------------------------

    private User a26User(UUID userId, Long countryId, Long regionId) {
        // the response mapping resolves country and region names; these specs do not look at them
        interaction {
            referenceService.getCountriesByIds(_) >> [:]
            referenceService.getRegionsByIds(_) >> [:]
        }
        User.builder().id(userId).email("a26@example.com").firstName("A").lastName("Region").isActive(true)
                .countryId(countryId).regionId(regionId).build()
    }

    def "A26: a changed region is copied onto the user's sport profiles, under the user's row lock"() {
        given:
        def userId = UUID.randomUUID()
        def user = a26User(userId, 7L, 5L)

        when:
        userService.updateProfile(userId, userId, UpdateProfileRequest.builder().countryId(7L).regionId(80L).build())

        then:
        1 * userRepository.findByIdForUpdate(userId) >> Optional.of(user)
        0 * userRepository.findByIdAndIsActiveTrue(_)
        1 * userSportProfileService.updateRegionForUser(userId, 80L)
        _ * userRepository.save(_) >> { User saved -> saved }
    }

    def "A26: a region that did not change writes nothing to the profiles"() {
        given:
        def userId = UUID.randomUUID()
        def user = a26User(userId, 7L, 80L)

        when:
        userService.updateProfile(userId, userId, UpdateProfileRequest.builder().countryId(7L).regionId(80L).build())

        then:
        1 * userRepository.findByIdForUpdate(userId) >> Optional.of(user)
        0 * userSportProfileService.updateRegionForUser(_, _)
        _ * userRepository.save(_) >> { User saved -> saved }
    }

    def "A26: a country with no region clears the region on the profiles"() {
        given:
        def userId = UUID.randomUUID()
        def user = a26User(userId, 7L, 80L)

        when:
        userService.updateProfile(userId, userId, UpdateProfileRequest.builder().countryId(8L).build())

        then:
        1 * userRepository.findByIdForUpdate(userId) >> Optional.of(user)
        1 * userSportProfileService.updateRegionForUser(userId, null)
        _ * userRepository.save(_) >> { User saved -> saved }
    }

    def "A26: clearing the country clears the region on the profiles"() {
        given:
        def userId = UUID.randomUUID()
        def user = a26User(userId, 7L, 80L)

        when:
        userService.updateProfile(userId, userId, UpdateProfileRequest.builder().clearCountry(true).build())

        then:
        1 * userRepository.findByIdForUpdate(userId) >> Optional.of(user)
        1 * userSportProfileService.updateRegionForUser(userId, null)
        _ * userRepository.save(_) >> { User saved -> saved }
    }

    def "A26: a request that does not touch the region takes no lock and writes nothing to the profiles"() {
        given:
        def userId = UUID.randomUUID()
        def user = a26User(userId, 7L, 80L)

        when:
        userService.updateProfile(userId, userId, UpdateProfileRequest.builder().bio("only the bio").build())

        then:
        1 * userRepository.findByIdAndIsActiveTrue(userId) >> Optional.of(user)
        0 * userRepository.findByIdForUpdate(_)
        0 * userSportProfileService.updateRegionForUser(_, _)
        _ * userRepository.save(_) >> { User saved -> saved }
    }

    def "A26: getRegionIdForUpdate reads the region under the row lock, and is null for no user or no region"() {
        given:
        def withRegion = UUID.randomUUID()
        def noRegion = UUID.randomUUID()
        def unknown = UUID.randomUUID()

        when:
        def a = userService.getRegionIdForUpdate(withRegion)
        def b = userService.getRegionIdForUpdate(noRegion)
        def c = userService.getRegionIdForUpdate(unknown)

        then:
        1 * userRepository.findByIdForUpdate(withRegion) >> Optional.of(a26User(withRegion, 7L, 80L))
        1 * userRepository.findByIdForUpdate(noRegion) >> Optional.of(a26User(noRegion, null, null))
        1 * userRepository.findByIdForUpdate(unknown) >> Optional.empty()
        0 * userRepository.findByIdAndIsActiveTrue(_)
        a == 80L
        b == null
        c == null
    }

    def "updateProfile publishes a user.profile_updated event when a displayable field changes"() {
        // Regression coverage for services/chat's sync mechanism, added 2026-07-27 — the
        // conditional-publish logic (only fires when a displayable field actually changed) had no
        // test at all before this; see services/chat/docs/SYNC_DESIGN.md.
        given:
        def userId = UUID.randomUUID()
        def mediaId = UUID.randomUUID()
        def user = User.builder()
                .id(userId).email("old@example.com").firstName("Old").lastName("Name")
                .isActive(true).build()
        def request = UpdateProfileRequest.builder()
                .firstName("New").lastName("Name").username("newusername")
                .avatarMediaId(mediaId).build()
        def streamOps = Mock(StreamOperations)

        when:
        userService.updateProfile(userId, userId, request)

        then:
        1 * userRepository.findByIdForUpdate(userId) >> Optional.of(user)
        1 * mediaService.getUrls([mediaId]) >> [(mediaId): 'https://example.com/avatar.jpg']
        1 * userRepository.save(_) >> { User savedUser -> savedUser }

        and: "a user.profile_updated event is published with the new values"
        1 * stringRedisTemplate.opsForStream() >> streamOps
        1 * streamOps.add({ MapRecord record ->
            def payload = objectMapper.readValue(record.value['payload'] as String, Map)
            record.value['event_type'] == 'user.profile_updated' &&
                    payload['user_id'] == userId.toString() &&
                    payload['full_name'] == 'New Name' &&
                    payload['username'] == 'newusername' &&
                    payload['avatar_url'] == 'https://example.com/avatar.jpg'
        })
    }

    def "updateProfile does not publish an event when only non-displayable fields change"() {
        // The other half of the conditional-publish logic — omitting this direction meant a
        // future bug that fires on EVERY save (not just displayable-field changes) would have
        // gone uncaught.
        given:
        def userId = UUID.randomUUID()
        def user = User.builder()
                .id(userId).email("test@example.com").firstName("Same").lastName("Name")
                .username("sameusername").avatarUrl("https://example.com/same.jpg")
                .isActive(true).build()
        def request = UpdateProfileRequest.builder()
                .bio("A new bio").phoneNumber("+84901234567").city("New York").build()

        when:
        userService.updateProfile(userId, userId, request)

        then:
        1 * userRepository.findByIdAndIsActiveTrue(userId) >> Optional.of(user)
        1 * userRepository.save(_) >> { User savedUser -> savedUser }

        and: "no event is published — none of the displayable fields changed"
        0 * stringRedisTemplate.opsForStream()
    }

    def "updateProfile rejects a blank first name '#sent' with FIRST_NAME_REQUIRED and saves nothing (U32)"() {
        given:
        def userId = UUID.randomUUID()
        def user = User.builder().id(userId).email("test@example.com").firstName("Old").bio("old bio").isActive(true).build()
        def request = UpdateProfileRequest.builder().firstName(sent).bio("new bio").build()

        when:
        userService.updateProfile(userId, userId, request)

        then:
        1 * userRepository.findByIdAndIsActiveTrue(userId) >> Optional.of(user)
        def e = thrown(BadRequestException)
        e.errorCode == "FIRST_NAME_REQUIRED"
        0 * userRepository.save(_)
        user.firstName == "Old"
        user.bio == "old bio"

        where:
        sent << ["", "   ", "	"]
    }

    def "updateProfile stores the first name, last name and username trimmed (U33)"() {
        given:
        def userId = UUID.randomUUID()
        def user = User.builder().id(userId).email("test@example.com").firstName("Old").lastName("Old").username("oldname").isActive(true).build()
        def request = UpdateProfileRequest.builder().firstName("  bao  ").lastName("\tTran   ").username(" baotran ").build()

        when:
        userService.updateProfile(userId, userId, request)

        then:
        1 * userRepository.findByIdAndIsActiveTrue(userId) >> Optional.of(user)
        1 * userRepository.save(_) >> { User saved ->
            assert saved.firstName == "bao"
            assert saved.lastName == "Tran"
            assert saved.username == "baotran"
            return saved
        }
    }

    def "updateProfile stores a blank last name as empty and leaves unsent names untouched (U33)"() {
        given:
        def userId = UUID.randomUUID()
        def user = User.builder().id(userId).email("test@example.com").firstName("Keep").lastName("Old").username("keepme").isActive(true).build()
        def request = UpdateProfileRequest.builder().lastName("   ").build()

        when:
        userService.updateProfile(userId, userId, request)

        then:
        1 * userRepository.findByIdAndIsActiveTrue(userId) >> Optional.of(user)
        1 * userRepository.save(_) >> { User saved ->
            assert saved.lastName == ""
            assert saved.firstName == "Keep"
            assert saved.username == "keepme"
            return saved
        }
    }

    def "updateProfile refuses a username that is too short once trimmed and saves nothing (U33)"() {
        given:
        def userId = UUID.randomUUID()
        def user = User.builder().id(userId).email("test@example.com").firstName("Old").username("oldname").isActive(true).build()
        def request = UpdateProfileRequest.builder().username("ab  ").bio("new bio").build()

        when:
        userService.updateProfile(userId, userId, request)

        then:
        1 * userRepository.findByIdAndIsActiveTrue(userId) >> Optional.of(user)
        def e = thrown(BadRequestException)
        e.errorCode == "VALIDATION_FAILED"
        e.errorParams.fields.username == "Username must be between 3 and 50 characters"
        0 * userRepository.save(_)
        user.username == "oldname"
    }

    def "updateProfile leaves the first name alone when it is not sent, even if the stored one is empty (U32)"() {
        given:
        def userId = UUID.randomUUID()
        def user = User.builder().id(userId).email("test@example.com").firstName(stored).isActive(true).build()
        def request = UpdateProfileRequest.builder().bio("new bio").build()

        when:
        userService.updateProfile(userId, userId, request)

        then:
        1 * userRepository.findByIdAndIsActiveTrue(userId) >> Optional.of(user)
        1 * userRepository.save(_) >> { User saved ->
            assert saved.firstName == stored
            assert saved.bio == "new bio"
            return saved
        }

        where:
        stored << [null, "", "Lan"]
    }

    def "updateProfile stores #sent as #stored (U20)"() {
        given:
        def userId = UUID.randomUUID()
        def user = User.builder()
                .id(userId).email("test@example.com").gender(existing)
                .isActive(true).build()
        def request = UpdateProfileRequest.builder().gender(sent).build()

        when:
        userService.updateProfile(userId, userId, request)

        then:
        1 * userRepository.findByIdAndIsActiveTrue(userId) >> Optional.of(user)
        1 * userRepository.save(_) >> { User savedUser ->
            assert savedUser.gender == stored
            return savedUser
        }

        where:
        sent     | existing | stored
        "MALE"   | null     | "MALE"
        "FEMALE" | "MALE"   | "FEMALE"
        ""       | "FEMALE" | null      // empty string clears
        null     | "FEMALE" | "FEMALE"  // null = skip, existing value untouched
    }

    def "updateProfile rejects gender '#sent' with a BadRequestException and saves nothing (U20)"() {
        given:
        def userId = UUID.randomUUID()
        def user = User.builder()
                .id(userId).email("test@example.com").firstName("Old").gender("MALE")
                .isActive(true).build()
        def request = UpdateProfileRequest.builder().firstName("New").gender(sent).build()

        when:
        userService.updateProfile(userId, userId, request)

        then:
        1 * userRepository.findByIdAndIsActiveTrue(userId) >> Optional.of(user)
        def e = thrown(BadRequestException)
        e.message == "gender must be one of: MALE, FEMALE"
        e.errorCode == "GENDER_INVALID"
        e.errorParams == [allowed: ["MALE", "FEMALE"]]
        0 * userRepository.save(_)

        and: "validated before any field was applied"
        user.firstName == "Old"
        user.gender == "MALE"

        where:
        sent << ["male", "Female", "asdf", " MALE", "OTHER", "M"]
    }

    def "updateProfile should update physical stats when provided within bounds"() {
        given:
        def userId = UUID.randomUUID()
        def user = User.builder()
                .id(userId)
                .email("test@example.com")
                .isActive(true)
                .build()

        def request = UpdateProfileRequest.builder()
                .heightCm(180)
                .weightKg(new BigDecimal("75.50"))
                .shoeSizeMm(270)
                .build()

        when:
        def result = userService.updateProfile(userId, userId, request)

        then:
        1 * userRepository.findByIdAndIsActiveTrue(userId) >> Optional.of(user)
        1 * userRepository.save(_) >> { User savedUser ->
            assert savedUser.heightCm == 180
            assert savedUser.weightKg == new BigDecimal("75.50")
            assert savedUser.shoeSizeMm == 270
            return savedUser
        }
        result.heightCm == 180
        result.weightKg == new BigDecimal("75.50")
        result.shoeSizeMm == 270
    }

    def "updateProfile leaves physical stats unchanged when omitted"() {
        given:
        def userId = UUID.randomUUID()
        def user = User.builder()
                .id(userId)
                .email("test@example.com")
                .heightCm(170)
                .weightKg(new BigDecimal("65.00"))
                .shoeSizeMm(250)
                .isActive(true)
                .build()

        def request = UpdateProfileRequest.builder().firstName("New").build()

        when:
        userService.updateProfile(userId, userId, request)

        then:
        1 * userRepository.findByIdAndIsActiveTrue(userId) >> Optional.of(user)
        1 * userRepository.save(_) >> { User savedUser ->
            assert savedUser.heightCm == 170
            assert savedUser.weightKg == new BigDecimal("65.00")
            assert savedUser.shoeSizeMm == 250
            return savedUser
        }
    }

    def "updateProfile throws BadRequestException when heightCm is out of bounds"() {
        given:
        def userId = UUID.randomUUID()
        def user = User.builder().id(userId).email("test@example.com").isActive(true).build()
        def request = UpdateProfileRequest.builder().heightCm(heightValue).build()

        when:
        userService.updateProfile(userId, userId, request)

        then:
        1 * userRepository.findByIdAndIsActiveTrue(userId) >> Optional.of(user)
        0 * userRepository.save(_)
        def e = thrown(BadRequestException)
        e.errorCode == "HEIGHT_OUT_OF_RANGE"
        e.errorParams == [min: 50, max: 300]

        where:
        heightValue << [49, 301]
    }

    def "updateProfile throws BadRequestException when weightKg is out of bounds"() {
        given:
        def userId = UUID.randomUUID()
        def user = User.builder().id(userId).email("test@example.com").isActive(true).build()
        def request = UpdateProfileRequest.builder().weightKg(weightValue).build()

        when:
        userService.updateProfile(userId, userId, request)

        then:
        1 * userRepository.findByIdAndIsActiveTrue(userId) >> Optional.of(user)
        0 * userRepository.save(_)
        def e = thrown(BadRequestException)
        e.errorCode == "WEIGHT_OUT_OF_RANGE"
        e.errorParams == [min: 20, max: 300]

        where:
        weightValue << [new BigDecimal("19.99"), new BigDecimal("300.01")]
    }

    def "updateProfile throws BadRequestException when shoeSizeMm is out of bounds (millimetres, 10-500)"() {
        given:
        def userId = UUID.randomUUID()
        def user = User.builder().id(userId).email("test@example.com").isActive(true).build()
        def request = UpdateProfileRequest.builder().shoeSizeMm(shoeSizeValue).build()

        when:
        userService.updateProfile(userId, userId, request)

        then:
        1 * userRepository.findByIdAndIsActiveTrue(userId) >> Optional.of(user)
        0 * userRepository.save(_)
        def e = thrown(BadRequestException)
        e.errorCode == "SHOE_SIZE_OUT_OF_RANGE"
        e.errorParams == [min: 10, max: 500]
        e.message == "shoeSizeMm must be between 10 and 500"

        where:
        shoeSizeValue << [9, 501]
    }

    def "updateProfile should update location when provided"() {
        given:
        def userId = UUID.randomUUID()
        def user = User.builder()
                .id(userId)
                .email("test@example.com")
                .isActive(true)
                .build()

        def locationRequest = new LocationRequest(latitude: 40.7128, longitude: -74.0060)
        def request = UpdateProfileRequest.builder()
                .location(locationRequest)
                .build()

        when:
        userService.updateProfile(userId, userId, request)

        then:
        1 * userRepository.findByIdAndIsActiveTrue(userId) >> Optional.of(user)
        1 * userRepository.save(_) >> { User savedUser ->
            assert savedUser.location != null
            assert savedUser.location.y == 40.7128
            assert savedUser.location.x == -74.0060
            return savedUser
        }
    }

    def "updateProfile should throw exception when user not found"() {
        given:
        def userId = UUID.randomUUID()
        def request = new UpdateProfileRequest()

        when:
        userService.updateProfile(userId, userId, request)

        then:
        1 * userRepository.findByIdAndIsActiveTrue(userId) >> Optional.empty()
        thrown(ResourceNotFoundException)
    }

    def "updateProfile should throw ForbiddenException when caller is not the target user"() {
        given:
        def userId = UUID.randomUUID()
        def callerId = UUID.randomUUID()
        def request = new UpdateProfileRequest()

        when:
        userService.updateProfile(userId, callerId, request)

        then:
        0 * userRepository.findByIdAndIsActiveTrue(_)
        0 * userRepository.save(_)
        def e = thrown(ForbiddenException)
        e.errorCode == "USER_PROFILE_NOT_OWNED"
    }

    def "deleteUser should soft delete user"() {
        given:
        def userId = UUID.randomUUID()
        def user = User.builder()
                .id(userId)
                .email("test@example.com")
                .isActive(true)
                .build()

        when:
        userService.deleteUser(userId)

        then:
        1 * userRepository.findByIdForUpdate(userId) >> Optional.of(user)
        1 * userRepository.save(_) >> { User savedUser ->
            assert savedUser.isActive == false
            return savedUser
        }
    }

    def "deleteUser should throw exception when user not found"() {
        given:
        def userId = UUID.randomUUID()

        when:
        userService.deleteUser(userId)

        then:
        1 * userRepository.findByIdForUpdate(userId) >> Optional.empty()
        thrown(ResourceNotFoundException)
    }

    def "deactivateOwnAccount deactivates once the caller is confirmed (password or emailed code)"() {
        given:
        def userId = UUID.randomUUID()
        def user = User.builder().id(userId).email("test@example.com").isActive(true).build()

        when:
        userService.deactivateOwnAccount(userId, password, code)

        then:
        1 * userRepository.findByIdForUpdate(userId) >> Optional.of(user)
        1 * accountConfirmation.confirm(userId, ConfirmationPurpose.DEACTIVATE, password, code)
        1 * userRepository.save(_) >> { User saved ->
            assert saved.isActive == false
            return saved
        }

        where:
        password | code
        "raw"    | null
        null     | "123456"
    }

    def "deactivateOwnAccount changes nothing when the confirmation fails"() {
        given:
        def userId = UUID.randomUUID()
        def user = User.builder().id(userId).email("test@example.com").isActive(true).build()

        when:
        userService.deactivateOwnAccount(userId, "wrong", null)

        then:
        1 * userRepository.findByIdForUpdate(userId) >> Optional.of(user)
        1 * accountConfirmation.confirm(userId, ConfirmationPurpose.DEACTIVATE, "wrong", null) >>
                { throw new BadRequestException("CURRENT_PASSWORD_INCORRECT", "Current password is incorrect", null) }
        0 * userRepository.save(_)
        def e = thrown(BadRequestException)
        e.errorCode == "CURRENT_PASSWORD_INCORRECT"
        user.isActive
    }

    def "deactivateOwnAccount throws not-found for an unknown or already deactivated account"() {
        given:
        def userId = UUID.randomUUID()

        when:
        userService.deactivateOwnAccount(userId, "raw", null)

        then:
        1 * userRepository.findByIdForUpdate(userId) >> found
        0 * accountConfirmation.confirm(*_)
        0 * userRepository.save(_)
        thrown(ResourceNotFoundException)

        where:
        found << [
                Optional.empty(),
                Optional.of(User.builder().id(UUID.randomUUID()).isActive(false).build())
        ]
    }

    def "existsByEmail should return true when email exists"() {
        given:
        def email = "exists@example.com"

        when:
        def result = userService.existsByEmail(email)

        then:
        1 * userRepository.existsByEmail(email) >> true
        result == true
    }

    def "findPreferredLanguageCodes: one lookup per source, preference first then the country default, each language checked once (SESSION-49)"() {
        given:
        def stored = UUID.randomUUID()
        def storedInactive = UUID.randomUUID()
        def byCountry = UUID.randomUUID()
        def nothing = UUID.randomUUID()
        def unknown = UUID.randomUUID()

        when:
        def result = userService.findPreferredLanguageCodes([stored, storedInactive, byCountry, nothing, unknown])

        then:
        1 * userPreferenceRepository.findByUserIdIn(_) >> [
                UserPreference.builder().userId(stored).language("vi").build(),
                UserPreference.builder().userId(storedInactive).language("xx").build()]
        1 * userRepository.findAllById({ it as Set == [byCountry, nothing, unknown] as Set }) >> [
                User.builder().id(byCountry).countryId(704L).build(),
                User.builder().id(nothing).build()]
        1 * referenceService.getCountriesByIds([704L] as Set) >> [704L: CountryResponse.builder().id(704L).defaultLanguageCode("vi").build()]
        1 * referenceService.isActiveLanguage("vi") >> true
        1 * referenceService.isActiveLanguage("xx") >> false
        0 * userRepository.findById(_)
        result == [(stored): "vi", (byCountry): "vi"]
    }

    def "findPreferredLanguageCodes: an empty id set touches nothing (SESSION-49)"() {
        when:
        def result = userService.findPreferredLanguageCodes([])

        then:
        0 * userPreferenceRepository._
        0 * userRepository._
        result == [:]
    }

    def "findPreferredLanguageCode: an active stored preference wins over the country default (A10)"() {
        given:
        def id = UUID.randomUUID()

        when:
        def result = userService.findPreferredLanguageCode(id)

        then:
        1 * userPreferenceRepository.findByUserId(id) >> Optional.of(UserPreference.builder().userId(id).language("vi").build())
        1 * referenceService.isActiveLanguage("vi") >> true
        0 * userRepository.findById(_)
        result == Optional.of("vi")
    }

    def "findPreferredLanguageCode: no preference row falls back to the country's default language (A10)"() {
        given:
        def id = UUID.randomUUID()
        def user = User.builder().id(id).countryId(704L).isActive(false).build()

        when:
        def result = userService.findPreferredLanguageCode(id)

        then:
        1 * userPreferenceRepository.findByUserId(id) >> Optional.empty()
        1 * userRepository.findById(id) >> Optional.of(user)
        1 * referenceService.getCountriesByIds([704L]) >> [704L: CountryResponse.builder().id(704L).defaultLanguageCode("vi").build()]
        1 * referenceService.isActiveLanguage("vi") >> true
        result == Optional.of("vi")
    }

    def "findPreferredLanguageCode: an inactive stored language is skipped for the country default (A10)"() {
        given:
        def id = UUID.randomUUID()

        when:
        def result = userService.findPreferredLanguageCode(id)

        then:
        1 * userPreferenceRepository.findByUserId(id) >> Optional.of(UserPreference.builder().userId(id).language("xx").build())
        1 * referenceService.isActiveLanguage("xx") >> false
        1 * userRepository.findById(id) >> Optional.of(User.builder().id(id).countryId(704L).build())
        1 * referenceService.getCountriesByIds([704L]) >> [704L: CountryResponse.builder().id(704L).defaultLanguageCode("vi").build()]
        1 * referenceService.isActiveLanguage("vi") >> true
        result == Optional.of("vi")
    }

    def "findPreferredLanguageCode: empty when there is no preference, no country, or no default (A10)"() {
        given:
        def id = UUID.randomUUID()

        when:
        def result = userService.findPreferredLanguageCode(id)

        then:
        1 * userPreferenceRepository.findByUserId(id) >> Optional.empty()
        1 * userRepository.findById(id) >> Optional.of(User.builder().id(id).build())
        0 * referenceService.getCountriesByIds(_)
        result == Optional.empty()
    }

    def "existsByEmail should return false when email does not exist"() {
        given:
        def email = "notexists@example.com"

        when:
        def result = userService.existsByEmail(email)

        then:
        1 * userRepository.existsByEmail(email) >> false
        result == false
    }

    def "existsByUsername should return true when username exists"() {
        given:
        def username = "existinguser"

        when:
        def result = userService.existsByUsername(username)

        then:
        1 * userRepository.existsByUsername(username) >> true
        result == true
    }

    def "existsByUsername should return false when username does not exist"() {
        given:
        def username = "newuser"

        when:
        def result = userService.existsByUsername(username)

        then:
        1 * userRepository.existsByUsername(username) >> false
        result == false
    }

    def "toUserResponse should correctly map user with location"() {
        given:
        def userId = UUID.randomUUID()
        def point = geometryFactory.createPoint(new Coordinate(-74.0060, 40.7128))
        def user = User.builder()
                .id(userId)
                .email("test@example.com")
                .firstName("John")
                .lastName("Doe")
                .username("johndoe")
                .location(point)
                .city("New York")
                .country("USA")
                .isEmailVerified(true)
                .isActive(true)
                .build()

        when:
        def result = userService.getUserById(userId)

        then:
        1 * userRepository.findByIdAndIsActiveTrue(userId) >> Optional.of(user)
        result.location != null
        result.location.latitude == 40.7128
        result.location.longitude == -74.0060
        result.city == "New York"
        result.country == "USA"
        result.roles.isEmpty()   // A37: roles are not read from the entity (the web layer fills them from the token)
    }

    def "changePassword confirms the caller and then sets the new password in Keycloak"() {
        given:
        def userId = UUID.randomUUID()
        def user = User.builder().id(userId).email("test@example.com").isActive(true).build()

        when:
        userService.changePassword(userId, password, code, "newRaw12345")

        then:
        1 * userRepository.findByIdAndIsActiveTrue(userId) >> Optional.of(user)
        1 * accountConfirmation.confirm(userId, ConfirmationPurpose.CHANGE_PASSWORD, password, code)
        1 * keycloakCredentials.setPassword(userId, "newRaw12345")
        0 * userRepository.save(_)

        where:
        password | code
        "oldRaw" | null
        null     | "123456"
    }

    def "changePassword sets nothing in Keycloak when the confirmation fails"() {
        given:
        def userId = UUID.randomUUID()
        def user = User.builder().id(userId).email("test@example.com").isActive(true).build()

        when:
        userService.changePassword(userId, "wrongRaw", null, "newRaw12345")

        then:
        1 * userRepository.findByIdAndIsActiveTrue(userId) >> Optional.of(user)
        1 * accountConfirmation.confirm(userId, ConfirmationPurpose.CHANGE_PASSWORD, "wrongRaw", null) >>
                { throw new BadRequestException("CURRENT_PASSWORD_INCORRECT", "Current password is incorrect", null) }
        0 * keycloakCredentials.setPassword(*_)
        def e = thrown(BadRequestException)
        e.errorCode == "CURRENT_PASSWORD_INCORRECT"
    }

    def "changePassword throws ResourceNotFoundException when user not found"() {
        given:
        def userId = UUID.randomUUID()

        when:
        userService.changePassword(userId, "oldRaw", null, "newRaw12345")

        then:
        1 * userRepository.findByIdAndIsActiveTrue(userId) >> Optional.empty()
        0 * accountConfirmation.confirm(*_)
        0 * keycloakCredentials.setPassword(*_)
        thrown(ResourceNotFoundException)
    }

    def "sendConfirmationCode emails the account in its preferred language"() {
        given:
        def userId = UUID.randomUUID()
        def user = User.builder().id(userId).email("test@example.com").isActive(true).build()
        def expected = ConfirmationCodeResponse.builder().resendAfterSeconds(60).expiresInSeconds(900).build()

        when:
        def result = userService.sendConfirmationCode(userId, ConfirmationPurpose.DEACTIVATE)

        then:
        1 * userRepository.findByIdAndIsActiveTrue(userId) >> Optional.of(user)
        1 * userPreferenceRepository.findByUserId(userId) >> Optional.empty()
        1 * userRepository.findById(userId) >> Optional.of(user)
        1 * accountConfirmation.sendCode(userId, "test@example.com", ConfirmationPurpose.DEACTIVATE, Optional.empty()) >> expected
        result.is(expected)
    }

    def "sendConfirmationCode is not-found for an unknown or deactivated account"() {
        given:
        def userId = UUID.randomUUID()

        when:
        userService.sendConfirmationCode(userId, ConfirmationPurpose.CHANGE_PASSWORD)

        then:
        1 * userRepository.findByIdAndIsActiveTrue(userId) >> Optional.empty()
        0 * accountConfirmation.sendCode(*_)
        thrown(ResourceNotFoundException)
    }

    // ── A33: email verification ──────────────────────────────────

    def "sendEmailVerification requests the mail when Keycloak does not hold the email as verified"() {
        given:
        def userId = UUID.randomUUID()
        def user = User.builder().id(userId).email("test@example.com").isActive(true).build()

        when:
        def result = userService.sendEmailVerification(userId)

        then:
        1 * userRepository.findByIdAndIsActiveTrue(userId) >> Optional.of(user)
        1 * accountConfirmation.isEmailVerifiedInKeycloak(userId) >> false
        1 * accountConfirmation.sendVerificationEmail(userId, "test@example.com") >> 60L
        !result.alreadyVerified
        result.resendAfterSeconds == 60
        0 * userRepository.save(_)
    }

    def "sendEmailVerification sends nothing and updates the copy when Keycloak already has the email verified"() {
        given:
        def userId = UUID.randomUUID()
        def user = User.builder().id(userId).email("test@example.com").isActive(true).isEmailVerified(false).build()

        when:
        def result = userService.sendEmailVerification(userId)

        then:
        2 * userRepository.findByIdAndIsActiveTrue(userId) >> Optional.of(user)
        1 * accountConfirmation.isEmailVerifiedInKeycloak(userId) >> true
        0 * accountConfirmation.sendVerificationEmail(*_)
        1 * userRepository.save({ User u -> u.isEmailVerified })
        result.alreadyVerified
        result.resendAfterSeconds == 0
    }

    def "sendEmailVerification refuses an account with no email before asking Keycloak"() {
        given:
        def userId = UUID.randomUUID()
        def user = User.builder().id(userId).email(email).isActive(true).build()

        when:
        userService.sendEmailVerification(userId)

        then:
        1 * userRepository.findByIdAndIsActiveTrue(userId) >> Optional.of(user)
        0 * accountConfirmation._
        def e = thrown(BadRequestException)
        e.errorCode == "VERIFICATION_EMAIL_UNAVAILABLE"

        where:
        email << [null, "  "]
    }

    def "sendEmailVerification is not-found for an unknown or deactivated account"() {
        given:
        def userId = UUID.randomUUID()

        when:
        userService.sendEmailVerification(userId)

        then:
        1 * userRepository.findByIdAndIsActiveTrue(userId) >> Optional.empty()
        0 * accountConfirmation._
        thrown(ResourceNotFoundException)
    }

    def "markEmailVerified sets the flag once, and does nothing when it is already set or the user is gone"() {
        given:
        def userId = UUID.randomUUID()

        when: "unverified"
        userService.markEmailVerified(userId)

        then:
        1 * userRepository.findByIdAndIsActiveTrue(userId) >> Optional.of(User.builder().id(userId).isActive(true).isEmailVerified(false).build())
        1 * userRepository.save({ User u -> u.isEmailVerified })

        when: "already verified"
        userService.markEmailVerified(userId)

        then:
        1 * userRepository.findByIdAndIsActiveTrue(userId) >> Optional.of(User.builder().id(userId).isActive(true).isEmailVerified(true).build())
        0 * userRepository.save(_)

        when: "unknown or deactivated"
        userService.markEmailVerified(userId)

        then:
        1 * userRepository.findByIdAndIsActiveTrue(userId) >> Optional.empty()
        0 * userRepository.save(_)
    }

    // ── updateLastLogin ──────────────────────────────────────────────────────

    def "updateLastLogin sets lastLoginAt to now"() {
        given:
        def userId = UUID.randomUUID()
        def user = User.builder()
                .id(userId)
                .email("test@example.com")
                .isActive(true)
                .build()

        when:
        userService.updateLastLogin(userId)

        then:
        1 * userRepository.findById(userId) >> Optional.of(user)
        1 * userRepository.save({ User u -> u.lastLoginAt != null }) >> user
    }

    def "updateLastLogin throws ResourceNotFoundException when user not found"() {
        given:
        def userId = UUID.randomUUID()

        when:
        userService.updateLastLogin(userId)

        then:
        1 * userRepository.findById(userId) >> Optional.empty()
        thrown(ResourceNotFoundException)
    }

    // ── searchUserSummaries (SESSION-GL-64) ──────────────────────────────────

    def "searchUserSummaries returns first and last name only, never a username or email, with the avatar"() {
        given:
        def id = UUID.randomUUID()
        def user = User.builder().id(id).firstName("Tuấn").lastName("Nguyễn").username("handle")
                .email("x@example.com").avatarUrl("http://img/1").isActive(true).build()

        when:
        def result = userService.searchUserSummaries([id], "tuan", 5)

        then:
        1 * userRepository.searchInScope([id], "tuan", 5) >> [user]
        result*.id == [id]
        result*.fullName == ["Tuấn Nguyễn"]
        result*.avatarUrl == ["http://img/1"]
    }

    def "searchUserSummaries builds the name from whichever of first and last name exists"() {
        given:
        def onlyFirst = User.builder().id(UUID.randomUUID()).firstName(" Madonna ").lastName(null).username("m").isActive(true).build()
        def onlyLast = User.builder().id(UUID.randomUUID()).firstName(null).lastName("Cher").username("c").isActive(true).build()

        when:
        def result = userService.searchUserSummaries([onlyFirst.id, onlyLast.id], null, 5)

        then:
        1 * userRepository.searchInScope(_, null, 5) >> [onlyFirst, onlyLast]
        result*.fullName == ["Madonna", "Cher"]
    }

    def "searchUserSummaries searches nothing for an empty scope or a non-positive size"() {
        when:
        def none = userService.searchUserSummaries(scope, "an", size)

        then:
        0 * userRepository.searchInScope(_, _, _)
        none == []

        where:
        scope            | size
        null             | 5
        []               | 5
        [UUID.randomUUID()] | 0
        [UUID.randomUUID()] | -1
    }

    def "searchUserSummaries never asks for more than 100 rows"() {
        given:
        def id = UUID.randomUUID()

        when:
        userService.searchUserSummaries([id], "an", 5000)

        then:
        1 * userRepository.searchInScope([id], "an", 100) >> []
    }

    // ── searchUsers ──────────────────────────────────────────────────────────

    private User searchResultUser(UUID id, String firstName, String lastName, String username) {
        User.builder()
                .id(id)
                .email("${username}@example.com")
                .firstName(firstName)
                .lastName(lastName)
                .username(username)
                .city("Hanoi")
                .country("Vietnam")
                .isActive(true)
                .build()
    }

    def "searchUsers returns matches with NONE friendship status by default"() {
        given:
        def callerId = UUID.randomUUID()
        def otherId = UUID.randomUUID()
        def pageable = PageRequest.of(0, 20)
        def page = new PageImpl<>([searchResultUser(otherId, "Jane", "Doe", "janedoe")])

        when:
        def result = userService.searchUsers(callerId, "jane", pageable)

        then:
        1 * userRepository.searchAll(callerId, "jane", pageable) >> page
        1 * userFriendService.getAcceptedFriendIds(callerId) >> []
        1 * userFriendService.getPendingSentRequests(callerId) >> []
        1 * userFriendService.getPendingReceivedRequests(callerId) >> []
        result.content.size() == 1
        result.content[0].fullName == "Jane Doe"
        result.content[0].username == "janedoe"
        result.content[0].city == "Hanoi"
        result.content[0].friendshipStatus == UserFriendshipStatus.NONE
    }

    def "searchUsers marks accepted friends as FRIENDS"() {
        given:
        def callerId = UUID.randomUUID()
        def friendId = UUID.randomUUID()
        def pageable = PageRequest.of(0, 20)
        def page = new PageImpl<>([searchResultUser(friendId, "Jane", "Doe", "janedoe")])

        when:
        def result = userService.searchUsers(callerId, "jane", pageable)

        then:
        1 * userRepository.searchAll(callerId, "jane", pageable) >> page
        1 * userFriendService.getAcceptedFriendIds(callerId) >> [friendId]
        1 * userFriendService.getPendingSentRequests(callerId) >> []
        1 * userFriendService.getPendingReceivedRequests(callerId) >> []
        result.content[0].friendshipStatus == UserFriendshipStatus.FRIENDS
    }

    def "searchUsers marks a pending sent request as PENDING_SENT"() {
        given:
        def callerId = UUID.randomUUID()
        def targetId = UUID.randomUUID()
        def pageable = PageRequest.of(0, 20)
        def page = new PageImpl<>([searchResultUser(targetId, "Jane", "Doe", "janedoe")])
        def sentRequest = FriendRequestResponse.builder().senderId(callerId).receiverId(targetId).build()

        when:
        def result = userService.searchUsers(callerId, "jane", pageable)

        then:
        1 * userRepository.searchAll(callerId, "jane", pageable) >> page
        1 * userFriendService.getAcceptedFriendIds(callerId) >> []
        1 * userFriendService.getPendingSentRequests(callerId) >> [sentRequest]
        1 * userFriendService.getPendingReceivedRequests(callerId) >> []
        result.content[0].friendshipStatus == UserFriendshipStatus.PENDING_SENT
    }

    def "searchUsers marks a pending received request as PENDING_RECEIVED"() {
        given:
        def callerId = UUID.randomUUID()
        def targetId = UUID.randomUUID()
        def pageable = PageRequest.of(0, 20)
        def page = new PageImpl<>([searchResultUser(targetId, "Jane", "Doe", "janedoe")])
        def receivedRequest = FriendRequestResponse.builder().senderId(targetId).receiverId(callerId).build()

        when:
        def result = userService.searchUsers(callerId, "jane", pageable)

        then:
        1 * userRepository.searchAll(callerId, "jane", pageable) >> page
        1 * userFriendService.getAcceptedFriendIds(callerId) >> []
        1 * userFriendService.getPendingSentRequests(callerId) >> []
        1 * userFriendService.getPendingReceivedRequests(callerId) >> [receivedRequest]
        result.content[0].friendshipStatus == UserFriendshipStatus.PENDING_RECEIVED
    }

    def "searchUsers falls back to username for fullName when names are missing"() {
        given:
        def callerId = UUID.randomUUID()
        def otherId = UUID.randomUUID()
        def pageable = PageRequest.of(0, 20)
        def page = new PageImpl<>([searchResultUser(otherId, null, null, "janedoe")])

        when:
        def result = userService.searchUsers(callerId, "jane", pageable)

        then:
        1 * userRepository.searchAll(callerId, "jane", pageable) >> page
        1 * userFriendService.getAcceptedFriendIds(callerId) >> []
        1 * userFriendService.getPendingSentRequests(callerId) >> []
        1 * userFriendService.getPendingReceivedRequests(callerId) >> []
        result.content[0].fullName == "janedoe"
    }

    def "searchUsers throws BadRequestException when keyword is blank"() {
        given:
        def callerId = UUID.randomUUID()
        def pageable = PageRequest.of(0, 20)

        when:
        userService.searchUsers(callerId, "  ", pageable)

        then:
        0 * userRepository.searchAll(_, _, _)
        def e = thrown(BadRequestException)
        e.errorCode == "SEARCH_KEYWORD_TOO_SHORT"
    }

    def "searchUsers throws BadRequestException when keyword is shorter than 2 characters"() {
        given:
        def callerId = UUID.randomUUID()
        def pageable = PageRequest.of(0, 20)

        when:
        userService.searchUsers(callerId, "j", pageable)

        then:
        0 * userRepository.searchAll(_, _, _)
        def e = thrown(BadRequestException)
        e.errorCode == "SEARCH_KEYWORD_TOO_SHORT"
        e.errorParams == [min: 2]
    }

    def "searchUsers trims the keyword before querying"() {
        given:
        def callerId = UUID.randomUUID()
        def pageable = PageRequest.of(0, 20)
        def page = new PageImpl<>([])

        when:
        userService.searchUsers(callerId, "  jane  ", pageable)

        then:
        1 * userRepository.searchAll(callerId, "jane", pageable) >> page
        1 * userFriendService.getAcceptedFriendIds(callerId) >> []
        1 * userFriendService.getPendingSentRequests(callerId) >> []
        1 * userFriendService.getPendingReceivedRequests(callerId) >> []
    }

    // ══════════════════════════════════════════════════════════════════════
    // U16 — country / region / language links
    // ══════════════════════════════════════════════════════════════════════


    private User linkedUser(UUID id, Long countryId, Long regionId, String legacyCountry = null) {
        User.builder()
                .id(id).email("linked@example.com").firstName("Lin").lastName("Ked")
                .isActive(true)
                .countryId(countryId).regionId(regionId).country(legacyCountry)
                .build()
    }

    private static CountryResponse country(Long id, String name) {
        CountryResponse.builder().id(id).iso2("VN").iso3("VNM").name(name).build()
    }

    private static RegionResponse region(Long id, String name) {
        RegionResponse.builder().id(id).countryId(7L).isoCode("VN-SG").name(name).nativeName(name).build()
    }

    // ---------- updateProfile geo rules ----------

    def "updateProfile with a country sets both ids, and an absent regionId clears the stored region"() {
        given:
        referenceService.getCountriesByIds(_) >> [:]
        referenceService.getRegionsByIds(_) >> [:]
        def userId = UUID.randomUUID()
        def user = linkedUser(userId, 7L, 80L)

        when:
        userService.updateProfile(userId, userId, UpdateProfileRequest.builder().countryId(7L).build())

        then:
        1 * userRepository.findByIdForUpdate(userId) >> Optional.of(user) // A26: a geo change takes the row lock
        1 * referenceService.requireValidSelection(7L, null)
        1 * userRepository.save({ User u -> u.countryId == 7L && u.regionId == null }) >> { User u -> u }
    }

    def "updateProfile with only a regionId validates it against the stored country"() {
        given:
        referenceService.getCountriesByIds(_) >> [:]
        referenceService.getRegionsByIds(_) >> [:]
        def userId = UUID.randomUUID()
        def user = linkedUser(userId, 7L, null)

        when:
        userService.updateProfile(userId, userId, UpdateProfileRequest.builder().regionId(80L).build())

        then:
        1 * userRepository.findByIdForUpdate(userId) >> Optional.of(user) // A26: a geo change takes the row lock
        1 * referenceService.requireValidSelection(7L, 80L)
        1 * userRepository.save({ User u -> u.countryId == 7L && u.regionId == 80L }) >> { User u -> u }
    }

    def "updateProfile with a region but no stored country is rejected and saves nothing"() {
        given:
        def userId = UUID.randomUUID()
        def user = linkedUser(userId, null, null)
        referenceService.requireValidSelection(null, 80L) >> { throw new BadRequestException("A region cannot be selected without a country") }

        when:
        userService.updateProfile(userId, userId, UpdateProfileRequest.builder().regionId(80L).build())

        then:
        1 * userRepository.findByIdForUpdate(userId) >> Optional.of(user) // A26: a geo change takes the row lock
        thrown(BadRequestException)
        0 * userRepository.save(_)
    }

    def "updateProfile rejects an invalid selection before applying any other field"() {
        given:
        def userId = UUID.randomUUID()
        def user = linkedUser(userId, null, null)
        referenceService.requireValidSelection(99L, null) >> { throw new BadRequestException("Unknown or inactive country: 99") }

        when:
        userService.updateProfile(userId, userId, UpdateProfileRequest.builder().firstName("Changed").countryId(99L).build())

        then:
        1 * userRepository.findByIdForUpdate(userId) >> Optional.of(user) // A26: a geo change takes the row lock
        thrown(BadRequestException)
        user.firstName == "Lin"
        0 * userRepository.save(_)
    }

    def "updateProfile that names neither country nor region leaves the geo fields and the reference domain alone"() {
        given:
        referenceService.getCountriesByIds(_) >> [:]
        referenceService.getRegionsByIds(_) >> [:]
        def userId = UUID.randomUUID()
        def user = linkedUser(userId, 7L, 80L)

        when:
        userService.updateProfile(userId, userId, UpdateProfileRequest.builder().bio("only the bio").build())

        then:
        1 * userRepository.findByIdAndIsActiveTrue(userId) >> Optional.of(user)
        0 * referenceService.requireValidSelection(*_)
        1 * userRepository.save({ User u -> u.countryId == 7L && u.regionId == 80L && u.bio == "only the bio" }) >> { User u -> u }
    }

    def "U35: clearCountry removes the country, the region and the location, and asks the reference domain nothing"() {
        given:
        referenceService.getCountriesByIds(_) >> [:]
        referenceService.getRegionsByIds(_) >> [:]
        def userId = UUID.randomUUID()
        def user = linkedUser(userId, 7L, 80L, "Viet Nam")
        user.setLocation(new org.locationtech.jts.geom.GeometryFactory(new org.locationtech.jts.geom.PrecisionModel(), 4326)
                .createPoint(new org.locationtech.jts.geom.Coordinate(106.7, 10.8)))

        when:
        userService.updateProfile(userId, userId, UpdateProfileRequest.builder().clearCountry(true).bio("kept").build())

        then:
        1 * userRepository.findByIdForUpdate(userId) >> Optional.of(user) // A26: clearing the country takes the row lock
        0 * referenceService.requireValidSelection(*_)
        1 * userRepository.save({ User u -> u.countryId == null && u.regionId == null && u.location == null && u.country == null && u.bio == "kept" }) >> { User u -> u }
    }

    def "U35: clearCountry together with a country, a region or a location is COUNTRY_CHANGE_CONFLICT and saves nothing"() {
        given:
        def userId = UUID.randomUUID()
        def user = linkedUser(userId, 7L, 80L)

        when:
        userService.updateProfile(userId, userId, request)

        then:
        1 * userRepository.findByIdForUpdate(userId) >> Optional.of(user) // A26: a geo request takes the row lock
        def e = thrown(BadRequestException)
        e.errorCode == "COUNTRY_CHANGE_CONFLICT"
        0 * userRepository.save(_)

        where:
        request << [
                UpdateProfileRequest.builder().clearCountry(true).countryId(7L).build(),
                UpdateProfileRequest.builder().clearCountry(true).regionId(80L).build(),
                UpdateProfileRequest.builder().clearCountry(true).location(new LocationRequest(latitude: 10.8d, longitude: 106.7d)).build(),
        ]
    }

    def "U35: clearCountry false or absent leaves the geo fields alone"() {
        given:
        referenceService.getCountriesByIds(_) >> [:]
        referenceService.getRegionsByIds(_) >> [:]
        def userId = UUID.randomUUID()
        def user = linkedUser(userId, 7L, 80L)

        when:
        userService.updateProfile(userId, userId, UpdateProfileRequest.builder().clearCountry(false).bio("x").build())

        then:
        1 * userRepository.findByIdAndIsActiveTrue(userId) >> Optional.of(user)
        1 * userRepository.save({ User u -> u.countryId == 7L && u.regionId == 80L }) >> { User u -> u }
    }

    // ---------- responses: resolved names, legacy fallback, batching ----------

    def "a single-user read resolves country and region names with one lookup each"() {
        given:
        def userId = UUID.randomUUID()
        userRepository.findByIdAndIsActiveTrue(userId) >> Optional.of(linkedUser(userId, 7L, 80L, "old text"))

        when:
        def result = userService.getUserById(userId)

        then:
        1 * referenceService.getCountriesByIds({ it as Set == [7L] as Set }) >> [(7L): country(7L, "Vietnam")]
        1 * referenceService.getRegionsByIds({ it as Set == [80L] as Set }) >> [(80L): region(80L, "Ho Chi Minh")]
        result.country == "Vietnam"       // the linked name wins over the legacy text
        result.countryId == 7L
        result.regionId == 80L
        result.regionName == "Ho Chi Minh"
    }

    def "a user with only legacy country text shows it, and the reference domain is not called at all"() {
        given:
        def userId = UUID.randomUUID()
        userRepository.findByIdAndIsActiveTrue(userId) >> Optional.of(linkedUser(userId, null, null, "Viet Nam (typed)"))

        when:
        def result = userService.getUserById(userId)

        then:
        0 * referenceService._
        result.country == "Viet Nam (typed)"
        result.countryId == null
        result.regionName == null
    }

    def "a linked id the reference domain cannot resolve falls back to the legacy text and a null region name"() {
        given:
        def userId = UUID.randomUUID()
        userRepository.findByIdAndIsActiveTrue(userId) >> Optional.of(linkedUser(userId, 7L, 80L, "legacy"))

        when:
        def result = userService.getUserById(userId)

        then:
        1 * referenceService.getCountriesByIds(_) >> [:]
        1 * referenceService.getRegionsByIds(_) >> [:]
        result.country == "legacy"
        result.countryId == 7L
        result.regionName == null
    }

    def "getUsersByIds sets the ids but deliberately does not call the reference domain (hot-path cost)"() {
        given:
        def a = linkedUser(UUID.randomUUID(), 7L, 80L, "legacy a")
        def b = linkedUser(UUID.randomUUID(), null, null, null)
        userRepository.findAllById(_) >> [a, b]

        when:
        def result = userService.getUsersByIds([a.id, b.id])

        then:
        0 * referenceService._
        result[a.id].countryId == 7L
        result[a.id].regionId == 80L
        result[a.id].country == "legacy a"   // unresolved: the legacy text, never a looked-up name
        result[a.id].regionName == null
        result[b.id].countryId == null
    }

    def "getActiveUserIds asks the repository once for ids only and returns exactly what it returns"() {
        given:
        def a = UUID.randomUUID()
        def b = UUID.randomUUID()

        when:
        def result = userService.getActiveUserIds([a, b])

        then:
        1 * userRepository.findActiveIdsByIdIn([a, b]) >> [a]
        0 * userRepository.findAllById(_)
        result == [a] as Set
    }

    def "getRegionIdsByUserIds asks the repository once and maps each user to the region it returned"() {
        given:
        def a = UUID.randomUUID()
        def b = UUID.randomUUID()

        when:
        def result = userService.getRegionIdsByUserIds([a, b])

        then:
        1 * userRepository.findRegionsByIdIn([a, b]) >> [new UserRegionRow(a, 21L)]
        0 * userRepository.findAllById(_)
        result == [(a): 21L]
    }

    def "getRegionIdsByUserIds with no ids does not query"() {
        when:
        def result = userService.getRegionIdsByUserIds(ids)

        then:
        0 * userRepository._
        result.isEmpty()

        where:
        ids << [null, []]
    }

    def "getActiveUserIds with no ids does not query"() {
        when:
        def result = userService.getActiveUserIds(ids)

        then:
        0 * userRepository._
        result.isEmpty()

        where:
        ids << [[], null]
    }

    def "searchUsers resolves every country name on the page with ONE lookup, however many rows"() {
        given:
        def callerId = UUID.randomUUID()
        def pageable = PageRequest.of(0, 20)
        def u1 = linkedUser(UUID.randomUUID(), 7L, null)
        def u2 = linkedUser(UUID.randomUUID(), 7L, null)          // same country as u1: still one id
        def u3 = linkedUser(UUID.randomUUID(), 8L, null)
        def u4 = linkedUser(UUID.randomUUID(), null, null, "Typed Land")
        def u5 = linkedUser(UUID.randomUUID(), null, null, null)
        userRepository.searchAll(callerId, "lin", pageable) >> new PageImpl<>([u1, u2, u3, u4, u5])
        userFriendService.getAcceptedFriendIds(callerId) >> []
        userFriendService.getPendingSentRequests(callerId) >> []
        userFriendService.getPendingReceivedRequests(callerId) >> []

        when:
        def result = userService.searchUsers(callerId, "lin", pageable)

        then:
        1 * referenceService.getCountriesByIds({ it as Set == [7L, 8L] as Set }) >> [(7L): country(7L, "Vietnam"), (8L): country(8L, "Thailand")]
        0 * referenceService.getRegionsByIds(_)
        result.content*.country == ["Vietnam", "Vietnam", "Thailand", "Typed Land", null]
    }

    def "searchUsers makes no reference call when nobody on the page has a linked country"() {
        given:
        def callerId = UUID.randomUUID()
        def pageable = PageRequest.of(0, 20)
        userRepository.searchAll(callerId, "lin", pageable) >> new PageImpl<>([linkedUser(UUID.randomUUID(), null, null, "Typed Land")])
        userFriendService.getAcceptedFriendIds(callerId) >> []
        userFriendService.getPendingSentRequests(callerId) >> []
        userFriendService.getPendingReceivedRequests(callerId) >> []

        when:
        def result = userService.searchUsers(callerId, "lin", pageable)

        then:
        0 * referenceService._
        result.content[0].country == "Typed Land"
    }
}
