# The Marble Switch Machine

A prototype in the Workshop, to learn whether a game of *planning and watching* deserves more puzzles. Players on
production never see it or download it.

## Try it

| Address | Puzzle |
| --- | --- |
| `/?workshop=switch-1` | First fork: two forks to set, two locked |
| `/?workshop=switch-2` | Four forks |
| `/?workshop=switch-3` | Both ways in: every fork takes turns |

They open at once on a development server and on <https://preprod.tumbleworks.starbugstone.com>, with any save. The same
three are at the end of the Workshop there.

## Rules

- Eight groups of three marbles leave from the left. Each must reach the jar with its pattern.
- Fork 0 leads to forks 1 and 2; fork 1 to jar a and fork 3; fork 2 to fork 3 and jar d; fork 3 to jars b and c.
- A fork is always left (`L`), takes turns from the left (`l`), takes turns from the right (`r`) or is always right (`R`).
  One tap goes to the next of these. A fork that takes turns counts the groups that reach **it**, whichever way they came.
- Forks are set before a run and stay put during it. The button means what it shows: the square stops a run, the triangle
  always starts one, also while the last one is still on show or running back.
- A run stops at the first fork that sends a group where its jar can no longer be reached.
- A jar holds exactly what the puzzle sends it, so all four are full at the win and never before.

A run is worked out in full when the button is pressed (`planRun` in `src/switch/rules.ts`). The machine only moves a clock
along it, forwards or backwards, and the view looks up every position from the clock.

## Where things are

| File | Holds |
| --- | --- |
| `src/switch/` | Rules, the three puzzles and the machine with its replay log |
| `src/view/switch-layout.ts` | Every path, fork, cup and jar in the wall's own plane |
| `src/view/switch-field.ts` | The grooves, carved round those paths, so no wall can stand in a marble's way |
| `src/view/switch-parts.ts`, `switch-scene.ts` | The parts and the scene |
| `src/trials.ts`, `trial-cards.ts` | Names and words; the Workshop cards every trial shares. `main.ts` loads them on testers' hosts only (`testing` in `src/breaks/preview.ts`) |

## Adding or changing a puzzle

`tests/switch/rules.test.ts` tries every setting. It rejects a puzzle with two answers, and the eight answers in
`REJECTED`, for which a failed run can only point at a fork that is not the mistake. It also plays a player who only ever
turns the ringed fork: that player must get there in the end, and on puzzles 2 and 3 not within the three runs that earn
the third gold marble.

With some wrong settings of puzzles 2 and 3 the ring still lands on a fork that is right, because the mistake is further
up (32 of 256 settings each). So every failure also shows the way the lost group came: a white band with a dark edge from
its raised cup to the ring, faint at the cup and clear at the ring. It is drawn alike for every failure and names no fork; a
test proves that a wrong fork always lies on it. It stays until the player's first change, then for a second and a half.
The dots are the other sign: where the *first* group would go now.

One sentence says what the two mean: "Lost here: the mistake is at this fork or further up the white line." It is the same whether
or not the ringed fork is right, because a difference would give the answer away (`tests/switch/readout.test.ts` compares
every setting). Only a ring on the top fork, which has nothing above it, says "the mistake is at this fork". Each sentence is
shown on screen once a visit. A screen reader hears it at every failure, after the group and the fork, through
`GameRuntime.readout`, which also says what to do before a run and what the run is for.

## Marbles touch nothing

`tests/switch/clearance.test.ts` plays the real view, with and without motion, and measures every drawn marble against the
triangles of every visible part in every tick, out and back. `tests/switch/interrupt.test.ts` cuts in with a Stop, a Play,
an Undo, a hint and a fork, alone and in quick succession, and measures the picture drawn at once and all that follow
until nothing swings. The suite takes a sample of moments; after a change to a path, a part or a spring, run them all
(about half an hour on four cores):

```sh
for i in 1 2 3 4; do SWEEP=$i/4 ROOMS=output/current/sweep-$i.txt npx vitest run tests/switch/interrupt.test.ts & done; wait
EVERY=1 npx vitest run tests/switch/clearance.test.ts   # every setting there is, uncut
```

`ROOMS=<file>` writes the smallest gap of each kind. What keeps them clear:

- Places come from the clock alone. A spring moves a beam only while no marble can be on one, and a jar only while the
  marbles in it ride along: never in a rewind.
- While marbles leave after an Undo, a Play or a change, every part stands as it was last drawn. Then the parts swing home.
- Without motion a beam turns in one step, once its group stands at the next fork. A group for an outer jar waits once more
  in the shaft, so the next one can take its fork.
- A lost group and its cup stand out in front of the wall until the player acts. The fork knocks and the ring appears only
  when they are out.

## Saves

Wins are stored like any Workshop win, under `switch-1` to `switch-3`. The campaign, the jar, its finishes and the village
additions count only their own IDs, so these add nothing (`tests/switch/saves.test.ts`). The save format is unchanged.

## What would end it

Stop or rework if, in ten minutes of play, someone changes forks that have nothing to do with the ringed one, solves
puzzle 2 within four runs by turning one fork at a time, needs more than eight runs or gives up, holds ×5 on every run,
misreads a fork more than twice, or says a screenshot looks like the other games.
