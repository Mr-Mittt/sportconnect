package com.sportconnect.session.api.dto;

/**
 * SESSION-104: what an owner or admin of a group does to a member on a group session's player list.
 * {@code IN} is the member's own join, {@code OUT} the member's own leave, made on their behalf.
 */
public enum ParticipantAction {
    IN,
    OUT
}
