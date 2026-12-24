# SESSION-111 · Match a newly scheduled public session against reminders and notify

**Status:** `DONE` (2026-12-24)
**Type:** New Feature · **Depends on:** SESSION-110 (the table), CLIENT-SESSION-84 (release the client text first or together)
**Filed:** 2026-12-23, from the same `/feature` session as SESSION-110. **Review gate: stop after this ticket and review the async design with the owner before the client dialog is built.**

When a **public standalone** session (`groupId` null, `isPublic` true) becomes `SCHEDULED` (at `createSession`, or when `scheduleSession` moves a `PREPARING` one), every player whose reminder matches it gets a notification `session.reminder.matched` that opens the session. Group sessions and private sessions never trigger a reminder (owner, 2026-12-23: group sessions already notify their members with `session.group.created`). A session already `SCHEDULED` when a reminder is added never notifies it.

**Trigger.** `SessionServiceImpl.requestAnnouncement` already runs at exactly these two places and only for these sessions; publish a second event there, `SessionReminderMatchRequested(sessionId, scheduledAt)`, handled after commit on an `@Async` listener (same pattern as `SessionAnnouncementListener`, SESSION-100). No retry, no queue: a crash between commit and handler loses the reminders, accepted as for SESSION-100 (owner, 2026-12-09); a failure leaves one warn line with the session id.

**Matching.** Re-read the session and its location (`LocationService.getLocationsByIds`). Candidates from SQL, one range test on instants (SESSION-110, owner 2026-12-23): same sport, `created_at <= scheduledAt` (a reminder made between commit and handler must not match an older session), then by mode: `WINDOW` `from_at <= session start` and `session end <= to_at`; `BEFORE` `session end <= to_at` (its `from_at` is the creation time, already covered by `created_at`); `AFTER` `from_at <= session start` and `session start < to_at` (the start of the next day); and either `LOCATION` with this location id or `PROFILE_REGION`; served by `idx_session_reminders_match (sport_id, to_at)`. Read in chunks of up to 500 users, keyset-paged by `user_id` so one player's reminders land in the same chunk. There is no zone maths and no Java time check: the reminder and the session are both instants. A `PROFILE_REGION` reminder matches when the location's `regionId` equals the player's current profile `regionId` (batch `UserService` read per chunk); a null on either side is no match. Skip the host, and drop deactivated players with `UserService.getActiveUserIds` (one batch per chunk). One notification per player however many of their reminders match. Do not re-check the sport profile per player (it would be an N+1 and the reminder was valid when made).

**Output.** Per chunk, one transaction writes `session.reminder.matched` outbox rows through the session outbox writer: payload `SessionReminderMatchedEvent {sessionId, actorId (the host), recipientUserId}`, three-word routing key. The notification consumer (`SessionEventsConsumer` / `SessionEventProcessor`) gets the new type as a single-recipient event, entityType SESSION, entityId the session id (read the parser at pickup and add the case where the others are). A repeated event could only raise the count on the aggregated notification, so no extra guard.

**Client-visible event type:** the client's case is CLIENT-SESSION-84, filed alongside. **Notification use case:** add a row to `documentation/md/NOTIFICATION_USE_CASES.md` in this change. Logs: candidates, matches, notifications written.

**Out of scope:** group and private sessions; re-checking when a session is edited or moved; retracting after a cancel; push or email; participant suggestion.

**Tests:** Spock for the matcher: each time mode and its edges, the zone and the default-zone fallback, region with a null on either side, host skipped, deactivated skipped, two reminders of one player notify once. IT (real Spring wiring, `@Async` made synchronous in the test): `createSession` and `scheduleSession` of a public standalone session write outbox rows for the matching reminders; a group session, a private session, a `PREPARING` session and a reminder created after the session write none. Consumer test for the new type. Not provable here: real RabbitMQ delivery (the existing container IT is flaky, SESSION-22) and two real instances.

---

## Scope change (owner, 2026-12-23, at pickup)

- **No `created_at <= scheduledAt` test.** The event carries only the session id. A reminder created between the session's commit and the handler may match the new session; accepted.
- **Not "standalone".** The matcher re-checks `SCHEDULED`, public, a sport and a venue, so a public group session works once its generator publishes the trigger (today the trigger is guarded by `groupId == null` in `requestAnnouncement`).
- **Time rule** (SESSION-110, instants): `WINDOW` `from_at <= start` and `end <= to_at`; `BEFORE` `end <= to_at`; `AFTER` `from_at <= start < to_at`; `end` is `Session.effectiveEnd()`.

## Implementation summary (2026-12-24)

**Design as approved, built as designed.** `requestAnnouncement` also publishes `SessionReminderMatchRequested(sessionId)`; `SessionReminderMatchListener` (`AFTER_COMMIT`, `@Async`, catches all) calls `SessionReminderMatcher.match`. One grouped JPQL (`SessionReminderRepository.findMatchingUsers`) returns one `(userId, venueHits, regionHits)` row per player, keyset-paged by `user_id` in chunks of 500, at most 200 chunks. Per chunk: drop the host, drop deactivated accounts (`getActiveUserIds`), read the profile region of region-only players in one call (`UserService.getRegionIdsByUserIds`, new, two columns through the `UserRegionRow` projection, no active filter), match when equal to the venue's region (null on either side never matches), and `SessionReminderMatchWriter` writes one `session.reminder.matched` outbox row per player in a `REQUIRES_NEW` transaction. `SessionEventsConsumer` gains the routing-key case (single recipient, actor = host). No retry: a crash or a failed chunk loses notifications (as SESSION-100).

**A bug the unit test found while building:** a venue with no region compared `null == null` against a player with no profile region and matched; fixed (a null never matches) and pinned by two tests.

**Census:** `UserService` gains a method (only `UserServiceImpl` implements it); no existing contract changed; `SessionEventsConsumer.parse` gains a case (other cases untouched). Client: CLIENT-SESSION-84 carries the text; release the client first or together.

**IT changes report**
- New `SessionReminderMatchIntegrationTest` (6 tests, real wiring, H2): a venue reminder notifies the player with the host as actor and the session id; the mode rules in SQL (WINDOW fits / too short / starts late, BEFORE fits / too early, AFTER fits / too late / ends before start); another sport, another venue, the host and a deactivated player are not notified; a region reminder notifies only a player in the venue's region (not another region, not none); two matching reminders notify once; a private session is never matched and a `PREPARING` one only once scheduled.
- Updated `SessionEventsConsumerIntegrationTest` (+1 test, 16 total): `session.reminder.matched` over real RabbitMQ becomes one notification for the player, none for the host.
- Updated `GroupSessionGenerationIntegrationTest` (+2 tests, 25 total): a generated recurring session and a custom group session (`groupId` set) never write a `session.reminder.matched` row, with matching reminders in place. They pin today's end result (a group session is never public, so the matcher would refuse it anyway); they do not isolate the `groupId == null` guard and are not mutation-checked. They will fail once group sessions can go public, which is the signal to update them.

**Tests:** `SessionReminderMatcherSpec` 16, `UserServiceImplSpec` +2 (115 total), both green; the two integration classes green. **Mutation checks:** 15 of 15 killed after a passing baseline (host, deactivated, null-region, region-always, keyset, status, private, trigger, WINDOW end and start, BEFORE end, AFTER bound and start, sport, venue); sources restored and verified.

**Not run:** the grouped JPQL on real PostgreSQL, a chunk boundary against a real table, the shared `@Async` pool under load, the full `:server:test`, a real `bootRun`.

**Visual-regression expectation:** no client change.
