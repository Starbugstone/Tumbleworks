# Funnel Sort

The player taps a crate of marbles; it tips into a clear funnel, the neck feeds one marble at a time onto a belt that never stops, and each dock's front box takes its colour as marbles pass. A full belt nobody can take from is a jam. Every crate and box shows its colour's pattern (ring, diamond, triangle, star, cross, three dots, heart).

## Sub-features

- `funnel-pour` a tapped front crate pours within a tenth of a second and the next crate in its column becomes tappable.
- `funnel-fill` boxes fill left → right → middle. The first two landings have light contact sounds, dip the box briefly and glint in their pocket while the marbles already seated hop; only the third landing triggers the box shake, a cloud of fine dust with small twinkles and a rounded resolving sound. An ordinary full box jumps, turns once in the air with its cargo and accelerates out while its replacement remains usable. Shared-pallet boxes lift together.
- `funnel-look` the toy is an ivory shell with a gold step, a plum deck and near-black wells, seen on a phone from a lower camera that shows the sides of crates and the belt wall. A marble quicker than the belt is drawn slightly long and leaves a short trail. A docked box one marble from done has a steady warm glow behind it. A second finish within 0.7 s (`CHAIN_SECONDS.funnel`) is a streak: bigger dust, a ribbon of dust from the last finished box, a brighter belt for about two seconds, and one short camera jolt on the third finish only. Reduced motion suppresses all of these except the steady glow.
- `funnel-win` the authored winning order empties every crate and fills every box.
- `funnel-jam` the authored losing order fills the belt with colours no dock wants.
- `funnel-variants` paired crates (`board-200`, campaign round 41), forked shelves (`board-201`, round 57), and sealed docks (`board-202`, round 73). Pairs release both endpoints atomically and one Undo restores both. On paired boards a touch on a back crate pours its column's front crate (and that crate's partner), and only front crates are debug targets; to touch a back crate, project it with the runtime view's `toScreen`. The handle is a dark arch with a gold grip. A sealed dock's front box wears a slate lid with a padlock and the prerequisite's pattern; the key tab sits on the prerequisite box. Shelf access follows accepted predecessor releases, so the next legal crate works while animation continues. A locked shelf crate shows a padlock strapped to each crate still in its way; tipping a blocker removes its strap at once, the padlock pops when the last goes, and a refused tap shakes the padlock and flashes its straps (no message). A seal opens on its prerequisite's final reservation, before jam evaluation; a hypothetical future unlock cannot rescue a jam.
- `funnel-pallet` a shared pallet links adjacent receiving boxes: first in the campaign on `board-115` (round 83), then rounds 85, 89, 94, 97 and 100, and on Workshop `board-212`. One full box waits for its partner under a pause sign (two pale bars). The partner's final reservation advances both rule queues atomically, while their visible departure waits for both final captures. Undo restores reservations, queues and physics together. `board-210` and `board-211` combine the existing shelf/size and pair/seal rules.

## How to get to it (user POV)

- Tap the first village stop to open level 1, Funnel Sort, with a tap-hand guide on the first crate.
- Open the matching unlocked village stop and choose its Funnel Sort row. The lessons are rounds 41 (pairs), 57 (shelves), 73 (sealed dock) and 83 (shared pallet).

## Driving it with tw

Preconditions:

- `scripts/doctor.sh` passes.
- The level has an entry in `FUNNEL_WITNESSES` / `FUNNEL_JAMS` in `tests/witnesses.ts`, or `VARIETY_FUNNEL_WITNESSES` / `VARIETY_FUNNEL_JAMS` in `tests/variety-witnesses.ts`. Exported Workshop levels require `--workshop`.

- **Win.** Run `tw win board-1 --run <id>`. The screenshots sample the pours. The `won` step records `status: "won"`, the win sheet shows the gold marbles and offers `Play next`, and the menu row shows its marbles after reload. Completing the stop offers `Build`, which opens the map.
- **Jam.** Run `tw jam board-1 --run <id>`. The `jammed` step shows the card and Undo draws attention. The `after-undo` step records `playing`.
- **Settled scene census.** Run `tw render board-57 --run <id>` for draw calls and triangles after up to three pours, settling after each (`render.json`). It does not measure moving marbles or frame time.
- **Landing payoff.** Run `tw payoff board-31 --run <id>` for touch-driven screenshots of the first three landings and the departure. Check the front box in the middle dock: left, then right, then middle. `tests/e2e/funnel-payoff.spec.ts` checks rendered positions, contact-time audio events, reduced motion and cancellation on Undo.
- **Shared-pallet payoff.** Run `tw win board-115 --run <id>` for the campaign lesson on Windward Ridge: linked boxes sit on one pallet from the start. [`variety-motion.spec.ts`](../../../../tests/e2e/variety-motion.spec.ts) checks the joint normal lift and local burst, then suppression of lift/shake/sparks under reduced motion without changing joint departure. Use the associated phone captures for pattern and grayscale review.
- **Variants.** Run `tw controls board-200 --run <id>` for paired release and exact physics Undo, `tw win board-201 --run <id>` for shelf access, and `tw win board-202 --run <id>` for the sealed dock. [`tests/e2e/funnel-features.spec.ts`](../../../../tests/e2e/funnel-features.spec.ts) exercises refused endpoints, immediate shelf access and seal timing. `tw win board-212 --workshop --run <id>` opens the project; its held-box and joint-departure moments need the causal checks in [`workshop-variety.spec.ts`](../../../../tests/e2e/workshop-variety.spec.ts).
- **Proof.** Look at the screenshots: crates and boxes carry their pattern badges, the belt is visibly full when `occupancy` equals capacity.

## Gotchas

- Taps settle the machine before the next tap; a real player can tap faster. `tests/e2e/reservoir.spec.ts` covers rapid taps.
- The first three levels show a guide; it follows real taps and doesn't block them.
- Witness letters are columns (`A` is `supply0`), or stable crate IDs on paired and fork boards. Do not infer accessibility from a column on those boards.
- Authoring witnesses require zero physics recoveries. `scripts/machine-soak.ts` checks that outside the browser.
- The drawn slots and departure curve are projected from the original machine poses; rule allocation, physics and replay fingerprints retain their original order and timing.
- Empty waiting boxes show a larger top-facing pattern. The shared-pallet boxes use an even larger decal. Check the phone and grayscale views in `workshop-variety.spec.ts`.
