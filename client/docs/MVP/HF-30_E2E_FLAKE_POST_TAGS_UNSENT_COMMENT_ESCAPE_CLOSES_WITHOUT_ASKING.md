# HF-30 · e2e flake: `post-tags.spec.ts` "closing over an unsent comment asks": Escape closes the post modal without asking "Leave without posting?"

**Status:** `TODO`
**Type:** Bug fix (e2e test or product, investigation)
**Depends on:** none
**Filed:** 2026-12-10, found while verifying CLIENT-SESSION-79.

`e2e/flows/post-tags.spec.ts:139` ("Home Feed - opening a post keeps a half-written post; closing over an unsent comment asks, and Keep editing returns to it"), step 2: after `pressSequentially('half comment')` in the post modal's comment box, `Escape` should show "Leave without posting?"; in some runs the modal closes at once and `getByText('Leave without posting?')` is never visible (5 s timeout). The page snapshot at the failure has no dialog.

Evidence (all with `--workers=1`, the one test, `--repeat-each`):
- with CLIENT-SESSION-79's changes: 3 of 6 failed, an earlier 3 of 3 passed, the whole file failed once.
- with `CommentItem.tsx` and `CommentSection.tsx` put back to the committed versions: it still failed several times in 8 runs, so the flake is **not** from CLIENT-SESSION-79's changes to those two files. Not checked: a run on a clean `master`, so the rest of CLIENT-SESSION-79's diff (a popover export, locale keys, the session components) is not ruled out by a run on a clean tree. (4 of 4 and 1 of 1 passed in two earlier runs with the committed files: it is intermittent, not a steady failure.)

Where to look: the Escape right after the typing (is the draft already reported to the close guard when the key arrives? `data-unsent-scope="comment-modal"`, `onDraftChange`, `useCloseGuard`); if it is a race in the product, a user who types and presses Escape quickly loses the comment without being asked.

**Do now:** nothing. **Next:** `--repeat-each=10` alone, with a wait for the draft state (or `toHaveAttribute('data-unsent', 'true')` on the box) before `Escape`; if it still fails, fix the guard.

**Out of scope:** the other flaky specs (HF-21, HF-26 to HF-29 are their own tickets).

**Tests:** the spec green in `--repeat-each=10`.
