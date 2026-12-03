# HF-24 · The admin import e2e times out at the admin sign-in

**Status:** `TODO`
**Type:** Bug fix (test or mock; cause not found)
**Depends on:** none
**Filed:** 2026-12-02, found in the full e2e run of CLIENT-SESSION-67 (265 passed, 6 failed). `e2e/flows/admin-import.spec.ts` test 1 ("an admin previews a file, matches the names nobody matched, applies, and a repeat skips") fails **every time, alone, with `--retries=0`**: `Test timeout of 30000ms exceeded` inside `signIn(page, 'admin')` (`e2e/mocks/keycloakStub.ts`, the wait for the browser to leave `/login` and the callback), before the import page is reached; its two other tests pass. It passed in the earlier full runs of CLIENT-SESSION-43 and CLIENT-GROUP-GEO-1.

**Not caused by CLIENT-SESSION-67.** The same failure reproduces with `client/src` and `client/e2e` checked out at the commit before it (`d4c515e`), so the cause is outside that diff (like HF-23, which started failing on 2026-12-02 on the same code). What was seen: with the default retry the first attempt times out at the sign-in and the retry then reports "Imported 0, already imported 2, failed 0." instead of "Imported 2, ...", because the import mock (`e2e/mocks/handlers/adminImport.ts`, `store.imported`) keeps what the first attempt had already imported; that second message is a consequence, not the cause.

To find at pickup: why the `admin` sign-in does not settle (does the callback exchange for the admin code fail, does something wait for a date, is it related to `msw-setup`'s failure on the same callback route), and make the import mock reset between attempts so a retry cannot report "already imported".

**Out of scope:** the import page itself.

**Tests:** the spec passes alone and in the full run, twice in a row.
