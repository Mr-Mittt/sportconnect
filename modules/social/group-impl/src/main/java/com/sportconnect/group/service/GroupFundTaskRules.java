package com.sportconnect.group.service;

import com.sportconnect.group.entity.GroupFundTask;
import com.sportconnect.group.entity.GroupFundTaskKind;
import com.sportconnect.group.entity.GroupFundTaskStatus;

import java.time.Instant;
import java.time.LocalDate;
import java.time.YearMonth;
import java.time.ZoneId;
import java.time.ZonedDateTime;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;

/**
 * B30: the fund task rules as pure functions (no database, no clock of their own), so one table of who may do what, from which
 * status, serves the service, the response's {@code actions} list and the specs. Author equal to assignee is a valid case (a
 * Treasurer's own task, or a request the new Treasurer holds after a Treasurer change) and both parties are then the same person.
 */
public final class GroupFundTaskRules {

    /** What a caller can ask of a task. {@code EDIT} is the {@code PUT}; the others are the {@code POST /tasks/{id}/{action}} endpoints. */
    public enum Action { DONE, DECLINE, VERIFY, REJECT, CANCEL, REMIND, EDIT }

    /** The values stored in {@code author_action} and {@code assignee_action}. */
    public static final String ACT_DONE = "DONE";
    public static final String ACT_DECLINED = "DECLINED";
    public static final String ACT_VERIFIED = "VERIFIED";
    /** A declined task the author verified: final, and no money moved. */
    public static final String ACT_ACCEPTED = "ACCEPTED";
    public static final String ACT_REJECTED = "REJECTED";
    public static final String ACT_CANCELLED = "CANCELLED";

    /** The fund's clock: a month ends at the end of its last day in Vietnam. */
    public static final ZoneId FUND_ZONE = ZoneId.of("Asia/Ho_Chi_Minh");

    private GroupFundTaskRules() {
    }

    public static boolean isFinal(GroupFundTaskStatus status) {
        return status == GroupFundTaskStatus.VERIFIED || status == GroupFundTaskStatus.CANCELLED;
    }

    public static boolean isAuthor(GroupFundTask task, UUID caller) {
        return caller != null && caller.equals(task.getAuthorId());
    }

    public static boolean isAssignee(GroupFundTask task, UUID caller) {
        return caller != null && caller.equals(task.getAssigneeId());
    }

    /** Author and assignee are the same person. */
    public static boolean isSelfTask(GroupFundTask task) {
        return task.getAssigneeId() != null && task.getAssigneeId().equals(task.getAuthorId());
    }

    /** Is the caller the party this action belongs to? (Remind: the author while {@code OPEN}, the assignee while {@code DONE}.) */
    public static boolean partyMayAttempt(Action action, GroupFundTask task, UUID caller) {
        return switch (action) {
            case DONE, DECLINE -> isAssignee(task, caller);
            case VERIFY, REJECT, CANCEL, EDIT -> isAuthor(task, caller);
            case REMIND -> (task.getStatus() == GroupFundTaskStatus.OPEN && isAuthor(task, caller))
                    || (task.getStatus() == GroupFundTaskStatus.DONE && isAssignee(task, caller));
        };
    }

    /** Does the task's current status allow this action, whoever asks? */
    public static boolean statusAllows(Action action, GroupFundTask task) {
        GroupFundTaskStatus s = task.getStatus();
        return switch (action) {
            case DONE, DECLINE -> s == GroupFundTaskStatus.OPEN;
            case VERIFY -> s == GroupFundTaskStatus.DONE || s == GroupFundTaskStatus.DECLINED
                    || (s == GroupFundTaskStatus.OPEN && (task.getKind() == GroupFundTaskKind.IN || isSelfTask(task)));
            case REJECT -> s == GroupFundTaskStatus.DONE || s == GroupFundTaskStatus.DECLINED;
            case CANCEL, EDIT -> s == GroupFundTaskStatus.OPEN || s == GroupFundTaskStatus.DONE || s == GroupFundTaskStatus.DECLINED;
            case REMIND -> !isSelfTask(task) && (s == GroupFundTaskStatus.OPEN || s == GroupFundTaskStatus.DONE);
        };
    }

    /** What the caller may do with the task right now, in a stable order (the response's {@code actions}). */
    public static List<Action> allowedActions(GroupFundTask task, UUID caller) {
        List<Action> allowed = new ArrayList<>();
        for (Action action : Action.values()) {
            if (statusAllows(action, task) && partyMayAttempt(action, task, caller)) {
                allowed.add(action);
            }
        }
        return allowed;
    }

    /** The author action stored by a verify: a declined task is acknowledged (no money), anything else is verified. */
    public static String verifyAuthorAction(GroupFundTask task) {
        return task.getStatus() == GroupFundTaskStatus.DECLINED ? ACT_ACCEPTED : ACT_VERIFIED;
    }

    /**
     * How a verify moves the balance, decided by the status the task is verified <b>from</b>: {@code OPEN} or {@code DONE} moves it
     * (an InFlow adds, an OutFlow subtracts), {@code DECLINED} moves nothing.
     */
    public static long balanceDelta(GroupFundTask task) {
        if (task.getStatus() == GroupFundTaskStatus.DECLINED) {
            return 0L;
        }
        return task.getKind() == GroupFundTaskKind.IN ? task.getAmount() : -task.getAmount();
    }

    /** True for a verified task that moved money (the history's {@code counted}). */
    public static boolean isCounted(String authorAction) {
        return !ACT_ACCEPTED.equals(authorAction);
    }

    /** The default deadline: the last instant (23:59:59.999) of the month {@code now} falls in, in {@link #FUND_ZONE}. */
    public static Instant defaultDeadline(Instant now) {
        ZonedDateTime local = now.atZone(FUND_ZONE);
        LocalDate lastDay = YearMonth.from(local).atEndOfMonth();
        return lastDay.plusDays(1).atStartOfDay(FUND_ZONE).toInstant().minusMillis(1);
    }
}
