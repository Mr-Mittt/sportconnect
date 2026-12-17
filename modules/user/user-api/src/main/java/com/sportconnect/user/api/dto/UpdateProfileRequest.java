package com.sportconnect.user.api.dto;

import jakarta.validation.constraints.Size;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.UUID;

@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class UpdateProfileRequest {

    @Size(max = 100, message = "First name must not exceed 100 characters")
    private String firstName;

    @Size(max = 100, message = "Last name must not exceed 100 characters")
    private String lastName;

    @Size(min = 3, max = 50, message = "Username must be between 3 and 50 characters")
    private String username;

    @Size(max = 20, message = "Phone number must not exceed 20 characters")
    private String phoneNumber;

    private LocalDate dateOfBirth;

    /**
     * One of {@link Gender}'s names ({@code "MALE"}, {@code "FEMALE"}), exact upper-case. {@code null} skips the
     * field; the empty string clears it (stored as {@code NULL}); anything else is a {@code 400}. Kept a
     * {@code String} rather than the enum type so {@code ""} and {@code null} stay distinguishable - binding an enum
     * would collapse both (or reject {@code ""}).
     */
    private String gender;

    @Size(max = 500, message = "Bio must not exceed 500 characters")
    private String bio;

    /**
     * Accepted only when it equals the stored value (an edit that does not touch the picture can echo it, including a Google or
     * legacy URL); any other value is {@code 400 MEDIA_RAW_URL_NOT_ALLOWED} (U30). A new picture is set with {@link #avatarMediaId}.
     */
    private String avatarUrl;

    /** Same rule as {@link #avatarUrl}; a new cover is set with {@link #coverMediaId}. */
    private String coverUrl;

    /**
     * U30: the id of a picture uploaded through {@code POST /api/media/upload-url} and confirmed. The server claims it for the
     * caller, releases the previous one and stores the public CDN URL in {@code avatarUrl}. {@code null} skips the field.
     */
    private UUID avatarMediaId;

    /** U30: as {@link #avatarMediaId}, for the cover. */
    private UUID coverMediaId;

    /**
     * U30: {@code true} removes the avatar (the previous uploaded picture is released, the URL cleared). {@code null} and
     * {@code false} skip. Together with {@link #avatarMediaId} it is {@code 400 MEDIA_CHANGE_CONFLICT}.
     */
    private Boolean removeAvatar;

    /** U30: as {@link #removeAvatar}, for the cover. */
    private Boolean removeCover;

    private LocationRequest location;

    private String city;

    /**
     * {@code countries.id} from the reference domain. Replaces the free-text {@code country} field this request
     * used to carry (U16): an old client that still sends {@code "country"} has it silently ignored, not rejected.
     *
     * <p>When present, {@link #regionId} <strong>replaces</strong> the stored region — so an absent {@code regionId}
     * clears it; send both together. Validated by {@code ReferenceService.requireValidSelection} ({@code 400}).
     * To clear the country use {@link #clearCountry}: a missing {@code countryId} means "keep it".
     */
    private Long countryId;

    /**
     * U35: {@code true} clears the country, the region and the stored location (the account is left with no country, as one
     * provisioned without a claim is). Together with a {@link #countryId}, a {@link #regionId} or a {@link #location} it is
     * {@code 400 COUNTRY_CHANGE_CONFLICT}. {@code null} and {@code false} skip.
     */
    private Boolean clearCountry;

    /**
     * {@code regions.id}. With {@link #countryId} it is the new region (nullable = none). Alone, it is validated
     * against the user's stored country ({@code 400} if there is none or the region belongs elsewhere).
     */
    private Long regionId;

    private Integer heightCm;

    private BigDecimal weightKg;

    private Integer shoeSizeMm;
}
