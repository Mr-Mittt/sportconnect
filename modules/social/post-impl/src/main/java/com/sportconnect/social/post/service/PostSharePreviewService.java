package com.sportconnect.social.post.service;

import com.sportconnect.common.share.PublicBaseUrl;
import com.sportconnect.common.share.SharePreviewHtml;
import com.sportconnect.social.post.access.PostGate;
import com.sportconnect.social.post.entity.Post;
import com.sportconnect.social.post.repository.PostRepository;
import com.sportconnect.user.api.dto.UserSummaryResponse;
import com.sportconnect.user.api.service.UserService;
import java.util.List;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;

/**
 * B12: the HTML link-preview card of a shared post. A real card (author, the start of the text) only for a post a
 * stranger may read: the same {@link PostGate} answer as the public read of B11 (available, and visible to a null
 * viewer, which only a public {@code USER_FEED} post is). Every other case (unknown or non-numeric id, deleted,
 * friends-only, private, group, session or season post, any failure) returns the same generic YourSport card, byte
 * for byte, so the page cannot be used to learn whether a post exists. The photo never shows: no media is persisted yet, so both cards use the
 * app image.
 */
@Slf4j
@Service
@RequiredArgsConstructor
public class PostSharePreviewService {

    static final int DESCRIPTION_MAX = 200;
    static final String IMAGE_PATH = "/earth.png";
    static final String GENERIC_TITLE = SharePreviewHtml.SITE_NAME;
    static final String GENERIC_DESCRIPTION =
            "Find playing partners, join sessions and share your game on YourSport.";
    static final String POST_FALLBACK_TEXT = "See this post on YourSport.";
    static final String AUTHOR_FALLBACK = "A YourSport member";

    private final PostRepository postRepository;
    private final PostGate postGate;
    private final UserService userService;
    private final PublicBaseUrl publicBaseUrl;

    public String render(String rawPostId) {
        try {
            Post post = findShareable(rawPostId);
            return SharePreviewHtml.render(post == null ? genericCard() : postCard(post));
        } catch (RuntimeException e) {
            log.warn("Share preview of post '{}' failed, serving the generic card: {}", rawPostId, e.toString());
            return SharePreviewHtml.render(genericCard());
        }
    }

    private Post findShareable(String rawPostId) {
        Long postId = parse(rawPostId);
        if (postId == null) {
            return null;
        }
        Post post = postRepository.findById(postId).orElse(null);
        if (post == null
                || !postGate.isAvailable(post)
                || !postGate.isVisibleTo(post, null)) {
            return null;
        }
        return post;
    }

    private SharePreviewHtml.Card postCard(Post post) {
        UserSummaryResponse author = userService.getUserSummariesByIds(List.of(post.getUserId())).get(post.getUserId());
        String name = author == null ? "" : SharePreviewHtml.excerpt(author.getFullName(), 80);
        String text = SharePreviewHtml.excerpt(post.getContent(), DESCRIPTION_MAX);
        return new SharePreviewHtml.Card(
                (name.isEmpty() ? AUTHOR_FALLBACK : name) + " on " + SharePreviewHtml.SITE_NAME,
                text.isEmpty() ? POST_FALLBACK_TEXT : text,
                publicBaseUrl.absolute("/posts/" + post.getId()),
                publicBaseUrl.absolute(IMAGE_PATH));
    }

    private SharePreviewHtml.Card genericCard() {
        return new SharePreviewHtml.Card(
                GENERIC_TITLE, GENERIC_DESCRIPTION, publicBaseUrl.root(), publicBaseUrl.absolute(IMAGE_PATH));
    }

    private static Long parse(String raw) {
        if (raw == null || !raw.matches("[0-9]+")) {
            return null;
        }
        try {
            return Long.parseLong(raw);
        } catch (NumberFormatException tooBig) {
            return null;
        }
    }
}
