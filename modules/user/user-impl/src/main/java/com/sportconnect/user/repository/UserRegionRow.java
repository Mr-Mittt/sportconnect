package com.sportconnect.user.repository;

import java.util.UUID;

/** SESSION-111 - one user's id and profile region, read by {@code UserRepository.findRegionsByIdIn} without loading the user entity. */
public record UserRegionRow(UUID userId, Long regionId) {
}
