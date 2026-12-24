package com.sportconnect.sport.repository;

import com.sportconnect.sport.entity.UserSportProfile;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

@Repository
public interface UserSportProfileRepository extends JpaRepository<UserSportProfile, Long> {

    List<UserSportProfile> findByUserId(UUID userId);

    List<UserSportProfile> findByUserIdAndIsActiveTrue(UUID userId);

    Optional<UserSportProfile> findByUserIdAndSportId(UUID userId, Long sportId);

    boolean existsByUserIdAndSportId(UUID userId, Long sportId);

    /**
     * Active-scoped counterpart of {@link #existsByUserIdAndSportId} — excludes soft-deleted
     * profiles ({@code isActive = false}, set by {@code deleteProfile}). Backs
     * {@code UserSportProfileServiceImpl.hasActiveProfileForActiveSport}; the unfiltered variant
     * above must not be used as an access gate (A7).
     */
    boolean existsByUserIdAndSportIdAndIsActiveTrue(UUID userId, Long sportId);

    /**
     * Active-scoped counterparts of the two finders above. A7: the unfiltered versions match
     * soft-deleted rows, so they must not back any read or write that treats "found" as "the user
     * has this profile" — {@code findByUserIdAndSportId} remains, but only for
     * {@code createProfile}'s reactivation path, which specifically needs to see the deleted row.
     */
    Optional<UserSportProfile> findByIdAndIsActiveTrue(Long id);

    Optional<UserSportProfile> findByUserIdAndSportIdAndIsActiveTrue(UUID userId, Long sportId);

    /**
     * A26: every profile row for the sport in the region, whatever its {@code isActive} and whatever the owner's account state
     * (owner decision: the community-size figure counts deactivated profiles and accounts). Served by
     * {@code idx_usp_sport_region (sport_id, region_id)}.
     */
    long countBySportIdAndRegionId(Long sportId, Long regionId);

    /**
     * A26: sets the region on all of one user's rows (inactive ones too), {@code null} included. A bulk update by design: no
     * entity is loaded, and no {@code clearAutomatically}, because the caller ({@code UserServiceImpl.updateProfile}) is still
     * editing a {@code User} entity in the same persistence context and a clear would detach it.
     *
     * @return the number of rows written
     */
    @Modifying
    @Query("UPDATE UserSportProfile p SET p.regionId = :regionId WHERE p.userId = :userId")
    int updateRegionByUserId(@Param("userId") UUID userId, @Param("regionId") Long regionId);
}
