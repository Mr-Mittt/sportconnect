package com.sportconnect.sport.api.dto;

import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

/**
 * A26: the size of a sport's community in a region: the number of sport profiles for {@code sportId} whose owner's region is
 * {@code regionId}, deactivated profiles and deactivated accounts included. An aggregate only, no person is identifiable.
 */
@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class SportRegionCountResponse {

    private Long sportId;
    private Long regionId;
    private long count;
}
