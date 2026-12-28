package com.sportconnect.notification.push

import spock.lang.Specification
import spock.lang.Unroll

/** NTF-10: the settings, and above all the endpoint allow-list: the server posts to that URL, so it must not reach anywhere else. */
class WebPushPropertiesSpec extends Specification {

    WebPushProperties props(String pub = 'pub', String priv = 'priv', String subject = 'https://yoursport.vn', boolean skip = true) {
        new WebPushProperties(pub, priv, subject,
                ['fcm.googleapis.com', 'updates.push.services.mozilla.com', '.push.apple.com', '.notify.windows.com'] as String[], skip)
    }

    @Unroll
    def "isConfigured is #expected for key=#pub private=#priv subject=#subject"() {
        expect:
        props(pub, priv, subject).isConfigured() == expected

        where:
        pub   | priv   | subject                 | expected
        'p'   | 'k'    | 'https://yoursport.vn'  | true
        ''    | 'k'    | 'https://yoursport.vn'  | false
        'p'   | ''     | 'https://yoursport.vn'  | false
        'p'   | 'k'    | ''                      | false
        ' '   | 'k'    | 'https://yoursport.vn'  | false
    }

    @Unroll
    def "endpoint #endpoint is #expected"() {
        expect:
        props().isAllowedEndpoint(endpoint) == expected

        where:
        endpoint                                              | expected
        'https://fcm.googleapis.com/fcm/send/abc'             | true
        'https://updates.push.services.mozilla.com/wpush/v2/x' | true
        'https://web.push.apple.com/QGx'                      | true
        'https://wns2-par02p.notify.windows.com/w/?token=x'   | true
        'https://fcm.googleapis.com:443/fcm/send/abc'         | true
        'http://fcm.googleapis.com/fcm/send/abc'              | false
        'https://fcm.googleapis.com:8443/fcm/send/abc'        | false
        'https://user:pw@fcm.googleapis.com/fcm/send/abc'     | false
        'https://evil.com/fcm.googleapis.com'                 | false
        'https://fcm.googleapis.com.evil.com/x'               | false
        'https://notfcm.googleapis.com/x'                     | false
        'https://evilpush.apple.com.evil.org/x'               | false
        'https://localhost/x'                                 | false
        'https://127.0.0.1/x'                                 | false
        'https://169.254.169.254/latest/meta-data'            | false
        'not a url'                                           | false
        ''                                                    | false
        null                                                  | false
    }

    def "an endpoint over 1000 characters is refused"() {
        expect:
        !props().isAllowedEndpoint('https://fcm.googleapis.com/fcm/send/' + ('a' * 1000))
    }
}
