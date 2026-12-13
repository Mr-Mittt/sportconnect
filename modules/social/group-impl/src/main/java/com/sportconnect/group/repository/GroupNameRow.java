package com.sportconnect.group.repository;

/** B21: a group's id and name, the only two columns a notification title needs (a display lookup, inactive groups included). */
public record GroupNameRow(Long id, String name) {
}
