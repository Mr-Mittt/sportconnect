package com.sportconnect.user.service

import com.fasterxml.jackson.databind.ObjectMapper
import com.sportconnect.common.exception.BadRequestException
import com.sportconnect.common.exception.ConflictException
import com.sportconnect.common.exception.NotFoundException
import com.sportconnect.user.api.dto.FriendRequestStatus
import com.sportconnect.user.api.dto.UserFriendshipStatus
import com.sportconnect.user.api.dto.UserInfoResponse
import com.sportconnect.user.api.event.FriendRequestAcceptedEvent
import com.sportconnect.user.api.event.FriendRequestCreatedEvent
import com.sportconnect.user.entity.FriendRequest
import com.sportconnect.user.entity.Friendship
import com.sportconnect.user.entity.User
import com.sportconnect.user.repository.FriendRequestRepository
import com.sportconnect.user.repository.FriendshipRepository
import com.sportconnect.user.repository.UserRepository
import org.locationtech.jts.geom.Coordinate
import org.locationtech.jts.geom.GeometryFactory
import org.locationtech.jts.geom.PrecisionModel
import org.springframework.data.redis.connection.stream.MapRecord
import org.springframework.data.redis.core.StreamOperations
import org.springframework.data.redis.core.StringRedisTemplate
import spock.lang.Specification
import spock.lang.Subject

class UserFriendServiceImplSpec extends Specification {

    FriendRequestRepository friendRequestRepository = Mock()
    FriendshipRepository friendshipRepository = Mock()
    UserRepository userRepository = Mock()
    StringRedisTemplate stringRedisTemplate = Mock()
    // Real instance, not a Mock() — a pure value-converter with no side effects, and using the
    // real one lets tests assert on the actual serialized payload publishDomainEvent produces.
    ObjectMapper objectMapper = new ObjectMapper()
    UserOutboxWriter userOutboxWriter = Mock()

    @Subject
    UserFriendServiceImpl service = new UserFriendServiceImpl(
            friendRequestRepository,
            friendshipRepository,
            userRepository,
            stringRedisTemplate,
            objectMapper,
            userOutboxWriter
    )

    UUID senderId = UUID.randomUUID()
    UUID receiverId = UUID.randomUUID()
    UUID requestId = UUID.randomUUID()

    def user(UUID id, String firstName = "Test", String lastName = "User") {
        User.builder().id(id).firstName(firstName).lastName(lastName).isActive(true).build()
    }

    // ─── sendFriendRequest ───────────────────────────────────────────────────

    def "sendFriendRequest should create request when valid"() {
        when:
        service.sendFriendRequest(senderId, receiverId)

        then:
        1 * userRepository.findByIdAndIsActiveTrue(receiverId) >> Optional.of(user(receiverId))
        1 * friendshipRepository.existsByUserIdAndFriendId(senderId, receiverId) >> false
        1 * friendRequestRepository.findBySenderIdAndReceiverIdAndStatus(receiverId, senderId, FriendRequestStatus.PENDING) >> Optional.empty()
        1 * friendRequestRepository.findBySenderIdAndReceiverId(senderId, receiverId) >> Optional.empty()
        1 * friendRequestRepository.save(_ as FriendRequest)
    }

    def "sendFriendRequest should throw BadRequestException when sending to self"() {
        when:
        service.sendFriendRequest(senderId, senderId)

        then:
        def e = thrown(BadRequestException)
        e.errorCode == "FRIEND_REQUEST_SELF"
        0 * friendRequestRepository.save(_)
    }

    def "sendFriendRequest should throw NotFoundException when receiver does not exist"() {
        when:
        service.sendFriendRequest(senderId, receiverId)

        then:
        1 * userRepository.findByIdAndIsActiveTrue(receiverId) >> Optional.empty()
        def e = thrown(NotFoundException)
        e.errorCode == "USER_NOT_FOUND"
    }

    def "sendFriendRequest should throw ConflictException when already friends"() {
        when:
        service.sendFriendRequest(senderId, receiverId)

        then:
        1 * userRepository.findByIdAndIsActiveTrue(receiverId) >> Optional.of(user(receiverId))
        1 * friendshipRepository.existsByUserIdAndFriendId(senderId, receiverId) >> true
        def e = thrown(ConflictException)
        e.errorCode == "ALREADY_FRIENDS"
    }

    def "sendFriendRequest should throw ConflictException when request already pending"() {
        given:
        def existing = FriendRequest.builder().id(requestId).senderId(senderId).receiverId(receiverId)
                .status(FriendRequestStatus.PENDING).build()

        when:
        service.sendFriendRequest(senderId, receiverId)

        then:
        1 * userRepository.findByIdAndIsActiveTrue(receiverId) >> Optional.of(user(receiverId))
        1 * friendshipRepository.existsByUserIdAndFriendId(senderId, receiverId) >> false
        1 * friendRequestRepository.findBySenderIdAndReceiverIdAndStatus(receiverId, senderId, FriendRequestStatus.PENDING) >> Optional.empty()
        1 * friendRequestRepository.findBySenderIdAndReceiverId(senderId, receiverId) >> Optional.of(existing)
        def e = thrown(ConflictException)
        e.errorCode == "FRIEND_REQUEST_ALREADY_PENDING"
        0 * friendRequestRepository.save(_)
    }

    def "sendFriendRequest should reactivate a DECLINED row back to PENDING instead of inserting a second row"() {
        given:
        def existing = FriendRequest.builder().id(requestId).senderId(senderId).receiverId(receiverId)
                .status(FriendRequestStatus.DECLINED).build()

        when:
        service.sendFriendRequest(senderId, receiverId)

        then:
        1 * userRepository.findByIdAndIsActiveTrue(receiverId) >> Optional.of(user(receiverId))
        1 * friendshipRepository.existsByUserIdAndFriendId(senderId, receiverId) >> false
        1 * friendRequestRepository.findBySenderIdAndReceiverIdAndStatus(receiverId, senderId, FriendRequestStatus.PENDING) >> Optional.empty()
        1 * friendRequestRepository.findBySenderIdAndReceiverId(senderId, receiverId) >> Optional.of(existing)
        1 * friendRequestRepository.save({ it.id == requestId && it.status == FriendRequestStatus.PENDING })
    }

    def "sendFriendRequest should reactivate a CANCELLED row back to PENDING"() {
        given:
        def existing = FriendRequest.builder().id(requestId).senderId(senderId).receiverId(receiverId)
                .status(FriendRequestStatus.CANCELLED).build()

        when:
        service.sendFriendRequest(senderId, receiverId)

        then:
        1 * userRepository.findByIdAndIsActiveTrue(receiverId) >> Optional.of(user(receiverId))
        1 * friendshipRepository.existsByUserIdAndFriendId(senderId, receiverId) >> false
        1 * friendRequestRepository.findBySenderIdAndReceiverIdAndStatus(receiverId, senderId, FriendRequestStatus.PENDING) >> Optional.empty()
        1 * friendRequestRepository.findBySenderIdAndReceiverId(senderId, receiverId) >> Optional.of(existing)
        1 * friendRequestRepository.save({ it.id == requestId && it.status == FriendRequestStatus.PENDING })
    }

    def "sendFriendRequest should reactivate a stale ACCEPTED row (friendship since removed) back to PENDING"() {
        given:
        def existing = FriendRequest.builder().id(requestId).senderId(senderId).receiverId(receiverId)
                .status(FriendRequestStatus.ACCEPTED).build()

        when:
        service.sendFriendRequest(senderId, receiverId)

        then:
        1 * userRepository.findByIdAndIsActiveTrue(receiverId) >> Optional.of(user(receiverId))
        // Not currently friends (removeFriend already ran) — passes the earlier "already friends" gate.
        1 * friendshipRepository.existsByUserIdAndFriendId(senderId, receiverId) >> false
        1 * friendRequestRepository.findBySenderIdAndReceiverIdAndStatus(receiverId, senderId, FriendRequestStatus.PENDING) >> Optional.empty()
        1 * friendRequestRepository.findBySenderIdAndReceiverId(senderId, receiverId) >> Optional.of(existing)
        1 * friendRequestRepository.save({ it.id == requestId && it.status == FriendRequestStatus.PENDING })
    }

    def "sendFriendRequest should establish friendship immediately when the receiver already sent the caller a pending request (crossed requests)"() {
        given:
        def reverseRequest = FriendRequest.builder().id(requestId).senderId(receiverId).receiverId(senderId)
                .status(FriendRequestStatus.PENDING).build()

        when:
        service.sendFriendRequest(senderId, receiverId)

        then:
        1 * userRepository.findByIdAndIsActiveTrue(receiverId) >> Optional.of(user(receiverId))
        1 * friendshipRepository.existsByUserIdAndFriendId(senderId, receiverId) >> false
        1 * friendRequestRepository.findBySenderIdAndReceiverIdAndStatus(receiverId, senderId, FriendRequestStatus.PENDING) >> Optional.of(reverseRequest)
        1 * friendRequestRepository.save({ it.id == requestId && it.status == FriendRequestStatus.ACCEPTED })
        2 * friendshipRepository.save(_ as Friendship)
        // Never falls through to the reactivation/fresh-insert path for the (senderId, receiverId) pair.
        0 * friendRequestRepository.findBySenderIdAndReceiverId(_, _)
    }

    // ─── sendFriendRequest: U13 notification outbox ──────────────────────────

    def "sendFriendRequest writes a user.friend_request.created outbox row for the receiver on a fresh request"() {
        when:
        service.sendFriendRequest(senderId, receiverId)

        then:
        1 * userRepository.findByIdAndIsActiveTrue(receiverId) >> Optional.of(user(receiverId))
        1 * friendshipRepository.existsByUserIdAndFriendId(senderId, receiverId) >> false
        1 * friendRequestRepository.findBySenderIdAndReceiverIdAndStatus(receiverId, senderId, FriendRequestStatus.PENDING) >> Optional.empty()
        1 * friendRequestRepository.findBySenderIdAndReceiverId(senderId, receiverId) >> Optional.empty()
        1 * friendRequestRepository.save(_ as FriendRequest)
        1 * userOutboxWriter.record("user.friend_request.created", { FriendRequestCreatedEvent e ->
            e.actorId == senderId && e.recipientUserId == receiverId
        })
        0 * userOutboxWriter.record("user.friend_request.accepted", _)
    }

    def "sendFriendRequest writes a user.friend_request.created outbox row when reactivating a DECLINED row"() {
        given:
        def existing = FriendRequest.builder().id(requestId).senderId(senderId).receiverId(receiverId)
                .status(FriendRequestStatus.DECLINED).build()

        when:
        service.sendFriendRequest(senderId, receiverId)

        then:
        1 * userRepository.findByIdAndIsActiveTrue(receiverId) >> Optional.of(user(receiverId))
        1 * friendshipRepository.existsByUserIdAndFriendId(senderId, receiverId) >> false
        1 * friendRequestRepository.findBySenderIdAndReceiverIdAndStatus(receiverId, senderId, FriendRequestStatus.PENDING) >> Optional.empty()
        1 * friendRequestRepository.findBySenderIdAndReceiverId(senderId, receiverId) >> Optional.of(existing)
        1 * friendRequestRepository.save({ it.id == requestId && it.status == FriendRequestStatus.PENDING })
        1 * userOutboxWriter.record("user.friend_request.created", { FriendRequestCreatedEvent e ->
            e.requestId == requestId && e.actorId == senderId && e.recipientUserId == receiverId
        })
    }

    def "sendFriendRequest writes user.friend_request.accepted (not .created) to the original requester on the crossed-request path"() {
        given:
        def reverseRequest = FriendRequest.builder().id(requestId).senderId(receiverId).receiverId(senderId)
                .status(FriendRequestStatus.PENDING).build()

        when:
        service.sendFriendRequest(senderId, receiverId)

        then:
        1 * userRepository.findByIdAndIsActiveTrue(receiverId) >> Optional.of(user(receiverId))
        1 * friendshipRepository.existsByUserIdAndFriendId(senderId, receiverId) >> false
        1 * friendRequestRepository.findBySenderIdAndReceiverIdAndStatus(receiverId, senderId, FriendRequestStatus.PENDING) >> Optional.of(reverseRequest)
        2 * friendshipRepository.save(_ as Friendship)
        // The original requester (receiverId, who sent the pending reverse request) is the recipient;
        // the caller (senderId, who just reciprocated) is the actor.
        1 * userOutboxWriter.record("user.friend_request.accepted", { FriendRequestAcceptedEvent e ->
            e.requestId == requestId && e.actorId == senderId && e.recipientUserId == receiverId
        })
        0 * userOutboxWriter.record("user.friend_request.created", _)
    }

    def "sendFriendRequest writes no outbox row when the request is rejected as already pending"() {
        given:
        def existing = FriendRequest.builder().id(requestId).senderId(senderId).receiverId(receiverId)
                .status(FriendRequestStatus.PENDING).build()

        when:
        service.sendFriendRequest(senderId, receiverId)

        then:
        1 * userRepository.findByIdAndIsActiveTrue(receiverId) >> Optional.of(user(receiverId))
        1 * friendshipRepository.existsByUserIdAndFriendId(senderId, receiverId) >> false
        1 * friendRequestRepository.findBySenderIdAndReceiverIdAndStatus(receiverId, senderId, FriendRequestStatus.PENDING) >> Optional.empty()
        1 * friendRequestRepository.findBySenderIdAndReceiverId(senderId, receiverId) >> Optional.of(existing)
        def e = thrown(ConflictException)
        e.errorCode == "FRIEND_REQUEST_ALREADY_PENDING"
        0 * userOutboxWriter.record(_, _)
    }

    // ─── acceptFriendRequest ─────────────────────────────────────────────────

    def "acceptFriendRequest should create two friendship rows on success"() {
        given:
        def request = FriendRequest.builder().id(requestId).senderId(senderId).receiverId(receiverId)
                .status(FriendRequestStatus.PENDING).build()

        when:
        service.acceptFriendRequest(requestId, receiverId)

        then:
        1 * friendRequestRepository.findByIdAndReceiverId(requestId, receiverId) >> Optional.of(request)
        1 * friendRequestRepository.save({ it.status == FriendRequestStatus.ACCEPTED })
        2 * friendshipRepository.save(_ as Friendship)
    }

    def "acceptFriendRequest publishes a friendship.accepted event"() {
        // Regression coverage for services/chat's sync mechanism, added 2026-07-27 — see
        // services/chat/docs/SYNC_DESIGN.md.
        given:
        def request = FriendRequest.builder().id(requestId).senderId(senderId).receiverId(receiverId)
                .status(FriendRequestStatus.PENDING).build()
        def streamOps = Mock(StreamOperations)

        when:
        service.acceptFriendRequest(requestId, receiverId)

        then:
        1 * friendRequestRepository.findByIdAndReceiverId(requestId, receiverId) >> Optional.of(request)
        1 * friendRequestRepository.save({ it.status == FriendRequestStatus.ACCEPTED })
        2 * friendshipRepository.save(_ as Friendship)

        and:
        1 * stringRedisTemplate.opsForStream() >> streamOps
        1 * streamOps.add({ MapRecord record ->
            def payload = objectMapper.readValue(record.value['payload'] as String, Map)
            record.value['event_type'] == 'friendship.accepted' &&
                    payload['user_id'] == senderId.toString() &&
                    payload['friend_id'] == receiverId.toString()
        })
    }

    def "acceptFriendRequest writes a user.friend_request.accepted outbox row to the original sender"() {
        given:
        def request = FriendRequest.builder().id(requestId).senderId(senderId).receiverId(receiverId)
                .status(FriendRequestStatus.PENDING).build()

        when:
        service.acceptFriendRequest(requestId, receiverId)

        then:
        1 * friendRequestRepository.findByIdAndReceiverId(requestId, receiverId) >> Optional.of(request)
        1 * friendRequestRepository.save({ it.status == FriendRequestStatus.ACCEPTED })
        2 * friendshipRepository.save(_ as Friendship)
        1 * userOutboxWriter.record("user.friend_request.accepted", { FriendRequestAcceptedEvent e ->
            e.requestId == requestId && e.actorId == receiverId && e.recipientUserId == senderId
        })
        0 * userOutboxWriter.record("user.friend_request.created", _)
    }

    def "acceptFriendRequest should throw NotFoundException when request not found for receiver"() {
        when:
        service.acceptFriendRequest(requestId, receiverId)

        then:
        1 * friendRequestRepository.findByIdAndReceiverId(requestId, receiverId) >> Optional.empty()
        def e = thrown(NotFoundException)
        e.errorCode == "FRIEND_REQUEST_NOT_FOUND"
    }

    def "acceptFriendRequest should throw ConflictException when request is not pending"() {
        given:
        def request = FriendRequest.builder().id(requestId).senderId(senderId).receiverId(receiverId)
                .status(FriendRequestStatus.DECLINED).build()

        when:
        service.acceptFriendRequest(requestId, receiverId)

        then:
        1 * friendRequestRepository.findByIdAndReceiverId(requestId, receiverId) >> Optional.of(request)
        def e = thrown(ConflictException)
        e.errorCode == "FRIEND_REQUEST_NOT_PENDING"
    }

    // ─── declineFriendRequest ────────────────────────────────────────────────

    def "declineFriendRequest should mark request declined and write no outbox row (reject stays silent)"() {
        given:
        def request = FriendRequest.builder().id(requestId).senderId(senderId).receiverId(receiverId)
                .status(FriendRequestStatus.PENDING).build()

        when:
        service.declineFriendRequest(requestId, receiverId)

        then:
        1 * friendRequestRepository.findByIdAndReceiverId(requestId, receiverId) >> Optional.of(request)
        1 * friendRequestRepository.save({ it.status == FriendRequestStatus.DECLINED })
        0 * userOutboxWriter.record(_, _)
    }

    def "declineFriendRequest should throw NotFoundException when request not found"() {
        when:
        service.declineFriendRequest(requestId, receiverId)

        then:
        1 * friendRequestRepository.findByIdAndReceiverId(requestId, receiverId) >> Optional.empty()
        def e = thrown(NotFoundException)
        e.errorCode == "FRIEND_REQUEST_NOT_FOUND"
    }

    // ─── cancelFriendRequest ─────────────────────────────────────────────────

    def "cancelFriendRequest should mark request cancelled"() {
        given:
        def request = FriendRequest.builder().id(requestId).senderId(senderId).receiverId(receiverId)
                .status(FriendRequestStatus.PENDING).build()

        when:
        service.cancelFriendRequest(requestId, senderId)

        then:
        1 * friendRequestRepository.findByIdAndSenderId(requestId, senderId) >> Optional.of(request)
        1 * friendRequestRepository.save({ it.status == FriendRequestStatus.CANCELLED })
    }

    def "cancelFriendRequest should throw NotFoundException when request not found for sender"() {
        when:
        service.cancelFriendRequest(requestId, senderId)

        then:
        1 * friendRequestRepository.findByIdAndSenderId(requestId, senderId) >> Optional.empty()
        def e = thrown(NotFoundException)
        e.errorCode == "FRIEND_REQUEST_NOT_FOUND"
    }

    // ─── removeFriend ────────────────────────────────────────────────────────

    def "removeFriend should delete both direction rows"() {
        when:
        service.removeFriend(senderId, receiverId)

        then:
        1 * friendshipRepository.existsByUserIdAndFriendId(senderId, receiverId) >> true
        1 * friendshipRepository.deleteBothDirections(senderId, receiverId)
    }

    def "removeFriend publishes a friendship.removed event"() {
        // Regression coverage for services/chat's sync mechanism, added 2026-07-27.
        given:
        def streamOps = Mock(StreamOperations)

        when:
        service.removeFriend(senderId, receiverId)

        then:
        1 * friendshipRepository.existsByUserIdAndFriendId(senderId, receiverId) >> true
        1 * friendshipRepository.deleteBothDirections(senderId, receiverId)

        and:
        1 * stringRedisTemplate.opsForStream() >> streamOps
        1 * streamOps.add({ MapRecord record ->
            def payload = objectMapper.readValue(record.value['payload'] as String, Map)
            record.value['event_type'] == 'friendship.removed' &&
                    payload['user_id'] == senderId.toString() &&
                    payload['friend_id'] == receiverId.toString()
        })
    }

    def "removeFriend should throw ConflictException when not friends"() {
        when:
        service.removeFriend(senderId, receiverId)

        then:
        1 * friendshipRepository.existsByUserIdAndFriendId(senderId, receiverId) >> false
        def e = thrown(ConflictException)
        e.errorCode == "NOT_FRIENDS"
    }

    // ─── getFriends / areFriends / getAcceptedFriendIds ─────────────────────

    def "getFriends should return active friends"() {
        given:
        def friendId = UUID.randomUUID()
        def friendship = Friendship.builder().userId(senderId).friendId(friendId).build()
        def friendUser = user(friendId, "Jane", "Doe")

        when:
        def result = service.getFriends(senderId)

        then:
        1 * friendshipRepository.findByUserId(senderId) >> [friendship]
        1 * userRepository.findAllById([friendId]) >> [friendUser]

        result.size() == 1
        result[0].fullName == "Jane Doe"
    }

    def "getFriends never returns PII (email, location) — U17"() {
        given:
        def friendId = UUID.randomUUID()
        def friendship = Friendship.builder().userId(senderId).friendId(friendId).build()
        def friendUser = user(friendId, "Jane", "Doe")
        friendUser.email = "jane@example.com"
        friendUser.location = new GeometryFactory(new PrecisionModel(), 4326).createPoint(new Coordinate(106.7, 10.8))

        when:
        def result = service.getFriends(senderId)

        then:
        1 * friendshipRepository.findByUserId(senderId) >> [friendship]
        1 * userRepository.findAllById([friendId]) >> [friendUser]

        result[0] instanceof UserInfoResponse
        !result[0].hasProperty("email")
        !result[0].hasProperty("location")
        result[0].id == friendId
        result[0].fullName == "Jane Doe"
        result[0].activeSportIds == []
    }

    def "getFriends filters out deactivated friends"() {
        given:
        def activeId = UUID.randomUUID()
        def inactiveId = UUID.randomUUID()
        def active = user(activeId, "Active", "One")
        def inactive = user(inactiveId, "Inactive", "Two")
        inactive.isActive = false

        when:
        def result = service.getFriends(senderId)

        then:
        1 * friendshipRepository.findByUserId(senderId) >> [
                Friendship.builder().userId(senderId).friendId(activeId).build(),
                Friendship.builder().userId(senderId).friendId(inactiveId).build()
        ]
        1 * userRepository.findAllById([activeId, inactiveId]) >> [active, inactive]

        result.size() == 1
        result[0].id == activeId
    }

    def "areFriends should return true when friendship exists"() {
        when:
        def result = service.areFriends(senderId, receiverId)

        then:
        1 * friendshipRepository.existsByUserIdAndFriendId(senderId, receiverId) >> true
        result == true
    }

    def "areFriends should return false when not friends"() {
        when:
        def result = service.areFriends(senderId, receiverId)

        then:
        1 * friendshipRepository.existsByUserIdAndFriendId(senderId, receiverId) >> false
        result == false
    }

    def "getAcceptedFriendIds should return list of friend UUIDs"() {
        given:
        def friendId = UUID.randomUUID()
        def friendship = Friendship.builder().userId(senderId).friendId(friendId).build()

        when:
        def result = service.getAcceptedFriendIds(senderId)

        then:
        1 * friendshipRepository.findByUserId(senderId) >> [friendship]
        result == [friendId]
    }

    // ─── pending request lists ────────────────────────────────────────────────

    def "getPendingReceivedRequests should return incoming pending requests"() {
        given:
        def request = FriendRequest.builder().id(requestId).senderId(senderId).receiverId(receiverId)
                .status(FriendRequestStatus.PENDING).build()

        when:
        def result = service.getPendingReceivedRequests(receiverId)

        then:
        1 * friendRequestRepository.findByReceiverIdAndStatus(receiverId, FriendRequestStatus.PENDING) >> [request]
        1 * userRepository.findAllById([senderId, receiverId]) >> [user(senderId), user(receiverId)]

        result.size() == 1
        result[0].requestId == requestId
    }

    def "getPendingReceivedRequests should return an empty list without querying users when there are no pending requests"() {
        when:
        def result = service.getPendingReceivedRequests(receiverId)

        then:
        1 * friendRequestRepository.findByReceiverIdAndStatus(receiverId, FriendRequestStatus.PENDING) >> []
        0 * userRepository.findAllById(_)

        result.isEmpty()
    }

    def "getPendingSentRequests should return outgoing pending requests"() {
        given:
        def request = FriendRequest.builder().id(requestId).senderId(senderId).receiverId(receiverId)
                .status(FriendRequestStatus.PENDING).build()

        when:
        def result = service.getPendingSentRequests(senderId)

        then:
        1 * friendRequestRepository.findBySenderIdAndStatus(senderId, FriendRequestStatus.PENDING) >> [request]
        1 * userRepository.findAllById([senderId, receiverId]) >> [user(senderId), user(receiverId)]

        result.size() == 1
        result[0].senderId == senderId
    }

    // ─── getRelationship (U36) ───────────────────────────────────────────────

    def "getRelationship is FRIENDS with no requestId when the two are friends"() {
        when:
        def result = service.getRelationship(senderId, receiverId)

        then:
        1 * userRepository.findByIdAndIsActiveTrue(senderId) >> Optional.of(user(senderId))
        1 * userRepository.findById(receiverId) >> Optional.of(user(receiverId))
        1 * friendshipRepository.existsByUserIdAndFriendId(senderId, receiverId) >> true
        0 * friendRequestRepository._
        result.status == UserFriendshipStatus.FRIENDS
        result.requestId == null
    }

    def "getRelationship is PENDING_SENT with the request id when the caller sent the pending request"() {
        when:
        def result = service.getRelationship(senderId, receiverId)

        then:
        1 * userRepository.findByIdAndIsActiveTrue(senderId) >> Optional.of(user(senderId))
        1 * userRepository.findById(receiverId) >> Optional.of(user(receiverId))
        1 * friendshipRepository.existsByUserIdAndFriendId(senderId, receiverId) >> false
        1 * friendRequestRepository.findBySenderIdAndReceiverIdAndStatus(senderId, receiverId, FriendRequestStatus.PENDING) >>
                Optional.of(FriendRequest.builder().id(requestId).senderId(senderId).receiverId(receiverId).build())
        result.status == UserFriendshipStatus.PENDING_SENT
        result.requestId == requestId
    }

    def "getRelationship is PENDING_RECEIVED with the request id when the target sent the pending request"() {
        when:
        def result = service.getRelationship(senderId, receiverId)

        then:
        1 * userRepository.findByIdAndIsActiveTrue(senderId) >> Optional.of(user(senderId))
        1 * userRepository.findById(receiverId) >> Optional.of(user(receiverId))
        1 * friendshipRepository.existsByUserIdAndFriendId(senderId, receiverId) >> false
        1 * friendRequestRepository.findBySenderIdAndReceiverIdAndStatus(senderId, receiverId, FriendRequestStatus.PENDING) >> Optional.empty()
        1 * friendRequestRepository.findBySenderIdAndReceiverIdAndStatus(receiverId, senderId, FriendRequestStatus.PENDING) >>
                Optional.of(FriendRequest.builder().id(requestId).senderId(receiverId).receiverId(senderId).build())
        result.status == UserFriendshipStatus.PENDING_RECEIVED
        result.requestId == requestId
    }

    def "getRelationship is NONE when there is no friendship and no pending request in either direction"() {
        when:
        def result = service.getRelationship(senderId, receiverId)

        then:
        1 * userRepository.findByIdAndIsActiveTrue(senderId) >> Optional.of(user(senderId))
        1 * userRepository.findById(receiverId) >> Optional.of(user(receiverId))
        1 * friendshipRepository.existsByUserIdAndFriendId(senderId, receiverId) >> false
        2 * friendRequestRepository.findBySenderIdAndReceiverIdAndStatus(_, _, FriendRequestStatus.PENDING) >> Optional.empty()
        result.status == UserFriendshipStatus.NONE
        result.requestId == null
    }

    def "getRelationship only counts PENDING rows (a declined or cancelled request is NONE)"() {
        when:
        service.getRelationship(senderId, receiverId)

        then:
        1 * userRepository.findByIdAndIsActiveTrue(senderId) >> Optional.of(user(senderId))
        1 * userRepository.findById(receiverId) >> Optional.of(user(receiverId))
        1 * friendshipRepository.existsByUserIdAndFriendId(senderId, receiverId) >> false
        0 * friendRequestRepository.findBySenderIdAndReceiverId(*_)
        2 * friendRequestRepository.findBySenderIdAndReceiverIdAndStatus(_, _, { it == FriendRequestStatus.PENDING }) >> Optional.empty()
    }

    def "getRelationship of oneself is NONE without reading the friendship tables"() {
        when:
        def result = service.getRelationship(senderId, senderId)

        then:
        1 * userRepository.findByIdAndIsActiveTrue(senderId) >> Optional.of(user(senderId))
        0 * userRepository.findById(_)
        0 * friendshipRepository._
        0 * friendRequestRepository._
        result.status == UserFriendshipStatus.NONE
        result.requestId == null
    }

    def "getRelationship throws NotFoundException for an unknown target"() {
        when:
        service.getRelationship(senderId, receiverId)

        then:
        1 * userRepository.findByIdAndIsActiveTrue(senderId) >> Optional.of(user(senderId))
        1 * userRepository.findById(receiverId) >> Optional.empty()
        thrown(NotFoundException)
    }

    def "getRelationship is NONE for a deactivated target even when a friendship row exists"() {
        when:
        def result = service.getRelationship(senderId, receiverId)

        then:
        1 * userRepository.findByIdAndIsActiveTrue(senderId) >> Optional.of(user(senderId))
        1 * userRepository.findById(receiverId) >> Optional.of(User.builder().id(receiverId).isActive(false).build())
        0 * friendshipRepository._
        0 * friendRequestRepository._
        result.status == UserFriendshipStatus.NONE
        result.requestId == null
    }

    def "getRelationship throws NotFoundException for a deactivated or unknown caller before anything else is read"() {
        when:
        service.getRelationship(senderId, receiverId)

        then:
        1 * userRepository.findByIdAndIsActiveTrue(senderId) >> Optional.empty()
        0 * userRepository.findById(_)
        0 * friendshipRepository._
        0 * friendRequestRepository._
        thrown(NotFoundException)
    }
}
