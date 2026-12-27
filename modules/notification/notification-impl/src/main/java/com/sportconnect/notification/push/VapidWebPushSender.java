package com.sportconnect.notification.push;

import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.security.Security;
import java.time.Duration;
import lombok.RequiredArgsConstructor;
import nl.martijndwars.webpush.Encoding;
import nl.martijndwars.webpush.Notification;
import nl.martijndwars.webpush.PushService;
import org.apache.http.Header;
import org.apache.http.client.methods.HttpPost;
import org.apache.http.util.EntityUtils;
import org.bouncycastle.jce.provider.BouncyCastleProvider;
import org.springframework.stereotype.Component;

/**
 * NTF-10: the real {@link WebPushSender}. The {@code web-push} library builds the request (VAPID {@code Authorization} header and
 * the RFC 8291 encrypted body, {@code aes128gcm}); the HTTP call is made here with {@link HttpClient} and explicit timeouts,
 * because the library's own {@code send} waits on a future with none.
 */
@Component
@RequiredArgsConstructor
public class VapidWebPushSender implements WebPushSender {

    /** How long a push service keeps a message for a browser that is offline: one day. */
    private static final int TTL_SECONDS = 24 * 60 * 60;

    private static final Duration CONNECT_TIMEOUT = Duration.ofSeconds(5);
    private static final Duration REQUEST_TIMEOUT = Duration.ofSeconds(10);

    private final WebPushProperties properties;

    static {
        // The library parses the browser's key with the Bouncy Castle provider by name, so it must be registered before the first
        // Notification is built (found by the first run of the sender spec: NoSuchProviderException).
        if (Security.getProvider(BouncyCastleProvider.PROVIDER_NAME) == null) {
            Security.addProvider(new BouncyCastleProvider());
        }
    }

    private volatile PushService pushService;
    private final HttpClient httpClient = HttpClient.newBuilder().connectTimeout(CONNECT_TIMEOUT).build();

    @Override
    public int send(String endpoint, String p256dh, String auth, byte[] payload) throws Exception {
        Notification notification = new Notification(endpoint, p256dh, auth, payload, TTL_SECONDS);
        HttpPost post = pushService().preparePost(notification, Encoding.AES128GCM);

        HttpRequest.Builder request = HttpRequest.newBuilder(URI.create(post.getURI().toString()))
                .timeout(REQUEST_TIMEOUT)
                .POST(HttpRequest.BodyPublishers.ofByteArray(EntityUtils.toByteArray(post.getEntity())));
        for (Header header : post.getAllHeaders()) {
            if (!"content-length".equalsIgnoreCase(header.getName())) {
                request.header(header.getName(), header.getValue());
            }
        }
        return httpClient.send(request.build(), HttpResponse.BodyHandlers.discarding()).statusCode();
    }

    private PushService pushService() throws Exception {
        PushService service = pushService;
        if (service == null) {
            synchronized (this) {
                service = new PushService(properties.publicKey(), properties.privateKey(), properties.subject());
                pushService = service;
            }
        }
        return service;
    }
}
