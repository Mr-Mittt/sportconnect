package com.sportconnect.group.api.dto;

import jakarta.validation.constraints.Size;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

/**
 * Optional body of {@code PUT /api/groups/join-requests/{requestId}/decline} (B36). The whole body may be left out; a missing or
 * blank {@code reason} means the requester is told the request was declined without one.
 */
@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class DeclineJoinRequestRequest {

    @Size(max = 500, message = "Reason cannot exceed 500 characters")
    private String reason;
}
