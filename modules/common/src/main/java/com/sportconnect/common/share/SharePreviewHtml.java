package com.sportconnect.common.share;

/**
 * The shape of a link-preview page (Open Graph and twitter card, B12): the shared part of every share page of the
 * app (post, session, board). It is only the shape and the escaping; each domain decides its own text and which
 * items may show one (shape in common, logic per domain, the same split as {@code ResourceGate}).
 *
 * <p>User text reaches a crawler's HTML here, so every value is escaped (&amp; &lt; &gt; &quot; &#39;) and
 * control characters are dropped; {@link #excerpt} shortens by code point so an emoji is never cut in half.
 */
public final class SharePreviewHtml {

    public static final String SITE_NAME = "YourSport";

    /** The card image of every share page for now (CLIENT-SHARE-3 replaces it); an absolute address is built on the base URL. */
    public static final String IMAGE_PATH = "/earth.png";
    public static final String GENERIC_DESCRIPTION = "Find playing partners, join sessions and share your game on YourSport.";

    private SharePreviewHtml() {
    }

    /** A preview card. {@code url} and {@code imageUrl} must already be absolute. */
    public record Card(String title, String description, String url, String imageUrl) {
    }

    /**
     * The one generic card (the app's name and pitch, nothing of any item). Every share page answers it for anything a
     * stranger may not read, so the answers of all pages are identical and say nothing about whether an item exists.
     */
    public static Card genericCard(PublicBaseUrl base) {
        return new Card(SITE_NAME, GENERIC_DESCRIPTION, base.root(), base.absolute(IMAGE_PATH));
    }

    public static String render(Card card) {
        String title = escape(card.title());
        String description = escape(card.description());
        String url = escape(card.url());
        String image = escape(card.imageUrl());
        return "<!DOCTYPE html>\n"
                + "<html lang=\"en\">\n<head>\n"
                + "<meta charset=\"utf-8\">\n"
                + "<title>" + title + "</title>\n"
                + "<meta name=\"robots\" content=\"noindex, nofollow\">\n"
                + "<meta name=\"description\" content=\"" + description + "\">\n"
                + "<link rel=\"canonical\" href=\"" + url + "\">\n"
                + "<meta property=\"og:site_name\" content=\"" + SITE_NAME + "\">\n"
                + "<meta property=\"og:type\" content=\"website\">\n"
                + "<meta property=\"og:title\" content=\"" + title + "\">\n"
                + "<meta property=\"og:description\" content=\"" + description + "\">\n"
                + "<meta property=\"og:url\" content=\"" + url + "\">\n"
                + "<meta property=\"og:image\" content=\"" + image + "\">\n"
                + "<meta name=\"twitter:card\" content=\"summary\">\n"
                + "<meta name=\"twitter:title\" content=\"" + title + "\">\n"
                + "<meta name=\"twitter:description\" content=\"" + description + "\">\n"
                + "<meta name=\"twitter:image\" content=\"" + image + "\">\n"
                + "</head>\n<body>\n"
                + "<h1>" + title + "</h1>\n<p>" + description + "</p>\n"
                + "<p><a href=\"" + url + "\">" + SITE_NAME + "</a></p>\n"
                + "</body>\n</html>\n";
    }

    /** Collapses whitespace, drops control characters, and cuts to {@code max} code points with an ellipsis. */
    public static String excerpt(String text, int max) {
        if (text == null) {
            return "";
        }
        String clean = text.replaceAll("\\p{Cntrl}", " ").replaceAll("\\s+", " ").trim();
        if (clean.codePointCount(0, clean.length()) <= max) {
            return clean;
        }
        int end = clean.offsetByCodePoints(0, max - 1);
        return clean.substring(0, end).trim() + "…";
    }

    public static String escape(String value) {
        if (value == null) {
            return "";
        }
        StringBuilder out = new StringBuilder(value.length() + 16);
        for (int i = 0; i < value.length(); i++) {
            char c = value.charAt(i);
            switch (c) {
                case '&' -> out.append("&amp;");
                case '<' -> out.append("&lt;");
                case '>' -> out.append("&gt;");
                case '"' -> out.append("&quot;");
                case '\'' -> out.append("&#39;");
                default -> out.append(c);
            }
        }
        return out.toString();
    }
}
