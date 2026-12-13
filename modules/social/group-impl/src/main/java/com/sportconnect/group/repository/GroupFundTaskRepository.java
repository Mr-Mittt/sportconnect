package com.sportconnect.group.repository;

import com.sportconnect.group.entity.GroupFundTask;
import com.sportconnect.group.entity.GroupFundTaskKind;
import com.sportconnect.group.entity.GroupFundTaskStatus;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

import java.time.Instant;
import java.util.Collection;
import java.util.Optional;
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

    // ---- B30: every transition is ONE compare-and-set update. The SQL is a constant so the PostgreSQL race test runs exactly this text.
    // A row matches only while the task is still in the status the caller read, the actor still holds the party it needs, and the fund is
    // still enabled; 0 rows updated means somebody else got there first (the service answers a coded 409).

    String FUND_ENABLED = "EXISTS (SELECT 1 FROM group_funds f WHERE f.group_id = :groupId AND f.enabled = TRUE)";

    /**
     * The assignee's done or decline: {@code :expected} ({@code OPEN}; {@code DONE} for the Treasurer declining a contribution) to
     * {@code :toStatus}, storing the action and the comment.
     */
    String ASSIGNEE_ACT_SQL = "UPDATE group_fund_tasks SET status = :toStatus, assignee_action = :action, "
            + "assignee_comment = CAST(:comment AS VARCHAR(500)), updated_at = :now "
            + "WHERE id = :id AND group_id = :groupId AND status = :expected AND assignee_id = :actor AND " + FUND_ENABLED;

    /**
     * The author's verify. Matches only the status and the amount the caller read (an edit of the amount in between makes it match
     * nothing, so the balance never moves by a stale amount) and the assignee it read (a Treasurer change moves it).
     */
    String VERIFY_SQL = "UPDATE group_fund_tasks SET status = 'VERIFIED', author_action = :action, "
            + "author_comment = CAST(:comment AS VARCHAR(500)), verified_at = :now, updated_at = :now "
            + "WHERE id = :id AND group_id = :groupId AND status = :expected AND amount = :amount AND assignee_id = :assignee "
            + "AND author_id = :actor AND " + FUND_ENABLED;

    /**
     * The Treasurer's verify of a member's {@code DONE} contribution: the assignee judges, so the actor is matched as the assignee; the
     * author it read must still be the author (a Treasurer change moves the assignee, never the author).
     */
    String CONTRIBUTION_VERIFY_SQL = "UPDATE group_fund_tasks SET status = 'VERIFIED', assignee_action = 'VERIFIED', "
            + "assignee_comment = CAST(:comment AS VARCHAR(500)), verified_at = :now, updated_at = :now "
            + "WHERE id = :id AND group_id = :groupId AND status = 'DONE' AND kind = 'CONTRIBUTION' AND amount = :amount "
            + "AND author_id = :author AND assignee_id = :actor AND " + FUND_ENABLED;

    /** The author accepts the assignee's decline: {@code DECLINED} to {@code CANCELLED}, no money moves. */
    String ACCEPT_DECLINE_SQL = "UPDATE group_fund_tasks SET status = 'CANCELLED', author_action = 'ACCEPTED', "
            + "author_comment = CAST(:comment AS VARCHAR(500)), updated_at = :now "
            + "WHERE id = :id AND group_id = :groupId AND status = 'DECLINED' AND author_id = :actor AND " + FUND_ENABLED;

    /**
     * The author's reject: {@code DONE} or {@code DECLINED} to {@code :toStatus} ({@code OPEN}, or {@code DONE} for a declined
     * contribution); the assignee's last action and comment stay, which is what keeps the author from cancelling or re-pricing it.
     */
    String REJECT_SQL = "UPDATE group_fund_tasks SET status = :toStatus, author_action = 'REJECTED', "
            + "author_comment = CAST(:comment AS VARCHAR(500)), updated_at = :now "
            + "WHERE id = :id AND group_id = :groupId AND status = :expected AND author_id = :actor AND " + FUND_ENABLED;

    /** The author's cancel, only while the assignee has not answered (owner, 2026-12-11): a fresh {@code OPEN} task, or a contribution not yet judged. */
    String CANCEL_SQL = "UPDATE group_fund_tasks SET status = 'CANCELLED', author_action = 'CANCELLED', "
            + "author_comment = CAST(:comment AS VARCHAR(500)), updated_at = :now "
            + "WHERE id = :id AND group_id = :groupId AND status = :expected AND assignee_action IS NULL "
            + "AND author_id = :actor AND " + FUND_ENABLED;

    /**
     * The author's edit. A {@code null} amount or deadline keeps the column; {@code :setMessage = 1} writes the message (a null one clears
     * it). The status never changes here: the amount and the message change only while the assignee has not answered
     * ({@code :needFresh = 1} adds that condition; owner, 2026-12-11), the deadline in any non-final status. Two edits of different
     * columns never overwrite each other (each writes only what it changes).
     */
    String EDIT_SQL = "UPDATE group_fund_tasks SET amount = COALESCE(CAST(:amount AS BIGINT), amount), "
            + "deadline = COALESCE(CAST(:deadline AS TIMESTAMP WITH TIME ZONE), deadline), "
            + "message = CASE WHEN :setMessage = 1 THEN CAST(:message AS VARCHAR(500)) ELSE message END, updated_at = :now "
            + "WHERE id = :id AND group_id = :groupId AND status = :expected AND author_id = :actor "
            + "AND (:needFresh = 0 OR assignee_action IS NULL) AND " + FUND_ENABLED;

    @Modifying(flushAutomatically = true, clearAutomatically = true)
    @Query(value = ASSIGNEE_ACT_SQL, nativeQuery = true)
    int assigneeAct(@Param("id") Long id, @Param("groupId") Long groupId, @Param("actor") UUID actor,
                    @Param("expected") String expected, @Param("toStatus") String toStatus, @Param("action") String action,
                    @Param("comment") String comment, @Param("now") Instant now);

    @Modifying(flushAutomatically = true, clearAutomatically = true)
    @Query(value = VERIFY_SQL, nativeQuery = true)
    int verify(@Param("id") Long id, @Param("groupId") Long groupId, @Param("expected") String expected,
               @Param("amount") long amount, @Param("assignee") UUID assignee, @Param("actor") UUID actor,
               @Param("action") String action, @Param("comment") String comment, @Param("now") Instant now);

    @Modifying(flushAutomatically = true, clearAutomatically = true)
    @Query(value = CONTRIBUTION_VERIFY_SQL, nativeQuery = true)
    int verifyContribution(@Param("id") Long id, @Param("groupId") Long groupId, @Param("amount") long amount,
                           @Param("author") UUID author, @Param("actor") UUID actor,
                           @Param("comment") String comment, @Param("now") Instant now);

    @Modifying(flushAutomatically = true, clearAutomatically = true)
    @Query(value = ACCEPT_DECLINE_SQL, nativeQuery = true)
    int acceptDecline(@Param("id") Long id, @Param("groupId") Long groupId, @Param("actor") UUID actor,
                      @Param("comment") String comment, @Param("now") Instant now);

    @Modifying(flushAutomatically = true, clearAutomatically = true)
    @Query(value = REJECT_SQL, nativeQuery = true)
    int reject(@Param("id") Long id, @Param("groupId") Long groupId, @Param("expected") String expected,
               @Param("toStatus") String toStatus, @Param("actor") UUID actor, @Param("comment") String comment, @Param("now") Instant now);

    @Modifying(flushAutomatically = true, clearAutomatically = true)
    @Query(value = CANCEL_SQL, nativeQuery = true)
    int cancel(@Param("id") Long id, @Param("groupId") Long groupId, @Param("expected") String expected,
               @Param("actor") UUID actor, @Param("comment") String comment, @Param("now") Instant now);

    @Modifying(flushAutomatically = true, clearAutomatically = true)
    @Query(value = EDIT_SQL, nativeQuery = true)
    int edit(@Param("id") Long id, @Param("groupId") Long groupId, @Param("expected") String expected,
             @Param("actor") UUID actor, @Param("amount") Long amount, @Param("deadline") Instant deadline,
             @Param("needFresh") int needFresh, @Param("setMessage") int setMessage, @Param("message") String message, @Param("now") Instant now);

    Optional<GroupFundTask> findByIdAndGroupId(Long id, Long groupId);

    /** The caller's tasks as the assignee, newest first. */
    @Query(value = "SELECT t FROM GroupFundTask t WHERE t.groupId = :groupId AND t.assigneeId = :userId AND t.status IN :statuses "
            + "ORDER BY t.createdAt DESC, t.id DESC",
            countQuery = "SELECT COUNT(t) FROM GroupFundTask t WHERE t.groupId = :groupId AND t.assigneeId = :userId AND t.status IN :statuses")
    Page<GroupFundTask> findAssignedTo(@Param("groupId") Long groupId, @Param("userId") UUID userId,
                                       @Param("statuses") Collection<GroupFundTaskStatus> statuses, Pageable pageable);

    /** The caller's tasks as the author, newest first. A task the caller gave to themselves is only theirs as the assignee (owner, 2026-12-12), so it is not listed here. */
    @Query(value = "SELECT t FROM GroupFundTask t WHERE t.groupId = :groupId AND t.authorId = :userId AND t.status IN :statuses "
            + "AND (t.assigneeId IS NULL OR t.assigneeId <> t.authorId) ORDER BY t.createdAt DESC, t.id DESC",
            countQuery = "SELECT COUNT(t) FROM GroupFundTask t WHERE t.groupId = :groupId AND t.authorId = :userId AND t.status IN :statuses "
                    + "AND (t.assigneeId IS NULL OR t.assigneeId <> t.authorId)")
    Page<GroupFundTask> findAuthoredBy(@Param("groupId") Long groupId, @Param("userId") UUID userId,
                                       @Param("statuses") Collection<GroupFundTaskStatus> statuses, Pageable pageable);

    /** The fund's verified entries, newest first (served by the partial index on {@code (group_id, verified_at DESC)}); only the columns the history shows. */
    @Query(value = "SELECT new com.sportconnect.group.repository.GroupFundHistoryRow(t.id, t.kind, t.amount, t.message, t.authorId, "
            + "t.assigneeId, t.authorAction, t.direct, t.verifiedAt) FROM GroupFundTask t "
            + "WHERE t.groupId = :groupId AND t.status = com.sportconnect.group.entity.GroupFundTaskStatus.VERIFIED "
            + "ORDER BY t.verifiedAt DESC, t.id DESC",
            countQuery = "SELECT COUNT(t) FROM GroupFundTask t WHERE t.groupId = :groupId "
                    + "AND t.status = com.sportconnect.group.entity.GroupFundTaskStatus.VERIFIED")
    Page<GroupFundHistoryRow> findHistory(@Param("groupId") Long groupId, Pageable pageable);
}
