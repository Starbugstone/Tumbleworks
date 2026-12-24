# Wins and gold marbles

A win raises an ivory sheet over the button row. One to three gold marbles drop into its sockets, the stop's three game outlines fill, and one large button leads on. Finishes in quick succession show as gold dots in the counter pill.

## Sub-features

- `gold` one marble for solving, a second without a hint that showed a move, a third for also meeting the level's target. The best result per level is kept in `best` of `tumbleworks.progress.v1`; a completed level without an entry counts one.
- `target` the highest belt or loop load, or the number of moves in Tube Sort. On boards where the belt has to fill, the hourglass number counts the marbles left waiting beyond full. Undo takes the measure back exactly; it does not take back a hint. Restart starts a new attempt.
- `sheet` appears 0.60 s after the win, seats marbles at 0.76, 0.94 and 1.12 s and fills the pips when the hold ends at 1.25 s. Its button works from the first frame. A tap on the sheet or the toy shows the end state (`#win.settled`). With reduced motion the still sheet appears at 1.25 s.
- `next` reads Play next inside a stop, Build when the win finished the stop, Back to village after replaying a built stop or a trial, Back to workshop or Back to demos for those sources. Only Build constructs on the map.
- `combo` a second finish within 3 s (Funnel Sort), 4 s (Loop Sort) or two moves (Tube Sort) starts the dots; six or more read `x6`. The line under the pill runs out with the window. Undo clears it silently.

## How to get to it (user POV)

- Win any level. The round arrow on the sheet plays it again.
- The level menu's rows keep each level's marbles.

## Driving it with tw

- **Win.** `tw win board-1 --run <id>` checks the sheet's announced gold, captures `win-sheet`, and follows its button. `tw map --run <id>` goes through Play next twice and then Build.
- **Timing, skip, replay, reduced motion, hidden tab and combo.** [`win-sheet.spec.ts`](../../../../tests/e2e/win-sheet.spec.ts). [`win-clock.spec.ts`](../../../../tests/e2e/win-clock.spec.ts) covers missed frames.
- **Targets.** `tests/rewards/` replays every authored win and a bursting win against `src/rewards/pars.ts`, which `scripts/gold-par.ts` writes. Run it again after changing a board, a witness or belt timing.

## Gotchas

- `#card` is only the jam card. The win sheet is `#win`, a region whose accessible name holds the whole result.
- With `manualClock` the sheet moves with `app.advance`, but the 1.25 s deadline is still a browser timer.
- The peak lives in the page's `Attempt`, outside the machine: it is in neither fingerprints nor replay logs.
