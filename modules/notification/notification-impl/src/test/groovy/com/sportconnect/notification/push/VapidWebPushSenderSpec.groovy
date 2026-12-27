package com.sportconnect.notification.push

import com.sun.net.httpserver.HttpServer
import java.security.KeyPairGenerator
import java.security.SecureRandom
import java.security.spec.ECGenParameterSpec
import org.bouncycastle.jce.interfaces.ECPublicKey
import spock.lang.Shared
import spock.lang.Specification

/**
 * NTF-10: the real sender against a local HTTP server that plays the push service: the library really builds the request (VAPID
 * header, encrypted body) with a real generated key pair and subscription keys. Not covered: a real push service (needs real
 * VAPID keys and a browser; first run with CLIENT-PWA-2).
 */
class VapidWebPushSenderSpec extends Specification {

    @Shared HttpServer server
    @Shared int status = 201
    @Shared Map<String, String> seenHeaders = [:]
    @Shared byte[] seenBody
    @Shared boolean slow = false

    def setupSpec() {
        server = HttpServer.create(new InetSocketAddress('127.0.0.1', 0), 0)
        server.createContext('/push') { ex ->
            ex.requestHeaders.each { k, v -> seenHeaders[k.toLowerCase()] = v.join(',') }
            seenBody = ex.requestBody.readAllBytes()
            if (slow) { Thread.sleep(15000) }
            ex.sendResponseHeaders(status, -1)
            ex.close()
        }
        server.start()
    }

    def cleanupSpec() { server.stop(0) }

    def "builds a VAPID-signed, aes128gcm-encrypted request and returns the push service's status"() {
        given:
        def vapid = ecKeys()
        def sender = new VapidWebPushSender(new WebPushProperties(vapid.pub, vapid.priv, 'https://yoursport.vn', ['x'] as String[], true))
        def browser = ecKeys()
        def auth = Base64.urlEncoder.withoutPadding().encodeToString(new byte[16].with { new SecureRandom().nextBytes(it); it })
        status = 201

        when:
        int result = sender.send("http://127.0.0.1:${server.address.port}/push", browser.pub, auth, '{"v":1}'.bytes)

        then:
        result == 201
        seenHeaders['authorization'].startsWith('vapid t=')
        seenHeaders['authorization'].contains(', k=')
        seenHeaders['content-encoding'] == 'aes128gcm'
        seenHeaders['ttl'] == '86400'
        seenBody.length > '{"v":1}'.bytes.length   // encrypted: header block plus tag
        !new String(seenBody, 'ISO-8859-1').contains('"v":1')
    }

    def "the push service's error status is returned, not thrown"() {
        given:
        def vapid = ecKeys()
        def sender = new VapidWebPushSender(new WebPushProperties(vapid.pub, vapid.priv, 'https://yoursport.vn', ['x'] as String[], true))
        def browser = ecKeys()
        status = 410

        expect:
        sender.send("http://127.0.0.1:${server.address.port}/push", browser.pub, 'AAAAAAAAAAAAAAAAAAAAAA', 'x'.bytes) == 410
    }

    def "a push service that does not answer is cut off by the request timeout"() {
        given:
        def vapid = ecKeys()
        def sender = new VapidWebPushSender(new WebPushProperties(vapid.pub, vapid.priv, 'https://yoursport.vn', ['x'] as String[], true))
        def browser = ecKeys()
        slow = true
        def started = System.currentTimeMillis()

        when:
        sender.send("http://127.0.0.1:${server.address.port}/push", browser.pub, 'AAAAAAAAAAAAAAAAAAAAAA', 'x'.bytes)

        then:
        thrown(java.net.http.HttpTimeoutException)
        System.currentTimeMillis() - started < 13000

        cleanup:
        slow = false
    }

    /** A P-256 key pair as base64url strings: the public key uncompressed (65 bytes), the private key its 32-byte scalar. */
    private static Map ecKeys() {
        def gen = KeyPairGenerator.getInstance('EC')
        gen.initialize(new ECGenParameterSpec('secp256r1'))
        def pair = gen.generateKeyPair()
        def w = pair.public.w
        def x = fixed(w.affineX)
        def y = fixed(w.affineY)
        def pub = [0x04 as byte] + x.toList() + y.toList()
        def priv = fixed(pair.private.s)
        def enc = Base64.urlEncoder.withoutPadding()
        [pub: enc.encodeToString(pub as byte[]), priv: enc.encodeToString(priv)]
    }

    private static byte[] fixed(BigInteger value) {
        def raw = value.toByteArray()
        def out = new byte[32]
        def src = raw.length > 32 ? raw.length - 32 : 0
        System.arraycopy(raw, src, out, 32 - (raw.length - src), raw.length - src)
        out
    }
}
