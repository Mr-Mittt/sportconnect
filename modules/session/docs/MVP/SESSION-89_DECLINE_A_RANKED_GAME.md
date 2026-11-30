# SESSION-89 · A named player can decline a prepared or proposed ranked game

**Status:** `TODO`
**Type:** New feature (extends SESSION-88)
**Depends on:** SESSION-88 (done); CLIENT-SESSION-54 shows the decline button only once this exists
**Filed:** 2026-11-30, owner, while approving the ranked-game design of CLIENT-SESSION-54: the row has a green check (confirm) and a red cross (decline), and the confirmation dialog has a "Next time, bro" button. The server has only confirm today, so the client hides the decline until this ships.

**What it does (to scope at pickup, nothing decided yet).** A player named in a `PREPARED` or `PROPOSED` ranked game answers "no" instead of confirming. Open questions for the owner at pickup: what a decline does to the game (stays waiting with that player marked declined, returns to NORMAL, or is closed), whether a decline can be taken back by a later confirm, whether it counts as a confirmation change that needs the revision rule, who is told (the proposer / preparer, NOTIF candidate), and a coded error set (not a named player, game not waiting, window closed). The confirmation dialog lists "Declined / still thinking", so a read has to say who declined.

**Out of scope here:** the client (a CLIENT-SESSION-54 follow-up once the contract exists).
**Tests:** unit and IT as for SESSION-88 (gate, status transitions, concurrency with a confirm and an edit).
