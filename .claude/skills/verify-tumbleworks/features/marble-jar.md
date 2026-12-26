# Marble jar

A glass jar at the top right of the village map counts every gold marble of the campaign. New ones fly in when the player returns to the map. Tapping the jar opens the machine finishes that gold has earned.

## Sub-features

- **Count.** The jar shows the total. Marbles still in the air when another screen opens wait for the next map visit; `poured` in the save counts only those that landed.
- **Finishes.** Twelve finishes open from 0 to 620 gold marbles. A finish changes only the toy's rims, joints and gold dust. The newest one is worn until the player picks one; the pick is stored as `trim`.
- **Next goal.** The sheet reads `<gold> / <next finish>`. Past the last finish it counts against the whole campaign, 900, and shows `✓ 900` when nothing is missing.
- **Glow.** The jar glows while a newly opened finish has not been looked at.

## How to get to it (user POV)

- Tap the jar (`.jar`) on the map. Close the sheet with ×, Escape, another tap on the jar or a tap elsewhere.

## Driving it with tw

- Run `tw jar --run <id>`. Sixteen seeded wins open two finishes; a touch on Silver is refused, Brass is stored and survives reload.
- [`jar.spec.ts`](../../../../tests/e2e/jar.spec.ts) covers interrupted flights, the glow, two tabs and the jar's distance from the village names. [`gold-trail.spec.ts`](../../../../tests/e2e/gold-trail.spec.ts) covers the count past 620.

## Gotchas

- The jar exists on the map only, not in the valley overview, Workshop, films or puzzles.
- An unearned finish is `aria-disabled`, so Playwright's `tap` needs `force: true`; a finger still lands on it.
- With reduced motion the count is written at once and no marble flies.
