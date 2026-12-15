package com.sportconnect.media.api.model;

/**
 * What an uploaded picture is for (MEDIA-1). The purpose fixes which bucket the finished variants live in and how big they are, so a
 * client never chooses either.
 *
 * <p>User pictures are public (stable {@code cdn.} URLs, cached by Cloudflare). Every group picture is private, public groups
 * included (owner, 2026-12-14): a group flipping between public and private then never moves an object, and a private group's
 * picture is never reachable without a signed URL.
 */
public enum MediaPurpose {
    USER_AVATAR(true, true),
    USER_COVER(true, false),
    GROUP_AVATAR(false, true),
    GROUP_COVER(false, false);

    private final boolean publicBucket;
    private final boolean avatar;

    MediaPurpose(boolean publicBucket, boolean avatar) {
        this.publicBucket = publicBucket;
        this.avatar = avatar;
    }

    /** True when the finished variants go to the public bucket (served through the CDN domain), false for the private one. */
    public boolean isPublicBucket() {
        return publicBucket;
    }

    /** True for an avatar (a small square-ish picture), false for a cover (a wide one); picks the variant sizes. */
    public boolean isAvatar() {
        return avatar;
    }
}
