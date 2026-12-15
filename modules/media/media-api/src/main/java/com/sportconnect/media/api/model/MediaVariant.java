package com.sportconnect.media.api.model;

/** The sizes written for every picture; the pixel sizes per purpose are settings ({@code app.media.variants.*}). */
public enum MediaVariant {
    THUMB("thumb"),
    FULL("full");

    private final String fileName;

    MediaVariant(String fileName) {
        this.fileName = fileName;
    }

    /** The object name without extension: the key of a variant is {@code m/{mediaId}/{fileName}.webp}. */
    public String fileName() {
        return fileName;
    }
}
