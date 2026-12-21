# A viewer's time zone as a name PostgreSQL knows

2026-12-21, session module. Production bug: `GET /api/sessions/group/{groupId}/history/dates` answered 500 for a viewer whose browser reports `Asia/Saigon`
(`ERROR: time zone "Asia/Saigon" not recognized`, `INTERNAL_ERROR` from the catch-all in `GlobalExceptionHandler`).

## Root cause

- The client sends `viewerZoneId`; `SessionServiceImpl.resolveZone` validates it with `ZoneId.of`, which accepts the JDK's 604 names, **legacy aliases included**
  (`Asia/Saigon`, `Asia/Calcutta`, `Asia/Katmandu`, `America/Buenos_Aires`, ...). `ZoneId.getId()` keeps the spelling that was sent.
- Three native queries bucket a timestamp by local date with `AT TIME ZONE :zoneId`. PostgreSQL resolves the name against its own tz database.
- The database image is Debian 13 (`postgres:16`, `postgis/postgis:16-3.6`, `infra/postgis/Dockerfile`). Debian 13 moved the IANA "backward" links out of `tzdata`
  into `tzdata-legacy`, so those names are unknown. Measured 2026-12-21: `pg_timezone_names` lacks **120** of the JDK's 604 names (487 listed); with `tzdata-legacy` installed 13 are missing (obsolete `SystemV/*`).
- H2 (every integration test) accepts every name Java does, so nothing but a real PostgreSQL can see it.
- A related trap found on the way: PostgreSQL also accepts unlisted spellings as **POSIX specs, with the sign inverted** (`AT TIME ZONE '+07:00'` is UTC-7), so a fixed-offset viewer zone was silently bucketed on the wrong day.

## Decision (owner, 2026-12-21: server-side)

`SqlZoneResolver` (`session-impl`, `service/`) turns the viewer's zone into a name PostgreSQL lists in `pg_timezone_names`:
a listed name passes through; any other becomes a listed zone whose `ZoneRules` are **equal** (every transition and rule, so the same local date for every instant);
if none is equal (the JDK's and the database's tz data can be different versions: CI on 2026-12-21 refused `CST6CDT`, `EST5EDT`, `MST7MDT` and `PST8PDT`, which tz data 2024b and later makes aliases of `America/Chicago` and its neighbours, while an older JDK keeps them as their own zones with a shorter history), a listed zone that agrees **from 2000 on** (same offset on 2000-01-01, same transitions and recurring rule after it; the queries bucket sessions of the last months); none of those either = 400 `viewerZoneId is not supported`. The list is read once (lazily) from `pg_timezone_names`; when it cannot be read (H2) the zone passes through unchanged.
No alias table to maintain: the JDK and the database each say what they know. Real city names are preferred over `Etc/*` and `SystemV/*` for a stable choice.

Why not the image fix (`tzdata-legacy` in `infra/postgis/Dockerfile`): the Dockerfile pins `postgresql-16-postgis-3=3.6.*`, which PGDG no longer offers (3.7.0 only), so it does not build today;
bumping PostGIS is a deliberate upgrade (`postgis_extensions_upgrade()`, backup, dev and test images), and dev and the tests use the official image anyway. Not done; the server fix covers every environment.

## Where it applies (census, 2026-12-21)

Only three repository methods receive a zone name, each with one caller in `SessionServiceImpl`, all routed through the resolver:
`findGroupHistoryDateCounts` (group history dates), `findHistoryDateCounts` (my history dates), `findDiscoverDateCounts` (Discover counts). Discover's other JPQL uses a numeric offset, not a name.
No other module's SQL takes a zone (location, group, user and reference only store or read zone names in Java). The Go chat service has no zone SQL.
`TimeZoneQueryCensusTest` fails when any other repository `@Query` contains `AT TIME ZONE` or `timezone(`: its author must route the name through `SqlZoneResolver` and add the method to the list there.

## Proof

- `SqlZoneResolverSpec` (Spock, 10 cases): pass-through, aliases, fixed offset, preference, the from-2000 fallback (Ho Chi Minh against Bangkok, which differ only before 1975; removing the fallback fails it), an exact match winning over the fallback, the fallback's own rule, 400, unreadable list, read once.
- `SqlZoneResolverPostgresTest` (real PostgreSQL, 5): control that the image rejects `Asia/Saigon`; the exact `@Query` text of `findGroupHistoryDateCounts` buckets a Saigon viewer by the Vietnamese date; **every one of the JDK's 604 zone ids** resolves to a name `AT TIME ZONE` accepts, and no real region name is refused (forcing every zone through the from-2000 fallback also passes it); `+07:00` is bucketed forwards; `SystemV/EST5` resolves to a listed zone.
- `SessionParticipantPostgresRaceTest` (real PostgreSQL, real service): one test per call site with `Asia/Saigon`. **Mutation check:** un-wrapping each of the three call sites makes its test fail (the Discover test first passed vacuously on an empty table, because PostgreSQL only evaluates the zone for a row that reaches it; it now has a matching session).
- `TimeZoneQueryCensusTest`: the guard above.

Not proven: the browser actually sending `Asia/Saigon` (the user's report is from the log); the CI JDK's own tz data version (inferred from which zones it refused, not read); a fallback match that differs from the real zone before 2000 (not used by these queries).
