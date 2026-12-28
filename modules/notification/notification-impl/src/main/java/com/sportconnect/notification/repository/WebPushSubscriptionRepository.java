package com.sportconnect.notification.repository;

import com.sportconnect.notification.entity.WebPushSubscription;
import java.util.List;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;
import org.springframework.transaction.annotation.Transactional;

@Repository
public interface WebPushSubscriptionRepository extends JpaRepository<WebPushSubscription, Long> {

    /**
     * Inserts the subscription unless its endpoint is stored already; returns 1 when it inserted. Two requests registering the
     * same endpoint at once cannot both insert (the unique key), and the loser's {@code ON CONFLICT DO NOTHING} turns the clash
     * into 0 rows instead of an error, after which the caller takes the update path.
     */
    String INSERT_IF_ABSENT = "INSERT INTO web_push_subscriptions (user_id, endpoint, p256dh, auth, locale, created_at, updated_at) "
            + "VALUES (:userId, :endpoint, :p256dh, :auth, :locale, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP) ON CONFLICT DO NOTHING";

    @Modifying
    @Transactional
    @Query(value = INSERT_IF_ABSENT, nativeQuery = true)
    int insertIfAbsent(@Param("userId") UUID userId, @Param("endpoint") String endpoint, @Param("p256dh") String p256dh,
            @Param("auth") String auth, @Param("locale") String locale);

    String UPDATE_BY_ENDPOINT = "UPDATE web_push_subscriptions SET user_id = :userId, p256dh = :p256dh, auth = :auth, locale = :locale, "
            + "updated_at = CURRENT_TIMESTAMP WHERE endpoint = :endpoint";

    /** A known endpoint takes the caller, the keys and the locale (the latest user of a browser owns it). */
    @Modifying
    @Transactional
    @Query(value = UPDATE_BY_ENDPOINT, nativeQuery = true)
    int updateByEndpoint(@Param("userId") UUID userId, @Param("endpoint") String endpoint, @Param("p256dh") String p256dh,
            @Param("auth") String auth, @Param("locale") String locale);

    /** Oldest first, so the cap removes the oldest. */
    List<WebPushSubscription> findByUserIdOrderByCreatedAtAscIdAsc(UUID userId);

    List<WebPushSubscription> findByUserId(UUID userId);

    /** The caller's own row only: another user's endpoint matches nothing. */
    @Modifying
    @Transactional
    int deleteByUserIdAndEndpoint(UUID userId, String endpoint);

    /** The push service said the subscription is gone (404 or 410). */
    @Modifying
    @Transactional
    int deleteByEndpoint(String endpoint);

    @Modifying
    @Transactional
    int deleteByIdIn(List<Long> ids);
}
