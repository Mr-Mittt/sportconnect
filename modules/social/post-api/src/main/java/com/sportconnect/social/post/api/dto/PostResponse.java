package com.sportconnect.social.post.api.dto;

import com.fasterxml.jackson.databind.annotation.JsonSerialize;
import com.fasterxml.jackson.databind.ser.std.ToStringSerializer;
import io.swagger.v3.oas.annotations.media.Schema;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.UUID;

@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class PostResponse {
    
    @JsonSerialize(using = ToStringSerializer.class)
    @Schema(type = "string", description = "The post id. A Snowflake id: a string on the wire, because it is above JavaScript's safe integer range (C11).")
    private Long id;
    private UUID userId;
    private String userFullName;
    private String userAvatarUrl;
    private PostType postType;
    private Long groupId;
    private String content;
    private Double latitude;
    private Double longitude;
    private String locationName;
    private Long sportId;
    @Schema(description = "B9: the country this post is aimed at, or null. A reference-domain id.")
    private Long targetCountryId;
    @Schema(description = "B9: the region this post is aimed at, or null (with a country: the whole country).")
    private Long targetRegionId;
    private String visibility;
    private List<PostMediaResponse> media;
    private List<String> hashtags;
    private List<CommentResponse> previewComments;
    private Long likeCount;
    private Long commentCount;
    private Long shareCount;
    private Boolean isLikedByCurrentUser;
    /** SESSION-GL-63: the code of a {@code GROUP_SYSTEM} post (null for every other post and for a welcome post written before codes). */
    private SystemCode systemCode;
    /** SESSION-GL-63: the params of {@link #systemCode} (for example {@code name}); null when there is no code. */
    private Map<String, String> systemParams;
    private Instant createdAt;
    private Instant updatedAt;
    private Instant broadcastEndTime;
}
