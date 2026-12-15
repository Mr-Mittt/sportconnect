# BASELINE-UPDATE-6 · Update the visual baselines for the next release

**Status:** `TODO`
**Type:** Testing · **Depends on:** every client ticket of the release being merged
**Filed:** 2026-12-14, at the close of [BASELINE-UPDATE-5](BASELINE-UPDATE-5_VISUAL_BASELINES_FOR_THE_NEXT_RELEASE.md).

## What this ticket is (standing ticket)

Visual regression does not run per PR: it is the manual workflow `client-visual`. A client ticket that changes a baselined surface does **not** regenerate anything; it adds the baselines it expects to change to the table below, with its ticket id and the reason. **Before the release:** the owner runs `client-visual` with `update-baselines=true` on the branch, downloads the `visual-baselines` artifact, and Claude applies it with `/updatebaseline`; then a run without the box must pass. Then this ticket is closed and `BASELINE-UPDATE-7` is filed.

## Expected changes (add a row per ticket)

| Baselines | Ticket | Change |
|---|---|---|
| `profile-posts`, `profile-memories`, `profile-settings`, `profile-settings-inactive`, `profile-statistics` at 375/768/1280 (15), and `profile-edit-profile-modal` at 375/768/1280 (3) | CLIENT-MEDIA-1 | The profile header changed: 3:1 cover, 120 px avatar overlapping the cover, name + `@username · location` on one line with the bio under it; the Edit profile modal now has two picture fields (avatar, cover) instead of two URL inputs. The dialog-only shots (`account-settings-*`, `profile-place-board`) are unaffected. No friends baseline exists, so the friends page change (card frame, 3:1 cover, compact mode, merged Friends section) has none to regenerate. |
| `app-groups` create-group dialog (every baseline that opens it) and the group Settings General section for an owner (derive from the spec's screenshot names; not run) | CLIENT-MEDIA-2 | The create dialog gains the Group avatar and Group cover fields above Private group; Settings > General gains a Pictures block (owner/admin) above the place section. The Groups-you-may-want-to-join card and the discovery list circle now draw the avatar. |
| Every baseline that shows the group page banner (`app-groups` and the group tab specs at 375/768/1280; derive from the screenshot names; not run) | CLIENT-MEDIA-2 | `GroupCoverBanner` takes the profile header layout: 3:1 cover, 120 px avatar over its bottom edge, name, members and place on one line. |
| _none yet_ | | The client tickets still to come (CLIENT-GROUP-NOTIF-1, CLIENT-GROUP-FUND-4, CLIENT-GROUP-FUND-5, the group API key admin page) each add their row when they land. |

## Learned in earlier baseline tickets

- Run the visual specs locally with `--update-snapshots` first (then restore the images): one spec that cannot finish its steps means CI uploads no artifact.
- The browser clock is frozen but the mock server uses the real date. A state that draws a mock date built from today must hide that text in its spec (`visibility: hidden`), and move the mock date to a fixed one.
- After Escape closes a Radix popover, focus returns to its trigger and draws a focus ring: wait for `toBeFocused()` before blurring (BASELINE-UPDATE-2, multi-date).
- `session-detail-preparing-768` and `-1280` have varied by 1px of scroll between runs; if it fails, set the scroll position in the spec.
- A spec that opens a shared link must sign in at Home first: `seedAuthenticatedSession(page, '/posts/ID')` does that.
- Derive the expected set from the specs' screenshot names and what each opens, not from component names.
- Windows cannot produce a valid baseline: the local `--update-snapshots` run is a dry run only, restore the images afterwards.
- A spec that waits for text a state may no longer draw (a collapsed section's summary) never finishes: hide only what is drawn (`count()` guard), BASELINE-UPDATE-4 dry run.
- A hidden (`visibility: hidden`) line still takes its width: when its text comes from the real date, pin the text to a fixed string first (BASELINE-UPDATE-5, `approval-queue` 375). A scrollable dialog body is not at the top by default: wait for its height to settle and set it to the top before the screenshot (`preparing`).

**Out of scope:** regenerating on Windows; a new visual state.

**Tests:** none to write; the `client-visual` run is the check.
