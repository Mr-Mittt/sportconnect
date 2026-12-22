package com.sportconnect.session.stats;

import java.util.List;

/**
 * SESSION-107 (readers query only the columns they need): the one column the region games read selects from a player's row. A
 * record selected by a constructor expression, so no entity is loaded and {@code personal}, {@code groupings} and
 * {@code history} are never read.
 */
public record UserScopesColumn(List<Object> scopes) {
}
