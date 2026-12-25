package com.sportconnect.media.api.model;

/**
 * What an uploaded picture is for (MEDIA-1). The purpose fixes which bucket the finished variants live in and how big they are, so a
 * client never chooses either.
 *
 * <p>User pictures are public (stable {@code cdn.} URLs, cached by Cloudflare). Every group picture is private, public groups
 * included (owner, 2026-12-14): a group flipping between public and private then never moves an object, and a private group's
 * picture is never reachable without a signed URL.
 *
 * <p>MEDIA-4: {@link #GROUP_FUND_QR} is the Treasurer's bank QR. It is a {@link Shape#FIT} picture: the whole picture, never cropped,
 * shrunk to a longer side than an avatar's (a QR must still scan), kept in the private bucket like every group picture.
 */
public enum MediaPurpose {
    USER_AVATAR(true, Shape.AVATAR),
    USER_COVER(true, Shape.COVER),
    GROUP_AVATAR(false, Shape.AVATAR),
    GROUP_COVER(false, Shape.COVER),
    GROUP_FUND_QR(false, Shape.FIT),
    /** MEDIA-5: a picture of a post that has a sport (a community post); public bucket. */
    POST_PUBLIC(true, Shape.POST),
    /** MEDIA-5: a picture of a post with no sport (author and friends) or of a group post; private bucket. */
    POST_PRIVATE(false, Shape.POST);

    /** Which set of variant sizes the picture gets. */
    public enum Shape {
        /** A small square-ish picture. */
        AVATAR,
        /** A wide picture (the client crops it to 3:1). */
        COVER,
        /** The whole picture as the user chose it, only ever shrunk (a QR code). */
        FIT,
        /** MEDIA-5: a picture in a post, never cropped, shrunk to the HD size (1280 px full, 480 px thumb). */
        POST
    }

    private final boolean publicBucket;
    private final Shape shape;

    MediaPurpose(boolean publicBucket, Shape shape) {
        this.publicBucket = publicBucket;
        this.shape = shape;
    }

    /** True when the finished variants go to the public bucket (served through the CDN domain), false for the private one. */
    public boolean isPublicBucket() {
        return publicBucket;
    }

    /** The variant sizes this purpose gets. */
    public Shape getShape() {
        return shape;
    }

    /** True for an avatar (a small square-ish picture). */
    public boolean isAvatar() {
        return shape == Shape.AVATAR;
    }

    /** True for a picture kept whole (no crop), sized by {@code qrFull} / {@code qrThumb}. */
    public boolean isFit() {
        return shape == Shape.FIT;
    }

    /** True for a post picture (MEDIA-5), sized by {@code postFull} / {@code postThumb}. */
    public boolean isPost() {
        return shape == Shape.POST;
    }
}
