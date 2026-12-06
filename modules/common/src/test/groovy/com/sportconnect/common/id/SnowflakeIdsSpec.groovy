package com.sportconnect.common.id

import spock.lang.Specification

import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.CountDownLatch
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicLong

/** C11: the layout of a Snowflake id, and that it never repeats and never goes down. */
class SnowflakeIdsSpec extends Specification {

    /** 2026-12-06T10:00:00Z, the example given to the owner. */
    static final long NOW = SnowflakeIds.EPOCH_MILLIS + 29_325_600_000L

    def "the id carries the time, worker 0 and the sequence"() {
        given:
        def ids = new SnowflakeIds(0, { NOW } as java.util.function.LongSupplier)

        when:
        def first = ids.next()
        def second = ids.next()

        then:
        SnowflakeIds.timestampMillis(first) == NOW
        SnowflakeIds.workerId(first) == 0
        SnowflakeIds.sequence(first) == 0
        SnowflakeIds.sequence(second) == 1
        second == first + 1
        first == 123000481382400000L
    }

    def "a worker id is part of the id and must fit in 10 bits"() {
        expect:
        SnowflakeIds.workerId(new SnowflakeIds(7, { NOW } as java.util.function.LongSupplier).next()) == 7

        when:
        new SnowflakeIds(1024, { NOW } as java.util.function.LongSupplier)

        then:
        thrown(IllegalArgumentException)
    }

    def "an id is positive and above JavaScript's safe integer range, so it must travel as a string"() {
        when:
        def id = new SnowflakeIds(0, { NOW } as java.util.function.LongSupplier).next()

        then:
        id > 0
        id > 9_007_199_254_740_991L
        String.valueOf(id).length() == 18
    }

    def "a later millisecond gives a bigger id and restarts the sequence"() {
        given:
        def clock = new AtomicLong(NOW)
        def ids = new SnowflakeIds(0, { clock.get() } as java.util.function.LongSupplier)
        def first = ids.next()
        ids.next()

        when:
        clock.set(NOW + 1)
        def later = ids.next()

        then:
        later > first
        SnowflakeIds.sequence(later) == 0
        SnowflakeIds.timestampMillis(later) == NOW + 1
    }

    def "a clock that steps back never gives a smaller or repeated id"() {
        given:
        def clock = new AtomicLong(NOW)
        def ids = new SnowflakeIds(0, { clock.get() } as java.util.function.LongSupplier)
        def before = ids.next()

        when:
        clock.set(NOW - 5_000)
        def after = ids.next()
        def afterAgain = ids.next()

        then:
        after > before
        afterAgain > after
        SnowflakeIds.timestampMillis(after) == NOW
    }

    def "when the 4096 sequence numbers of a millisecond are used up the next id borrows the next millisecond"() {
        given:
        def ids = new SnowflakeIds(0, { NOW } as java.util.function.LongSupplier)
        def issued = (1..4096).collect { ids.next() }

        when:
        def overflow = ids.next()

        then:
        issued.toSet().size() == 4096
        SnowflakeIds.timestampMillis(issued.last()) == NOW
        SnowflakeIds.sequence(issued.last()) == 4095
        overflow > issued.last()
        SnowflakeIds.timestampMillis(overflow) == NOW + 1
        SnowflakeIds.sequence(overflow) == 0
    }

    def "eight threads asking at once never get the same id"() {
        given:
        def ids = new SnowflakeIds(0, System.&currentTimeMillis as java.util.function.LongSupplier)
        def seen = ConcurrentHashMap.newKeySet()
        def pool = Executors.newFixedThreadPool(8)
        def start = new CountDownLatch(1)
        def perThread = 20_000

        when:
        def futures = (1..8).collect {
            pool.submit({
                start.await()
                perThread.times { seen.add(ids.next()) }
            })
        }
        start.countDown()
        futures.each { it.get(60, TimeUnit.SECONDS) }
        pool.shutdown()

        then:
        seen.size() == 8 * perThread
    }

    def "the shared counter is one counter for every entity"() {
        expect:
        SnowflakeIds.shared().is(SnowflakeIds.shared())
        SnowflakeIds.shared().next() < SnowflakeIds.shared().next()
    }

    def "a clock before the epoch is refused"() {
        when:
        new SnowflakeIds(0, { SnowflakeIds.EPOCH_MILLIS - 1 } as java.util.function.LongSupplier).next()

        then:
        thrown(IllegalStateException)
    }

    def "the generator hands out ids from the shared counter"() {
        when:
        def id = new SnowflakeIdGenerator().generate(null, new Object())

        then:
        id instanceof Long
        SnowflakeIds.workerId(id) == 0
    }
}
