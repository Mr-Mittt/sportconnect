package com.sportconnect.media;

/** The registered error codes of the media module ({@code documentation/md/ERROR_CODES.md}); the client owns the en/vi copy. */
public final class MediaErrorCodes {

    public static final String TYPE_NOT_ALLOWED = "MEDIA_TYPE_NOT_ALLOWED";
    public static final String TOO_LARGE = "MEDIA_TOO_LARGE";
    /** Unknown id, or one that is not the caller's or not for this purpose: the two are never told apart. */
    public static final String NOT_FOUND = "MEDIA_NOT_FOUND";
    /** The caller's own upload is gone (expired, evicted or released): choose the picture again. */
    public static final String EXPIRED = "MEDIA_EXPIRED";
    /** Confirm was called but no file arrived at the upload URL. */
    public static final String NOT_UPLOADED = "MEDIA_NOT_UPLOADED";
    public static final String NOT_READY = "MEDIA_NOT_READY";
    public static final String INVALID_IMAGE = "MEDIA_INVALID_IMAGE";
    public static final String ALREADY_USED = "MEDIA_ALREADY_USED";
    public static final String BUSY = "MEDIA_BUSY";
    public static final String STORAGE_UNAVAILABLE = "MEDIA_STORAGE_UNAVAILABLE";

    private MediaErrorCodes() {
    }
}
