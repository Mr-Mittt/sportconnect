package com.sportconnect.session.api.dto;

import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

import java.util.UUID;

/** SESSION-94: a person a session's games can name, or whose name is needed to show them. */
@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class SessionRecordPlayerDto {

    private UUID userId;
    private String fullName;
    private String avatarUrl;
    /** A {@code JOINED} participant of the session. */
    private boolean joined;
    /** Can be named in a game saved now; false for a deactivated group member who has not joined. */
    private boolean selectable;
}
