package com.sportconnect.notification.push;

import java.net.URI;
import java.util.Arrays;
import java.util.List;
import java.util.Locale;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

/**
 * NTF-10: the web push settings. Web push is <b>off</b> unless the VAPID key pair and subject are set
 * ({@code VAPID_PUBLIC_KEY}, {@code VAPID_PRIVATE_KEY}, {@code VAPID_SUBJECT}): the endpoints answer
 * {@code PUSH_NOT_CONFIGURED} and nothing is sent. Generate a pair with {@code infra/scripts/generate-vapid-keys.mjs}.
 */
@Component
public class WebPushProperties {

    private final String publicKey;
    private final String privateKey;
    private final String subject;
    private final List<String> allowedEndpointHosts;
    private final boolean skipWhenConnected;

    public WebPushProperties(
            @Value("${app.push.vapid.public-key:}") String publicKey,
            @Value("${app.push.vapid.private-key:}") String privateKey,
            @Value("${app.push.vapid.subject:}") String subject,
            @Value("${app.push.allowed-endpoint-hosts:fcm.googleapis.com,updates.push.services.mozilla.com,.push.apple.com,.notify.windows.com}")
            String[] allowedEndpointHosts,
            @Value("${app.push.skip-when-connected:true}") boolean skipWhenConnected) {
        this.publicKey = publicKey.strip();
        this.privateKey = privateKey.strip();
        this.subject = subject.strip();
        this.allowedEndpointHosts = Arrays.stream(allowedEndpointHosts)
                .map(h -> h.strip().toLowerCase(Locale.ROOT))
                .filter(h -> !h.isEmpty())
                .toList();
        this.skipWhenConnected = skipWhenConnected;
    }

    /** True when the key pair and the subject are all set. */
    public boolean isConfigured() {
        return !publicKey.isEmpty() && !privateKey.isEmpty() && !subject.isEmpty();
    }

    public String publicKey() {
        return publicKey;
    }

    public String privateKey() {
        return privateKey;
    }

    public String subject() {
        return subject;
    }

    /** When true (default), no push is sent to a user who has a live STOMP socket: the bell already shows it (owner, 2026-12-27). */
    public boolean skipWhenConnected() {
        return skipWhenConnected;
    }

    /**
     * True for an {@code https} URL, no credentials, default port, whose host is on the allow-list: an entry starting with a dot
     * matches that domain and every subdomain, any other entry matches the exact host. The server posts to this URL, so anything
     * else (an internal address, a plain {@code http} one) is refused to keep the endpoint from being a way to reach the box's network.
     */
    public boolean isAllowedEndpoint(String endpoint) {
        if (endpoint == null || endpoint.length() > 1000) {
            return false;
        }
        URI uri;
        try {
            uri = URI.create(endpoint);
        } catch (IllegalArgumentException e) {
            return false;
        }
        if (!"https".equalsIgnoreCase(uri.getScheme()) || uri.getUserInfo() != null || uri.getHost() == null
                || (uri.getPort() != -1 && uri.getPort() != 443)) {
            return false;
        }
        String host = uri.getHost().toLowerCase(Locale.ROOT);
        return allowedEndpointHosts.stream()
                .anyMatch(allowed -> allowed.startsWith(".") ? host.endsWith(allowed) : host.equals(allowed));
    }
}
