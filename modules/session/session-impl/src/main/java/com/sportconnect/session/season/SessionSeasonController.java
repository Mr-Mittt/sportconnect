package com.sportconnect.session.season;

import com.sportconnect.common.auth.SecurityUtils;
import com.sportconnect.common.dto.ApiResponse;
import com.sportconnect.session.api.dto.FittingSeasonResponse;
import com.sportconnect.session.api.service.GroupSeasonService;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;

/** SESSION-91 - the seasons seen from a session: which season it can be added to or taken out of. */
@RestController
@RequestMapping("/api/sessions/{sessionId}/seasons")
@RequiredArgsConstructor
@Tag(name = "Group seasons", description = "A group's seasons: periods of up to 31 days with their own statistics and board.")
public class SessionSeasonController {

    private final GroupSeasonService seasonService;

    @Operation(summary = "The season a session fits", description = "SESSION-91, SESSION-92: the group's SCHEDULED, ONGOING or COMPLETED season whose window holds the session's end time, "
            + "with whether the session is in it. Any member of the session's group (only an owner or admin can change it); empty for a session with no group, a cancelled one or a draft.")
    @GetMapping("/fitting")
    @PreAuthorize("hasRole('USER')")
    public ResponseEntity<ApiResponse<List<FittingSeasonResponse>>> fitting(@PathVariable Long sessionId, Authentication authentication) {
        return ResponseEntity.ok(ApiResponse.success("Fitting seasons retrieved successfully",
                seasonService.getFittingSeasons(sessionId, SecurityUtils.extractUserId(authentication))));
    }
}
