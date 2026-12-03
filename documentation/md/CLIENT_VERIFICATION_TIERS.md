# Client verification in tiers (adopted, policy A)

**Status:** **adopted 2026-12-03, policy A** (owner: "Policy A, apply the edits"). Applied in `.claude/commands/workon.md` (Phase 5 Client steps 1 and 3, and the Phase 6 E2E line), `.claude/commands/implement.md` (step 6) and `client/CLAUDE.md` (the E2E layer of the testing convention). **Filed:** 2026-12-03, owner: "it took so long every new feature" (said while closing CLIENT-SESSION-68, repeated at CLIENT-SESSION-71).

## Why

Today `/workon` Phase 5 (client) requires, on **every** client ticket: typecheck and Vitest, then the **full `e2e` project**, a mutation check of every requirement, and a derived baseline list. In the last two tickets (CLIENT-SESSION-68 and 71) that was, roughly: the full `e2e` at about 13 minutes with 4 workers (and a run killed for memory pressure), 10 to 13 mutation checks at about 7 to 10 minutes, and a Vitest run over the touched areas at about 5 to 8 minutes, plus time lost to avoidable traps (a stale mock server: about 10 minutes; a mutation script started twice: a cleanup of two mutated source files; `prettier --write` on existing files: a revert).

`client-ci.yml` already runs `pnpm test` (Vitest) and `pnpm e2e` (the whole `e2e` project, with the a11y gate) on every pull request. So the local full-suite run is a second run of what CI does, paid for in the middle of the work. The figures above are from these two tickets, not a benchmark.

## Proposal: three tiers

| Tier | When | What | Rough cost |
|---|---|---|---|
| **1. While editing** | after every change | `tsc -b`; `eslint` on the touched folders; `vitest run` on the changed or new test files, or `vitest related <changed files>` once shared code changes. No e2e, no mutation checks. | seconds to 1 minute |
| **2. A layer works** | when a hook, a component or a page is done | The tests of its direct importers (`grep` every changed hook, component and type). The **affected e2e specs only**: the `grep` of `client/e2e/` that `/workon` already prescribes (components, labels, `aria-label`s, handlers, fixtures in the diff), run with `--workers=1`. An edited MSW handler or fixture counts as touching every spec that uses it. | 2 to 5 minutes |
| **3. Once, at the end** | before the summary | Mutation checks on **5 to 8 key requirements** (the behaviours a bug would break, not one per line), run once and alone. Vitest over the touched feature folders (`--maxWorkers=2`). The affected e2e specs again, with the final diff. The baseline derivation (unchanged: derive, never run). | 15 to 20 minutes |

**The full `e2e` project** moves from "always, locally, every ticket" to one of two policies (owner to choose):

- **A. CI is the gate (chosen).** The full suite runs in `client-ci` on the PR. Locally only the affected specs run. A ticket's Summary says "full e2e: CI" and names the specs that ran locally and their result. Run the full suite locally only when the diff touches **shared infrastructure**: `playwright.config.ts`, `e2e/mocks/**` (handlers, fixtures, `mockServer.ts`), `src/app/**` (router, shell, stores, i18n), `src/shared/**`, `src/index.css` tokens, `package.json` or the lockfile.
- **B. Keep it, but once per ticket and with 2 workers (not chosen).** The full run happens once, at the end of Tier 3, never alongside another test run.

## Rules that come out of the traps

1. **Never run two heavy things at once** (Vitest with e2e, or two mutation scripts). The memory monitor kills a run, and a doubled mutation script leaves mutated source behind. After a mutation run, check every mutated line against its original.
2. **Playwright never reuses the mock server** (done: `reuseExistingServer: false` in `playwright.config.ts`, CLIENT-SESSION-68). A port conflict fails at once; stop the straggler and run again.
3. **A first test per worker that times out at sign-in is a cold start**, not a regression: re-run the spec once with `--timeout=90000` before investigating.
4. **`prettier --write` only on new files, by name.** On an existing file, restore it from HEAD and re-apply the edit.
5. **Write edit scripts with the Write tool, not inline shell** (backslashes are halved in Bash).

## What stays as it is

Typecheck, lint and the unit tests are always required. The "never record an e2e result you did not run" and "derive the baseline impact, do not run visual regression" rules, the `E2E_OVERVIEW.md` upkeep, the Summary's "E2E" and "Visual-regression expectation" lines (the E2E line says what ran: "affected specs: N passed; full e2e: CI" under policy A), and the mutation check of each requirement (now the key ones).

## Files changed by the adoption

1. `.claude/commands/workon.md`, Phase 5 **Client**, steps 1 and 3 (and the mutation-check wording in Phase 4 or 5): the tiers, the policy chosen above, the shared-infrastructure list, rules 1 to 5.
2. `.claude/commands/implement.md`, step 6 (the e2e re-run after a spec change): affected specs, not the full project.
3. `client/CLAUDE.md`, "Testing & design verification convention": one paragraph pointing at the tiers, and the line "a screen doesn't ship without ... an E2E flow covering its critical user journey" kept.
4. A line in `PROGRESS.md` when adopted.

## Risks

- A regression in an unrelated spec is found by CI after the push instead of locally. Mitigation: the shared-infrastructure list above; a failing CI run is fixed before the PR is merged, as today.
- The affected-spec `grep` can miss a spec that reaches a component through a page. Mitigation: it also matches labels and handler paths, and Tier 3 runs it again on the final diff.
- Fewer mutation checks can miss a weak test. Mitigation: they are the key requirements, and each ticket's Summary lists which requirements had one.
