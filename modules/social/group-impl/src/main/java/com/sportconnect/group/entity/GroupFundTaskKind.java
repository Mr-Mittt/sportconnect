package com.sportconnect.group.entity;

/**
 * B29: IN = money into the fund (an InFlow the Treasurer asks of a member); OUT = money out (a member's request, or a direct expense).
 * CLIENT-GROUP-FUND-2: CONTRIBUTION = money into the fund that a member offers on their own: the member is the author, the Treasurer the
 * assignee, and it is created already {@code DONE} ("I paid"); the Treasurer verifies it (money in) or declines it.
 */
public enum GroupFundTaskKind {
    IN, OUT, CONTRIBUTION
}
