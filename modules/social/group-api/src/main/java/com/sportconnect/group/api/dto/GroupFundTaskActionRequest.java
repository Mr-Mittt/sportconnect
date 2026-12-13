package com.sportconnect.group.api.dto;

import jakarta.validation.constraints.Size;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

/** B30: the optional comment sent with done, decline, verify, reject or cancel; it is stored as the actor's last comment. The body itself is optional. */
@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class GroupFundTaskActionRequest {
    @Size(max = 500)
    private String comment;
}
