# CLIENT-GROUP-FUND-5 · Group fund: a fund notification opens and highlights its task

**Status:** `TODO`
**Type:** New Feature
**Depends on:** B32 (group-impl), CLIENT-GROUP-FUND-3
**Filed:** 2026-12-12, the client half of B32, filed with it.

When a fund notification names a task, the click opens that group's Fund tab on that task: the tab loads the task (the single-task read from B32, so a task hidden by the status filter or on a later page still opens), shows it in its section, scrolls to the row and highlights it, then drops the highlight. Group-level rows (`transferred`, `treasurer.assigned`) keep opening the Fund tab. The notification text no longer says "and 2 others" for task types.

**Out of scope:** the server change (B32), new notification types.

**Tests:** Vitest for the deep link and the highlight, the text per type in en and vi, a mutation check, a scoped e2e with MSW, E2E_OVERVIEW updated.
