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
    /** A declined task the author accepted: it ends {@code CANCELLED} and no money moved. */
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

    /** A member's own contribution: the member authors it, the Treasurer is the assignee, and it starts {@code DONE}. */
    public static boolean isContribution(GroupFundTask task) {
        return task.getKind() == GroupFundTaskKind.CONTRIBUTION;
    }

    /** The assignee has not answered yet (a fresh task): the only time the author may cancel it or change its amount or message. */
    public static boolean isFresh(GroupFundTask task) {
        return task.getAssigneeAction() == null;
    }

    /**
     * Is the caller the party this action belongs to? Usually the assignee answers ({@code DONE}, {@code DECLINE}) and the author
     * judges ({@code VERIFY}, {@code REJECT}) and manages ({@code CANCEL}, {@code EDIT}). A contribution turns the verdict around:
     * the Treasurer (the assignee) verifies or declines the {@code DONE} contribution, and the member (the author) then judges the decline.
     * Remind: the author while {@code OPEN}, the assignee while {@code DONE}; for a contribution the member (author) reminds the Treasurer.
     */
    public static boolean partyMayAttempt(Action action, GroupFundTask task, UUID caller) {
        GroupFundTaskStatus s = task.getStatus();
        boolean contribution = isContribution(task);
        return switch (action) {
            case DONE -> isAssignee(task, caller);
            case DECLINE -> isAssignee(task, caller);
            case VERIFY -> contribution && s == GroupFundTaskStatus.DONE ? isAssignee(task, caller) : isAuthor(task, caller);
            case REJECT, CANCEL, EDIT -> isAuthor(task, caller);
            case REMIND -> contribution
                    ? s == GroupFundTaskStatus.DONE && isAuthor(task, caller)
                    : (s == GroupFundTaskStatus.OPEN && isAuthor(task, caller)) || (s == GroupFundTaskStatus.DONE && isAssignee(task, caller));
        };
    }

    /**
     * Does the task's current state allow this action, whoever asks? (Owner, 2026-12-11: the author cancels, or changes the amount and the
     * message, only while the assignee has not answered; a rejected task keeps the assignee's answer, so it stays locked.)
     */
    public static boolean statusAllows(Action action, GroupFundTask task) {
        GroupFundTaskStatus s = task.getStatus();
        boolean contribution = isContribution(task);
        boolean live = s == GroupFundTaskStatus.OPEN || s == GroupFundTaskStatus.DONE || s == GroupFundTaskStatus.DECLINED;
        return switch (action) {
            case DONE -> !contribution && s == GroupFundTaskStatus.OPEN;
            case DECLINE -> contribution ? s == GroupFundTaskStatus.DONE : s == GroupFundTaskStatus.OPEN;
            case VERIFY -> contribution
                    ? s == GroupFundTaskStatus.DONE || s == GroupFundTaskStatus.DECLINED
                    : s == GroupFundTaskStatus.DONE || s == GroupFundTaskStatus.DECLINED
                            || (s == GroupFundTaskStatus.OPEN && (task.getKind() == GroupFundTaskKind.IN || isSelfTask(task)));
            case REJECT -> contribution ? s == GroupFundTaskStatus.DECLINED : s == GroupFundTaskStatus.DONE || s == GroupFundTaskStatus.DECLINED;
            case CANCEL -> (s == GroupFundTaskStatus.OPEN || (contribution && s == GroupFundTaskStatus.DONE)) && isFresh(task);
            // a contribution has no deadline, so once the Treasurer has answered nothing about it can change
            case EDIT -> live && (!contribution || isFresh(task));
            case REMIND -> !isSelfTask(task) && (contribution ? s == GroupFundTaskStatus.DONE : s == GroupFundTaskStatus.OPEN || s == GroupFundTaskStatus.DONE);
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

    /** True when a verify from this status only acknowledges a decline: the task ends {@code CANCELLED} and no money moves. */
    public static boolean verifyAcceptsDecline(GroupFundTask task) {
        return task.getStatus() == GroupFundTaskStatus.DECLINED;
    }

    /** The status a reject sends the task to: back to {@code OPEN}, except a declined contribution, which goes back to {@code DONE} (the member did pay). */
    public static GroupFundTaskStatus rejectTarget(GroupFundTask task) {
        return isContribution(task) ? GroupFundTaskStatus.DONE : GroupFundTaskStatus.OPEN;
    }

    /**
     * How a verify moves the balance, decided by the status the task is verified <b>from</b>: {@code OPEN} or {@code DONE} moves it
     * (an InFlow or a contribution adds, an OutFlow subtracts), {@code DECLINED} moves nothing (it ends {@code CANCELLED}).
     */
    public static long balanceDelta(GroupFundTask task) {
        if (task.getStatus() == GroupFundTaskStatus.DECLINED) {
            return 0L;
        }
        return task.getKind() == GroupFundTaskKind.OUT ? -task.getAmount() : task.getAmount();
    }

    /** The default deadline: the last instant (23:59:59.999) of the month {@code now} falls in, in {@link #FUND_ZONE}. */
    public static Instant defaultDeadline(Instant now) {
        ZonedDateTime local = now.atZone(FUND_ZONE);
        LocalDate lastDay = YearMonth.from(local).atEndOfMonth();
        return lastDay.plusDays(1).atStartOfDay(FUND_ZONE).toInstant().minusMillis(1);
    }
}
