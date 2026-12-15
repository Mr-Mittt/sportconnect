package com.sportconnect.media.storage

import spock.lang.Specification

import java.time.Duration
import java.time.Instant

/** MEDIA-1: the signed read URL of a private picture. */
class PrivateUrlSignerSpec extends Specification {

    def "the signature matches AWS's published SigV4 query-string example"() {
        // https://docs.aws.amazon.com/AmazonS3/latest/API/sigv4-query-string-auth.html : GET /test.txt, 24 h
        when:
        def query = PrivateUrlSigner.presignQuery('GET', 'examplebucket.s3.amazonaws.com', '/test.txt', 'us-east-1',
                'AKIAIOSFODNN7EXAMPLE', 'wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY',
                Instant.parse('2013-05-24T00:00:00Z'), Duration.ofSeconds(86400), [:])

        then:
        query.endsWith('X-Amz-Signature=aeeed9bbccd4d02ee5c0109b86d86835f995330da4c265957d157751f604d404')
        query.contains('X-Amz-Credential=AKIAIOSFODNN7EXAMPLE%2F20130524%2Fus-east-1%2Fs3%2Faws4_request')
    }

    def "the same text for every call inside one hour, a new one in the next hour"() {
        given:
        def signer = new PrivateUrlSigner('http://localhost:9000', 'us-east-1', 'minioadmin', 'minioadmin')

        when:
        def a = signer.signedGetUrl('sc-media-private', 'm/abc/full.webp', Instant.parse('2026-12-15T10:00:01Z'))
        def b = signer.signedGetUrl('sc-media-private', 'm/abc/full.webp', Instant.parse('2026-12-15T10:59:59Z'))
        def c = signer.signedGetUrl('sc-media-private', 'm/abc/full.webp', Instant.parse('2026-12-15T11:00:00Z'))

        then:
        a == b
        a != c
    }

    def "a URL is valid for at least another hour from any moment of its hour"() {
        given:
        def signer = new PrivateUrlSigner('http://localhost:9000', 'us-east-1', 'k', 's')

        when: 'asked at the last second of the hour'
        def url = signer.signedGetUrl('b', 'm/x/thumb.webp', Instant.parse('2026-12-15T10:59:59Z'))

        then: 'signed at the start of that hour, good for two hours'
        url.contains('X-Amz-Date=20261215T100000Z')
        url.contains('X-Amz-Expires=7200')
    }

    def "path and key are encoded, the endpoint's port is kept in the host"() {
        given:
        def signer = new PrivateUrlSigner('http://minio.local:9000/', 'auto', 'k', 's')

        when:
        def url = signer.signedGetUrl('sc-media-private', 'm/a b/full.webp', Instant.parse('2026-12-15T10:00:00Z'))

        then:
        url.startsWith('http://minio.local:9000/sc-media-private/m/a%20b/full.webp?')
    }
}
