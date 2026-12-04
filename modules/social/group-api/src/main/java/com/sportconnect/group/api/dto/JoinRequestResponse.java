package com.sportconnect.group.api.dto;

import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

import java.time.Instant;
import java.util.UUID;

@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class JoinRequestResponse {
    private Long id;
    private Long groupId;
    private String groupName;
    private UUID userId;
    private String userFullName;
    private String userAvatarUrl;
    private String status;
    private String message;
    private UUID reviewedBy;
    private String reviewedByFullName;
    private Instant reviewedAt;
    private Instant createdAt;
    private Instant updatedAt;
}
