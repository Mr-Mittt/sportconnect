package com.sportconnect.notification.push;

/** NTF-10: the one call that talks to a push service; a seam so tests never touch the network. */
public interface WebPushSender {

    /**
     * Sends one encrypted message to one subscription.
     *
     * @param payload the JSON bytes the service worker receives
     * @return the push service's HTTP status (201 accepted; 404 and 410 mean the subscription is gone)
     * @throws Exception when the request could not be built or sent (bad keys, network, timeout)
     */
    int send(String endpoint, String p256dh, String auth, byte[] payload) throws Exception;
}
