package com.sportconnect.group.repository;

import com.sportconnect.group.entity.GroupFundTask;
import com.sportconnect.group.entity.GroupFundTaskKind;
import com.sportconnect.group.entity.GroupFundTaskStatus;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

import java.time.Instant;
import java.util.Collection;
import java.util.UUID;

@Repository
public interface GroupFundTaskRepository extends JpaRepository<GroupFundTask, Long> {

    /** True when the user is the author or the assignee of a task of the group in one of the given (blocking) statuses. One count-style query, no rows loaded. */
    @Query("SELECT COUNT(t) > 0 FROM GroupFundTask t WHERE t.groupId = :groupId AND t.status IN :statuses "
            + "AND (t.authorId = :userId OR t.assigneeId = :userId)")
    boolean existsTaskOfUser(@Param("groupId") Long groupId,
                             @Param("userId") UUID userId,
                             @Param("statuses") Collection<GroupFundTaskStatus> statuses);

    /** Treasurer change, InFlow half: the InFlows the old Treasurer authored that are still in the given statuses become the new Treasurer's. Last-action columns are untouched. */
    @Modifying(flushAutomatically = true, clearAutomatically = true)
    @Query("UPDATE GroupFundTask t SET t.authorId = :newId, t.updatedAt = :now "
            + "WHERE t.groupId = :groupId AND t.kind = :kind AND t.authorId = :oldId AND t.status IN :statuses")
    int moveAuthored(@Param("groupId") Long groupId,
                     @Param("kind") GroupFundTaskKind kind,
                     @Param("oldId") UUID oldId,
                     @Param("newId") UUID newId,
                     @Param("statuses") Collection<GroupFundTaskStatus> statuses,
                     @Param("now") Instant now);

    /** Treasurer change, OutFlow half: the requests assigned to the old Treasurer that are still in the given statuses are assigned to the new one. */
    @Modifying(flushAutomatically = true, clearAutomatically = true)
    @Query("UPDATE GroupFundTask t SET t.assigneeId = :newId, t.updatedAt = :now "
            + "WHERE t.groupId = :groupId AND t.kind = :kind AND t.assigneeId = :oldId AND t.status IN :statuses")
    int moveAssigned(@Param("groupId") Long groupId,
                     @Param("kind") GroupFundTaskKind kind,
                     @Param("oldId") UUID oldId,
                     @Param("newId") UUID newId,
                     @Param("statuses") Collection<GroupFundTaskStatus> statuses,
                     @Param("now") Instant now);
}
