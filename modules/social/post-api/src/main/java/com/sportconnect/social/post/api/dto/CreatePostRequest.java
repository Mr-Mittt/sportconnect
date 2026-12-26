package com.sportconnect.social.post.api.dto;

import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.constraints.Size;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class CreatePostRequest {

    /** Required unless the post carries at least one picture ({@code POST_CONTENT_REQUIRED}, checked by the service). */
    @Size(max = 5000, message = "Content must not exceed 5000 characters")
    private String content;

    private Double latitude;

    private Double longitude;

    private String locationName;

    /**
     * The sport the post is about: read for a {@code USER_FEED} post only (the author needs an active profile for it).
     * B28: a {@code GROUP_POST} or {@code GROUP_BROADCAST} takes the group's sport on the server and ignores this field, and
     * an edit never changes a group post's sport; a client should not send it for a group post.
     */
    private Long sportId;

    private Long groupId;

    @Schema(description = "Optional (B9): aim this post at a country. Allowed only on a public USER_FEED post that has a sport; a region needs its country.")
    private Long targetCountryId;

    @Schema(description = "Optional (B9): aim this post at a region of targetCountryId; omit to aim at the whole country.")
    private Long targetRegionId;

    private PostType postType;

    @Schema(description = "public, friends, or private")
    private String visibility;

    @Schema(deprecated = true, description = "Refused (B13): a picture is attached by mediaIds. A non-empty list is POST_MEDIA_NOT_ALLOWED.")
    private List<String> mediaUrls;
    @Schema(description = "B13: the pictures of the post, uploaded and confirmed through /api/media first (purpose POST_PUBLIC or POST_PRIVATE), "
            + "at most 10, in display order. On create: allowed on USER_FEED and GROUP_POST. On edit: omit to leave the pictures as they are, "
            + "send the whole new list to change them ([] removes them all).")
    private List<UUID> mediaIds;

    @Schema(description = "Optional; GROUP_BROADCAST only, defaults to now()+24h if omitted")
    private Instant broadcastEndTime;
}
