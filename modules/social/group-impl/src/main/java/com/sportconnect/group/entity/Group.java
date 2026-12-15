package com.sportconnect.group.entity;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;
import org.hibernate.annotations.CreationTimestamp;
import org.hibernate.annotations.UpdateTimestamp;

import java.time.DayOfWeek;
import java.time.Instant;
import java.time.LocalTime;
import java.util.UUID;

@Entity
@Table(name = "groups")
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class Group {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "group_name", unique = true, nullable = false, length = 100)
    private String groupName;

    @Column(columnDefinition = "TEXT")
    private String description;

    @Column(name = "avatar_url", length = 500)
    private String avatarUrl;

    @Column(name = "cover_url", length = 500)
    private String coverUrl;

    /** B35: the uploaded avatar (media module); null for a group with no picture or a legacy {@link #avatarUrl}. Never a URL: the private bucket signs one at read time. */
    @Column(name = "avatar_media_id")
    private UUID avatarMediaId;

    /** B35: the uploaded cover, same rules as {@link #avatarMediaId}. */
    @Column(name = "cover_media_id")
    private UUID coverMediaId;

    @Column(columnDefinition = "TEXT")
    @Builder.Default
    private String rules = "";

    /** Free-text notes, owner-editable prose (GROUP-1: the structured recurrence rule that used to sit beside it is gone;
     * regular sessions are configured in the session domain, SESSION-GROUP-4). */
    @Column(columnDefinition = "TEXT")
    @Builder.Default
    private String schedule = "";

    @Column(name = "sport_id")
    private Long sportId;

    /** {@code countries.id} in the reference domain (no foreign key across domains). Required (B25). */
    @Column(name = "country_id", nullable = false)
    private Long countryId;

    /** {@code regions.id} in the reference domain; belongs to {@link #countryId}. Required (B25). */
    @Column(name = "region_id", nullable = false)
    private Long regionId;

    @Column(name = "is_private")
    @Builder.Default
    private Boolean isPrivate = false;

    @Column(name = "is_active")
    @Builder.Default
    private Boolean isActive = true;

    @Column(name = "created_by", nullable = false)
    private UUID createdBy;

    @CreationTimestamp
    @Column(name = "created_at", nullable = false, updatable = false)
    private Instant createdAt;

    @UpdateTimestamp
    @Column(name = "updated_at", nullable = false)
    private Instant updatedAt;

    @Override
    public boolean equals(Object o) {
        if (this == o) return true;
        if (!(o instanceof Group)) return false;
        Group group = (Group) o;
        return id != null && id.equals(group.getId());
    }

    @Override
    public int hashCode() {
        return getClass().hashCode();
    }
}
