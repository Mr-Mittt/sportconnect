package com.sportconnect.group.entity;

/** B29: the five task statuses of the design. {@code VERIFIED} and {@code CANCELLED} are final; {@code OPEN} and {@code DONE} block a member from leaving. */
public enum GroupFundTaskStatus {
    OPEN, DONE, DECLINED, VERIFIED, CANCELLED
}
