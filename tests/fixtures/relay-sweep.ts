import type { ScreenPoint } from '../../src/engine/contracts';
import type { RelayId } from '../../src/relay/boards';
import { relayActions } from '../../src/relay/rules';
import type { RelayMachine } from '../../src/relay/machine';
import { type Order, read } from '../relay/lines';
import { measure, measureBoxes, newPicture, openRelay, restingBoxesToo, type Rooms } from './relay-stage';

/** What a player may do in the middle of anything. */
export const MEDDLES = ['none', 'undo', 'tip', 'move', 'hint', 'refuse', 'drag', 'astray', 'choose', 'up', 'down', 'sideways', 'back', 'ten', 'late', 'second', 'refill'] as const;
export type Meddle = (typeof MEDDLES)[number];
export interface Sweep { readonly id: RelayId; readonly line: string; readonly pace: number; readonly reduced?: boolean; readonly meddle?: Meddle; readonly every?: number; readonly phase?: number; readonly alphas?: readonly number[]; readonly upTo?: number }

type Opened = ReturnType<typeof openRelay>;
const hints = new Map<string, ReturnType<RelayMachine['hint']>>();
/** Plays a line through the runtime as a player would, meddles every so many ticks from `phase` on, and measures every frame. */
export function sweep({ id, line, pace, reduced = false, meddle = 'none', every = 40, phase = 0, alphas = [0, 0.5, 0.99], upTo = Infinity }: Sweep, into: Rooms): { status: string; frames: number; measured: number; meddles: number; recoveries: number } {
  const { runtime, view, game } = openRelay(id, reduced), orders = read(line), done: Order[] = [];
  const kept = (): number => (game as unknown as { before: readonly unknown[] }).before.length;
  let frames = 0, retaken = false, undone = -1, measured = 0, meddles = 0, next = 0, last = 0, now = '';
  const hint = game.hint.bind(game);
  // The search is the same wherever the marbles are on their way: asked once for every state.
  game.hint = () => { const key = `${id} ${JSON.stringify(game.rack)} ${game.machine.rules.occupancy} ${JSON.stringify(game.machine.rules.state.dockNext)} ${game.machine.rules.funnelCount}`; if (!hints.has(key)) hints.set(key, hint()); return hints.get(key)!; };
  restingBoxesToo(true);
  const look = (): void => { for (const alpha of alphas) {
    runtime.render(alpha, 0); frames++;
    const where = (): string => `${id}${reduced ? ' reduced' : ''} p${pace} ${meddle}/${phase} ${now} tick ${game.steps} a${alpha}:`;
    if (!newPicture(view)) continue;
    measured++;
    measure(view, into, where); measureBoxes(view, into, where); restingBoxesToo(false);
  } };
  const tick = (): void => { runtime.step(); look(); };
  const wait = (ticks: number): void => { for (let i = 0; i < ticks; i++) tick(); };
  const give = (order: Order): boolean => {
    const before = game.actions.length;
    if ('tube' in order) runtime.activate(`tube${order.tube}`); else { const { selected } = runtime as unknown as { selected: number | null }; if (selected !== null && selected !== order.from) runtime.activate(`tube${selected}`); if (selected !== order.from) runtime.activate(`tube${order.from}`); look(); runtime.activate(`tube${order.to}`); }
    look();
    return game.actions.length > before;
  };
  const back = (): void => { if (!runtime.undo()) throw new Error(`${id} ${meddle}/${phase}: nothing to take back at ${game.steps}`); look(); };
  while (game.steps < 60 * 90 && game.steps < upTo && (game.status === 'playing' || game.moving)) {
    const order = orders[next];
    if (order && game.steps - last >= pace) {
      if (!give(order)) throw new Error(`${id} ${meddle}/${phase} refused ${JSON.stringify(order)} at ${game.steps}`);
      done.push(order); next++; last = game.steps;
    }
    if (meddle !== 'none' && game.steps % every === phase && game.status === 'playing') { now = `after ${JSON.stringify(done.at(-1) ?? null)}`; if (!(retaken && game.doomed) && interrupt(meddle, meddles)) meddles++; last = Math.max(last, game.steps - pace + 1); }
    // From a jam on its way, one Undo takes back its tip too. It is tipped again, and then the jam may come.
    while (done.length > kept()) { done.pop(); next--; retaken = true; }
    tick();
  }
  if (upTo === Infinity && (next < orders.length || game.status === 'playing' || game.moving)) throw new Error(`${id} ${meddle}/${phase} never ended: ${game.status} at ${game.steps}, ${orders.length - next} orders left`);
  const result = { status: game.status, frames, measured, meddles, recoveries: Object.values(game.machine.recoveries as unknown as Record<string, number>).reduce((a, b) => a + b, 0) };
  runtime.dispose();
  return result;

  function across({ from, to }: { from: number; to: number }, steps: number, onto: string | null): void {
    const at = runtime.targets(), a = at[`tube${from}`]!, b = at[`tube${to}`]!;
    runtime.press(`tube${from}`);
    if (!runtime.drag.start(`tube${from}`, a)) throw new Error(`${id} ${meddle}/${phase}: no drag from ${from} at ${game.steps}`);
    for (let i = 1; i <= steps && game.status === 'playing'; i++) { runtime.drag.move({ x: a.x + (b.x - a.x) * i / steps, y: a.y - 24 * Math.sin(i / steps * Math.PI) }, null); tick(); }
    runtime.drag.end(onto); look();
  }
  function interrupt(kind: Meddle, turn: number): boolean {
    const legal = relayActions(game.rackDef, game.rack), moves = legal.filter((action) => action.type === 'move'), crates = legal.filter((action) => action.type === 'tip'), held = 2 + turn % 11;
    switch (kind) {
      case 'undo': { const order = done.at(-1); if (!order || !game.canUndo || undone === done.length) return false; undone = done.length; back(); wait(held); if (!give(order)) throw new Error(`refused ${JSON.stringify(order)} after undo`); return true; }
      case 'tip': { const crate = crates[turn % Math.max(1, crates.length)]; if (!crate) return false; give({ tube: crate.tube }); wait(held + 14 * (turn % 3)); back(); return true; }
      // A tip taken back long after: boxes it has filled have left by then, and others have come up.
      case 'late': { const crate = crates[turn % Math.max(1, crates.length)]; if (!crate || game.rack.tubes.flat().length <= 6) return false; give({ tube: crate.tube }); for (let ticks = 90 + turn * 67 % 420; ticks > 0 && game.status === 'playing'; ticks--) tick(); back(); wait(held); return true; }
      case 'move': { const move = moves[turn * 7 % Math.max(1, moves.length)]; if (!move || !give(move)) return false; wait(held); back(); return true; }
      case 'hint': runtime.hint(); look(); return true;
      case 'refuse': { const from = game.rack.tubes.findIndex((tube, at) => tube.length > 0 && !game.closed(at)); if (from < 0) return false; const to = [0, 1, 2, 3, 4, 5].find((at) => at !== from && !game.closed(at) && !moves.some((move) => move.from === from && move.to === at)); if (to === undefined) return false; runtime.activate(`tube${from}`); wait(held); runtime.activate(`tube${to}`); look(); return true; }
      case 'choose': { const from = [0, 1, 2, 3, 4, 5].map((at) => (at + turn) % 6).find((at) => game.rack.tubes[at]!.length > 0 && !game.closed(at)); if (from === undefined) return false; runtime.activate(`tube${from}`); wait(held); runtime.activate(`tube${from}`); return true; }
      case 'up': case 'down': case 'sideways': case 'back': {
        const open = [0, 1, 2, 3, 4, 5].map((at) => (at + turn) % 6).find((at) => game.rack.tubes[at]!.length > 0 && !game.closed(at));
        if (open === undefined) return false;
        const from = `tube${open}`, a = runtime.targets()[from]!, far = [55, 110, 30, 190, 350][turn % 5]!, side = turn % 2 ? 1 : -1;
        const [dx, dy] = kind === 'up' ? [0, -far] : kind === 'down' ? [0, far] : [side * far, 0], to = (t: number): ScreenPoint => ({ x: a.x + dx * t, y: a.y + dy * t });
        runtime.press(from);
        if (!runtime.drag.start(from, a)) return false;
        wait(turn % 6);
        // In one jerk, or drawn along.
        const steps = turn % 3 ? 1 + turn % 7 : 1;
        for (let i = 1; i <= steps; i++) { runtime.drag.move(to(i / steps), null); if (steps > 1) tick(); }
        wait(1 + turn % 8);
        if (kind === 'back') { for (let i = 1; i <= steps; i++) { runtime.drag.move(to(1 - i / steps), from); tick(); } wait(turn % 4); runtime.drag.end(from); }
        else runtime.drag.end(null);
        look();
        return true;
      }
      // A drag, and another from the same tube, or from the one it went to, while the first group is on its way.
      case 'second': {
        const first = moves[turn * 5 % Math.max(1, moves.length)], from = kept();
        if (!first) return false;
        across(first, 2 + turn % 9, `tube${first.to}`);
        wait(turn * 3 % 26);
        const again = relayActions(game.rackDef, game.rack).filter((each) => each.type === 'move').filter((each) => each.from === (turn % 3 ? first.from : first.to)), next = again[turn % Math.max(1, again.length)];
        if (next && game.status === 'playing') across(next, 1 + turn * 5 % 17, turn % 5 ? `tube${next.to}` : null);
        wait(held + 4 * (turn % 6));
        while (kept() > from) back();
        return true;
      }
      // Every crate that is ready, and at once a group into the tube of the last: it still stands there, waiting for the others.
      case 'refill': {
        const from = kept();
        if (!crates.length) return false;
        for (const crate of crates.slice(0, 2)) if (game.status === 'playing') { give({ tube: crate.tube }); wait(turn % 4); }
        for (const crate of crates.slice(0, 2).reverse()) { const into = relayActions(game.rackDef, game.rack).find((each) => each.type === 'move' && each.to === crate.tube); if (into) { give(into as Order); wait(turn % 7); } }
        for (let ticks = held + 17 * (turn % 5); ticks > 0 && game.status === 'playing'; ticks--) tick();
        while (kept() > from) back();
        return true;
      }
      // Straight across to a tube that takes it, let go in one of the ticks in which the last marble comes out of its tube.
      case 'ten': {
        const move = moves[turn * 5 % Math.max(1, moves.length)];
        if (!move) return false;
        const at = runtime.targets(), a = at[`tube${move.from}`]!, b = at[`tube${move.to}`]!;
        if (!runtime.drag.start(`tube${move.from}`, a)) return false;
        for (let i = 1; i <= 8 + turn % 9; i++) { const t = Math.min(1, i / 10); runtime.drag.move({ x: a.x + (b.x - a.x) * t, y: a.y }, null); tick(); }
        runtime.drag.end(`tube${move.to}`); look(); wait(held + 5 * (turn % 5));
        back();
        return true;
      }
      default: {
        const move = moves[turn * 5 % Math.max(1, moves.length)];
        if (!move) return false;
        const at = runtime.targets(), a = at[`tube${move.from}`]!, onto = at[`tube${move.to}`]!, b = { x: onto.x, y: onto.y + [0, -70, 70, -35][turn % 4]! };
        runtime.press(`tube${move.from}`);
        if (!runtime.drag.start(`tube${move.from}`, a)) return false;
        const steps = 3 + turn % 9;
        for (let i = 1; i <= steps; i++) { const t = i / steps, point: ScreenPoint = { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t - 40 * Math.sin(t * Math.PI) }; runtime.drag.move(point, t < 0.5 ? `tube${move.from}` : `tube${move.to}`); tick(); }
        if (kind === 'astray') { if (turn % 2) runtime.drag.cancel(); else runtime.drag.end(null); look(); return true; }
        runtime.drag.end(`tube${move.to}`); look(); wait(held + 6 * (turn % 4));
        back();
        return true;
      }
    }
  }
}
export type { Opened };
