package com.sportconnect.notification.service

import com.sportconnect.common.exception.BadRequestException
import com.sportconnect.common.exception.ServiceUnavailableException
import com.sportconnect.notification.entity.WebPushSubscription
import com.sportconnect.notification.push.WebPushProperties
import com.sportconnect.notification.repository.WebPushSubscriptionRepository
import spock.lang.Specification
import spock.lang.Subject

class PushSubscriptionServiceImplSpec extends Specification {

    static final String FCM = 'https://fcm.googleapis.com/fcm/send/abc'

    WebPushSubscriptionRepository repository = Mock()
    WebPushProperties properties = Mock()

    @Subject
    PushSubscriptionServiceImpl service = new PushSubscriptionServiceImpl(repository, properties)

    UUID userId = UUID.randomUUID()
    List<WebPushSubscription> rows = []

    def setup() {
        properties.isConfigured() >> true
        properties.publicKey() >> 'PUBLIC'
        properties.isAllowedEndpoint(FCM) >> true
        repository.findByUserIdOrderByCreatedAtAscIdAsc(userId) >> { rows }
    }

    def "getPublicKey returns the VAPID public key"() {
        expect:
        service.getPublicKey() == 'PUBLIC'
    }

    def "everything is refused with PUSH_NOT_CONFIGURED when web push is off"() {
        given:
        def off = Mock(WebPushProperties) { isConfigured() >> false }
        def disabled = new PushSubscriptionServiceImpl(repository, off)

        when:
        action(disabled)

        then:
        def e = thrown(ServiceUnavailableException)
        e.errorCode == 'PUSH_NOT_CONFIGURED'
        0 * repository._

        where:
        action << [{ s -> s.getPublicKey() }, { s -> s.register(UUID.randomUUID(), FCM, 'k', 'a', 'en') }]
    }

    def "an endpoint on a host that is not allowed is refused with PUSH_ENDPOINT_NOT_ALLOWED and stores nothing"() {
        when:
        service.register(userId, 'https://evil.example.com/x', 'k', 'a', 'en')

        then:
        1 * properties.isAllowedEndpoint('https://evil.example.com/x') >> false
        def e = thrown(BadRequestException)
        e.errorCode == 'PUSH_ENDPOINT_NOT_ALLOWED'
        0 * repository.insertIfAbsent(*_)
        0 * repository.updateByEndpoint(*_)
    }

    def "a new endpoint is inserted and not updated"() {
        when:
        service.register(userId, FCM, 'key', 'auth', 'vi')

        then:
        1 * repository.insertIfAbsent(userId, FCM, 'key', 'auth', 'vi') >> 1
        0 * repository.updateByEndpoint(*_)
    }

    def "a known endpoint takes the caller, the keys and the locale instead of a second row"() {
        when:
        service.register(userId, FCM, 'key2', 'auth2', 'en')

        then:
        1 * repository.insertIfAbsent(userId, FCM, 'key2', 'auth2', 'en') >> 0
        1 * repository.updateByEndpoint(userId, FCM, 'key2', 'auth2', 'en')
    }

    def "only en and vi are kept as the locale"() {
        when:
        service.register(userId, FCM, 'k', 'a', given)

        then:
        1 * repository.insertIfAbsent(userId, FCM, 'k', 'a', stored) >> 1

        where:
        given   | stored
        'en'    | 'en'
        ' VI '  | 'vi'
        'fr'    | null
        null    | null
        ''      | null
    }

    def "past 10 subscriptions the oldest are removed and the one just registered never is"() {
        given:
        rows = (1..12).collect { i -> sub(i as Long, i == 1 ? FCM : "https://fcm.googleapis.com/fcm/send/$i") }

        when:
        service.register(userId, FCM, 'k', 'a', 'en')

        then:
        1 * repository.insertIfAbsent(*_) >> 0
        // 12 rows, cap 10: 2 go; row 1 is the endpoint just registered (oldest) so it is skipped and rows 2 and 3 go
        1 * repository.deleteByIdIn([2L, 3L])
    }

    def "at the cap nothing is removed"() {
        given:
        rows = (1..10).collect { i -> sub(i as Long, "https://fcm.googleapis.com/fcm/send/$i") }

        when:
        service.register(userId, FCM, 'k', 'a', 'en')

        then:
        1 * repository.insertIfAbsent(*_) >> 1
        0 * repository.deleteByIdIn(_)
    }

    def "unregister removes only the caller's own row for the endpoint"() {
        when:
        service.unregister(userId, FCM)

        then:
        1 * repository.deleteByUserIdAndEndpoint(userId, FCM)
        0 * repository.deleteByEndpoint(_)
    }

    private static WebPushSubscription sub(Long id, String endpoint) {
        def s = new WebPushSubscription()
        s.id = id
        s.endpoint = endpoint
        s
    }
}
