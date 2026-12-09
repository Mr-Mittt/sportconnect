# SESSION-102 · Batch read of the session announcement card fields

**Status:** `TODO`
**Type:** New Feature
**Depends on:** SESSION-100 (done)
**Filed:** 2026-12-10, at the CLIENT-SESSION-78 pickup: the card shows only the title there; the detailed card (CLIENT-SESSION-80) needs the session's current location, time, slots and fee for many posts at once, and the only read today is `GET /api/sessions/{sessionId}`, which would be one request per card (N+1).

## What it does

An authenticated endpoint that takes up to one feed page of session ids (cap decided at pickup, about 50) and returns, per id, only the fields the card shows: status, location name and note, start and end time, open slots, male and female slots, fee type, fee amount and fee note. Read-only, a projection (one query, no wide columns), never the full session. An id the caller cannot see (private, deleted) or that does not exist is returned as "unavailable" and never as a 404 for the whole call; it follows the availability and visibility gates (`ResourceGate`) of a session. A deactivated caller is refused by the existing request gate; the read adds no state. Exact path, response shape and the slot and fee semantics (what "open slots" counts, the fee-type values) are settled at pickup against `SessionResponse`.

Consumer census at pickup: new endpoint, no existing contract changes; the client reader is CLIENT-SESSION-80 (filed).

**Out of scope:** the client card (CLIENT-SESSION-80); changing the `SESSION_ANNOUNCEMENT` post or its `systemParams` (SESSION-100); a notification when the session changes.

**Tests:** Spock for the mapping and the unavailable cases; an IT in `server/src/test/java/com/sportconnect/integration/` for visibility (a private session id returns "unavailable") through the real request pipeline.
