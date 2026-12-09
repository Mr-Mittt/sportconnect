# Next topics

A running index of **cross-module topics that span several tickets** and are easy to lose track of
because no single backlog shows the whole picture. Each topic lists every ticket that belongs to it
(with its backlog), what is already done, what was checked and is *not* a gap, and any candidate
that has **no ticket yet**. A candidate with no ticket is the thing this file exists to surface; when
one gets filed, move it into the ticket table.

Not a backlog: tickets live in each module's `BACKLOG_*.md`. Not the idea list: raw ideas live in
`DRAFT_FUNCTIONALITY_IDEAS.md`. Add a topic here when work on one ticket reveals siblings in other
modules.

---

## Redis resilience (found 2026-10-05)

**The problem.** Redis is used as a cache or a side channel in 4 modules, and a Redis outage should
degrade the feature, not fail the request. Only the chat-sync publishers do that today. Found when
two `GroupErrorCodesIntegrationTest` pin cases passed locally (dev Redis running on localhost) and
returned a 500 in CI (no Redis). It is the option post `A8` deferred when it chose Testcontainers
over fallback logic.

**Census of `StringRedisTemplate` use** (6 classes in the Java modules; session and notification do not
use it, and no other Java Redis client exists, see candidate 3 for the Go chat service):

| Class | Use | Guarded today? | Ticket |
|---|---|---|---|
| `PostServiceImpl`, `CommentServiceImpl` (post) | like/comment counters, comment-preview cache | No, a Redis failure is a 500 on every post read | post [`A19`](../../modules/social/post-impl/docs/MVP/A19_REDIS_OUTAGE_DEGRADATION.md) `TODO` |
| `TokenRevocationChecker` (auth) | per-request revocation watermark cache, over a DB source of truth | **Yes (A11, 2026-10-09)**, via `common.cache.CacheGuard`; falls back to the DB watermark | auth [`A11`](../../modules/auth/docs/MVP/A11_REDIS_OUTAGE_DEGRADATION_TOKEN_REVOCATION.md) `DONE` |
| `GroupServiceImpl`, `UserServiceImpl`, `UserFriendServiceImpl` (chat-sync event publish) | `XADD` to the domain-events stream | **Yes**, catch `Exception` + `log.warn` | none needed for the failure mode; see the candidate below |

**Design notes shared by the two tickets.**
- Treat Redis as a cache: on a read failure fall back to the DB, on a write failure skip it, and log
  a `WARN` that Redis could not be reached. One guard helper, not a try/catch per site.
- Auth needs no fail-open decision: the DB watermark keeps revocation exact; the cost is one DB query
  per authenticated request while Redis is down. Its log line must be rate-limited (it runs per
  request).
- A11 picked up first, so the shared guard is `common.cache.CacheGuard`; post `A19` and auth `A12` reuse it. (Was: file order is free;
  whichever is picked up first decides where the helper lives.)

**Related, already done.** post `A8` (`server:test` Redis via Testcontainers), post `B3` (Redis like
counters), post `B4` (comment preview cache). `RedisBaseIT` in `server/src/test/java/.../integration/`
is the test base for any IT that touches Redis-backed code; `GroupErrorCodesIntegrationTest` extends
it for the pin cases, and may go back to `BaseIT` once `A19` ships.

**Candidates with no ticket yet** (decide whether to file):
1. **Chat-sync events are lost, not retried, when Redis is down.** The publishers log a `WARN` and drop
   the event, so the chat service's caches (`group_members_cache`, `friendships_cache`,
   `user_profiles_cache`) silently drift until something re-syncs them. Whether that is acceptable, or
   whether this wants the transactional-outbox mechanism (common `C3`) or a reconcile job, is a design
   call. Start from `services/chat/docs/SYNC_DESIGN.md`. Not filed: needs a decision first.
2. **Redis operations** (HA, persistence, monitoring, alerting, memory limits). Nothing exists beyond
   the dev compose file; belongs with the hosting decision (`infra` `INFRA-3`). Not filed.
3. **The chat service's Redis stream consumer (Go).** Checked 2026-10-05: on the Java side no other
   Redis client exists (only the 6 classes above; `@Cacheable("sports")` has no Redis cache type
   configured, so it is in-process). The Go side reads the domain-events stream in
   `services/chat/internal/sync/consumer.go`; what it does when Redis is unreachable (reconnect with
   backoff, crash, or spin) was **not** checked. Look before declaring the topic closed, and file a
   `chat` ticket if it is not resilient.

---

## Group visibility enhancement (noted 2026-10-06)

**Status.** Not yet refined: the goal and scope are still to be defined with the user, and **no ticket
is filed**. This entry only records what is already known so the refinement session starts from facts.

**What is known (found while building CLIENT-ERR-5).**
- `GET /api/groups/{id}` returns 403 `GROUP_PRIVATE` for a non-member of a private group, and the full
  group (including pinned posts) for a public one. `GET /{id}/info` and `/{id}/generalData` instead
  return a stub (id, name, `isPrivate`) for a non-member of a private group.
- The client never calls `GET /groups/{id}`. It only opens groups the current user is already a member
  of (the groups list and the space switcher), and there is no group URL route. So today a non-member
  cannot view any group, public or private.
- `GROUP_PRIVATE` already has en + vi copy in `errors:codes` but no UI uses it: CLIENT-ERR-5 dropped
  the planned "request to join" page state for that reason.

**Not yet checked.** Whether private groups appear in the Join Group search (`usePublicGroups` suggests
public only; the backend filter was not read).

**Candidates with no ticket yet** (decide after refinement):
1. Whatever "visibility" ends up meaning: a non-member view of a group, a public/private presentation,
   or discovery. To be defined.

---

## Phone account (noted 2026-10-20)

**The topic.** An account identified by a phone number instead of (or besides) an email: sign-up, sign-in,
recovery, verification. The realm side is built; the people-facing side is not, and all of it waits on one
decision nobody has made: **how a phone number is verified and how a code reaches it** (SMS, Zalo or something
else). On 2026-10-20 the owner moved the three open tickets below from the MVP backlogs to V1 (the Keycloak
social-login chain no longer lists them as pending).

**Tickets** (all `TODO`, all in V1):

| Ticket | Backlog | What |
|---|---|---|
| [`A22`](../../modules/auth/docs/V1/A22_USERS_WITHOUT_EMAIL_RECOVERY_AND_NOTIFICATION_PATH.md) | auth V1 | Accounts with no email (phone-only, Zalo) have no recovery or notification path. |
| [`A34`](../../modules/auth/docs/V1/A34_SOCIAL_PROVIDERS_FACEBOOK_AND_ZALO.md) | auth V1 | Facebook and Zalo providers. Postponed; Zalo often returns no email, so it creates phone-only accounts. |
| [`A37`](../../modules/auth/docs/V1/A37_PHONE_VERIFICATION.md) | auth V1 | Phone verification (OTP or Zalo) and `phone_status` `VERIFIED`, split from A33 on 2026-10-20 | `TODO` |
| `AUTH-18` | client V1 (inline) | Register and login pages for a phone number (Keycloak theme). Depends on A22's recovery answer. |

**Already done** (the foundation): `U23` (nullable email, unique E.164 phone), `A27` (Keycloak extension: unique
phone, email-or-phone, sign-in by phone), `U25` (`phone_status`, an unparseable phone is saved as `INVALID`).

**Related, still in MVP:** the phone half of `A33` (verify a phone and set `phone_status` to `VERIFIED`) is parked
with these; the email half of `A33` is not and is the next ticket of the social-login chain. The confirmation
code of `U24` and `ACCOUNT-6` needs an email, so a phone-only user can confirm a deactivation or password change
only with the current password (`VERIFICATION_EMAIL_UNAVAILABLE`); a phone code channel would fix that too.

**Candidates with no ticket yet:**
1. **The phone-code delivery decision** (SMS provider, Zalo, or none): the blocker for everything above. Decide
   before picking up A22, the phone half of A33 or AUTH-18; file the ticket(s) it produces.
2. **A phone channel for the U24 confirmation code**, once (1) exists.


---

## Deactivated accounts in new interactions (found 2026-11-18)

**The rule** (owner, 2026-11-18, raised during SESSION-66, recorded in root `CLAUDE.md` § Account lifecycle, `user-impl/CLAUDE.md` and the `UserService` Javadoc): a lookup to *show* a user includes deactivated accounts, so "{userA} invited you ..." always has the real name and never "Unknown user" (`getUserSummariesByIds` / `getUsersByIds`, which have no active filter by design); a lookup for a *new interaction* (inviting, sharing, tagging, adding, messaging, anything that reaches or acts on the person) excludes them (`UserService.getActiveUserIds`, one ids-only query backed by the partial index `idx_users_active_id`, V093), then refuses with a coded error or skips silently, whichever the use case wants.

**The problem.** The rule was written after the fact. SESSION-66 (sharing a session) was built to it; the older paths were not. A targeted first pass (greps and reads, **not exhaustive**) found three paths that reach a deactivated or non-friend user, and a list of paths not yet read.

**Tickets** (all `TODO`):

| Ticket | Backlog | What |
|---|---|---|
| [`SESSION-68`](../../modules/session/docs/MVP/SESSION-68_CREATE_SESSION_INVITEES_MUST_BE_FRIENDS_AND_ACTIVE.md) | session MVP | `createSession` `inviteeIds` are checked for neither friendship nor active status. Skip silently (default) or refuse: decide at pickup. |
| [`B24`](../../modules/social/group-impl/docs/MVP/B24_GROUP_INVITE_AND_ADD_MUST_REFUSE_DEACTIVATED_ACCOUNTS.md) | group-impl MVP | `createInvitation` and `addMember` check only a friendship row. Refuse a deactivated target (coded). |
| [`CHAT-23`](../../services/chat/docs/MVP/CHAT-23_OPEN_DIRECT_CONVERSATION_MUST_REFUSE_A_DEACTIVATED_FRIEND.md) | chat MVP | `OpenDirect` cannot see that the friend is deactivated; needs a monolith event, a cache column and a refusal. |
| [`U28`](../../modules/user/user-impl/docs/MVP/U28_FINISH_THE_DEACTIVATED_ACCOUNT_INTERACTION_AUDIT.md) | user-impl MVP | Finish the audit; file a ticket in the owning module for each gap it finds. |

**Already done:** SESSION-66 (`POST /api/sessions/{id}/shares` skips deactivated friends and non-friends silently, counted in `skipped`), `V093` (the partial index) and `getActiveUserIds`, the corrected `UserService` Javadoc (the batch lookups include deactivated accounts).

**Checked and not a gap:** `sendFriendRequest` (404 for a deactivated target), every name search (thread-people, group member tagging, `/api/users/search`: the SQL has `is_active = true`), every name display, result-record `playerIds` (people who already played: display, not a new interaction), the deactivated **caller** (A25 gate; chat's accepted window, CHAT-17).

**Candidates with no ticket yet** (U28 settles each):
1. Session `approveParticipant` / `rejectParticipant` for a requester deactivated after asking.
2. Group `acceptJoinRequest`, `approveInvitation`, `acceptInvitation` for a person deactivated since the item was created (B24 proposes the same check).
3. `acceptFriendRequest` whose sender was deactivated since.
4. Notification fan-out writing rows for deactivated recipients (wasted rows only?).
5. Group `transferOwnership`, `updateMemberRole`, `removeMember` targets; `@[Name](userId)` tags once they notify (NOTIF-12).
6. A sweep of every other endpoint that takes a user id, in every module and the Go services.

---

## Group fund (planned 2026-12-09)

**The topic.** A group can switch on a **group fund**: a Treasurer (any member, chosen by the owner) collects money from members
(InFlow tasks) and pays it out; any member can ask the fund for money (OutFlow request, always to the Treasurer). The balance is a
stored column moved only when a task is verified. VND only. Scoped over a long `/feature` session on 2026-12-09 (a "session task" idea
was cut down to this). The full approved design, rules, data model, concurrency guards and endpoints:
[`GROUP_FUND_DESIGN.md`](../../modules/social/group-impl/docs/GROUP_FUND_DESIGN.md).

**Owner decisions that shaped it** (not obvious from the code): only the Treasurer creates InFlows and may self-verify entries (a
message is required), so the fund's power sits with one named, accountable person and the history is always visible to every member;
the owner can change the Treasurer at any time and the old one's `OPEN` and `DONE` tasks migrate to the new one; leaving or removal
is refused while a member has an `OPEN` or `DONE` task (never for `VERIFIED`); there is **no `CLOSED` status** and the balance is
**stored** (an atomic SQL increment in the verify transaction, never read-modify-write); a task is visible only to its author and assignee.

**Ticket chain** (all `TODO`, **filed 2026-12-09**, in this order; the group-impl ones also in `docs/BACKLOG_MVP.md`, B32 in `docs/BACKLOG_V1.md`):

| # | Ticket | Backlog | What | Gate |
|---|---|---|---|---|
| 1 | [`B29`](../../modules/social/group-impl/docs/MVP/B29_GROUP_FUND_SETTINGS_AND_DATA_MODEL.md) | group-impl MVP | `group_funds` and `group_fund_tasks` tables, enable and disable, Treasurer pick and change with the task migration, the leave and remove guards, the state endpoint | **review gate: data model** |
| 2 | [`B30`](../../modules/social/group-impl/docs/MVP/B30_GROUP_FUND_TASKS.md) | group-impl MVP | create InFlow, OutFlow and direct expense, every action (done, decline, verify, reject, cancel, remind), edit, the lists and the history, the compare-and-set transitions, the stored balance, the `ResourceGate`, ITs including the two-thread race on PostgreSQL | |
| 3 | [`B31`](../../modules/social/group-impl/docs/MVP/B31_GROUP_FUND_NOTIFICATIONS_AND_THE_GROUP_OUTBOX.md) | group-impl MVP (+ a notification-impl consumer) | the group's first outbox table and relay job (the Post outbox pattern, shared with B21), the `group.fund.task.*` events, the consumer; rows in `BACKGROUND_JOBS.md` and `NOTIFICATION_USE_CASES.md` | **review gate: async work** |
| 4 | [`CLIENT-GROUP-FUND-1`](../../client/docs/MVP/CLIENT-GROUP-FUND-1_FUND_TAB_AND_SETTINGS_SECTION.md) | client MVP | the `fund` tab (visibility rule), the Settings section (switch with confirmation, Treasurer picker, opening balance), the state | |
| 5 | [`CLIENT-GROUP-FUND-2`](../../client/docs/MVP/CLIENT-GROUP-FUND-2_FUND_TASKS_HISTORY_AND_DIALOGS.md) | client MVP | the Fund tab: balance, history, Treasurer dialogs (InFlow, expense), the member request dialog, "Your tasks" and "Your requests" with filters and per-task actions | |
| 6 | [`CLIENT-GROUP-FUND-3`](../../client/docs/MVP/CLIENT-GROUP-FUND-3_FUND_NOTIFICATIONS_AND_LEAVE_REMOVE_ERRORS.md) | client MVP | notification rendering and the leave and remove dialogs' new `GROUP_FUND_*` errors (en/vi, `errors:codes`) | |
| 7 | `B32` (in [`BACKLOG_V1.md`](../../modules/social/group-impl/docs/BACKLOG_V1.md)) | group-impl V1 | the "next consider" collector: session-linked tasks, recurring fees, receipts and attachments, export, payment and bank links, split options, an event log, per-country currency, deleting a group with a non-zero fund | |

Tickets 1 and 2 land together, the client tickets follow, and the release is server then client together. A change to
`leaveMember`, `removeMember` or the error codes is an API contract change: run the consumer census at filing (the members tab and the
leave dialog in the client).

**Candidates with no ticket yet:** none. Open for B31's pickup: whether it builds the group outbox itself or reuses B21's (B21's join-request and invitation events want the same table).

---

## Production enhancement (noted 2026-12-09)

**The topic.** Five tickets filed together on 2026-12-09 on the branch `docs/production-enhancement` (not yet committed or merged),
after the 0.5.0 / 0.4.0 / 0.3.0 release: leaderboard ranking after a tie, group system posts in the group feed, a public session
announced to its region's Home feed (a server and a client ticket), and a collector of session dialog polish. They are independent
except SESSION-100 and CLIENT-SESSION-78, which are a pair.

**Tickets** (all `TODO`):

| Ticket | Backlog | What |
|---|---|---|
| [`CLIENT-SESSION-77`](../../client/docs/MVP/CLIENT-SESSION-77_LEADERBOARD_TIES_SHARE_A_PLACE_THE_NEXT_PLACE_IS_THE_NEXT_NUMBER.md) | client MVP | After a tie the next place is the next number (1, 1, 2), not the row position (1, 1, 3). The client renders the server's `entry.rank`, so where the fix lives (server rank or client) is decided at pickup, after a consumer census of `rank` and `prevRank`. |
| [`B28`](../../modules/social/group-impl/docs/MVP/B28_SHOW_GROUP_SYSTEM_POSTS_IN_THE_GROUP_FEED.md) | group-impl MVP | Show a group's system posts (B9: member joined, and the session module's group posts) in the group feed to every member; check what the group feed returns and what the client renders for `GROUP_SYSTEM` (the client has no handling of the type today). |
| [`SESSION-100`](../../modules/session/docs/MVP/SESSION-100_ANNOUNCE_A_PUBLIC_SESSION_WITH_A_REGION_AND_SPORT_SYSTEM_POST.md) | session MVP | A public session with open slots creates a region and sport system post (a new post type, reusing the feed's `targetRegionId`, `targetCountryId` and `sportId`); opening it opens the session. The post content is decided at implementation. |
| [`CLIENT-SESSION-78`](../../client/docs/MVP/CLIENT-SESSION-78_RENDER_THE_SESSION_ANNOUNCEMENT_POST_IN_THE_HOME_FEED.md) | client MVP | Render that post as an announcement card and open the session on click (depends on SESSION-100). |
| [`CLIENT-SESSION-79`](../../client/docs/MVP/CLIENT-SESSION-79_SESSION_DIALOG_ENHANCEMENTS_COLLECTOR.md) | client MVP | Session dialog collector: collapse runs of system comments, record row actions in a three-dot menu, the collapsed ONGOING Result section lists only players with records, no scoreboard in a SCHEDULED session, composer scroll to the middle on focus. |

**Open points to settle at pickup:** SESSION-100: skip or cap recurrence-generated public group sessions; announcing a session that becomes
public later is out of scope. B28: **done 2026-12-09** (server stamps the group's sport, client stops sending it). CLIENT-SESSION-77: whether the medals follow
the new rank and which boards change.

**Candidates with no ticket yet:** none.
