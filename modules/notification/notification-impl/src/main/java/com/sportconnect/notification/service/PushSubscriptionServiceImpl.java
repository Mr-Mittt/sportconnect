package com.sportconnect.notification.service;

import com.sportconnect.common.exception.BadRequestException;
import com.sportconnect.common.exception.ServiceUnavailableException;
import com.sportconnect.notification.api.service.PushSubscriptionService;
import com.sportconnect.notification.entity.WebPushSubscription;
import com.sportconnect.notification.push.WebPushProperties;
import com.sportconnect.notification.repository.WebPushSubscriptionRepository;
import java.util.List;
import java.util.Locale;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;

@Slf4j
@Service
@RequiredArgsConstructor
public class PushSubscriptionServiceImpl implements PushSubscriptionService {

    static final String CODE_NOT_CONFIGURED = "PUSH_NOT_CONFIGURED";
    static final String CODE_ENDPOINT_NOT_ALLOWED = "PUSH_ENDPOINT_NOT_ALLOWED";

    /** A user keeps at most this many subscriptions (phone, laptop, a few browsers); the oldest goes first. */
    static final int MAX_SUBSCRIPTIONS_PER_USER = 10;

    private final WebPushSubscriptionRepository repository;
    private final WebPushProperties properties;

    @Override
    public String getPublicKey() {
        requireConfigured();
        return properties.publicKey();
    }

    /**
     * Flow: refuse when push is off or the endpoint is not on an allowed https push host (it is a URL this server will post to);
     * insert the row unless the endpoint is known, else update it (it takes this caller, the keys and the locale); then trim
     * the user to {@value #MAX_SUBSCRIPTIONS_PER_USER}, oldest first, never removing the one just registered.
     * Two registers of one endpoint at once end with one row (the unique key and {@code ON CONFLICT DO NOTHING}).
     */
    @Override
    public void register(UUID userId, String endpoint, String p256dh, String auth, String locale) {
        requireConfigured();
        if (!properties.isAllowedEndpoint(endpoint)) {
            // the endpoint is a capability URL: it is never written to the log
            log.warn("User {} tried to register a push endpoint on a host that is not allowed", userId);
            throw new BadRequestException(CODE_ENDPOINT_NOT_ALLOWED, "This push service is not supported", null);
        }
        String normalizedLocale = normalizeLocale(locale);
        if (repository.insertIfAbsent(userId, endpoint, p256dh, auth, normalizedLocale) == 0) {
            repository.updateByEndpoint(userId, endpoint, p256dh, auth, normalizedLocale);
        }
        trim(userId, endpoint);
    }

    @Override
    public void unregister(UUID userId, String endpoint) {
        repository.deleteByUserIdAndEndpoint(userId, endpoint);
    }

    private void trim(UUID userId, String keepEndpoint) {
        List<WebPushSubscription> all = repository.findByUserIdOrderByCreatedAtAscIdAsc(userId);
        int excess = all.size() - MAX_SUBSCRIPTIONS_PER_USER;
        if (excess <= 0) {
            return;
        }
        List<Long> oldest = all.stream()
                .filter(s -> !s.getEndpoint().equals(keepEndpoint))
                .limit(excess)
                .map(WebPushSubscription::getId)
                .toList();
        repository.deleteByIdIn(oldest);
    }

    private void requireConfigured() {
        if (!properties.isConfigured()) {
            throw new ServiceUnavailableException(CODE_NOT_CONFIGURED, "Web push is not set up on this server", null);
        }
    }

    private static String normalizeLocale(String locale) {
        if (locale == null) {
            return null;
        }
        String language = locale.strip().toLowerCase(Locale.ROOT);
        return "en".equals(language) || "vi".equals(language) ? language : null;
    }
}
