# C17 · Delete delivered outbox rows (SENT retention) for the three outbox tables

**Status:** `TODO` · **Type:** Enhancement (Architecture) · **Depends on:** none (post B7 adds the third table, `post_outbox_events`)
**Filed:** 2026-12-07, from the post B7 `/workon` design review ("a table nothing ever deletes from needs a retention rule"). The migrations of `session_outbox_events` (V056) and `user_outbox_events` (V060) already state that `SENT` rows are never deleted; the partial index on `PENDING` only keeps the relay's query fast. Not a duplicate of C14 (retry policy and poison rows).

Every outbox row is `PENDING`, then `SENT` on a publisher confirm, and then stays for ever. Likes make `post_outbox_events` grow much faster than the session and user ones (one row per like, unlike, comment, reply and comment like), so backups, vacuum and disk pay for rows that have already been delivered.

Wanted: delete `SENT` rows older than N days (N is an owner decision, 7 to 30 suggested), keep `PENDING` rows and any row C14 parks. A small scheduled job per domain over a shared helper (`common` knows no domain's table), bounded per tick (for example 1,000 rows) so it never holds a long lock, with a `BACKGROUND_JOBS.md` row that answers "when it fails". Also decide whether the notification consumer's dedup table (`processed_messages`) needs the same rule: not checked yet.

**Out of scope:** the relay retry cap and poison rows (C14); archiving to cold storage.

**Tests:** Spock for the helper (a row older than N days and `SENT` goes, a younger one, a `PENDING` one and a parked one stay); an integration test through the real delete statement; the batch bound.
