package com.sportconnect.social.post.entity;

import com.sportconnect.common.id.SnowflakeId;
import com.sportconnect.social.post.api.dto.PostType;
import com.sportconnect.social.post.api.dto.SystemCode;
import jakarta.persistence.CascadeType;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.Id;
import jakarta.persistence.OneToMany;
import jakarta.persistence.OrderBy;
import jakarta.persistence.Table;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;
import org.hibernate.annotations.BatchSize;
import org.hibernate.annotations.CreationTimestamp;
import org.hibernate.annotations.JdbcTypeCode;
import org.hibernate.annotations.UpdateTimestamp;
import org.hibernate.type.SqlTypes;
import org.locationtech.jts.geom.Point;

import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.UUID;

@Entity
@Table(name = "posts")
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class Post {

    /** C11: a Snowflake id assigned by the application before the insert (rows before C11 keep their sequential ids). */
    @Id
    @SnowflakeId
    private Long id;

    @Column(name = "user_id", nullable = false)
    private UUID userId;

    @Column(name = "group_id")
    private Long groupId;

    @Enumerated(EnumType.STRING)
    @Column(name = "post_type", nullable = false, length = 20)
    @Builder.Default
    private PostType postType = PostType.USER_FEED;

    /** SESSION-GL-63: the stable code of a server-written entry, shown by the client in the user's language; null otherwise. */
    @Enumerated(EnumType.STRING)
    @Column(name = "system_code", length = 40)
    private SystemCode systemCode;

    /** SESSION-GL-63: the params of {@link #systemCode} (for example {@code name}); null when there is no code. */
    @JdbcTypeCode(SqlTypes.JSON)
    @Column(name = "system_params", columnDefinition = "jsonb")
    private Map<String, String> systemParams;

    /** SESSION-100: the session a {@code SESSION_ANNOUNCEMENT} post announces (an id, no join); unique, so a session is announced once. Null for every other post. */
    @Column(name = "source_session_id")
    private Long sourceSessionId;

    @Column(columnDefinition = "TEXT", nullable = false)
    private String content;

    @Column(columnDefinition = "geography(Point, 4326)")
    private Point location;

    @Column(name = "location_name")
    private String locationName;

    @Column(name = "sport_id")
    private Long sportId;

    /** B9: the country this post is aimed at (a reference-domain id, no foreign key); null = not aimed at a community. Set at creation only. */
    @Column(name = "target_country_id")
    private Long targetCountryId;

    /** B9: the region this post is aimed at; null with a country = the whole country. Only ever set together with {@link #targetCountryId}. */
    @Column(name = "target_region_id")
    private Long targetRegionId;

    @Column(length = 20)
    @Builder.Default
    private String visibility = "public";

    @Column(name = "is_active")
    @Builder.Default
    private Boolean isActive = true;

    // B13: in the order the author chose, and loaded for a whole page in one query (not one per post)
    @OneToMany(mappedBy = "post", cascade = CascadeType.ALL, orphanRemoval = true)
    @OrderBy("displayOrder ASC, id ASC")
    @BatchSize(size = 50)
    @Builder.Default
    private List<PostMedia> media = new ArrayList<>();

    @OneToMany(mappedBy = "post", cascade = CascadeType.ALL, orphanRemoval = true)
    @Builder.Default
    private List<PostHashtag> hashtags = new ArrayList<>();

    @CreationTimestamp
    @Column(name = "created_at", nullable = false, updatable = false)
    private Instant createdAt;

    @Column(name = "last_interaction_at")
    private Instant lastInteractionAt;

    @Column(name = "broadcast_end_time")
    private Instant broadcastEndTime;

    @UpdateTimestamp
    @Column(name = "updated_at")
    private Instant updatedAt;

    public void addMedia(PostMedia postMedia) {
        media.add(postMedia);
        postMedia.setPost(this);
    }

    public void addHashtag(PostHashtag postHashtag) {
        hashtags.add(postHashtag);
        postHashtag.setPost(this);
    }

    @Override
    public boolean equals(Object o) {
        if (this == o) return true;
        if (!(o instanceof Post)) return false;
        Post post = (Post) o;
        return id != null && id.equals(post.id);
    }

    @Override
    public int hashCode() {
        return getClass().hashCode();
    }
}
