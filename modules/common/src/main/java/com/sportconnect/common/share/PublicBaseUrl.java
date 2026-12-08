package com.sportconnect.common.share;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

/**
 * The public address of the web app ({@code app.public-base-url}, env {@code PUBLIC_BASE_URL}, B12): the origin that
 * a shared link and a link preview point at. Crawlers read the preview outside any browser session, so every address
 * in it must be absolute. Production has no default (a wrong link must never be generated silently).
 */
@Component
public class PublicBaseUrl {

    private final String base;

    public PublicBaseUrl(@Value("${app.public-base-url}") String base) {
        String trimmed = base == null ? "" : base.trim();
        while (trimmed.endsWith("/")) {
            trimmed = trimmed.substring(0, trimmed.length() - 1);
        }
        if (trimmed.isEmpty()) {
            throw new IllegalStateException("app.public-base-url (PUBLIC_BASE_URL) must not be empty");
        }
        this.base = trimmed;
    }

    /** The origin without a trailing slash, e.g. {@code https://yoursport.vn}. */
    public String root() {
        return base;
    }

    /** {@code path} must start with {@code /}; the result is absolute. */
    public String absolute(String path) {
        return base + path;
    }
}
