package com.sportconnect.session.service;

import com.sportconnect.common.exception.BadRequestException;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;

import java.time.DateTimeException;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.Collection;
import java.util.Comparator;
import java.util.HashSet;
import java.util.List;
import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ConcurrentMap;
import java.util.function.Supplier;

/**
 * Turns the viewer's zone into a zone <em>name PostgreSQL knows</em>, for the queries that bucket a timestamp by local date with
 * {@code AT TIME ZONE ?}.
 *
 * <p>Why it exists (production, 2026-12-21): Java accepts the old zone names ({@code Asia/Saigon}, {@code Asia/Calcutta},
 * {@code America/Buenos_Aires}, 120 of them on the JDK we run), some browsers still report them, and {@code ZoneId.getId()}
 * keeps the spelling. The database image is Debian 13, which moved those names out of its {@code tzdata}, so the query failed with
 * {@code time zone "Asia/Saigon" not recognized} and the caller got a 500.
 *
 * <p>How: the names the database knows are read once from {@code pg_timezone_names}. A zone the database knows passes through. Any
 * other is replaced by a known zone whose {@link java.time.zone.ZoneRules} are <b>equal</b> to its own (every transition and every
 * rule, so the two give the same local date for every instant, which is all the SQL needs). There is no alias list to keep up to
 * date: the JDK and the database each say what they know. A zone with no equal known zone (a name the database and the JDK
 * disagree on, such as the obsolete {@code SystemV/*}) is a 400, not a 500.
 *
 * <p>When the list cannot be read (the H2 the integration tests use has no {@code pg_timezone_names}) the zone passes through
 * unchanged, which is what H2 needs, because it accepts every name the JDK does.
 */
@Slf4j
@Component
public class SqlZoneResolver {

    private final Supplier<Collection<String>> source;
    private final ConcurrentMap<String, ZoneId> resolved = new ConcurrentHashMap<>();
    private volatile Known known;

    @Autowired
    public SqlZoneResolver(JdbcTemplate jdbc) {
        this(() -> jdbc.queryForList("SELECT name FROM pg_timezone_names", String.class));
    }

    /** For a test, or a caller that has its own list; a supplier that throws or returns null means "pass every zone through". */
    public SqlZoneResolver(Supplier<Collection<String>> source) {
        this.source = source;
    }

    /** @throws BadRequestException when the database knows no zone with this zone's rules */
    public ZoneId toSqlZone(ZoneId zone) {
        Known k = known();
        if (k.names().isEmpty() || k.set().contains(zone.getId())) {
            return zone;
        }
        ZoneId cached = resolved.get(zone.getId());
        if (cached != null) {
            return cached;
        }
        for (String name : k.names()) {
            ZoneId candidate;
            try {
                candidate = ZoneId.of(name);
            } catch (DateTimeException e) {
                continue;
            }
            if (candidate.getRules().equals(zone.getRules())) {
                resolved.put(zone.getId(), candidate);
                log.info("Viewer zone {} is unknown to the database, using {} (equal rules)", zone.getId(), name);
                return candidate;
            }
        }
        log.warn("Viewer zone {} is unknown to the database and no known zone has equal rules", zone.getId());
        throw new BadRequestException("viewerZoneId is not supported: " + zone.getId());
    }

    private Known known() {
        Known k = known;
        if (k == null) {
            k = load();
            known = k;
        }
        return k;
    }

    private Known load() {
        try {
            Collection<String> raw = source.get();
            if (raw == null || raw.isEmpty()) {
                return new Known(Set.of(), List.of());
            }
            List<String> names = new ArrayList<>(new HashSet<>(raw));
            // Real city names first (Asia/Ho_Chi_Minh before Etc/GMT-7), then alphabetical, so the choice is the same every run.
            names.sort(Comparator.comparing(SqlZoneResolver::isPlainRegion).reversed().thenComparing(Comparator.naturalOrder()));
            return new Known(new HashSet<>(names), List.copyOf(names));
        } catch (RuntimeException e) {
            log.info("The database's time zone list is not readable ({}); viewer zones pass through unchanged", e.getClass().getSimpleName());
            return new Known(Set.of(), List.of());
        }
    }

    private static boolean isPlainRegion(String name) {
        return name.indexOf('/') > 0 && !name.startsWith("Etc/") && !name.startsWith("SystemV/");
    }

    private record Known(Set<String> set, List<String> names) {
    }
}
