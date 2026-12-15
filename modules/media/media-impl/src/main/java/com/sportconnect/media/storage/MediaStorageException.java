package com.sportconnect.media.storage;

/** The object store did not answer or refused; the request may be retried. Mapped to {@code MEDIA_STORAGE_UNAVAILABLE} (503). */
public class MediaStorageException extends RuntimeException {

    public MediaStorageException(String message, Throwable cause) {
        super(message, cause);
    }
}
