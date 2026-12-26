# Switch Machine (Workshop trial)

An upright wall with four forks. The player sets every fork, starts the marbles and watches eight groups of three run to the jars. Development servers and preprod only. Rules and reasons are in [docs/switch-machine.md](../../../../docs/switch-machine.md).

## Sub-features

- **Forks.** One tap goes always left → takes turns, left first → takes turns, right first → always right → always left. A dark hub with one arrow and a wedge never moves; a light hub with two arrows takes turns.
- **Wrong run.** It stops at the first fork that sends a group where its jar cannot be reached: a ring on the fork, an outline on the group, its cup raised, and a white band along the way it came. Then it runs backwards. A tap on a fork skips that; one press on the triangle runs again at once. The band stays until the first change, then 1.5 seconds.
- **Hint.** Sets the first wrong fork and pins it in gold.

## How to get to it (user POV)

- Open `/?workshop=switch-1`, `switch-2` or `switch-3`. An empty save is enough.
- Or open the Workshop and scroll to *Switch Machine · prototype* at the end. *Play next* leads through all three, then back to the Workshop.

## Driving it with tw

- `tw` has no journey for it. [`switch.spec.ts`](../../../../tests/e2e/switch.spec.ts) plays all of it by touch. Targets are `fork0` (top), `fork1` (left), `fork2` (right), `fork3` (bottom) and `plunger`.
- [`breaks-release.spec.ts`](../../../../tests/e2e/breaks-release.spec.ts) proves on the hosting build that production never loads it: run `bash tests/o2switch/site-test.sh`.

## Gotchas

- Forks do not answer while marbles roll; the button stops the run first.
- The third gold marble counts different settings run, so running the same setting again is free.
- Its wins are saved under their own IDs and count for nothing in the campaign.
