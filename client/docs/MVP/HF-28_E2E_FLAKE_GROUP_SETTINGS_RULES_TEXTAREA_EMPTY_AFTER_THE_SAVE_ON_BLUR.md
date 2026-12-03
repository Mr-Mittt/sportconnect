# HF-28 · e2e flake: `group-settings.spec.ts` "Group Settings tab — Permission has its own Save, rules/schedule save on blur, and the unsaved-changes guard": the Rules textarea is empty where it should hold "No slide tackles."

**Status:** `TODO`
**Type:** Bug fix (e2e test, cause not found)
**Depends on:** none
**Filed:** 2026-12-03, found in an affected-specs e2e run of C13 slice 4 (54 specs, 53 passed, 1 failed), then measured alone.

`e2e/flows/group-settings.spec.ts:57` fails at `expect(getByLabel('Rules')).toHaveValue('No slide tackles.')`: the textarea (`id="group-rules"`) is resolved ten times with the value `""` until the 5 s timeout. It is intermittent and **not caused by C13**: run alone with `--workers=1 --retries=0 --repeat-each`, the committed state without the C13 slice 4 client changes failed 2 of 8, with them 1 of 5 (and 1 of 54 specs in the grouped run).

A guess, not verified: the rules save on blur, and after the save (or a refetch that follows it) the form is re-seeded from the server's answer before the new value is stored in the mock, so the textarea shows the empty previous value; the same family as HF-26 and HF-27 (a list or field re-rendered between an action and the assertion).

**Out of scope:** the other flaky specs (HF-21, HF-26 and HF-27 are their own tickets).

**Tests:** the spec green 20 of 20 alone with `--retries=0 --repeat-each=20`.
