package com.sportconnect.user.repository;

import com.sportconnect.user.entity.User;
import jakarta.persistence.LockModeType;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

import java.util.Collection;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

@Repository
public interface UserRepository extends JpaRepository<User, UUID>, UserNameSearchRepository {

    Optional<User> findByEmail(String email);

    Optional<User> findByUsername(String username);

    boolean existsByEmail(String email);

    /** U23: phone numbers are stored as E.164, so callers pass the normalised form. U25: an INVALID row is never "taken". */
    @Query("SELECT COUNT(u) > 0 FROM User u WHERE u.phoneNumber = :phoneNumber AND u.phoneStatus <> com.sportconnect.user.api.dto.PhoneStatus.INVALID")
    boolean existsByPhoneNumber(@Param("phoneNumber") String phoneNumber);

    /** U23: same as {@link #existsByPhoneNumber} but ignoring one user - a profile update that re-sends the user's own number. */
    @Query("SELECT COUNT(u) > 0 FROM User u WHERE u.phoneNumber = :phoneNumber AND u.id <> :id AND u.phoneStatus <> com.sportconnect.user.api.dto.PhoneStatus.INVALID")
    boolean existsByPhoneNumberAndIdNot(@Param("phoneNumber") String phoneNumber, @Param("id") UUID id);

    boolean existsByUsername(String username);

    Optional<User> findByIdAndIsActiveTrue(UUID id);

    /** U16: cheap "is this caller still active?" check (no entity load) for paths that only need the gate. */
    boolean existsByIdAndIsActiveTrue(UUID id);

    /**
     * SESSION-66: which of the given ids belong to an active account, in one query that returns only ids (no entity
     * is loaded). Missing and deactivated ids are simply not in the result.
     */
    @Query("SELECT u.id FROM User u WHERE u.id IN :ids AND u.isActive = true")
    List<UUID> findActiveIdsByIdIn(@Param("ids") Collection<UUID> ids);

    /**
     * SESSION-111: the profile region of each given user that has one, in one query that selects two columns (no entity is
     * loaded). Users with no account or no region are simply not in the result; deactivated accounts are included on purpose
     * (the caller filters with {@link #findActiveIdsByIdIn}).
     */
    @Query("SELECT new com.sportconnect.user.repository.UserRegionRow(u.id, u.regionId) FROM User u "
            + "WHERE u.id IN :ids AND u.regionId IS NOT NULL")
    List<UserRegionRow> findRegionsByIdIn(@Param("ids") Collection<UUID> ids);

    /**
     * U12: exclusive row lock ({@code SELECT ... FOR UPDATE}), held for the caller's whole
     * transaction. Used by {@code deleteUser()} so a concurrent {@code findByIdAndIsActiveTrueForShare}
     * (from a racing {@code refreshToken()} call) blocks until deactivation fully commits, instead of
     * reading a stale {@code isActive = true} and minting a token that survives the account being
     * deactivated. See U12's implementation doc for the full race analysis.
     */
    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("SELECT u FROM User u WHERE u.id = :id")
    Optional<User> findByIdForUpdate(@Param("id") UUID id);

    /**
     * U12: shared row lock ({@code SELECT ... FOR SHARE}) — multiple concurrent callers of this
     * method for the same user don't block each other, but a concurrent {@link #findByIdForUpdate}
     * (deactivation) does block this until it commits, and vice versa. Used by
     * {@code AuthServiceImpl.refreshToken()} in place of a plain {@code isActive} read.
     */
    @Lock(LockModeType.PESSIMISTIC_READ)
    @Query("SELECT u FROM User u WHERE u.id = :id AND u.isActive = true")
    Optional<User> findByIdAndIsActiveTrueForShare(@Param("id") UUID id);

    Optional<User> findByEmailAndIsActiveTrue(String email);

    Optional<User> findByUsernameAndIsActiveTrue(String username);

    // Keyset pagination for services/chat's cold-start bootstrap pull (see
    // services/chat/docs/SYNC_DESIGN.md) — ordered by id, not offset-paginated.
    List<User> findByIdGreaterThanAndIsActiveTrueOrderByIdAsc(UUID id, Pageable pageable);
}
