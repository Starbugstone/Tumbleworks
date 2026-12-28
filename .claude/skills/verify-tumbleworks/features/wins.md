# Wins and gold marbles

A win raises an ivory sheet over the button row. One to three gold marbles drop into its sockets, the stop's three game outlines fill, and one large button leads on. Finishes in quick succession show as gold dots in the counter pill.

## Sub-features

- `gold` one marble for solving, a second without a hint that showed a move, a third for also meeting the level's target. The best result per level is kept in `best` of `tumbleworks.progress.v1`; a completed level without an entry counts one.
- `target` Funnel Sort and Loop Sort ask for a chain of finishes, Tube Sort for a number of moves. The sheet shows the best chain against it beside the pill's three dots, or the moves beside two arrows. Undo clears the running chain and takes the best back to what it was before the undone tap; it does not take back a hint. Restart starts a new attempt.
- In Funnel Sort, Loop Sort and Relay the last box or lorry is shown and bursts 0.75 s after the win (later only when another box is still in the air), and every bay ends empty. `sheet` then appears at 0.90 s, lets marbles go at 1.06, 1.24 and 1.42 s (each lands 0.13 s later) and fills the pips when the hold ends at 2 s. All of these come later by as long as an earlier box still needs to leave. Tube Sort and Switch Machine keep the shorter clock: `sheet` at 0.60 s, marbles at 0.76, 0.94 and 1.12 s, pips at 1.25 s. Its button works from the first frame. A tap on the sheet or the toy, or leaving the tab, shows the end state (`#win.settled`). With reduced motion the still sheet appears at 1.25 s.
- `next` reads Play next inside a stop, Build when the win finished the stop, Back to village after replaying a built stop or a trial, Back to workshop or Back to demos for those sources. Only Build constructs on the map.
- `combo` finishes within 0.7 s (Funnel Sort) or 4 s (Loop Sort) of each other form a chain, counted in simulation ticks, and each fills a gold dot; six or more read `x6`. Dim dots show the target from the first finish until it is reached; a hint leaves them. The line under the pill runs out with the window; a chain that ran out fades from its last count. Undo clears it silently. Tube Sort has no dots: its pill shows moves made against the target.

## How to get to it (user POV)

- Win any level. The round arrow on the sheet plays it again.
- The level menu's rows keep each level's marbles.

## Driving it with tw

- **Win.** `tw win board-1 --run <id>` checks the sheet's announced gold, captures `win-sheet`, and follows its button. `tw map --run <id>` goes through Play next twice and then Build.
- **Timing, skip, replay, reduced motion, hidden tab and combo.** [`win-sheet.spec.ts`](../../../../tests/e2e/win-sheet.spec.ts). [`win-clock.spec.ts`](../../../../tests/e2e/win-clock.spec.ts) covers missed frames.
- **Targets.** `tests/rewards/` replays, per conveyor level, the recorded wins with the longest and the shortest best chain (`chain-runs.json`) against `src/rewards/targets.ts`. `scripts/gold-targets.ts` writes both: play every shard, then `emit`, after changing a board, a witness, belt timing or a chain window.

## Gotchas

- `#card` is only the jam card. The win sheet is `#win`, a region whose accessible name holds the whole result.
- With `manualClock` the sheet moves with `app.advance`, but the deadline of the hold is still a browser timer.
- The best chain lives in the page's `Attempt`, outside the machine: it is in neither fingerprints nor replay logs.
