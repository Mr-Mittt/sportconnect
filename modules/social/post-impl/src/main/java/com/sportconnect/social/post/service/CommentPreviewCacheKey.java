package com.sportconnect.social.post.service;

/**
 * The Redis key of a post's comment-preview cache (a sorted set of the 3 newest root comments as JSON, scored by creation time).
 *
 * <p>{@code :v2} (C13 slice 2): the cached JSON holds a {@code CommentResponse}, whose {@code createdAt} and {@code updatedAt} became
 * {@code Instant}s ({@code "...Z"}). Entries written before that have no zone and cannot be parsed as an instant; reading one only
 * logged a warning and left the post with an empty preview that was never rebuilt. A new key means an old entry is simply never read:
 * the first read of a post misses, rebuilds from the database and writes a {@code v2} entry. The old keys are small, never read again,
 * and may be removed (see {@code documentation/md/REDIS_KEYS.md}). One place builds the key so the read, the write and both deletes
 * can never disagree.
 */
final class CommentPreviewCacheKey {

    private CommentPreviewCacheKey() {
    }

    static String of(Long postId) {
        return "post:" + postId + ":comments:preview:v2";
    }
}
