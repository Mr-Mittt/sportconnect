# CLIENT-SESSION-73 · Reset to default on a ranking part fills the sport's rule

**Status:** `TODO`
**Type:** Enhancement (follow-up of CLIENT-SESSION-62)
**Depends on:** SESSION-90 (the member read of the sport's default rule, server)
**Filed:** 2026-12-01, owner, review of CLIENT-SESSION-62: "Reset to default" on a ranking part should fill the four slots and "Listed from N games" with the sport's rule, the way Reset to default on the Statistics part fills the sport's stat list. CLIENT-SESSION-62 shipped Reset as "the sport's rule will apply after Save" (Save removes the group's own rule) because a member cannot read the sport's rule.

**What it does.** With `GET /api/sessions/group/{groupId}/leaderboard/rules/default` (SESSION-90), a ranking part's **Reset to default** (asked first, as today) fills the form with the sport's rule for that kind: the sort slots (key and direction) and "Listed from N games" from a `games >= N` condition; it changes the form only and the user decides to Save or Undo. Save sends the filled slots as the group's own rule, **except** when the form equals the sport's rule: then Save sends the DELETE of the group's own rule (the group follows the sport again), as a Statistics list equal to the sport's is saved as "no list of its own". Reset stays enabled when the form differs from the sport's rule (today it needs the group to have its own rule), and is disabled while the rule loads or when the sport has none for the kind. A sport rule with a weighted score or conditions the slots cannot show keeps the "cannot be shown here" warning of the part. i18n: en and vi for any new text; no server prose. Tests: draft helpers (equal-to-sport, fill), the part (Reset fills, Save equal sends DELETE, Undo), the e2e `group-stats-config` steps 7 (reset the rule), plus a mutation check of each requirement.

**Out of scope:** an admin screen for the sport's rule (CLIENT-SESSION-72).
