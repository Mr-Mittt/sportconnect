# CLIENT-SESSION-74 · Session results: the scoreboard cuts "(You)" and the score box cuts "Points"

**Status:** `TODO`
**Type:** Bug Fix · **Depends on:** none
**Filed:** 2026-12-04, seen by eye in the baselines of BASELINE-UPDATE-1.

Two texts are cut off in the session results screens (every user who views or records results).

1. **Scoreboard, 375px:** the signed-in user's row reads "Jordan Lee (Y…", so the "(You)" marker is lost. The name may be shortened; the marker should stay readable. Image: `client/e2e/visual/__screenshots__/session-results-section-375.png`.
2. **"Update results" dialog, score boxes, 768px:** the "Points" placeholder reads "Poir". Image: `client/e2e/visual/__screenshots__/session-results-dialog-768.png`.

Neither was investigated, and the other widths were not checked: at pickup check 375, 768 and 1280, in `en` and `vi`.

Point 1 is also a small-screen problem: it is tracked here, not as a row of `CLIENT-MOBILE-SUPPORT-1`.

**Out of scope:** any other change to the scoreboard (its columns are CLIENT-SESSION-59) or the dialog's layout.

**Tests:** component tests or stories for a long name on the signed-in row; the changed baselines (`session-results-section-*`, `session-results-dialog-*`) go into the open `BASELINE-UPDATE-<n>`.
