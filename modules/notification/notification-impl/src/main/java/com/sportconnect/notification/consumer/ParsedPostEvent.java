package com.sportconnect.notification.consumer;

import java.util.List;
import java.util.UUID;

/**
 * One deserialized {@code post.*} event (NTF-9), normalized to what {@link PostEventProcessor} needs.
 *
 * @param type       the notification type the event makes, or, for a removal, the type of the like notification it takes one off
 * @param mode       what to do with it
 * @param postId     the post, which is also the notification's entity id (every post event points at {@code POST} + the post id)
 * @param actorId    the person who acted
 * @param recipients who to tell; for {@link Mode#THREAD} only the post owner, the earlier commenters are added when the event is processed
 */
record ParsedPostEvent(String type, Mode mode, Long postId, UUID actorId, List<UUID> recipients) {

    enum Mode {
        /** An ordinary event: aggregates into the open (unread) row, reading closes the group. */
        PLAIN,
        /** A new comment on a post: like PLAIN, with the earlier commenters of the post added to the audience. */
        THREAD,
        /** A like: one row per key for good, reopened when read. */
        LIKE,
        /** A like taken back: takes one off the count, no notification of its own. */
        RETRACT
    }
}
