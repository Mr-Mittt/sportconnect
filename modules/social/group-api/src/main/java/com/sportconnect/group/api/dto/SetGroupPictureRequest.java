package com.sportconnect.group.api.dto;

import jakarta.validation.constraints.NotNull;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

import java.util.UUID;

/**
 * B35: the body of {@code PUT /api/groups/{groupId}/avatar} and {@code .../cover}: the id of a picture the caller uploaded and confirmed
 * through the media module. It is never a URL.
 */
@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class SetGroupPictureRequest {

    @NotNull(message = "mediaId is required")
    private UUID mediaId;
}
