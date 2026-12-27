# Relay

A prototype in the Workshop, to learn whether *finishing a tube makes a crate, and you choose when to tip it* deserves
more puzzles. Players on production never see it or download it.

## Try it

| Address | Puzzle |
| --- | --- |
| `/?workshop=relay-1` | First crates: four colours, two empty tubes, eight boxes |
| `/?workshop=relay-2` | One to keep: five colours, two short tubes, ten boxes |
| `/?workshop=relay-3` | Three waiting: five colours, three short tubes, ten boxes |

They open at once on a development server and on <https://preprod.tumbleworks.starbugstone.com>, with any save. The same
three are at the end of the Workshop there, after the [Switch Machine](switch-machine.md).

## Rules

- Six tubes of six stand over a funnel, a belt of 14 slots and two docks. All of it is live from the first tap.
- Marbles move between tubes as in Tube Sort. A tube filled with one colour closes: it is a crate now, and takes no marble.
- One tap tips a crate. The rules count it as empty on that tap, so the next marbles may go there while the six still roll.
- From the funnel on it is Funnel Sort: one marble at a time onto the belt, three to a box, the next box steps up.
- Keeping a crate shut costs its tube. Tipping a colour no front box wants crowds the belt. Two crates fit, a third jams it.
- A full belt nobody can take from is lost, and so is a rack where no marble can move. Both say so, and nothing else is ever lost:
  from every other position there is a win that tips only wanted crates. One Undo repairs either (see [How a game ends](#how-a-game-ends)).
- Undo is one list over moves and tips, one action at a time. A move runs back along its own way. A tip puts the machine back as
  it was. Only when a jam is certain does Undo take back more: everything since the tip that made it so, and that tip.
- A box wants a crate when it is the first of its queue with room left and has the crate's pattern. Guide, hint and readout
  all go by that (`wantedColors` in `src/relay/rules.ts`).
- Hint is the first step of the shortest win that tips only wanted crates. If the crate's box is about to come to the front, it
  says to wait. Once a jam is certain it points at Undo.
- A screen reader hears what the front boxes want, by pattern name, whenever the guide is not talking (`readout`).
- The first puzzle's hand shows the opening move, then a crate only once a front box wants it.
- The third gold marble is for a chain of three box finishes. Keeping crates and tipping them in the boxes' order earns it at
  every pace (`CHAINS` in `tests/relay/lines.ts`).

The rules are a thin layer over the modules both games already use (`src/relay/rules.ts`): Tube Sort's `spent` flag marks a
closed crate, and the machine sees one column per colour. Neither module has a new flag.

## How a game ends

A tip can make a jam certain long before the belt is full, while the player goes on sorting and tipping. What holds from then on,
in `src/relay/machine.ts`:

1. **It ends.** Once the belt has jammed, orders still waiting for the neck are ignored, marbles on their way finish it, and the
   machine comes to rest (`halted`). The card opens within 12 seconds of the tip that was one too many, whatever was ordered meanwhile.
2. **It stays ended.** The machine refuses every move and tip unless the game is being played. A group in the player's hand goes home.
3. **One Undo gets out.** `doomed` runs the rules to where they settle. While it is true, Undo goes back to just before the tip that
   made it so, whatever was done since. The Undo button asks for attention from that tip on.

The card names the crate, not a colour: a front box may well want the crate that jammed the belt, which earlier ones had crowded.
It came too early, and that is all the card says.

`tests/relay/ends.test.ts` checks this from every tick between that tip and the card, with none, one or two more actions in between
(`ENDS=1/6` to `ENDS=6/6` for every tick; the suite takes one in five).

## What a tube is, and where its marbles are

A tap is accepted at once and seen in about half a second, so the picture is often behind the rules. One rule keeps that fair:

> **What a tube is comes from the accepted rack, at once: which marbles it has, whether it is a crate, its pattern, and what a finger
> takes from it. Movement only decides where marbles are drawn.**

- **Patterns.** Those beside a tube are the rack's from the tick of the order. A new crate shows six of its own until its lid
  is down and shows its pattern, so nobody can tip a crate that could not be read. A lid going up shows none.
- **A tipped crate has left its tube** on the tick of the tip: no pattern beside it or on its lid, and its gate opens. A crate that
  has to wait for the neck does not stand about there. It shrinks into the open gate in eight ticks (`sink` in
  `src/relay/machine.ts`) and comes out below when its turn comes. The gate stays open until then, or shuts for the next group ordered
  into the tube. Only marbles that were still on their way to the crate when it was tipped are seen to arrive first. With reduced
  motion tipped marbles are not seen until they are in the dish, and the gate stands open.
- **The hand.** Every drag the rules allow is taken from the first moment. The group is seen in the hand once its marbles are at
  rest and the way out is free (`clear`); let go before that, it goes to its tube like a tapped one. It is always the group the rules would
  move now, so an order from the keyboard in the middle of a drag changes what the hand has.
  When such an order sends a file past while the group is half out, the group goes home and is lifted again once the way is free.
- **A hint** belongs to the position it was asked in. App takes its ring and its words away with the next accepted tap, drop, key, Undo
  or Restart, in every game.
- **One moment.** Everything in a picture is drawn at the same time between two ticks, a group just let go included.

`tests/relay/truth.test.ts` reads this off every picture of random fast play, dragged, tapped, undone and overtaken, with normal and
reduced motion (`TRUTH=<seed>/<games>` for more).

## When orders come faster than marbles

A move is accepted at once and seen in about half a second. Moves in the same tubes follow one another, so somebody who sends a
pair to and fro ten times a second would have a long queue to watch. `src/relay/machine.ts` bounds it, in healthy play and on the
way to a jam:

- **The bound.** Every marble is home within 3 seconds of the last order (`HOME` in `tests/relay/backlog.test.ts`), and mostly
  within 2 (`PATIENCE`), also in a tube whose crate still waited for the neck.
- A move that takes back or carries on the one before it, whose marbles have not set off, replaces it: nothing is seen of the detour.
- When the last file would land later than `PATIENCE`, all that has not set off is planned again, from where the marbles are to
  where the rack has them.
- When that is still too late, or each group lies in another's way, the files under way land first, and then the marbles concerned
  vanish and are seen again where they belong (`BLINK`), as after a drop in the wrong place. At one order every 9 ticks or slower this
  is hardly ever seen, and the winning lines never show it.

The rules, the replay log and Undo know nothing of this: it only decides which way the marbles go. Marbles of one colour are alike,
so which of them ends in which place may differ.

## Where things are

| File | Holds |
| --- | --- |
| `src/relay/boards.ts`, `rules.ts` | The three puzzles; closing, tipping and the search behind the hint |
| `src/relay/layout.ts`, `paths.ts` | Every measure, and the ways marbles take between tubes and down the gutter |
| `src/relay/runs.ts` | A file of marbles on its way: its place is a function of the clock, forwards and between ticks |
| `src/relay/machine.ts` | The game: rack, files on their way, the real `Machine` below, undo and the replay log |
| `src/view/relay-parts.ts`, `relay-boxes.ts` | The cabinet in one draw, lids, gates; the receiving boxes |
| `src/view/relay-marbles.ts`, `relay-scene.ts` | Where each marble is drawn, also in the player's hand; the scene |
| `src/relay-trial.ts`, `trial-cards.ts` | Names and words; the Workshop cards both trials share. `main.ts` loads them on testers' hosts only (`testing` in `src/breaks/preview.ts`) |

The shared `Machine` takes an optional `MachineSite`: another dish, track, chute and feed for the same machine. Funnel Sort
passes none, and its replays give the same fingerprints as before.

## Adding or changing a puzzle

Edit `RELAY_BOARDS`, then write the hint's win, a jam and a chain into `tests/relay/lines.ts`. `tests/relay/fairness.test.ts`
walks every position a player can reach and rejects a puzzle when

- a position with a legal move and no jam has no win that tips only wanted crates, or a plain move leads to a jam;
- tipping every crate at once wins more than half of its games, or never tipping an unwanted one wins fewer than 95 %;
- puzzle 2 or 3 can be sorted completely before the first tip;
- the hint's win takes more than 30 steps, or there are more than 12,000 positions.

The first three boards failed the first of these: 64 positions were lost and nothing said so. They are kept as `OLD` in
`tests/relay/lines.ts`, so that the check is seen to find them.

`tests/relay/hint.test.ts` checks the hint in a sample of those positions and follows it to a win on the real machine. After a
change to the rules, the search or a puzzle, check every position: run it with `HINTS=1/4` to `HINTS=4/4`, side by side.

`tests/relay/machine.test.ts` plays the same lines on the real machine at several paces, without one recovery.

## Marbles touch nothing

`tests/relay/clearance.test.ts` measures every drawn marble against the triangles of every drawn part, and boxes against
one another and the cabinet. `tests/relay/surfaces.test.ts` looks for two visible faces in one plane. The suite takes a
sample; after a change to a way, a part or a spring, run it all. It comes in at every tick with an undo, a tip, a tip taken back
long after, a tube filled again before its crate has left, a move, a hint, a refused tap, a drag, a second drag while the first group is
on its way, or a drop in the wrong place, and draws each tick at three moments:

```sh
for i in 1 2 3 4; do SWEEP=$i/4 OUT=output/current/sweep-$i.txt npx vitest run tests/relay/clearance.test.ts & done; wait
```

Reviews found what lay between two sweeps, where one part hands a marble to the next. Each such place, and what comes in there:

| Handover | Test |
| --- | --- |
| Tube to hand | `handover.test.ts`: Undo of a move or a tip, a hint, a tip, other moves and a resize under the finger, at every tick |
| Hand to its way, and into the tube | `handover.test.ts`: let go at every tick, then dropped, cancelled, refused, undone, hinted, or another move at once; no marble meets another or jumps |
| The next group out of a tube that has just given or taken one | `truth.test.ts`, the sweep's `second`, and the player without eyes in `clearance.test.ts` |
| A crate and the marbles that come into its tube after it | `truth.test.ts`, the sweep's `refill`, crossed with every other meddle on the line `REFILL` |
| A crate that waits for the neck | `truth.test.ts`: on every puzzle, in normal and reduced motion, measured in every picture |
| A receiving box changing places when Undo comes | `clearance.test.ts`, and the sweep's `ten` and `second` |
| A crate the hand has just filled | `handover.test.ts`: tipped at every tick after the drop |
| Changing places at once | `clearance.test.ts` with `RUSH=<seed>/<games>`: Undo, move, tip, hint and drag in the middle of it |
| Gate, gutter, dish, neck, belt, box, leap | The sweep, each crossed with everything above; `undo.test.ts` for the picture after Undo |
| Restart, anywhere | `undo.test.ts`: a restarted board looks like a new one |

Reduced motion is a case of each. ×3 and ×5 show fewer of the same pictures, for every tick is measured.

`OUT=<file>` writes the smallest gap of each kind. One contact is meant: a marble rolls on the belt, and its facets dip into the
drawn plates by up to 0.01. Everything else keeps clear, marbles in the dish and in their boxes included. What keeps it so:

- Relay's boxes have pockets a little wider than a marble (`POCKET` in `src/view/relay-boxes.ts`). Funnel Sort's are narrower, and its
  marbles sink into the rims. A marble comes straight down into its pocket.
- A waiting box moves its pattern from its top to its label face before it sets off, because a marble may land on the way.
- The dish's physics takes three finer steps a tick, looks for contacts early and keeps a little air between marbles
  (`CONTACT` in `src/relay/machine.ts`). With one step a marble off the spout sank up to 0.04 into one that still lay in its way.
- The dish is drawn a little outside the walls the marbles lean on (`SKIN` in `src/view/relay-parts.ts`).
- A file that sets off is swept against all others on their way, and waits until its whole way is free.
- A hop or a lifted group moves only marbles whose tube is not in use, and never up to the lid.
- A group in the player's hand leaves its tube as one file, when nothing is passing the mouth. It follows the finger, as one piece,
  only once all of it is in front of the rack. A dropped group goes on from the hand along one way, which starts with the line it
  hangs in, and in a tight turn whoever follows hangs back (`handWay`, `glided`). `tests/relay/handover.test.ts` lets go at every
  tick round that moment: a sample, or all with `HANDS=1/4` to `4/4`.
- After Undo of a tip the picture comes from the machine alone: `tests/relay/undo.test.ts` compares it with a second view that has
  just been opened on the same machine (`UNDOS=1` for more moments).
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
