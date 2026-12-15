package com.sportconnect.media.api.dto;

import com.sportconnect.media.api.model.MediaStatus;
import java.util.UUID;

/**
 * What confirm returns.
 *
 * @param mediaId the picture's id
 * @param status  {@code READY} once the variants exist (the same answer for a second confirm of the same id)
 * @param width   width in pixels of the {@code FULL} variant
 * @param height  height in pixels of the {@code FULL} variant
 */
public record MediaResponse(UUID mediaId, MediaStatus status, int width, int height) {
}
