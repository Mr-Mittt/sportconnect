package com.sportconnect.notification.service

import com.sportconnect.common.exception.ForbiddenException
import com.sportconnect.common.exception.NotFoundException
import com.sportconnect.group.api.service.GroupService
import com.sportconnect.notification.access.NotificationGate
import com.sportconnect.notification.entity.Notification
import com.sportconnect.notification.repository.NotificationRepository
import com.sportconnect.session.api.service.SessionService
import com.sportconnect.user.api.dto.UserSummaryResponse
import com.sportconnect.user.api.service.UserService
import org.springframework.data.domain.PageImpl
import org.springframework.data.domain.PageRequest
import spock.lang.Specification
import spock.lang.Subject

class NotificationServiceImplSpec extends Specification {

    NotificationRepository notificationRepository = Mock()
    NotificationGate notificationGate = Mock()
    UserService userService = Mock()
    SessionService sessionService = Mock()
    GroupService groupService = Mock()

    @Subject
    NotificationServiceImpl notificationService =
            new NotificationServiceImpl(notificationRepository, notificationGate, userService, sessionService, groupService)

    UUID recipientId = UUID.randomUUID()
    UUID actorId = UUID.randomUUID()

    def "recordEvent starts a new aggregation row when no open group matches"() {
        given:
        notificationRepository.findByRecipientUserIdAndTypeAndEntityTypeAndEntityIdAndIsReadFalse(
                recipientId, "post.comment.created", "POST", "42") >> Optional.empty()
        notificationRepository.countByRecipientUserIdAndIsReadFalse(recipientId) >> 1L

        when:
        def result = notificationService.recordEvent(recipientId, "post.comment.created", "POST", "42", actorId)

        then:
        1 * notificationRepository.save({ Notification n ->
            n.recipientUserId == recipientId &&
                    n.type == "post.comment.created" &&
                    n.entityType == "POST" &&
                    n.entityId == "42" &&
                    n.actorIds == [actorId] &&
                    n.actorCount == 1
        }) >> { Notification n -> n.tap { id = 99L } }
        result.notificationId() == 99L
        result.unreadCount() == 1L
    }

    def "recordEvent bumps actorCount and prepends a new actor onto an existing open group"() {
        given:
        def priorActor = UUID.randomUUID()
        def existing = Notification.builder()
                .id(5L)
                .recipientUserId(recipientId)
                .type("post.comment.created")
                .entityType("POST")
                .entityId("42")
                .actorIds([priorActor])
                .actorCount(1)
                .isRead(false)
                .build()
        notificationRepository.findByRecipientUserIdAndTypeAndEntityTypeAndEntityIdAndIsReadFalse(
                recipientId, "post.comment.created", "POST", "42") >> Optional.of(existing)
        notificationRepository.countByRecipientUserIdAndIsReadFalse(recipientId) >> 1L

        when:
        def result = notificationService.recordEvent(recipientId, "post.comment.created", "POST", "42", actorId)

        then:
        1 * notificationRepository.save({ Notification n ->
            n.id == 5L && n.actorIds == [actorId, priorActor] && n.actorCount == 2
        }) >> existing
        result.notificationId() == 5L
        result.unreadCount() == 1L
    }

    def "recordEvent dedupes a repeat actor by moving it to the front without growing the list"() {
        given:
        def other = UUID.randomUUID()
        def existing = Notification.builder()
                .id(5L)
                .recipientUserId(recipientId)
                .type("post.comment.created")
                .entityType("POST")
                .entityId("42")
                .actorIds([other, actorId])
                .actorCount(2)
                .isRead(false)
                .build()
        notificationRepository.findByRecipientUserIdAndTypeAndEntityTypeAndEntityIdAndIsReadFalse(
                recipientId, "post.comment.created", "POST", "42") >> Optional.of(existing)
        notificationRepository.countByRecipientUserIdAndIsReadFalse(recipientId) >> 1L

        when:
        notificationService.recordEvent(recipientId, "post.comment.created", "POST", "42", actorId)

        then:
        1 * notificationRepository.save({ Notification n ->
            n.actorIds == [actorId, other] && n.actorCount == 3
        }) >> existing
    }

    def "recordEvent bounds actorIds to the 3 most recent distinct actors"() {
        given:
        def a1 = UUID.randomUUID()
        def a2 = UUID.randomUUID()
        def a3 = UUID.randomUUID()
        def existing = Notification.builder()
                .id(5L)
                .recipientUserId(recipientId)
                .type("post.comment.created")
                .entityType("POST")
                .entityId("42")
                .actorIds([a3, a2, a1])
                .actorCount(3)
                .isRead(false)
                .build()
        notificationRepository.findByRecipientUserIdAndTypeAndEntityTypeAndEntityIdAndIsReadFalse(
                recipientId, "post.comment.created", "POST", "42") >> Optional.of(existing)
        notificationRepository.countByRecipientUserIdAndIsReadFalse(recipientId) >> 1L
        def newActor = UUID.randomUUID()

        when:
        notificationService.recordEvent(recipientId, "post.comment.created", "POST", "42", newActor)

        then:
        1 * notificationRepository.save({ Notification n ->
            n.actorIds == [newActor, a3, a2] && n.actorCount == 4
        }) >> existing
    }

    def "a read row is never matched by recordEvent's lookup — a fresh row starts instead"() {
        given:
        notificationRepository.findByRecipientUserIdAndTypeAndEntityTypeAndEntityIdAndIsReadFalse(
                recipientId, "post.comment.created", "POST", "42") >> Optional.empty()
        notificationRepository.countByRecipientUserIdAndIsReadFalse(recipientId) >> 1L

        when:
        notificationService.recordEvent(recipientId, "post.comment.created", "POST", "42", actorId)

        then:
        1 * notificationRepository.save({ Notification n -> n.id == null && n.actorCount == 1 }) >> { Notification n -> n }
    }

    def "recordEvent with a null actorId (SESSION-18's system-triggered event) leaves actorIds untouched but still bumps actorCount"() {
        given:
        notificationRepository.findByRecipientUserIdAndTypeAndEntityTypeAndEntityIdAndIsReadFalse(
                recipientId, "session.status.started", "SESSION", "42") >> Optional.empty()
        notificationRepository.countByRecipientUserIdAndIsReadFalse(recipientId) >> 1L

        when:
        notificationService.recordEvent(recipientId, "session.status.started", "SESSION", "42", null)

        then:
        1 * notificationRepository.save({ Notification n ->
            n.actorIds == [] && n.actorCount == 1
        }) >> { Notification n -> n.tap { id = 100L } }
        noExceptionThrown()
    }

    def "recordEvent with a null actorId on an existing open group leaves its actor list untouched"() {
        given:
        def existing = Notification.builder()
                .id(5L)
                .recipientUserId(recipientId)
                .type("session.status.started")
                .entityType("SESSION")
                .entityId("42")
                .actorIds([])
                .actorCount(1)
                .isRead(false)
                .build()
        notificationRepository.findByRecipientUserIdAndTypeAndEntityTypeAndEntityIdAndIsReadFalse(
                recipientId, "session.status.started", "SESSION", "42") >> Optional.of(existing)
        notificationRepository.countByRecipientUserIdAndIsReadFalse(recipientId) >> 1L

        when:
        notificationService.recordEvent(recipientId, "session.status.started", "SESSION", "42", null)

        then:
        1 * notificationRepository.save({ Notification n ->
            n.actorIds == [] && n.actorCount == 2
        }) >> existing
    }

    def "markAsRead flips isRead when the caller owns the notification"() {
        given:
        def notification = Notification.builder().id(7L).recipientUserId(recipientId).isRead(false).build()
        notificationRepository.findById(7L) >> Optional.of(notification)
        notificationGate.require(notification, recipientId, _, _, _, _) >> notification

        when:
        notificationService.markAsRead(recipientId, 7L)

        then:
        1 * notificationRepository.save({ Notification n -> n.isRead == true })
    }

    def "markAsRead is a no-op save-wise when already read"() {
        given:
        def notification = Notification.builder().id(7L).recipientUserId(recipientId).isRead(true).build()
        notificationRepository.findById(7L) >> Optional.of(notification)
        notificationGate.require(notification, recipientId, _, _, _, _) >> notification

        when:
        notificationService.markAsRead(recipientId, 7L)

        then:
        0 * notificationRepository.save(_)
    }

    def "markAsRead propagates NotFoundException for a nonexistent notification"() {
        given:
        notificationRepository.findById(7L) >> Optional.empty()
        when:
        notificationService.markAsRead(recipientId, 7L)

        then:
        1 * notificationGate.require(null, recipientId, "NOTIFICATION_NOT_FOUND", "Notification not found",
                "NOTIFICATION_FORBIDDEN", "You do not have access to this notification") >> {
            throw new NotFoundException("NOTIFICATION_NOT_FOUND", "Notification not found", null)
        }
        def e = thrown(NotFoundException)
        e.errorCode == "NOTIFICATION_NOT_FOUND"
        e.errorParams == null
        e.message == "Notification not found"
    }

    def "markAsRead propagates ForbiddenException for someone else's notification"() {
        given:
        def notification = Notification.builder().id(7L).recipientUserId(UUID.randomUUID()).isRead(false).build()
        notificationRepository.findById(7L) >> Optional.of(notification)
        when:
        notificationService.markAsRead(recipientId, 7L)

        then:
        1 * notificationGate.require(notification, recipientId, "NOTIFICATION_NOT_FOUND", "Notification not found",
                "NOTIFICATION_FORBIDDEN", "You do not have access to this notification") >> {
            throw new ForbiddenException("NOTIFICATION_FORBIDDEN", "You do not have access to this notification", null)
        }
        def e = thrown(ForbiddenException)
        e.errorCode == "NOTIFICATION_FORBIDDEN"
        e.errorParams == null
        e.message == "You do not have access to this notification"
    }

    def "getNotifications delegates to the repository ordered query and skips both enrichment calls when the page is empty"() {
        given:
        def pageable = PageRequest.of(0, 20)
        notificationRepository.findByRecipientUserIdOrderByUpdatedAtDesc(recipientId, pageable) >>
                new PageImpl<>([])

        when:
        def result = notificationService.getNotifications(recipientId, pageable)

        then:
        result.content.isEmpty()
        0 * userService.getUserSummariesByIds(_)
        0 * sessionService.getSessionTitlesByIds(_)
        0 * groupService.getGroupNamesByIds(_)
    }

    def "getNotifications names every GROUP notification of the page with one group-api call, and makes none for a page without them"() {
        given:
        def pageable = PageRequest.of(0, 20)
        def one = Notification.builder().id(1L).recipientUserId(recipientId).type("group.join_request.created")
                .entityType("GROUP").entityId("7").actorIds([actorId]).actorCount(1).isRead(false).build()
        def two = Notification.builder().id(2L).recipientUserId(recipientId).type("group.fund.task.done")
                .entityType("GROUP").entityId("7").actorIds([actorId]).actorCount(1).isRead(false).build()
        def three = Notification.builder().id(3L).recipientUserId(recipientId).type("group.invitation.created")
                .entityType("GROUP").entityId("9").actorIds([actorId]).actorCount(1).isRead(false).build()
        notificationRepository.findByRecipientUserIdOrderByUpdatedAtDesc(recipientId, pageable) >> new PageImpl<>([one, two, three])

        when:
        def result = notificationService.getNotifications(recipientId, pageable)

        then:
        1 * userService.getUserSummariesByIds(_) >> [:]
        1 * groupService.getGroupNamesByIds({ (it as Set) == ([7L, 9L] as Set) }) >> [(7L): "Sunday Smashers"]
        0 * sessionService._
        result.content[0].entityTitle == "Sunday Smashers"
        result.content[1].entityTitle == "Sunday Smashers"
        result.content[2].entityTitle == null
    }

    def "getNotifications batch-resolves actors and entityTitle for a SESSION notification in one call each"() {
        given:
        def pageable = PageRequest.of(0, 20)
        def notification = Notification.builder()
                .id(1L)
                .recipientUserId(recipientId)
                .type("session.comment.created")
                .entityType("SESSION")
                .entityId("42")
                .actorIds([actorId])
                .actorCount(1)
                .isRead(false)
                .build()
        notificationRepository.findByRecipientUserIdOrderByUpdatedAtDesc(recipientId, pageable) >>
                new PageImpl<>([notification])
        def actorUser = new UserSummaryResponse(id: actorId, fullName: "Alice Nguyen")

        when:
        def result = notificationService.getNotifications(recipientId, pageable)

        then:
        1 * userService.getUserSummariesByIds([actorId]) >> [(actorId): actorUser]
        1 * sessionService.getSessionTitlesByIds([42L]) >> [(42L): "Friday Pickup Game"]
        result.content.size() == 1
        result.content[0].id == 1L
        result.content[0].actorIds == [actorId]
        result.content[0].actors.size() == 1
        result.content[0].actors[0].id == actorId
        result.content[0].actors[0].fullName == actorUser.fullName
        result.content[0].entityTitle == "Friday Pickup Game"
    }

    def "getNotifications drops an actorId that user-api doesn't return, and leaves entityTitle null for a non-SESSION entityType"() {
        given:
        def pageable = PageRequest.of(0, 20)
        def notification = Notification.builder()
                .id(1L)
                .recipientUserId(recipientId)
                .type("post.comment.created")
                .entityType("POST")
                .entityId("42")
                .actorIds([actorId])
                .actorCount(1)
                .isRead(false)
                .build()
        notificationRepository.findByRecipientUserIdOrderByUpdatedAtDesc(recipientId, pageable) >>
                new PageImpl<>([notification])

        when:
        def result = notificationService.getNotifications(recipientId, pageable)

        then:
        1 * userService.getUserSummariesByIds([actorId]) >> [:]
        0 * sessionService.getSessionTitlesByIds(_)
        result.content[0].actors.isEmpty()
        result.content[0].entityTitle == null
    }

    // ---- NTF-8: the message on a notification

    private Notification openRejectionGroup(String message) {
        Notification.builder()
                .id(8L)
                .recipientUserId(recipientId)
                .type("session.join_request.rejected")
                .entityType("SESSION")
                .entityId("42")
                .actorIds([actorId])
                .actorCount(1)
                .message(message)
                .isRead(false)
                .build()
    }

    def "recordEvent stores the message, trimmed, on a new row"() {
        given:
        notificationRepository.findByRecipientUserIdAndTypeAndEntityTypeAndEntityIdAndIsReadFalse(
                recipientId, "session.join_request.rejected", "SESSION", "42") >> Optional.empty()

        when:
        notificationService.recordEvent(recipientId, "session.join_request.rejected", "SESSION", "42", actorId, "  The session is full \n")

        then:
        1 * notificationRepository.save({ Notification n -> n.message == "The session is full" }) >> { Notification n -> n.tap { id = 9L } }
    }

    def "a missing or blank message is stored as null"() {
        given:
        notificationRepository.findByRecipientUserIdAndTypeAndEntityTypeAndEntityIdAndIsReadFalse(_, _, _, _) >> Optional.empty()

        when:
        notificationService.recordEvent(recipientId, "session.join_request.rejected", "SESSION", "42", actorId, message)

        then:
        1 * notificationRepository.save({ Notification n -> n.message == null }) >> { Notification n -> n.tap { id = 9L } }

        where:
        message << [null, "", "   ", " \t\n "]
    }

    def "a message of exactly 500 characters is kept and one over is cut to 500"() {
        given:
        notificationRepository.findByRecipientUserIdAndTypeAndEntityTypeAndEntityIdAndIsReadFalse(_, _, _, _) >> Optional.empty()

        when:
        notificationService.recordEvent(recipientId, "session.join_request.rejected", "SESSION", "42", actorId, "x" * length)

        then:
        1 * notificationRepository.save({ Notification n -> n.message.length() == stored }) >> { Notification n -> n.tap { id = 9L } }

        where:
        length | stored
        500    | 500
        501    | 500
        900    | 500
    }

    def "a later rejection merged into the open group overwrites the message (the latest event's wins)"() {
        given:
        def existing = openRejectionGroup("Old reason")
        notificationRepository.findByRecipientUserIdAndTypeAndEntityTypeAndEntityIdAndIsReadFalse(
                recipientId, "session.join_request.rejected", "SESSION", "42") >> Optional.of(existing)

        when:
        notificationService.recordEvent(recipientId, "session.join_request.rejected", "SESSION", "42", actorId, "New reason")

        then:
        1 * notificationRepository.save({ Notification n -> n.id == 8L && n.message == "New reason" && n.actorCount == 2 }) >> existing
    }

    def "a later rejection with no reason clears the earlier reason rather than leaving it next to the newer rejection"() {
        given:
        def existing = openRejectionGroup("Old reason")
        notificationRepository.findByRecipientUserIdAndTypeAndEntityTypeAndEntityIdAndIsReadFalse(
                recipientId, "session.join_request.rejected", "SESSION", "42") >> Optional.of(existing)

        when:
        notificationService.recordEvent(recipientId, "session.join_request.rejected", "SESSION", "42", actorId, message)

        then:
        1 * notificationRepository.save({ Notification n -> n.message == null }) >> existing

        where:
        message << [null, "  "]
    }

    def "the five-argument recordEvent is the message-less form: it stores no message"() {
        given:
        notificationRepository.findByRecipientUserIdAndTypeAndEntityTypeAndEntityIdAndIsReadFalse(_, _, _, _) >> Optional.empty()

        when:
        notificationService.recordEvent(recipientId, "post.comment.created", "POST", "42", actorId)

        then:
        1 * notificationRepository.save({ Notification n -> n.message == null }) >> { Notification n -> n.tap { id = 9L } }
    }

    def "getNotifications puts the stored message on the response"() {
        given:
        def pageable = PageRequest.of(0, 20)
        def withMessage = openRejectionGroup("The session is full")
        def without = Notification.builder().id(9L).recipientUserId(recipientId).type("session.comment.created")
                .entityType("SESSION").entityId("42").actorIds([]).actorCount(1).isRead(false).build()
        notificationRepository.findByRecipientUserIdOrderByUpdatedAtDesc(recipientId, pageable) >>
                new PageImpl<>([withMessage, without])
        userService.getUserSummariesByIds(_) >> [(actorId): new UserSummaryResponse(id: actorId, fullName: "Alice Nguyen")]
        sessionService.getSessionTitlesByIds(_) >> [(42L): "Friday Pickup Game"]

        when:
        def result = notificationService.getNotifications(recipientId, pageable)

        then:
        result.content[0].message == "The session is full"
        result.content[1].message == null
    }

    // ---- NTF-8: delete the caller's read notifications

    def "deleteReadNotifications deletes through the repository for that recipient and returns the count"() {
        when:
        def deleted = notificationService.deleteReadNotifications(recipientId)

        then:
        1 * notificationRepository.deleteReadByRecipientUserId(recipientId) >> 4
        deleted == 4L
    }

    def "deleteReadNotifications returns 0 when nothing is read, and never touches another recipient or deletes by anything else"() {
        when:
        def deleted = notificationService.deleteReadNotifications(recipientId)

        then:
        1 * notificationRepository.deleteReadByRecipientUserId(recipientId) >> 0
        0 * notificationRepository.deleteAll(*_)
        0 * notificationRepository.deleteById(_)
        0 * notificationRepository.delete(_)
        deleted == 0L
    }

    def "getUnreadCount delegates to the repository"() {
        given:
        notificationRepository.countByRecipientUserIdAndIsReadFalse(recipientId) >> 3L

        expect:
        notificationService.getUnreadCount(recipientId) == 3L
    }

    def "recordLikeEvent creates, locks, then puts the liker first, adds one and reopens a read row"() {
        given:
        def first = UUID.randomUUID()
        def existing = Notification.builder().recipientUserId(recipientId).type("post.like.created").entityType("POST").entityId("42")
                .actorIds([first]).actorCount(1).isRead(true).build()
        existing.id = 5L

        when:
        def result = notificationService.recordLikeEvent(recipientId, "post.like.created", "POST", "42", actorId)

        then:
        1 * notificationRepository.insertLikeRowIfAbsent(recipientId, "post.like.created", "POST", "42")
        1 * notificationRepository.lockLikeRow(recipientId, "post.like.created", "POST", "42") >> 5L
        1 * notificationRepository.findById(5L) >> Optional.of(existing)
        1 * notificationRepository.save({ Notification n ->
            n.actorIds == [actorId, first] && n.actorCount == 2 && !n.isRead
        }) >> { Notification n -> n }
        1 * notificationRepository.countByRecipientUserIdAndIsReadFalse(recipientId) >> 1L
        result.notificationId() == 5L
        result.unreadCount() == 1L
    }

    def "recordLikeEvent moves a repeat liker to the front without duplicating and keeps three actors"() {
        given:
        def a = UUID.randomUUID(); def b = UUID.randomUUID(); def c = UUID.randomUUID()
        def existing = Notification.builder().recipientUserId(recipientId).type("post.like.created").entityType("POST").entityId("42")
                .actorIds([a, b, c]).actorCount(3).isRead(false).build()
        existing.id = 5L
        notificationRepository.lockLikeRow(*_) >> 5L
        notificationRepository.findById(5L) >> Optional.of(existing)

        when:
        notificationService.recordLikeEvent(recipientId, "post.like.created", "POST", "42", c)
        notificationService.recordLikeEvent(recipientId, "post.like.created", "POST", "42", actorId)

        then:
        2 * notificationRepository.save(_) >> { Notification n -> n }
        existing.actorIds == [actorId, c, a]
        existing.actorCount == 5
    }

    def "retractLikeEvent decrements, then deletes an emptied row, and touches nothing else"() {
        when:
        notificationService.retractLikeEvent(recipientId, "post.like.created", "POST", "42")

        then:
        1 * notificationRepository.decrementLikeCount(recipientId, "post.like.created", "POST", "42")
        1 * notificationRepository.deleteEmptyLikeRow(recipientId, "post.like.created", "POST", "42")
        0 * notificationRepository.save(_)
    }

    // ---- NTF-10: becameUnread, the flag that decides whether a web push follows ----

    def "recordEvent says becameUnread for a new row and not for an event counted into an open unread one"() {
        given:
        def open = Notification.builder().id(5L).recipientUserId(recipientId).type("post.comment.created").entityType("POST")
                .entityId("42").actorIds([UUID.randomUUID()]).actorCount(1).isRead(false).build()
        notificationRepository.findByRecipientUserIdAndTypeAndEntityTypeAndEntityIdAndIsReadFalse(
                recipientId, "post.comment.created", "POST", "42") >>> [Optional.empty(), Optional.of(open)]
        notificationRepository.countByRecipientUserIdAndIsReadFalse(recipientId) >> 1L
        notificationRepository.save(_) >> { Notification n -> n.id = n.id ?: 9L; n }

        expect:
        notificationService.recordEvent(recipientId, "post.comment.created", "POST", "42", actorId).becameUnread()
        !notificationService.recordEvent(recipientId, "post.comment.created", "POST", "42", actorId).becameUnread()
    }

    def "recordLikeEvent says becameUnread when it reopens a read row and not when the row is already unread"() {
        given:
        def readRow = Notification.builder().recipientUserId(recipientId).type("post.like.created").entityType("POST").entityId("42")
                .actorIds([]).actorCount(0).isRead(true).build()
        readRow.id = 5L
        notificationRepository.lockLikeRow(*_) >> 5L
        notificationRepository.findById(5L) >> Optional.of(readRow)
        notificationRepository.save(_) >> { Notification n -> n }

        when:
        def first = notificationService.recordLikeEvent(recipientId, "post.like.created", "POST", "42", actorId)
        def second = notificationService.recordLikeEvent(recipientId, "post.like.created", "POST", "42", UUID.randomUUID())

        then: "the first like reopened the read row, the second only counted into the now unread one"
        first.becameUnread()
        !second.becameUnread()
    }

    def "getNotification returns the caller's own notification, enriched, and nothing for another user's or a missing one"() {
        given:
        def own = Notification.builder().id(5L).recipientUserId(recipientId).type("session.participant.joined").entityType("SESSION")
                .entityId("9").actorIds([actorId]).actorCount(1).isRead(false).build()
        notificationRepository.findById(5L) >> Optional.of(own)
        notificationRepository.findById(404L) >> Optional.empty()
        userService.getUserSummariesByIds([actorId]) >> [(actorId): UserSummaryResponse.builder().id(actorId).fullName("Lan").build()]
        sessionService.getSessionTitlesByIds([9L]) >> [9L: "Friday game"]

        expect:
        notificationService.getNotification(recipientId, 5L).get().with {
            assert id == 5L
            assert entityTitle == "Friday game"
            assert actors*.fullName == ["Lan"]
            true
        }
        notificationService.getNotification(UUID.randomUUID(), 5L).isEmpty()
        notificationService.getNotification(recipientId, 404L).isEmpty()
    }
}
