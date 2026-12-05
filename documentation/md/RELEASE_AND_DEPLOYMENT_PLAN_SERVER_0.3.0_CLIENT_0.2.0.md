# Release and deployment plan: server 0.3.0 and client 0.2.0 (done 2026-12-05)

**Record of the release (committed 2026-12-05).** The sections below are the plan as it stood before the deploy; the result is here.

**Prepared:** 2026-12-04, from `documentation/release-notes/*.md`, `infra/documentation/PRODUCTION_DEPLOYMENT_GUIDE.md` (§ 8, 15, 16) and `git log` against the last tags. **Checked again 2026-12-05** against `master` `46aae01` (counts, migrations, rollback lines, deploy script, new settings). **No release or deploy step has been run.** The versions are a proposal (a minor bump each, what `/release` does by default); the owner decides them.

**Result (2026-12-05):** released (PR #492, `b712c19`, tags `server-v0.3.0` and `client-v0.2.0`), promoted and deployed.
- Pasted output: `deploy.log` shows `OK` at 2026-12-05T04:11:08Z for server 0.2.0 -> 0.3.0 and client 0.1.1 -> 0.2.0 (started 04:10:14Z); `sc-server` healthy on `5bca8e81ee43`; `sc-chat` not touched; the server log line `B25: 0 group(s) deactivated`.
- Owner's word: the checks after the deploy are fine ("everything ok").
- Three earlier tries (2026-12-04T23:38Z to 23:39Z) stopped with `no ':prod' image`, changing nothing; the cause and the fix were not recorded.
- Not recorded: whether last night's backup was checked before the deploy; which admin switches (§ 7 step 4) are set.

**When:** now. B26 and `CLIENT-GROUP-DISCOVERY-1` (PR #488), the visual baselines (PR #489) and the release-notes fix (PR #491) are merged. This is the first release since 2026-11-09 (server) and 2026-11-02 (client), so it is large.

The release notes say *what* each component contains and what the owner must run (`documentation/release-notes/`, rules in its README). This document is the order of work around them: what to release, what to check first, the exact steps, what to watch, and how to go back. Where this plan and a release-notes line differ, the release notes are the source for their own facts; tell me and I fix the plan.

---

## 1. What is released, and what is not

| Component | Last release | Since then | Release? |
|---|---|---|---|
| **server** | `server-v0.2.0` (2026-11-09) | 121 commits on its paths; 38 new migrations **V085 to V122**; 58 lines in `## Unreleased` of `SERVER.md` | **Yes** (proposed 0.3.0) |
| **client** | `client-v0.1.1` (2026-11-02) | 145 commits on its paths; 55 lines in `## Unreleased` of `CLIENT.md` | **Yes** (proposed 0.2.0) |
| **chat** | `chat-v0.2.2` (2026-11-03) | 2 commits, both documentation (`CLAUDE.md`, backlog, two ticket files); `CHAT.md` block is empty | **No** |
| **box** (config image) | `box-v0.2.1` (2026-11-10) | no change to any file it ships from `infra/` (only documentation changed there; `git diff --name-only box-v0.2.1 HEAD` over the Dockerfile's inputs). **One indirect change: the login theme**, see below. `BOX.md` block is empty | **No (decided by the owner, 2026-12-04)** |

- `/release` with no component means *every versioned component except the box*, so it would also try the chat: it stops on "no notes, no release" and asks whether to drop it. **Answer: drop chat.** That gives one release PR with the server and the client.
- **The box's one indirect change: the Keycloak login pages.** The box image builds the login theme from the client's files (`infra/box/Dockerfile`, theme stage: `client/src`, `client/public`, `client/package.json`, `client/pnpm-lock.yaml`, `client/keycloak-theme`). Checked 2026-12-04 against `box-v0.2.1`: the theme imports `AuthShell`, the login texts, `detectEnvironment`, the reference types and the `button`, `input`, `label`, `select` components plus `index.css`; of those **`button.tsx`, `input.tsx` and `select.tsx` (1 commit each: every control is now 32px high, CLIENT-GROUP-SESSION-5) and `index.css` (5 commits) changed**; the texts, `AuthShell`, `label`, the types and `detectEnvironment` did not. `client/package.json` gained `@radix-ui/react-checkbox` (a client dependency the theme does not use). So a box image built today would carry a **login page with 32px controls and the newer styles**; the box already running (0.2.1) keeps the old look. No behaviour changes either way.
  - **Decision (owner, 2026-12-04): the box is not released with this release.** The reasoning, kept for the record: It is cosmetic, it adds a third release and a Keycloak restart (a short login outage: `sportconnect-setup` copies the new theme JAR and prints the restart line, it does not restart Keycloak itself, guide § 16), and it needs its own `BOX.md` lines (the block is empty today). Do it with the next real box change.
  - **If this is ever reversed:** `/release box patch` (box 0.2.2) before the server and client (the default order is box, server, chat, client), after writing the `BOX.md` lines (Changes: "the login pages use the new control height and styles"; Manual actions: `sportconnect-setup`, then the printed `docker compose … restart keycloak`; Rollback: redeploy the previous box image; Depends on: none), then promote `box` `0.2.2`, and on the box `sportconnect-setup` (plan, then yes) before `sportconnect-deploy`.
- The chat service keeps running its current version, and so does the box (not released, decided above): `sportconnect-deploy --plan` should show chat as `unchanged`.

## 2. What the release contains (by theme)

Grouped from the `Changes` lines (ticket ids in brackets). The release notes have the detail.

**Group sessions and regular sessions:** a member creates a group session, audience, sharing, settings and recurrence configurations, generated regular sessions, cancelling them, sessions by status (SESSION-GROUP-1 to 12, GROUP-1, CLIENT-GROUP-SESSION-1 to 6). GROUP-1 **removes the old single weekly rule** for good.
**Sessions:** drafts (`PREPARING`), required title, gender slots, game mood, fee note, private sessions, sharing with friends, the 15-minute leave cutoff, thread entries with codes (SESSION-46, 49, 65 to 67, 69, GL-63, CLIENT-SESSION-34, 37, 49 to 52).
**Game logging:** records, result schema per sport, ranking games and their ranked status, tagging with `@`, the one name search for the app (SESSION-50, 72, 88, GL-64, B23, CLIENT-GL-38 to 51).
**Statistics, leaderboards, seasons, head-to-head:** the engine, a group's switch and its own stat list, boards (group, region, country), seasons with their own statistics and boards, head-to-head (SESSION-53, 54, 55, 70, 73, 76, 78, 80 to 84, 87, 90 to 92, SPORT-18/19, CLIENT-SESSION-41 to 71).
**Groups and places:** a group has a required country and region; a venue has its country and region (B25, LOC-5, CLIENT-GROUP-GEO-1).
**Groups you may want to join:** one endpoint for the suggestions and the Join Group dialog's search, the narrower place only, the sport gate on "Ask to join" (B26, CLIENT-GROUP-DISCOVERY-1).
**Times (C13):** every time the API stores or sends is a UTC instant; 6 migrations (V117 to V122) turn the time columns into `timestamptz`.
**Notifications and admin:** short text on a notification, "Clear read" (NTF-8, CLIENT-NOTIF-6/7); admin import of finished sessions (SESSION-70, CLIENT-ADMIN-IMPORT-1).

## 3. The migrations (they run when the server starts)

Liquibase applies V085 to V122 in one start, in order. The release notes' `Rollback` lines say what each one means for the previous image. Condensed, as a class:

| Class | Migrations | What it means |
|---|---|---|
| **Additive: roll the image back as usual** | V085 to V087, V089 to V096, V101 to V109, V111 to V115 | New columns, tables, indexes, extensions, a backfill, a table dropped and recreated that nothing reads (V108); the previous image ignores them. Two small residues are named in their lines: V094 dropped a unique key that a rollback does not restore, and V096 brings the old single-rule generation back. Also read the lines for V107 (group statistics rows written by the new image are misread by an older one) and V115 (an unlinked session would be counted again). |
| **Needs a step, or a restore, before the old image can run** | **V088** (session title `NOT NULL`: cannot be undone), **V097** (drops the old group recurrence columns: **data gone**), **V098** and **V099** (drop the audience tables), **V100** (a new queue status the old image cannot load), **V110** (groups get `NOT NULL` country and region, and **groups whose owner has none are deactivated**), **V116** (drops `group_stats` and `season_stats`) | The exact step is in § 8. |
| **Type change, no reverse migration** | V117 to V122 (about 70 time columns to `timestamptz`) | The previous image reads them through `LocalDateTime`; tested 2026-12-03 on a copy of the dev database for the post tables only (§ 9). |

**Release notes are ready:** the V114 lines, the `Depends on` lines and the `release-notes.sh` fix are merged (PR #491). No new required setting: every new server property has a default, and the Compose files and box scripts did not change since `box-v0.2.1`.

## 4. Before the release (gates)

Each line is a check; the open ones are 4, 6 and 7.

1. **Feature work merged: done** (PR #488).
2. **Release notes match the merged code: checked 2026-12-05 for B26** (endpoint, query parameters, response fields, page size). Other lines were not re-checked against code.
3. **`release-notes.sh check-unreleased server` and `client` pass: done** (2026-12-05; re-run by `/release`).
4. **CI is green on `master`**: `server-ci` and `client-ci` **(not checked yet, owner: Actions)** (the promote summary shows the result and refuses by default when it is missing).
5. **Visual baselines (client): done (2026-12-04).** BASELINE-UPDATE-1 is closed and merged to `master` (PR #489): 217 images regenerated and the `client-visual` diff run passed (owner's word).
6. **The last nightly backup succeeded** (§ 6, step 1).
7. **A quiet time for the deploy.** The server is down while it starts, and the start now runs 38 migrations (§ 6, step 4).
8. **Housekeeping, not a gate:** `INFRA-28` (test worker heap) is still `TODO` in `infra/documentation/BACKLOG_MVP.md` although the 2 GB heap (commit `d5272bd`) fixed it. Close it.

## 5. Cut the release (GitHub)

All from `master` after the merge, with a clean tracked tree (the `/release` preconditions).

1. `/release server client`. It bumps the server and the client (minor), checks both release-notes blocks. It cuts the notes into `## 0.3.0 — <date>` and `## 0.2.0 — <date>`, commits on `chore/release-server-0.3.0-client-0.2.0`, pushes the branch and hands over the PR link. The server comes before the client (the client's `Depends on` is `server >= 0.3.0`). (Two runs, `/release server` then `/release client`, also work and give two PRs.)
2. **Review the release PR**: its description is the two sections; read `Manual actions on the box` and `Rollback` of the server section once more (§ 7, § 8 are their expanded form).
3. **Merge when `server-ci` and `client-ci` are green.** The `server-image` and `client-image` workflows build, push `:0.3.0` / `:0.2.0`, `:latest`, `:edge` and create the tags `server-v0.3.0` and `client-v0.2.0`. Check each workflow's Summary says `release: true`. A failed push is re-run from Actions (guide § 15).
4. **Promote**, one component at a time (Actions, promote, Run workflow from `master`): `server` `0.3.0`, approve the second job; then `client` `0.2.0`, approve. Read the first job's summary (the version now on `prod`, the new one, the CI result). Do **not** promote chat or box.

## 6. Deploy (the box, run by the owner)

On the box as `ubuntu`. Nothing here is run by me.

1. **Use the nightly backup (owner, 2026-12-05: no new backup).** It runs at 19:00 UTC (02:00 Vietnam). Check the last run: `journalctl -u sportconnect-backup -n 30 --no-pager`, expect `backup <stamp> ok (4 files)` with last night's stamp; note the stamp. Several migrations cannot be undone by rolling the image back (§ 3); this set is the way back, and restoring it loses everything written after it. The bucket deletes objects after 7 days (guide § 8), so keep a copy if you may want it longer (GROUP-1's old rule values are in it).
   **Secrets first (guide § 16):** if `~/web/server.env` is not there (the box reads them from the Vault), run `eval "$(bash ~/sportconnect/infra/oracle/scripts/fetch-secrets.sh)"` in the same shell before any `sportconnect-deploy` command.
2. `sportconnect-deploy --plan`: expect `server 0.2.0 -> 0.3.0 DEPLOY`, `client 0.1.1 -> 0.2.0 DEPLOY`, chat `unchanged`.
3. **No `sportconnect-setup`**: the box is not part of this release (§ 1), so the box image on the box stays as it is.
4. **Run it with a longer server wait:** `SERVER_WAIT=900 sportconnect-deploy`. The script waits 300 s for the server's health check by default (`SERVER_WAIT`, `infra/oracle/scripts/sportconnect-deploy.sh`; the `box-v0.2.1` copy reads it too) and, on a timeout, stops the new container and puts the old one back. With 38 migrations (including V117 to V122, which change the type of about 70 time columns) a start on production data might take longer than on the dev database, and a timeout would kill the new container **mid-migration** and restart the old image against a schema that is already partly migrated. The default may well be enough; the point is not to find out by failing. (Liquibase takes a lock row while it runs; if a killed start leaves it set, `UPDATE databasechangeloglock SET locked = false` once frees it: general Liquibase behaviour, not tested here.)
5. Confirm with `y`. It pulls first, then deploys **server** (waits for healthy), **chat** (skipped, unchanged), **client** (replaces `~/web/dist`, no restart). Any failure restores what that run changed (guide § 16).

## 7. After the deploy: checks and steps

From § 16 of the guide plus what this release adds.

1. `docker ps --format '{{.Names}} {{.Image}} {{.Status}}' | grep -E 'sc-(server|chat)'`: `sc-server` is `Up … (healthy)` on the 0.3.0 image; `tail -20 ~/web/deploy.log` shows a `START` and an `OK`, no restore; `sportconnect-deploy --plan` again says everything is up to date.
2. **The server log** (`docker logs sc-server 2>&1 | head -200`): all 38 changeSets applied, no `ERROR`. Look for the line `B25: N group(s) deactivated because their owner has no country and region` (V110): note N. A group deactivated by mistake is reactivated by setting `is_active = true` and a real `country_id` / `region_id` on its row (release note B25). Expect the extensions of V090 (`unaccent`, `pg_trgm`); if the start fails with `permission denied to create extension`, create both once as `postgres` and restart (release note SESSION-GL-64).
3. **The outside checks** (guide § 10), then sign in with a test user: the Groups page shows the new section or its hint; **Join Group** opens on suggestions; a group's Sessions and Statistics tabs load; a time shown on a post is the right hour (C13: it was 7 hours off in UTC+7).
4. **Features that stay empty until an admin switches them on** (per the release notes; none blocks the deploy):
   - Statistics: `PUT /api/sports/{sportId}` with `{"statisticsEnabled": true}` (an `ADMIN` token; the screen is `/admin/sports/:sportId`, SPORT-19), and the sport's result schema must list `record.scoreboard.columns` (SESSION-53).
   - Game logging: `PUT /api/sports/{sportId}/result-schema` (SESSION-50; example in `modules/session/docs/SESSION_RECORDS_DESIGN.md`); without it a sport's records answer `409 SESSION_RECORD_NOT_LOGGABLE`.
   - Leaderboards: no board exists until an admin sets a ranking rule for the sport, once per kind: `PUT /api/admin/sessions/ranking/rules/{sportId}` (SESSION-54). Group owners then switch their group's statistics on in its Settings tab.
   - Owners who want regular sessions set them up in the group's Settings, Sessions section (the old weekly rule is gone, GROUP-1).
   - Later, when a new country is activated in the reference data, give it a `timezone` too (B25).
5. Optional cleanup, any time: the old comment preview cache keys (`redis-cli --scan --pattern 'post:*:comments:preview' | xargs -r redis-cli del`, C13 slice 2).
6. **Record it** (CLAUDE.md, deployment guide rules): a row in the guide's change-history table with what was deployed and the checks' results, saying which are the owner's word or pasted output.

## 8. Rollback

**Roll the server and the client back together** (release notes, manual action): the new client calls endpoints the 0.2.0 server does not have, and the 0.1.1 client breaks on the new server. The deploy script keeps the previous client files in `~/web/dist.prev`. So:

| Situation | What to do |
|---|---|
| The deploy fails or the server is not healthy | `sportconnect-deploy` puts the old containers and client files back by itself. It does **not** undo migrations that already ran. |
| A bug that does not touch the schema | Fix forward, or redeploy the previous images **together** (server and client). The additive migrations (§ 3) stay in place and are harmless to the old server. |
| The old server must run after the migrations | First the extra steps of the not reversible migrations, from their release-notes lines: **V110** `ALTER TABLE groups ALTER COLUMN country_id DROP NOT NULL, ALTER COLUMN region_id DROP NOT NULL` (else the old image cannot create a group); **V100** `UPDATE group_session_generation_queue SET status = 'DONE', ignored_reason = NULL WHERE status = 'IGNORED'`; **V098**, **V099** re-create the dropped tables empty with the `CREATE TABLE` of V094 and V095. **V097** and **V116** drop data: restore the two dropped objects from the backup set of § 6 step 1, or fix forward. **V088** cannot be undone (the old image fails to create a session without a title): fix forward or restore. |
| The data is wrong or lost | Restore the whole set from the backup (guide § 9: stop the apps, `DROP DATABASE … WITH (FORCE)`, `CREATE DATABASE`, `pg_restore --no-owner --exit-on-error`). Everything written after the backup is lost. |

Practical rule: **after this deploy, going back means going forward unless the backup is restored.** Decide before you deploy how long you are willing to fix forward.

## 9. What I could not check (read before you rely on this)

- **No rehearsal of the whole migration chain (V085 to V122) on a production-sized dump is recorded.** I searched `documentation/`, `infra/documentation/` and the module docs for one and found only the box-move rehearsals. The migrations were run on the dev database and on test databases. The 300 s wait (§ 6 step 4) is the place where this matters; the nightly backup (§ 6 step 1) is the net.
- **The claim "the previous image reads `timestamptz` through `LocalDateTime`"** (V117 to V122, rollback lines) was tested on 2026-12-03 for the post tables on a copy of the dev database; the notification, session, group, user and sport entities use the same mapping but were not tested separately (the release notes say so).
- **CI on `master` and on the release PR has not been checked.**
- **Which box scripts are installed on the box** was not checked; the plan assumes `box-v0.2.1`.
- This plan was derived from the files named at the top. If production differs from the guide (a hand change on the box not recorded there), the plan does not know.

## 10. Who does what

| Step | Who |
|---|---|
| Check CI on `master`, merge the release PR | Owner |
| `/release` | Claude |
| Promote approvals, backup, `sportconnect-deploy`, the box checks | Owner (Claude reads pasted output and writes the guide's history row) |
| Admin switches (§ 7 step 4) | Owner or an `ADMIN` user |
