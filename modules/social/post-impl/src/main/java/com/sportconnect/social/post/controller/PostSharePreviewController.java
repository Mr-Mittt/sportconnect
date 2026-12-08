package com.sportconnect.social.post.controller;

import com.sportconnect.social.post.service.PostSharePreviewService;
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
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/share/posts")
@RequiredArgsConstructor
@Tag(name = "Share previews", description = "Link-preview pages for crawlers (Open Graph). Public, HTML, never JSON.")
public class PostSharePreviewController {

    private final PostSharePreviewService previewService;

    @Operation(summary = "Link-preview card of a shared post (public)",
            description = "B12: always 200 text/html. A public USER_FEED post gets a card with its author and the start "
                    + "of its text; any other post, an unknown id included, gets the identical generic YourSport card. "
                    + "Not for people: the proxy routes only link-preview crawlers here.")
    @GetMapping(value = "/{postId:[0-9]+}", produces = "text/html;charset=UTF-8")
    public ResponseEntity<String> preview(@PathVariable String postId) {
        return ResponseEntity.ok()
                .contentType(new MediaType("text", "html", StandardCharsets.UTF_8))
                .cacheControl(CacheControl.maxAge(Duration.ofMinutes(5)).cachePublic())
                .header("X-Robots-Tag", "noindex, nofollow")
                .body(previewService.render(postId));
    }
}
