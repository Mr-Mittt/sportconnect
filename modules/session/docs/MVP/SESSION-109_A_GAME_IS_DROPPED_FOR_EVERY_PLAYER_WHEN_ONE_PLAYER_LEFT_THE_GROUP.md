# SESSION-109 · A game is dropped for every player when one named player left the group

**Status:** `TODO`
**Type:** Enhancement (reconsiders a decision of SESSION-94; no code until the owner picks an option)
**Depends on:** SESSION-94 (the rule being reconsidered). Touches SESSION-77 (rebuild), which is the only way to recover games already dropped.
**Filed:** 2026-12-22, owner question while reading the counting code: "when we count a record for a group session, do we check the player is a member, and what happens to a non-member?" The answer exposed that one player who left the group makes the whole game count for nobody.

## What happens today (read in the code 2026-12-22, not run)

- Saving or proposing a game in a group session needs every named player to be `JOINED` or a current active member (409 `SESSION_RECORD_PLAYER_NOT_MEMBER` otherwise).
- The statistics engine checks again at counting time, about 24 hours after the session ends (`SessionGames.read`, `eligibility.mayBeCounted`). If **any** named player is neither joined nor a member at that moment, the **whole record** goes to the job result's `ignored` list with reason `PLAYER_NOT_MEMBER` (`PLAYER_NOT_JOINED` in a standalone session).
- An ignored record is counted nowhere: not in the other players' own statistics (`user_sport_stats`, their region and country entries, partner counters), not in the group's member rows, not in a season, not in `history`. The only trace is the `"<recordId>:PLAYER_NOT_MEMBER"` entry in the job row's result. The `sessions` stat still counts for a joined player (SESSION-82).
- A season removal (`readCounted`) does not re-check players, so a game counted before the player left is subtracted correctly.
- This was an explicit choice of SESSION-94 (owner, 2026-12-05); the ticket put "recounting past ignored games (SESSION-77)" out of scope.

## The problem

One person leaving the group (or being removed) in the window between saving the game and counting it makes the game vanish for every other player in it, and nobody is told. The window is short (about 24 hours after the session ends) but real, and a game cannot be recovered until SESSION-77 exists.

## Options to decide at pickup (nothing chosen)

1. **Keep dropping, make it visible:** tell the players (and the session thread) that a game was not counted and why; or refuse the group removal while a recent session has uncounted games.
2. **Count the game for the players who are still eligible**, and skip only the one who is not (the leaver gets nothing). Decide what a ranking game means then: the sides become unequal, so a ranking game (equal sides required) would have to count as a normal game, or be dropped as today.
3. **Keep the membership as it was when the game was saved** (the player counts if they were eligible at save time): needs the check result stored on the record or the job.
4. **Do nothing** (the current rule stands; this ticket is closed as "won't change").

## Questions for the owner at pickup

- Which option, and does it apply to a standalone session too (a joined player who left the session, `PLAYER_NOT_JOINED`)?
- A deactivated member who has not joined is refused at save but counts at counting time while still a member: keep?
- Is a notification wanted for a dropped game (it would be a new row in `NOTIFICATION_USE_CASES.md`)?
- Recovery of games already dropped: SESSION-77's rebuild reading the job results' `ignored` entries, or a one-off script.

**Out of scope:** a client screen (a client ticket is filed at pickup if a notice or a message is built), changing who may be named when saving, and the season removal rule.

**Tests (at pickup):** per option; an integration test of the real counting pipeline for the leaver case (a game with one non-member player), the `ignored` reason, and whatever each option adds; a mutation check per rule. Notification use case: logged in `NOTIFICATION_USE_CASES.md` only if option 1 is chosen.
