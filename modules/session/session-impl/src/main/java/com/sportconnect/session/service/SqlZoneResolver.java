package com.sportconnect.session.service;

import com.sportconnect.common.exception.BadRequestException;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;

import java.time.DateTimeException;
import java.time.Instant;
import java.time.ZoneId;
import java.time.zone.ZoneOffsetTransition;
import java.time.zone.ZoneRules;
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
 * rule, so the two give the same local date for every instant, which is all the SQL needs); failing that, one that agrees from the
 * year 2000 on (the JDK's and the database's tz data can be different versions, and an old alias then lacks the history before). There is no alias list to keep up to
 * date: the JDK and the database each say what they know. A zone with no equal known zone (a name the database and the JDK
 * disagree on, such as the obsolete {@code SystemV/*}) is a 400, not a 500.
 *
 * <p>When the list cannot be read (the H2 the integration tests use has no {@code pg_timezone_names}) the zone passes through
 * unchanged, which is what H2 needs, because it accepts every name the JDK does.
 */
@Slf4j
@Component
public class SqlZoneResolver {

    private static final Instant AGREE_FROM = Instant.parse("2000-01-01T00:00:00Z");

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
        ZoneId match = firstMatch(k.names(), zone, false);
        if (match == null) {
            // The JDK's and the database's tz data can be different versions (CI, 2026-12-21: CST6CDT is an alias of America/Chicago in
            // tz data 2024b and later, its own zone with a shorter history before), so no listed zone has rules that are EQUAL. Accept one that
            // gives the same offsets from 2000 on: the queries bucket sessions of the last months, never a date before that.
            match = firstMatch(k.names(), zone, true);
        }
        if (match != null) {
            resolved.put(zone.getId(), match);
            log.info("Viewer zone {} is unknown to the database, using {}", zone.getId(), match.getId());
            return match;
        }
        log.warn("Viewer zone {} is unknown to the database and no known zone has the same rules", zone.getId());
        throw new BadRequestException("viewerZoneId is not supported: " + zone.getId());
    }

    private static ZoneId firstMatch(List<String> names, ZoneId zone, boolean fromYear2000) {
        for (String name : names) {
            ZoneId candidate;
            try {
                candidate = ZoneId.of(name);
            } catch (DateTimeException e) {
                continue;
            }
            boolean same = fromYear2000
                    ? agreeFrom2000(candidate.getRules(), zone.getRules())
                    : candidate.getRules().equals(zone.getRules());
            if (same) {
                return candidate;
            }
        }
        return null;
    }

    /** The same offset on 2000-01-01, the same transitions after it and the same rule for every later year. */
    static boolean agreeFrom2000(ZoneRules a, ZoneRules b) {
        return a.getOffset(AGREE_FROM).equals(b.getOffset(AGREE_FROM))
                && transitionsFrom2000(a).equals(transitionsFrom2000(b))
                && a.getTransitionRules().equals(b.getTransitionRules());
    }

    private static List<ZoneOffsetTransition> transitionsFrom2000(ZoneRules rules) {
        return rules.getTransitions().stream().filter(t -> !t.getInstant().isBefore(AGREE_FROM)).toList();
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
