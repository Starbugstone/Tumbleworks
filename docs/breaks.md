# The optional ad break

Players get no ads. Preprod has a **preview with pretend ads** that contacts nobody, so the moment, the words and the
answers can be judged before any real ad is possible. Real ads need [the steps below](#before-real-ads).

## Try it

Open <https://preprod.tumbleworks.starbugstone.com/?ads=preview> and finish a construction stop (its third puzzle).

| Add to the address | Effect |
| --- | --- |
| `?ads=preview` | The preview, at the pace a player would get |
| `&pace=every` | Every stop after the first may have a break, without waiting |
| `&ad=none` | No ad is available |
| `&ad=slow` | The ad is too slow, so the game gives up after four seconds |

A development server accepts the same addresses. The production host ignores them.

## What the player sees

1. The third puzzle of a stop is won and its building rises on the map. When it has stood still for a moment, a slim bar
   appears between the village name and the island. It covers no stop, moves no button and leaves *Play next level* alone.
2. The first time, the bar asks **Allow ads between stops?** *Keep off* and *Allow* have the same size and colour. The
   game asks once; an ignored question means off.
3. *Allow* opens the consent window (a pretend one here). Only a yes there turns ads on. No ad follows it.
4. At a later stop the bar says **Ad break**, with *Not now* and *Show ad*. An ad opens only on *Show ad*.
5. **Settings → Ads between stops** turns them off or on at any time. Off closes an ad on screen and clears the consent.

Nothing appears during a puzzle, the first three stops, a film, a replay, the Workshop, a demo, or on just opening the
map. An island's last stop leads to its film instead. Playing on, opening the menu, touching the map or hiding the tab
removes an offer, or stops one from coming, and it is not kept for later. Levels, saves and rewards never depend on an ad.

Between two offers there is at least one stop without. After *Show ad* the next offer waits ten minutes, whether or not
an ad came. *Not now* ends offers until the page is loaded again, for testers too.

## Off unless everything says yes

- The game's question is a **preference**. The consent platform's window is **consent**. Ads are on only while this
  browser holds both for the same yes. A yes lasts 180 days and is not extended by saying it again.
- Every answer is written and read back. If the browser cannot keep one, ads are off and the game does not ask.
- An offer checks the ten minutes again when *Show ad* is tapped, so a second waiting tab does not open another.
- A reload in the consent window, an answer in another tab, a late reply and a failed clean-up all mean off.
- The keys start with `tumbleworks.breaks.preview.` and are separate from the save. `preview` keeps a tester's answers
  from ever counting for real ads, and each host has its own storage, so preprod and production share nothing.

## Code

| File | Purpose |
| --- | --- |
| `src/breaks/preview.ts` | The only part in the players' bundle: the exact host and address the preview needs |
| `src/breaks/index.ts` | Assembles the preview; the Settings row. A separate chunk, fetched only by a preview |
| `src/breaks/choice.ts` | The two answers |
| `src/breaks/pace.ts` | Which stops may carry an offer |
| `src/breaks/stop-break.ts` | The bar, from question to closed ad |
| `src/breaks/words.ts` | English and French |

`App` only reports that a stop was won, that time passes on the map, and that the player leaves. The answers' storage
format and the pretend windows come from [`playgama-consent`](https://github.com/Starbugstone/playgama-consent) v0.2.0,
pinned by release address and integrity hash. Shared fixes go there first.

`tests/breaks/` checks the answers and the pace over failing storage, `tests/e2e/breaks-panel.spec.ts` the bar with timed
replies, and `tests/e2e/breaks.spec.ts` the whole path from a won puzzle.

`npm run build` holds the chunk to its own ceiling, outside the first download.
`tests/e2e/breaks-release.spec.ts` proves on the hosting build that the production name never fetches it.

## Before real ads

Nothing below exists yet, and the code holds no ad address or SDK. In this order:

1. **Ask Playgama** whether a voluntary *Show ad* button is acceptable for ordinary (unrewarded) ads. Google's rules
   forbid asking people to view them. Ask also which host to register: the game or the ad host.
2. **Choose a certified consent platform** that can carry Playgama as a named vendor. Playgama is not on the IAB vendor
   list, so a standard IAB window alone gives it no consent. This may need a paid plan.
3. **Create one ad-only host per environment**, for example `breaks.preprod.tumbleworks.starbugstone.com`, with its own
   empty folder, certificate, `/ads.txt` and `Content-Security-Policy: frame-ancestors https://preprod.tumbleworks.starbugstone.com`.
   The consent platform and the SDK run only there. **Never serve `playgama-consent/host` from the game's own host**: its
   clean-up erases that host's whole storage, which would erase saves.
4. **Register** the confirmed host with Playgama and wait for approval.
5. Replace `pretendBreaks` in `src/breaks/index.ts` with the package's `BreakFrame`, under new storage keys. Repeat every
   test, including that nothing is contacted before both answers.

On the preprod host only, `/ads.txt` already redirects to the account's
[seller list](https://ads.playgama.com/ads-txt/p_ec3f24d8-b7b1-4f3d-940e-56b2b819d71d.txt). It is a public text file for
ad buyers and loads nothing in the game. Production's own release has no such file; since 24 December 2026 the hosting
account redirects production's `/ads.txt` to the same list, outside this repository.

## Turn it off

Remove the `loadBreaks` call in `App.start`, or open the site without `?ads=preview`.
