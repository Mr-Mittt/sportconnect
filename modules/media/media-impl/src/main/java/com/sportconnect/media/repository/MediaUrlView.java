package com.sportconnect.media.repository;

import com.sportconnect.media.entity.MediaBucket;
import java.util.UUID;

/** The two columns {@code getUrls} needs; a reader selects only what it uses. */
public record MediaUrlView(UUID id, MediaBucket bucket) {
}
