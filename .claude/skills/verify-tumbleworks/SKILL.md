---
name: verify-tumbleworks
description: Drive Tumbleworks (Funnel Sort, Loop Sort, Tube Sort), its village progression and Workshop in a real phone-sized browser. Prove gameplay, navigation, HUD, picker or rendering changes with real touches, screenshots, state and stored progress. Use before claiming a gameplay or UI change works or to reproduce a player report.
---

# Verify Tumbleworks

Tumbleworks is a phone-first browser game: a Three.js canvas (the toy) under a slim DOM HUD. The player's phone is about 375x690 CSS px held upright; that is the default viewport here. The repo's rules live in `AGENTS.md`; the feature map in [`features/README.md`](features/README.md) lists what to drive.

Every production film uses `VillageCinematic`, with continuous authored motion
and path-length timing. Each film ends in its own village. Force and torque
certificates belong to offline research. See [World and Workshop checks](integration.md).

Everything runs through Docker Compose from the repository root. The dev server (`dev` service, port 5180) serves the working tree through Vite. Journeys run in the repo's Playwright container (`e2e` profile), which reaches the server as `http://game-server:5180` and renders with SwiftShader.

## Launch

```sh
RUN_ID="verify-$(date -u +%Y%m%dT%H%M%S)-$$"
.claude/skills/verify-tumbleworks/scripts/launch.sh "$RUN_ID"
```

- A second checkout or worktree needs its own server: export `COMPOSE_PROJECT_NAME` and a free `TUMBLEWORKS_PORT` before launch, doctor, every journey and cleanup. With the default project name the scripts would reuse a container that serves the other checkout.
- Keep this unique run ID for launch, doctor, every journey and cleanup. Use only letters, digits, underscores and hyphens. Launch refuses an existing lease with the same ID.
- If the `dev` service is already running, the script reuses it. The owner usually leaves it up for their phone. Reuse grants no authority to stop it.
- If it isn't, the script runs `docker compose up -d --build dev`. Under a lock, it records the exact container ID and whether this run started it in `output/current/verify/.sessions/<run>`; reusers also receive a lease.
- It is ready when `http://localhost:5180/` answers. Usable means a browser reaches a board, which `doctor` checks next.
- Each journey opens a fresh browser context. Late campaign journeys seed only the completed IDs from earlier rounds. Workshop journeys seed only the campaign IDs needed for the project milestone. Inspect `fixture.json` for the exact IDs. Fresh-save journeys such as `doctor`, `picker` and `map` start with empty storage. Normal campaign entry goes through an enabled village stop and its level menu. Bank `?try=` links open their puzzle directly.

## Doctor

```sh
RUN_ID="$RUN_ID" .claude/skills/verify-tumbleworks/scripts/doctor.sh
```

This check is read-only. It confirms:

- the service is running, serves this checkout, and its port (5180 or `TUMBLEWORKS_PORT`) answers 200;
- which commit, branch and how many changed files are being served (Vite serves uncommitted edits);
- a real browser boot reaches the map, its first stop opens a playable board, the boot message clears, and the level menu lists exactly the first round’s three puzzles.

Run it first, and again whenever a journey fails strangely. A boot over 90 s usually means another heavy browser run is sharing the CPU.

## Drive

```sh
.claude/skills/verify-tumbleworks/scripts/tw.sh <journey> [level] --run "$RUN_ID" [--desktop]
```

The script runs `tw.ts` in the Playwright container. The project doesn't install `tsx`, so `npx` fetches the pinned version once into `output/.npm-cache` (git-ignored), where the throwaway container keeps it for later runs.

`level` is a stable ID (`board-31`, `loop-41`, `tube-1`) or a 1-based campaign number. A bank board outside the campaign, such as `loop-201`, `loop-202` or `tube-201`, opens through the game's development route `/?try=<id>`. Use the same `--run <id>` for every journey of one verification, so the evidence lands in one folder. Campaign membership comes from `PLAY_ORDER`, never the numeric suffix of an ID.

Use a stable ID with `--workshop` on `win`, `jam`, `controls` or `render`, for example `win board-212 --workshop --run "$RUN_ID"`. Run `workshop board-212 --run "$RUN_ID"` to enter through the footer and chooser. The footer button `#world-workshop` is the only way in; the hammer on the building is a 3D sign without a tap target. Use [`workshop-projects.spec.ts`](../../../tests/e2e/workshop-projects.spec.ts) to prove unlocking through play and reward persistence. A fixture only establishes the prerequisite for ordinary project gameplay.

| Journey | Proves |
| --- | --- |
| `doctor` | Normal boot shows the map, a stop opens gameplay, and the menu shows that stop’s three puzzles. |
| `win <level>` | The authored touch order wins and the expected ending appears. Completion survives reload as a completed campaign or trial row, or a Workshop chooser badge. |
| `jam <level>` | An authored losing order shows the jam card and calls attention to Undo. Undo returns to playing. Use a stored Funnel Sort, Loop Sort or Tube Sort variety jam order. |
| `controls <level>` | A real action changes the full game fingerprint; Undo restores the precise pre-action state and Restart restores the initial state. Also Hint, a mouse-held ×3 and Sound. |
| `picker` | Three round rows, Settings and help, pattern legend, English/French switch, and opening a level by touch. |
| `map` | Real touches complete all three games at the first stop, build it, unlock the next stop, persist through reload and require a map tap to enter that next stop. The paused puzzle does not advance on the map. |
| `workshop <level>` | The map footer opens the complete exported chooser, a real touch opens the exact Workshop ID/source, and the level menu returns to the chooser, then Back to the village returns to the map without changing campaign stops. |
| `render <level>` | A settled scene census: draw calls, triangles, shader programs and pixel ratio after up to three taps, settling after each. This is not a busy-frame or performance measurement. |
| `continue` | The 240-level save opens on Windward Ridge, Play next level enters level 241, its win and every older result survive reload, and level 242 comes next. |
| `gold <level>` | With every stop built and one level short of gold, a touch on that island in the valley and on `Gold 88/90` replays exactly that level. The win returns to the same island with its new gold stored. |
| `jar` | The marble jar's count, an unearned finish refused by touch, and the chosen finish kept through reload. |
| `payoff board-31` | Real touches followed by captures of left/right/middle landings and the completed box's departure. |

How the driver plays:

- **Input.** Board taps are `page.touchscreen.tap` at points from `app.debugTargets()`, the game's own projection of `supply<n>` (Funnel crates), `lane<n>` (Loop lorries) and `tube<n>` (tubes). HUD controls go through `getByRole('button', { name })`: `Restart`, `Undo`, `Hint`, `Fast forward ×3 (hold)`, `Fast forward ×5 (hold)`, `Sound`. The win sheet's button is `#win-next` (`Play next`, `Build`, `Back to village`, `Back to workshop`) and the jam card's are `#card-restart` and `#card-action` (Undo). The level pill is `#levels-toggle` and a level row is `.chip[data-level="<0-based index>"]`. `#menu-settings` opens settings and `#menu-back` returns to the rows.
- **Map CTA.** `.wv-play` is `▶ Play next level` / `▶ Jouer le niveau suivant` and resumes the campaign frontier. Completed-location Film is secondary while puzzles remain, with accessible name `Film · Watch your machine`. When the whole campaign is complete, `.wv-gold` replaces Play until the island in view holds all its gold; then Film (`▶ Watch your machine`) is the sole action. `tw continue` taps Play and `tw gold` taps the gold button; `tw map` uses the stop buttons.
- **Clock.** The journeys set `app.manualClock` and move time with `app.advance()`, the same path a display frame takes, because software frames take about a quarter of a second. Input is never faked: no journey calls `activate()` or edits rule state.
- **Winning and losing orders** come from `tests/witnesses.ts` and `tests/variety-witnesses.ts` (Funnel and Loop), Tube solutions in `src/puzzles/{levels,variety-boards}.ts`, and the two Tube variety jam paths in `tests/puzzles/tube-variety-fixtures.ts`. That is the same data the browser specs use.

For a journey the script doesn't have, write it in the same style in `tw.ts` and add it to the feature map. Don't drive the app through internal setters.

## Evidence

Each journey writes to `output/current/verify/<run>/<journey>[-level][-desktop]/`:

- numbered screenshots of the whole phone screen, one after each action that matters;
- `steps.jsonl`, the inspected state (`debugState()`) and full game fingerprint captured with each screenshot;
- `result.json`, with `evidenceKind`, `ok` and every failed check;
- `render.json` for the `render` journey, labelled `settled-scene-census`, including `busy` and `settling` at capture.
- `source.json` with the command, start time, URL, Git head/branch and working-tree status. Vite serves dirty files too; keep the product owner's source hashes or snapshot when comparing builds.

A repeated journey in the same run gets an `-attempt-2` (then 3, etc.) directory; earlier screenshots, verdicts and failures remain intact. `source.json` records the start state, so edits during a journey still invalidate it.

The console prints one `PASS` or `FAIL` line per check, then the folder. The exit code is non-zero on any failure.

Proof standards:

- Drive the real user path. Capture the action and the resulting state, not only the final screen.
- Check the side effect a player relies on, such as stored completion surviving a reload.
- The controls journey restarts with the manual clock stopped, records the fingerprint just before the accepted action, proves a change before any tick, lets the motion settle, then reads Undo immediately without advancing another tick. Restart is compared against the original tick-zero fingerprint. The fingerprints cover Funnel Sort physics, rules and machine control, Loop Sort rules and machine control, and the full Tube Sort rule state.
- Report a journey that could not run (no authored order or an unknown board ID) as not verified, not as passed through another route. Known bank boards outside the campaign use `/?try=<id>`; exported Workshop levels require `--workshop` and their own source. Workshop wins check Back to workshop, unchanged campaign completion, saved completion and `.wv-workshop-check` in the chooser after reload. The level menu shows one round in campaign gameplay and a single row in a Workshop puzzle or standalone trial. On a completed row check `.chip.completed` and stored ID. The visible ✓ is only on an inactive completed row.
- To show the owner a visual change, put the screenshots side by side. The owner is colour-blind and judges containers by their patterns: say which pattern and colour each container shows.
- Browser timings here measure SwiftShader, not a phone. For frame cost, use the tools under "Rendering cost" in `docs/verification.md`.
- World rendering uses [`world-performance.spec.ts`](../../../tests/e2e/world-performance.spec.ts). Use a serial, single-worker run with raw JSON reporting (`PLAYWRIGHT_JSON_OUTPUT_FILE`, `--reporter=list,json`) and the [versioned summarizer](../../../scripts/summarize-world-measurements.mjs). Record the source and harness revision. Keep film draws, hidden game work and workload guards visible in the report. See [`integration.md`](integration.md) for the current world checks.

## Cleanup

```sh
.claude/skills/verify-tumbleworks/scripts/cleanup.sh "$RUN_ID"
```

- Cleanup requires the same run ID used by launch. It removes only that run's lease. It stops a container only if this run started it, its exact ID still matches the running dev container, and no other run has a lease for it.
- A reused server, a replacement container and an unknown run are left running. If the starting run cleans up while another run still has a lease, it leaves the server running; ownership is not transferred to the reuser, so the final reuser also leaves it running. Preserve that server for its owner to manage.
- If launch times out after recording a lease, keep its run ID for cleanup. Never remove another run's marker or stop a container by service or process name to compensate.
- Journey containers run with `--rm`, so they remove themselves.
- It never deletes `output/current/verify/<run>/`, never touches the owner's snapshot preview on port 5181, and never kills by process name.

## Isolation and limits

- Journeys run in fresh browser contexts, so they never touch the owner's own browser or phone progress.
- Run journeys serially and coordinate the browser slot with other active threads. Performance measurements must run completely alone; unrelated host load can still invalidate their timing.
- Vite serves the working tree. Freeze runtime/import/style/configuration changes during a journey, including this skill's scripts and `scripts/tsconfig.json`: even a new hidden tsconfig can trigger a full reload. Limit concurrent work to agreed unused tests, Markdown and ignored scratch. An HMR-interrupted journey is invalidated evidence and needs a stable-tree rerun.
- Production builds have no `window.tumbleworks` hook, so these journeys need the dev server. `tests/e2e/smoke.spec.ts` shows the production-safe path, which uses the guide's tap hand.
- The focused release input coverage lives in [`tests/e2e/input-regressions.spec.ts`](../../../tests/e2e/input-regressions.spec.ts): compact menu swipe isolation, same-target slide taps and independent fast-forward holds. It complements these journeys; record its actual run result separately. [Drag](../../../tests/e2e/drag.spec.ts), [overlapping moves](../../../tests/e2e/overlap.spec.ts), [render hygiene](../../../tests/e2e/render-hygiene.spec.ts), [Funnel Sort variants](../../../tests/e2e/funnel-features.spec.ts), [Loop Sort variants](../../../tests/e2e/loop-features.spec.ts) and [Tube Sort roles](../../../tests/e2e/tube-roles.spec.ts) have their own specs.
- No real phone is driven here. For a phone check, link the owner to the dev server on the LAN and ask for a capture.

## Maintenance

When a feature, control, entry screen, save contract or level structure changes, update its recipe in `features/` and the affected driver path. Reuse the focused browser specs for checks they already cover. `/maintain-verification-skill` audits the map against source and the running game.

The normal project typecheck does not include this hidden skill directory. Check its driver explicitly after edits:

```sh
docker compose exec -T dev npx tsc --project .claude/skills/verify-tumbleworks/scripts/tsconfig.json
```

Coordinate with concurrent edits and browser or performance runs. Record the source revision, working-tree state, commands, failures and evidence paths. Each passing run applies to its recorded source.

Preserve the owner's no-clipping rule: actual swept marble/track width must clear geometry, moving supports and earned additions, with intentional contacts explicit. Exposed trim, panes and mechanism floors need real surface separation or one shared surface, including moving handoffs. Keep collision and coplanar-overlap regressions; renderer depth settings must not conceal defective geometry. Inspect complete motion at the upright phone viewport.
