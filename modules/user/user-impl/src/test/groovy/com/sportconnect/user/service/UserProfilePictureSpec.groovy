package com.sportconnect.user.service

import com.fasterxml.jackson.databind.ObjectMapper
import com.sportconnect.auth.api.service.KeycloakCredentialService
import com.sportconnect.common.exception.BadRequestException
import com.sportconnect.common.exception.ConflictException
import com.sportconnect.common.exception.ResourceNotFoundException
import com.sportconnect.media.api.model.MediaPurpose
import com.sportconnect.media.api.service.MediaService
import com.sportconnect.reference.api.service.ReferenceService
import com.sportconnect.sport.api.service.UserSportProfileService
import com.sportconnect.user.api.dto.UpdateProfileRequest
import com.sportconnect.user.api.service.UserFriendService
import com.sportconnect.user.entity.User
import com.sportconnect.user.repository.UserPreferenceRepository
import com.sportconnect.user.repository.UserRepository
import org.springframework.data.redis.core.StreamOperations
import org.springframework.data.redis.core.StringRedisTemplate
import spock.lang.Specification
import spock.lang.Subject

/**
 * U30: a user's avatar and cover are set from an uploaded {@code mediaId}. The rules under test: claim for the right purpose and the
 * caller, release of the replaced picture, one batched URL lookup, the row lock whenever a picture changes, a raw URL only when it
 * equals the stored one, the conflict and the removal forms, and that a refused request changes nothing.
 */
class UserProfilePictureSpec extends Specification {

    UserRepository userRepository = Mock()
    MediaService mediaService = Mock()
    StringRedisTemplate stringRedisTemplate = Mock()

    @Subject
    UserServiceImpl userService = new UserServiceImpl(userRepository, Mock(AccountConfirmationService),
            Mock(KeycloakCredentialService), Mock(UserFriendService), Mock(UserSportProfileService), stringRedisTemplate,
            new ObjectMapper(), Mock(ReferenceService), Mock(UserPreferenceRepository), Mock(UserAccessStateCache),
            Mock(UserProvisioningLock), mediaService)

    UUID userId = UUID.randomUUID()
    UUID newId = UUID.randomUUID()
    UUID oldId = UUID.randomUUID()

    def user(Map fields = [:]) {
        def builder = User.builder().id(userId).email("a@example.com").firstName("A").lastName("B").isActive(true)
        User u = builder.build()
        fields.each { k, v -> u."$k" = v }
        return u
    }

    def "a new avatar is claimed for the caller as USER_AVATAR and stored with its CDN URL"() {
        given:
        def u = user()

        when:
        userService.updateProfile(userId, userId, UpdateProfileRequest.builder().avatarMediaId(newId).build())

        then:
        1 * userRepository.findByIdForUpdate(userId) >> Optional.of(u)
        0 * userRepository.findByIdAndIsActiveTrue(_)
        1 * mediaService.claim(newId, userId, MediaPurpose.USER_AVATAR)
        1 * mediaService.getUrls([newId]) >> [(newId): "https://cdn.example/m/${newId}/full.webp".toString()]
        1 * userRepository.save(_) >> { User saved -> saved }
        u.avatarMediaId == newId
        u.avatarUrl == "https://cdn.example/m/${newId}/full.webp"
        0 * mediaService.release(_)
        _ * stringRedisTemplate.opsForStream() >> Mock(StreamOperations)
    }

    def "a new cover is claimed as USER_COVER and avatar and cover share one URL lookup"() {
        given:
        def coverId = UUID.randomUUID()
        def u = user()

        when:
        userService.updateProfile(userId, userId,
                UpdateProfileRequest.builder().avatarMediaId(newId).coverMediaId(coverId).build())

        then:
        1 * userRepository.findByIdForUpdate(userId) >> Optional.of(u)
        1 * mediaService.claim(newId, userId, MediaPurpose.USER_AVATAR)
        1 * mediaService.claim(coverId, userId, MediaPurpose.USER_COVER)
        1 * mediaService.getUrls({ it as Set == [newId, coverId] as Set }) >> [(newId): "A", (coverId): "C"]
        1 * userRepository.save(_) >> { User saved -> saved }
        u.avatarUrl == "A"
        u.coverUrl == "C"
        u.coverMediaId == coverId
        _ * stringRedisTemplate.opsForStream() >> Mock(StreamOperations)
    }

    def "replacing a picture releases the previous uploaded one, after the new one is claimed"() {
        given:
        def u = user(avatarMediaId: oldId, avatarUrl: "https://cdn.example/old")

        when:
        userService.updateProfile(userId, userId, UpdateProfileRequest.builder().avatarMediaId(newId).build())

        then:
        1 * userRepository.findByIdForUpdate(userId) >> Optional.of(u)
        1 * mediaService.claim(newId, userId, MediaPurpose.USER_AVATAR)
        1 * mediaService.getUrls([newId]) >> [(newId): "https://cdn.example/new"]

        then:
        1 * mediaService.release(oldId)
        1 * userRepository.save(_) >> { User saved -> saved }
        u.avatarMediaId == newId
        _ * stringRedisTemplate.opsForStream() >> Mock(StreamOperations)
    }

    def "a claim that fails releases nothing, keeps the old picture and is never saved (the rollback itself is the IT's)"() {
        given:
        def u = user(avatarMediaId: oldId, avatarUrl: "https://cdn.example/old")

        when:
        userService.updateProfile(userId, userId, UpdateProfileRequest.builder().firstName("New").avatarMediaId(newId).build())

        then:
        1 * userRepository.findByIdForUpdate(userId) >> Optional.of(u)
        1 * mediaService.claim(newId, userId, MediaPurpose.USER_AVATAR) >>
                { throw new ConflictException("MEDIA_ALREADY_USED", "used", null) }
        def e = thrown(ConflictException)
        e.errorCode == "MEDIA_ALREADY_USED"
        0 * mediaService.release(_)
        0 * userRepository.save(_)
        u.avatarMediaId == oldId
    }

    def "sending the stored media id again changes nothing and does not claim"() {
        given:
        def u = user(avatarMediaId: oldId, avatarUrl: "https://cdn.example/old")

        when:
        userService.updateProfile(userId, userId, UpdateProfileRequest.builder().avatarMediaId(oldId).build())

        then:
        1 * userRepository.findByIdForUpdate(userId) >> Optional.of(u)
        0 * mediaService._
        1 * userRepository.save(_) >> { User saved -> saved }
        u.avatarMediaId == oldId
        u.avatarUrl == "https://cdn.example/old"
    }

    def "removing the avatar releases the uploaded picture and clears the id and the URL"() {
        given:
        def u = user(avatarMediaId: oldId, avatarUrl: "https://cdn.example/old")

        when:
        userService.updateProfile(userId, userId, UpdateProfileRequest.builder().removeAvatar(true).build())

        then:
        1 * userRepository.findByIdForUpdate(userId) >> Optional.of(u)
        1 * mediaService.release(oldId)
        0 * mediaService.claim(*_)
        0 * mediaService.getUrls(*_)
        1 * userRepository.save(_) >> { User saved -> saved }
        u.avatarMediaId == null
        u.avatarUrl == null
        _ * stringRedisTemplate.opsForStream() >> Mock(StreamOperations)
    }

    def "removing a cover that was never uploaded (a legacy URL) only clears the URL"() {
        given:
        def u = user(coverUrl: "https://legacy.example/cover.jpg")

        when:
        userService.updateProfile(userId, userId, UpdateProfileRequest.builder().removeCover(true).build())

        then:
        1 * userRepository.findByIdForUpdate(userId) >> Optional.of(u)
        0 * mediaService._
        1 * userRepository.save(_) >> { User saved -> saved }
        u.coverUrl == null
    }

    def "a media id together with the remove flag of the same picture is MEDIA_CHANGE_CONFLICT"() {
        given:
        def u = user(avatarMediaId: oldId, avatarUrl: "https://cdn.example/old")

        when:
        userService.updateProfile(userId, userId,
                UpdateProfileRequest.builder().avatarMediaId(newId).removeAvatar(true).build())

        then:
        1 * userRepository.findByIdForUpdate(userId) >> Optional.of(u)
        def e = thrown(BadRequestException)
        e.errorCode == "MEDIA_CHANGE_CONFLICT"
        0 * mediaService._
        0 * userRepository.save(_)
    }

    def "a raw URL that is not the stored one is MEDIA_RAW_URL_NOT_ALLOWED and nothing is saved"() {
        given:
        def u = user(avatarUrl: "https://cdn.example/old")

        when:
        userService.updateProfile(userId, userId,
                UpdateProfileRequest.builder().firstName("New").avatarUrl("https://evil.example/x.png").build())

        then:
        1 * userRepository.findByIdAndIsActiveTrue(userId) >> Optional.of(u)
        def e = thrown(BadRequestException)
        e.errorCode == "MEDIA_RAW_URL_NOT_ALLOWED"
        0 * mediaService._
        0 * userRepository.save(_)
        u.firstName == "A"
    }

    def "the same rule holds for the cover URL"() {
        given:
        def u = user()

        when:
        userService.updateProfile(userId, userId, UpdateProfileRequest.builder().coverUrl("https://evil.example/c.png").build())

        then:
        1 * userRepository.findByIdAndIsActiveTrue(userId) >> Optional.of(u)
        def e = thrown(BadRequestException)
        e.errorCode == "MEDIA_RAW_URL_NOT_ALLOWED"
        0 * userRepository.save(_)
    }

    def "an edit that echoes the stored picture URLs (a Google one, an empty one) still works and takes no row lock"() {
        given:
        def u = user(avatarUrl: "https://lh3.googleusercontent.com/a/x")

        when:
        userService.updateProfile(userId, userId, UpdateProfileRequest.builder().bio("hi")
                .avatarUrl("https://lh3.googleusercontent.com/a/x").coverUrl("").build())

        then:
        1 * userRepository.findByIdAndIsActiveTrue(userId) >> Optional.of(u)
        0 * userRepository.findByIdForUpdate(_)
        0 * mediaService._
        1 * userRepository.save(_) >> { User saved -> saved }
        u.avatarUrl == "https://lh3.googleusercontent.com/a/x"
        u.bio == "hi"
    }

    def "a deactivated caller who asks for a picture is refused before any media call"() {
        given:
        def u = user(isActive: false)

        when:
        userService.updateProfile(userId, userId, UpdateProfileRequest.builder().avatarMediaId(newId).build())

        then:
        1 * userRepository.findByIdForUpdate(userId) >> Optional.of(u)
        thrown(ResourceNotFoundException)
        0 * mediaService._
        0 * userRepository.save(_)
    }

    def "remove false and no media fields keep the plain lookup and touch no media"() {
        given:
        def u = user()

        when:
        userService.updateProfile(userId, userId, UpdateProfileRequest.builder().removeAvatar(false).bio("x").build())

        then:
        1 * userRepository.findByIdAndIsActiveTrue(userId) >> Optional.of(u)
        0 * userRepository.findByIdForUpdate(_)
        0 * mediaService._
        1 * userRepository.save(_) >> { User saved -> saved }
    }
}
