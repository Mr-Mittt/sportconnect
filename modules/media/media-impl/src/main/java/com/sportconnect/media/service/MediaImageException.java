package com.sportconnect.media.service;

/** The uploaded bytes are not an acceptable picture; {@link #reason()} is a short machine-readable cause for the log and the error params. */
public class MediaImageException extends RuntimeException {

    private final String reason;

    public MediaImageException(String reason, String message) {
        super(message);
        this.reason = reason;
    }

    public MediaImageException(String reason, String message, Throwable cause) {
        super(message, cause);
        this.reason = reason;
    }

    public String reason() {
        return reason;
    }
}
