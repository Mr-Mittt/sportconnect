package com.sportconnect.media.api.dto;

import com.sportconnect.media.api.model.MediaPurpose;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Positive;

/**
 * Ask for a place to upload one picture.
 *
 * @param purpose     what the picture is for; fixes the bucket and the variant sizes
 * @param contentType {@code image/jpeg}, {@code image/png} or {@code image/webp}; anything else is {@code MEDIA_TYPE_NOT_ALLOWED}
 * @param sizeBytes   the exact size of the file to upload; part of the signature, capped by {@code app.media.max-bytes}
 * @param releaseUnused when true, the caller's unused uploads of this purpose (pending or confirmed but never attached) are released first:
 *                    a composer that holds no picture sends it with its first one, so what an earlier visit left behind does not count
 *                    against the limit (MEDIA-6). Absent or false: nothing is released beyond the usual limit.
 */
public record UploadUrlRequest(
        @NotNull MediaPurpose purpose,
        @NotBlank String contentType,
        @NotNull @Positive Long sizeBytes,
        Boolean releaseUnused) {

    /** The request without the clean-up flag. */
    public UploadUrlRequest(MediaPurpose purpose, String contentType, Long sizeBytes) {
        this(purpose, contentType, sizeBytes, null);
    }
}
