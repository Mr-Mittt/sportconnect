package com.sportconnect.group.api.dto;

import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.constraints.NotNull;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class PinPostRequest {

    @NotNull(message = "Post ID is required")
    @Schema(type = "string", description = "The id of the post to pin. A Snowflake id: send it as a string (a number is still accepted) (C11).")
    private Long postId;
}
