package com.sportconnect.session.controller;

import com.sportconnect.session.service.SessionSharePreviewService;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import lombok.RequiredArgsConstructor;
import org.springframework.http.CacheControl;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/share")
@RequiredArgsConstructor
@Tag(name = "Share previews (sessions and boards)", description = "Link-preview pages for crawlers (Open Graph). Public, HTML, never JSON.")
public class SessionSharePreviewController {

    private final SessionSharePreviewService previewService;

    @Operation(summary = "Link-preview card of a shared session (public)",
            description = "SESSION-98: always 200 text/html. A public standalone session gets a card (title, sport, time, place, free spots); "
                    + "anything else, an unknown id included, gets the identical generic YourSport card. Not for people: the proxy routes only crawlers here.")
    @GetMapping(value = "/sessions/{sessionId:[0-9]+}", produces = "text/html;charset=UTF-8")
    public ResponseEntity<String> session(@PathVariable String sessionId) {
        return html(previewService.renderSession(sessionId));
    }

    @Operation(summary = "Link-preview card of a region or country board (public)",
            description = "SESSION-98: always 200 text/html. A board of a sport with statistics on gets a card with the top 3 names; anything else, "
                    + "a missing or malformed sportId included, gets the identical generic card.")
    @GetMapping(value = "/leaderboards/{scope:regions|countries}/{placeId:[0-9]+}", produces = "text/html;charset=UTF-8")
    public ResponseEntity<String> board(@PathVariable String scope, @PathVariable String placeId,
                                        @RequestParam(required = false) String sportId) {
        return html(previewService.renderBoard(scope, placeId, sportId));
    }

    private static ResponseEntity<String> html(String body) {
        return ResponseEntity.ok()
                .contentType(new MediaType("text", "html", StandardCharsets.UTF_8))
                .cacheControl(CacheControl.maxAge(Duration.ofMinutes(5)).cachePublic())
                .header("X-Robots-Tag", "noindex, nofollow")
                .body(body);
    }
}
