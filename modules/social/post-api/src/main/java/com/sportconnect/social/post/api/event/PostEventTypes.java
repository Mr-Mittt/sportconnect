package com.sportconnect.social.post.api.event;

/**
 * The routing keys of the post outbox events (B7), shared by the producer ({@code post-impl}) and the consumer
 * ({@code notification-impl}, NTF-9) so a key is spelled in one place. Shape {@code <domain>.<entity>.<action>}, published on the
 * {@code sportconnect.events} topic exchange. The {@code *.created} like keys double as notification types; the {@code *.removed}
 * keys never make a notification, they only take one like off a count.
 */
public final class PostEventTypes {

    /** A post was liked ({@link PostLikedEvent}). Notification type. */
    public static final String POST_LIKE_CREATED = "post.like.created";

    /** A post like was taken back ({@link PostLikeRemovedEvent}). */
    public static final String POST_LIKE_REMOVED = "post.like.removed";

    /** A root comment was written on a post ({@link PostCommentCreatedEvent}). Notification type. */
    public static final String POST_COMMENT_CREATED = "post.comment.created";

    /** A reply was written to a comment ({@link PostCommentRepliedEvent}). Notification type. */
    public static final String POST_COMMENT_REPLIED = "post.comment.replied";

    /** A comment was liked ({@link PostCommentLikedEvent}). Notification type. */
    public static final String POST_COMMENT_LIKE_CREATED = "post.comment_like.created";

    /** A comment like was taken back ({@link PostCommentLikeRemovedEvent}). */
    public static final String POST_COMMENT_LIKE_REMOVED = "post.comment_like.removed";

    private PostEventTypes() {
    }
}
