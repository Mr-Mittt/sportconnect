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
 */
public record UploadUrlRequest(
        @NotNull MediaPurpose purpose,
        @NotBlank String contentType,
        @NotNull @Positive Long sizeBytes) {
}
