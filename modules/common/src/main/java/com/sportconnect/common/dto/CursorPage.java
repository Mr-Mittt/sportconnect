package com.sportconnect.common.dto;

import com.fasterxml.jackson.databind.annotation.JsonSerialize;
import com.fasterxml.jackson.databind.ser.std.ToStringSerializer;

import java.util.List;

/**
 * A page of a list that is read by id cursor instead of by page number (B8, the home feed).
 *
 * <p>The ids are Snowflake ids, above JavaScript's safe integer range, so {@code topId} and
 * {@code bottomId} are written as JSON strings (see {@code SnowflakeIds}).
 *
 * @param content the items of this page, in the order to show them
 * @param topId the largest id the caller holds once this page is added (the larger of the
 *              {@code topId} it sent and the ids in {@code content}); null when it holds nothing
 * @param bottomId the smallest id the caller holds once this page is added; null when it holds nothing
 * @param hasMore whether another request with these two markers would return more items, newer
 *                than {@code topId} or older than {@code bottomId}
 * @param <T> the item type
 */
public record CursorPage<T>(
        List<T> content,
        @JsonSerialize(using = ToStringSerializer.class) Long topId,
        @JsonSerialize(using = ToStringSerializer.class) Long bottomId,
        boolean hasMore) {
}
