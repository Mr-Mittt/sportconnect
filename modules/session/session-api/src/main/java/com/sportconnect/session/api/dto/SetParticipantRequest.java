package com.sportconnect.session.api.dto;

import jakarta.validation.constraints.NotNull;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

/** SESSION-104: body of {@code PUT /api/sessions/{sessionId}/participants/{userId}}. */
@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class SetParticipantRequest {

    @NotNull(message = "action is required")
    private ParticipantAction action;
}
