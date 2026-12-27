-- NTF-10: one row per browser push subscription (endpoint + keys), owned by the notification domain (user_id has no foreign
-- key, ids only). The endpoint is the browser's identity and is stored once: registering it again updates the row and moves
-- it to the caller. Written by PUT /api/notifications/push-subscriptions, read by user when a push goes out, deleted when the
-- push service reports the subscription gone (404, 410), on unsubscribe, and when a user passes the per-user cap.
CREATE TABLE web_push_subscriptions (
    id BIGSERIAL PRIMARY KEY,
    user_id UUID NOT NULL,
    endpoint VARCHAR(1000) NOT NULL,
    p256dh VARCHAR(255) NOT NULL,
    auth VARCHAR(255) NOT NULL,
    locale VARCHAR(10),
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT uq_web_push_subscriptions_endpoint UNIQUE (endpoint)
);

CREATE INDEX idx_web_push_subscriptions_user ON web_push_subscriptions(user_id);
