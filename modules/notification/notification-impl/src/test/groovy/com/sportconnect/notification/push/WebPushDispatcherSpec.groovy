package com.sportconnect.notification.push

import com.fasterxml.jackson.databind.ObjectMapper
import com.sportconnect.notification.api.dto.NotificationActorSummary
import com.sportconnect.notification.api.dto.NotificationResponse
import com.sportconnect.notification.api.service.NotificationService
import com.sportconnect.notification.entity.WebPushSubscription
import com.sportconnect.notification.repository.WebPushSubscriptionRepository
import com.sportconnect.user.api.service.UserService
import org.springframework.messaging.simp.user.SimpUser
import org.springframework.messaging.simp.user.SimpUserRegistry
import java.util.concurrent.Executor
import java.util.concurrent.RejectedExecutionException
import spock.lang.Specification
import spock.lang.Subject

class WebPushDispatcherSpec extends Specification {

    static final Executor SAME_THREAD = { Runnable r -> r.run() } as Executor

    WebPushProperties properties = Mock()
    WebPushSubscriptionRepository repository = Mock()
    WebPushSender sender = Mock()
    NotificationService notificationService = Mock()
    UserService userService = Mock()
    SimpUserRegistry userRegistry = Mock()

    @Subject
    WebPushDispatcher dispatcher = new WebPushDispatcher(properties, repository, sender, notificationService, userService,
            userRegistry, new ObjectMapper(), SAME_THREAD)

    UUID userId = UUID.randomUUID()
    NotificationLiveUpdateEvent event = new NotificationLiveUpdateEvent(userId, 7L, 3L, true)
    NotificationResponse current = response()

    def setup() {
        properties.isConfigured() >> true
        properties.skipWhenConnected() >> true
        userService.getActiveUserIds({ it.contains(userId) }) >> ([userId] as Set)
        notificationService.getNotification(userId, 7L) >> { Optional.of(current) }
    }

    def "a push goes to every subscription, with the data the bell shows and the subscription's language"() {
        given:
        def a = sub(1L, 'https://fcm.googleapis.com/a', 'en')
        def b = sub(2L, 'https://fcm.googleapis.com/b', 'vi')
        repository.findByUserId(userId) >> [a, b]
        def payloads = []

        when:
        dispatcher.dispatch(event)

        then:
        1 * sender.send(a.endpoint, a.p256dh, a.auth, _) >> { args -> payloads << new String(args[3], 'UTF-8'); 201 }
        1 * sender.send(b.endpoint, b.p256dh, b.auth, _) >> { args -> payloads << new String(args[3], 'UTF-8'); 201 }
        def first = new ObjectMapper().readValue(payloads[0], Map)
        first == [v: 1, notificationId: 7, type: 'session.participant.joined', entityType: 'SESSION', entityId: '9',
                  actorName: 'Lan Nguyen', actorCount: 2, entityTitle: 'Friday game', lang: 'en', unreadCount: 3]
        new ObjectMapper().readValue(payloads[1], Map).lang == 'vi'
    }

    def "the payload carries no field the in-app notification does not show, and long text is cut"() {
        given:
        def s = sub(1L, 'https://fcm.googleapis.com/a', null)
        repository.findByUserId(userId) >> [s]
        def long200 = 'x' * 500
        current = (NotificationResponse.builder().id(7L)
                .type('session.join_request.rejected').entityType('SESSION').entityId('9').actorCount(1).isRead(false)
                .actors([NotificationActorSummary.builder().id(UUID.randomUUID()).fullName('N' * 300).build()])
                .entityTitle('T' * 300).message(long200).actorIds([UUID.randomUUID()]).build())
        def body

        when:
        dispatcher.dispatch(event)

        then:
        1 * sender.send(*_) >> { args -> body = new ObjectMapper().readValue(args[3], Map); 201 }
        body.keySet() == ['v', 'notificationId', 'type', 'entityType', 'entityId', 'actorName', 'actorCount', 'entityTitle', 'message', 'unreadCount'] as Set
        body.actorName.length() == WebPushDispatcher.MAX_NAME_LENGTH
        body.entityTitle.length() == WebPushDispatcher.MAX_TITLE_LENGTH
        body.message.length() == WebPushDispatcher.MAX_MESSAGE_LENGTH
        !body.containsKey('lang')
    }

    def "nothing is sent when the event only counted into an already unread notification"() {
        when:
        dispatcher.dispatch(new NotificationLiveUpdateEvent(userId, 7L, 3L, false))

        then:
        0 * sender._
        0 * repository._
    }

    def "nothing is sent when web push is not configured"() {
        given:
        def off = Mock(WebPushProperties) { isConfigured() >> false }
        def disabled = new WebPushDispatcher(off, repository, sender, notificationService, userService, userRegistry, new ObjectMapper(), SAME_THREAD)

        when:
        disabled.dispatch(event)

        then:
        0 * sender._
        0 * repository._
    }

    def "nothing is sent to a user with no subscription"() {
        given:
        repository.findByUserId(userId) >> []

        when:
        dispatcher.dispatch(event)

        then:
        0 * sender._
        0 * notificationService.getNotification(*_)
    }

    def "a user with a live socket gets no push"() {
        given:
        repository.findByUserId(userId) >> [sub(1L, 'https://fcm.googleapis.com/a', 'en')]
        userRegistry.getUser(userId.toString()) >> Mock(SimpUser)

        when:
        dispatcher.dispatch(event)

        then:
        0 * sender._
    }

    def "with skip-when-connected off, a live socket does not stop the push"() {
        given:
        def noSkip = Mock(WebPushProperties) { isConfigured() >> true; skipWhenConnected() >> false }
        def local = new WebPushDispatcher(noSkip, repository, sender, notificationService, userService, userRegistry, new ObjectMapper(), SAME_THREAD)
        repository.findByUserId(userId) >> [sub(1L, 'https://fcm.googleapis.com/a', 'en')]
        userRegistry.getUser(userId.toString()) >> Mock(SimpUser)

        when:
        local.dispatch(event)

        then:
        1 * sender.send(*_) >> 201
    }

    def "a deactivated user gets no push"() {
        given:
        def inactive = new WebPushDispatcher(properties, repository, sender, notificationService, Mock(UserService) {
            getActiveUserIds(_) >> ([] as Set)
        }, userRegistry, new ObjectMapper(), SAME_THREAD)
        repository.findByUserId(userId) >> [sub(1L, 'https://fcm.googleapis.com/a', 'en')]

        when:
        inactive.dispatch(event)

        then:
        0 * sender._
    }

    def "a notification that is gone sends nothing"() {
        given:
        repository.findByUserId(userId) >> [sub(1L, 'https://fcm.googleapis.com/a', 'en')]
        def local = new WebPushDispatcher(properties, repository, sender, Mock(NotificationService) {
            getNotification(userId, 7L) >> Optional.empty()
        }, userService, userRegistry, new ObjectMapper(), SAME_THREAD)

        when:
        local.dispatch(event)

        then:
        0 * sender._
    }

    def "#status from the push service #does the subscription"() {
        given:
        def s = sub(1L, 'https://fcm.googleapis.com/a', 'en')
        repository.findByUserId(userId) >> [s]

        when:
        dispatcher.dispatch(event)

        then:
        1 * sender.send(*_) >> status
        deletes * repository.deleteByEndpoint(s.endpoint)

        where:
        status | deletes | does
        404    | 1       | 'deletes'
        410    | 1       | 'deletes'
        201    | 0       | 'keeps'
        500    | 0       | 'keeps'
        429    | 0       | 'keeps'
        401    | 0       | 'keeps'
        403    | 0       | 'keeps'
    }

    def "a failure to send keeps the subscription and does not stop the next one"() {
        given:
        def a = sub(1L, 'https://fcm.googleapis.com/a', 'en')
        def b = sub(2L, 'https://fcm.googleapis.com/b', 'en')
        repository.findByUserId(userId) >> [a, b]

        when:
        dispatcher.dispatch(event)

        then:
        1 * sender.send(a.endpoint, *_) >> { throw new IOException('timeout') }
        1 * sender.send(b.endpoint, *_) >> 201
        0 * repository.deleteByEndpoint(_)
    }

    def "the listener hands the push to the pool and returns without sending on the caller's thread"() {
        given:
        def queued = []
        def deferred = new WebPushDispatcher(properties, repository, sender, notificationService, userService, userRegistry,
                new ObjectMapper(), { Runnable r -> queued << r } as Executor)
        repository.findByUserId(userId) >> [sub(1L, 'https://fcm.googleapis.com/a', 'en')]

        when:
        deferred.onNotificationRecorded(event)

        then:
        queued.size() == 1
        0 * sender._

        when:
        queued[0].run()

        then:
        1 * sender.send(*_) >> 201
    }

    def "an event that is not news, or with push off, is not even handed to the pool"() {
        given:
        def queued = []
        def deferred = new WebPushDispatcher(properties, repository, sender, notificationService, userService, userRegistry,
                new ObjectMapper(), { Runnable r -> queued << r } as Executor)

        when:
        deferred.onNotificationRecorded(new NotificationLiveUpdateEvent(userId, 7L, 3L, false))

        then:
        queued.isEmpty()
    }

    def "a full queue drops the push with no exception for the caller"() {
        given:
        def full = new WebPushDispatcher(properties, repository, sender, notificationService, userService, userRegistry,
                new ObjectMapper(), { Runnable r -> throw new RejectedExecutionException('full') } as Executor)

        when:
        full.onNotificationRecorded(event)

        then:
        noExceptionThrown()
        0 * sender._
    }

    def "the real pool runs the push on its own thread"() {
        given:
        def real = new WebPushDispatcher(properties, repository, sender, notificationService, userService, userRegistry, new ObjectMapper())
        repository.findByUserId(userId) >> [sub(1L, 'https://fcm.googleapis.com/a', 'en')]
        def thread = new java.util.concurrent.atomic.AtomicReference<String>()
        def done = new java.util.concurrent.CountDownLatch(1)
        sender.send(*_) >> { thread.set(Thread.currentThread().name); done.countDown(); 201 }

        when:
        real.onNotificationRecorded(event)

        then:
        done.await(5, java.util.concurrent.TimeUnit.SECONDS)
        thread.get().startsWith('web-push-')

        cleanup:
        real.shutdown()
    }

    def "the listener swallows any failure so the event that caused the push is never affected"() {
        given:
        repository.findByUserId(userId) >> { throw new IllegalStateException('db down') }

        when:
        dispatcher.onNotificationRecorded(event)

        then:
        noExceptionThrown()
    }

    private static WebPushSubscription sub(Long id, String endpoint, String locale) {
        def s = new WebPushSubscription()
        s.id = id
        s.userId = UUID.randomUUID()
        s.endpoint = endpoint
        s.p256dh = 'p' + id
        s.auth = 'a' + id
        s.locale = locale
        s
    }

    private NotificationResponse response() {
        NotificationResponse.builder().id(7L).type('session.participant.joined').entityType('SESSION').entityId('9')
                .actorCount(2).isRead(false).entityTitle('Friday game').actorIds([UUID.randomUUID()])
                .actors([NotificationActorSummary.builder().id(UUID.randomUUID()).fullName('Lan Nguyen').build()]).build()
    }
}
