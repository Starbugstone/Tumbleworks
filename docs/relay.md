# Relay

A prototype in the Workshop, to learn whether *finishing a tube makes a crate, and you choose when to tip it* deserves
more puzzles. Players on production never see it or download it.

## Try it

| Address | Puzzle |
| --- | --- |
| `/?workshop=relay-1` | First crates: four colours, two empty tubes, eight boxes |
| `/?workshop=relay-2` | One to keep: five colours, one empty tube, ten boxes |
| `/?workshop=relay-3` | Three waiting: five colours, one empty tube, ten boxes |

They open at once on a development server and on <https://preprod.tumbleworks.starbugstone.com>, with any save. The same
three are at the end of the Workshop there, after the [Switch Machine](switch-machine.md).

## Rules

- Six tubes of six stand over a funnel, a belt of 14 slots and two docks. All of it is live from the first tap.
- Marbles move between tubes as in Tube Sort. A tube filled with one colour closes: it is a crate now, and takes no marble.
- One tap tips a crate. The rules count it as empty on that tap, so the next marbles may go there while the six still roll.
- From the funnel on it is Funnel Sort: one marble at a time onto the belt, three to a box, the next box steps up.
- Keeping a crate shut costs its tube. Tipping a colour no front box wants crowds the belt. Two crates fit, a third jams it.
- A full belt nobody can take from is lost, and so is a rack where no marble can move. Both say so; one Undo repairs it.
- Undo is one list over moves and tips. A move runs back along its own way. A tip puts the machine back as it was.
- A box wants a crate when it is the first of its queue with room left and has the crate's pattern. Guide, hint and readout
  all go by that (`wantedColors` in `src/relay/rules.ts`).
- Hint is the first step of the shortest win that tips only wanted crates. Where there is none it takes a win with as few
  others as possible: puzzle 2 needs one from the start. If the crate's box is about to come to the front, it says to wait.
  From a lost position it points at Undo.
- A screen reader hears what the front boxes want, by pattern name, whenever the guide is not talking (`readout`).
- The first puzzle's hand shows the opening move, then a crate only once a front box wants it.
- The third gold marble is for a chain of box finishes: three, and four on puzzle 3. Keeping crates and tipping them in
  the boxes' order earns it at every pace (`CHAINS` in `tests/relay/lines.ts`).

The rules are a thin layer over the modules both games already use (`src/relay/rules.ts`): Tube Sort's `spent` flag marks a
closed crate, and the machine sees one column per colour. Neither module has a new flag.

## Where things are

| File | Holds |
| --- | --- |
| `src/relay/boards.ts`, `rules.ts` | The three puzzles; closing, tipping and the search behind the hint |
| `src/relay/layout.ts`, `paths.ts` | Every measure, and the ways marbles take between tubes and down the gutter |
| `src/relay/runs.ts` | A file of marbles on its way: its place is a function of the clock, forwards and between ticks |
| `src/relay/machine.ts` | The game: rack, files on their way, the real `Machine` below, undo and the replay log |
| `src/view/relay-parts.ts`, `relay-boxes.ts` | The cabinet in one draw, lids, gates; the receiving boxes |
| `src/view/relay-marbles.ts`, `relay-scene.ts` | Where each marble is drawn, also in the player's hand; the scene |
| `src/relay-trial.ts` | Names, words and Workshop cards; `main.ts` loads it on testers' hosts only (`testing` in `src/breaks/preview.ts`) |

The shared `Machine` takes an optional `MachineSite`: another dish, track, chute and feed for the same machine. Funnel Sort
passes none, and its replays give the same fingerprints as before.

## Adding or changing a puzzle

Edit `RELAY_BOARDS`, then write the hint's win, a jam and a chain into `tests/relay/lines.ts`. `tests/relay/fairness.test.ts`
walks every position a player can reach and rejects a puzzle when

- a position is lost although the belt has not jammed and the tubes could still be sorted, or a plain move leads to a jam;
- tipping every crate at once wins more than half of its games, or keeping every unwanted one until no other move helps wins fewer than 95 %;
- the hint's win takes more than 30 steps, or the hint has to look at more than 12,000 positions.

`tests/relay/hint.test.ts` checks the hint in a sample of those positions and follows it to a win on the real machine. After a
change to the rules, the search or a puzzle, check every position: run it with `HINTS=1/4` to `HINTS=4/4`, side by side.

`tests/relay/machine.test.ts` plays the same lines on the real machine at several paces, without one recovery.

## Marbles touch nothing

`tests/relay/clearance.test.ts` measures every drawn marble against the triangles of every drawn part, and boxes against
one another and the cabinet. `tests/relay/surfaces.test.ts` looks for two visible faces in one plane. The suite takes a
sample; after a change to a way, a part or a spring, run it all. It comes in at every tick with an undo, a tip, a move, a
hint, a refused tap, a drag or a drop in the wrong place, and draws each tick at three moments:

```sh
for i in 1 2 3 4; do SWEEP=$i/4 OUT=output/current/sweep-$i.txt npx vitest run tests/relay/clearance.test.ts & done; wait
```

`OUT=<file>` writes the smallest gap of each kind. Two contacts are soft on purpose: a marble rolls on the belt, and marbles
the physics engine holds lean on each other a little, as in every Funnel Sort. What keeps the rest clear:

- The dish is drawn a little outside the walls the marbles lean on (`SKIN` in `src/view/relay-parts.ts`).
- A file that sets off is swept against all others on their way, and waits until its whole way is free.
- A hop or a lifted group moves only marbles whose tube is not in use, and never up to the lid.
- A marble in the player's hand leaves its tube when nothing is passing the mouth. A dropped group goes on from the hand.
- No marble in the dish rises faster than one unit a second, so the one leaving at the neck cannot throw its neighbours.
- A finished box slips outward and jumps over the front. The next one waits until it is clear.

## Saves

Wins are stored like any Workshop win, under `relay-1` to `relay-3`. The campaign, the jar, its finishes, the villages and
the gold trail count only their own IDs, so these add nothing (`tests/relay/saves.test.ts`). The save format is unchanged.

## What would end it

Stop or rework if, in ten minutes of play and without an explanation, someone tips every crate at once on all three and blames
the game, cannot say why the belt jammed, calls it "Tube Sort, then Funnel Sort", complains of waiting or holds ×5 through
every puzzle, or does not win puzzle 2 within ten minutes and three jams. The owner must also be able to read every lid and
box in a grayscale picture.
