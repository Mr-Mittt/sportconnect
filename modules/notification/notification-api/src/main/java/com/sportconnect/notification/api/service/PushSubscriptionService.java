package com.sportconnect.notification.api.service;

import java.util.UUID;

/**
 * NTF-10: the browser side of web push. A signed-in user hands the server the push subscription their browser created
 * (endpoint and keys) and can take it away again; the server sends to the stored subscriptions when a notification is
 * created for the user (see the notification module's after-commit dispatcher).
 *
 * <p>Deactivated callers never reach these methods: {@code JwtAuthenticationFilter} refuses them on every authenticated
 * path (A25), and the sender checks {@code isActive} again at send time.
 */
public interface PushSubscriptionService {

    /**
     * The VAPID public key a browser needs to subscribe ({@code applicationServerKey}).
     *
     * @throws com.sportconnect.common.exception.ServiceUnavailableException {@code PUSH_NOT_CONFIGURED} when the VAPID keys
     *         are not set (web push is off on this server)
     */
    String getPublicKey();

    /**
     * Stores the subscription, or refreshes it when the endpoint is already known. The endpoint is the browser's identity and
     * is stored once: a known endpoint takes the caller's id, keys and locale, so a user who signs in on a browser another
     * user used no longer sends the previous user's notifications there. A user keeps at most 10 subscriptions; registering
     * an 11th removes the oldest.
     *
     * @param locale the language the push text should use ({@code en} or {@code vi}); {@code null} or anything else is stored as {@code null}
     * @throws com.sportconnect.common.exception.BadRequestException {@code PUSH_ENDPOINT_NOT_ALLOWED} when the endpoint is
     *         not an https URL on an allowed push service host
     * @throws com.sportconnect.common.exception.ServiceUnavailableException {@code PUSH_NOT_CONFIGURED} when web push is off
     */
    void register(UUID userId, String endpoint, String p256dh, String auth, String locale);

    /**
     * Removes the caller's own subscription for this endpoint. Idempotent: an unknown endpoint, or one that belongs to another
     * user, changes nothing and says nothing about whose it is.
     */
    void unregister(UUID userId, String endpoint);
}
