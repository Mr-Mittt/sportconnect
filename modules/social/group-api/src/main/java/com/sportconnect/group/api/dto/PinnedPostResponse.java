package com.sportconnect.group.api.dto;

import com.sportconnect.social.post.api.dto.PostResponse;
import com.fasterxml.jackson.databind.annotation.JsonSerialize;
import com.fasterxml.jackson.databind.ser.std.ToStringSerializer;
import io.swagger.v3.oas.annotations.media.Schema;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

import java.time.Instant;
import java.util.UUID;

@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class PinnedPostResponse {

    @JsonSerialize(using = ToStringSerializer.class)
    @Schema(type = "string", description = "The id of the pinned post. A Snowflake id: a string on the wire, because it is above JavaScript's safe integer range (C11).")
    private Long postId;
    private UUID pinnedBy;
    private Instant pinnedAt;
    private PostResponse post;
}
