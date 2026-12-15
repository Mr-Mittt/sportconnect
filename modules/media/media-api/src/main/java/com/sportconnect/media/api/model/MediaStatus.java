package com.sportconnect.media.api.model;

/**
 * The life of one uploaded picture. Each value means exactly one thing (design: {@code MEDIA_STORAGE_DESIGN.md} section 4).
 *
 * <ul>
 *   <li>{@code PENDING}: the upload URL was issued; nothing is verified. Moves to {@code READY}, or is expired by the sweep.</li>
 *   <li>{@code READY}: the bytes were checked and the variants written; it can be attached.</li>
 *   <li>{@code ATTACHED}: a user or group uses it.</li>
 *   <li>{@code RELEASED}: replaced, removed, evicted or never used; the sweep deletes its objects.</li>
 *   <li>{@code DELETED}: final. The objects are gone; the row stays 90 days, then is purged.</li>
 * </ul>
 */
public enum MediaStatus {
    PENDING,
    READY,
    ATTACHED,
    RELEASED,
    DELETED
}
