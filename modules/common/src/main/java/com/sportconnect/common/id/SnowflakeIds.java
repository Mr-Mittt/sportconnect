package com.sportconnect.common.id;

import java.util.function.LongSupplier;

/**
 * C11: makes Snowflake ids, 64-bit numbers that rise with time.
 *
 * <p>Layout, from the high bit: 1 unused sign bit, 41 bits of milliseconds since {@link #EPOCH_MILLIS}
 * (2026-01-01T00:00:00Z, good for about 69 years), 10 bits of worker id (always 0 today: one server
 * instance), 12 bits of sequence (4,096 ids per millisecond).
 *
 * <p><b>Strictly increasing, never repeating, never waiting.</b> The timestamp used is the later of the
 * clock and the last one issued, so a clock that steps back keeps issuing ids from the last timestamp
 * on; a millisecond whose 4,096 sequence numbers are used up borrows the next millisecond instead of
 * sleeping on the request thread. After a long clock step back or a large burst the time inside the ids
 * can run slightly ahead of the real time; it catches up by itself.
 *
 * <p>One instance is thread-safe ({@code synchronized}). Hibernate uses the shared one ({@link #shared()}),
 * so every entity id comes from one counter. Two server instances would both use worker 0 and could issue
 * the same id in the same millisecond: the primary key then rejects the insert. A second instance needs a
 * worker id first (out of scope, C11).
 */
public final class SnowflakeIds {

    /** 2026-01-01T00:00:00Z in epoch milliseconds: the zero of the time part. */
    public static final long EPOCH_MILLIS = 1_767_225_600_000L;

    private static final int WORKER_BITS = 10;
    private static final int SEQUENCE_BITS = 12;
    private static final int WORKER_SHIFT = SEQUENCE_BITS;
    private static final int TIMESTAMP_SHIFT = SEQUENCE_BITS + WORKER_BITS;
    private static final long SEQUENCE_MASK = (1L << SEQUENCE_BITS) - 1;
    private static final long MAX_WORKER_ID = (1L << WORKER_BITS) - 1;

    private static final SnowflakeIds SHARED = new SnowflakeIds(0, System::currentTimeMillis);

    private final long workerId;
    private final LongSupplier clockMillis;
    private long lastTimestamp = -1;
    private long sequence;

    /**
     * @param workerId    0 to 1023
     * @param clockMillis the current time in epoch milliseconds (a fake clock in tests)
     */
    public SnowflakeIds(long workerId, LongSupplier clockMillis) {
        if (workerId < 0 || workerId > MAX_WORKER_ID) {
            throw new IllegalArgumentException("workerId must be 0.." + MAX_WORKER_ID + ", was " + workerId);
        }
        this.workerId = workerId;
        this.clockMillis = clockMillis;
    }

    /** The counter every entity id of this server instance comes from. */
    public static SnowflakeIds shared() {
        return SHARED;
    }

    /**
     * Issues the next id.
     *
     * <p>Flow: take the later of the clock and the last timestamp; in the same millisecond as the last id,
     * count the sequence up (on overflow, move to the next millisecond); in a later one, restart it at 0.
     *
     * @throws IllegalStateException if the clock is before the epoch (2026-01-01)
     */
    public synchronized long next() {
        long now = clockMillis.getAsLong() - EPOCH_MILLIS;
        if (now < 0) {
            throw new IllegalStateException("The system clock is before " + EPOCH_MILLIS + " (2026-01-01 UTC)");
        }
        long timestamp = Math.max(now, lastTimestamp);
        if (timestamp == lastTimestamp) {
            sequence = (sequence + 1) & SEQUENCE_MASK;
            if (sequence == 0) {
                timestamp = lastTimestamp + 1;
            }
        } else {
            sequence = 0;
        }
        lastTimestamp = timestamp;
        return (timestamp << TIMESTAMP_SHIFT) | (workerId << WORKER_SHIFT) | sequence;
    }

    /** The time inside an id, in epoch milliseconds (when it was issued, or a little later after a clock step back). */
    public static long timestampMillis(long id) {
        return (id >>> TIMESTAMP_SHIFT) + EPOCH_MILLIS;
    }

    /** The worker part of an id. */
    public static long workerId(long id) {
        return (id >>> WORKER_SHIFT) & MAX_WORKER_ID;
    }

    /** The sequence part of an id. */
    public static long sequence(long id) {
        return id & SEQUENCE_MASK;
    }
}
