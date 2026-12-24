# Ad preview between construction stops

After a stop's third puzzle is won and its building stands, a slim bar under the village name asks once whether ads may appear between stops, and later offers one. Preprod and development servers only, with `?ads=preview`; every window is a pretend one. The behaviour and its rules are in [docs/breaks.md](../../../../docs/breaks.md).

## Sub-features

- **Question.** From the fourth stop, once. *Keep off* and ignoring it both mean off. *Allow* opens the pretend consent window, and only Accept turns ads on.
- **Offer.** *Not now* and *Show ad*, then a pretend ad, a cancel, or "No ad this time."
- **Withdrawal.** Settings → Ads between stops → Off.

## How to get to it (user POV)

- Open `/?ads=preview&pace=every`, finish the third puzzle of any stop after the first, and wait for the building to rise. `&ad=none` and `&ad=slow` play the failures.
- Open the level menu, then Settings, for `#break-setting`.

## Driving it with tw

- `tw` has no journey for it. [`breaks.spec.ts`](../../../../tests/e2e/breaks.spec.ts) seeds two finished puzzles, wins the third by touch from the map and follows each answer. [`breaks-panel.spec.ts`](../../../../tests/e2e/breaks-panel.spec.ts) drives the bar alone with timed replies.
- [`breaks-release.spec.ts`](../../../../tests/e2e/breaks-release.spec.ts) needs the hosting build: run `bash tests/o2switch/site-test.sh`.

## Gotchas

- Playing on, opening the menu, touching the map or hiding the tab before the bar appears loses the moment for good. That is the rule, not a failure.
- The bar ignores taps for its first 400 ms.
- An island's last stop goes to its film and never shows the bar.
- The live preprod host can answer headless browsers with 429. Use an ordinary browser there.
