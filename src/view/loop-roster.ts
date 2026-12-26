import { bedSpans, sharePercent } from '../loop/layout';
import type { LoopMachine } from '../loop/machine';
import { type LanePlacement, placeLane, ROSTER, type Rect, rosterChips, rosterLayout, type RosterLayout } from '../loop/roster-layout';
import type { Color } from '../sim/types';
import { COLORS, cargoInk, drawSymbol } from './art';

const INK = '#202335', IVORY = '#fff9ee';
const icons = new Map<string, string>();
/** A container pattern as an image, drawn by the same code as every other pattern in the game. */
function pattern(color: Color, ink: string): string {
  const key = `${color}:${ink}`;
  let url = icons.get(key);
  if (!url) {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 64;
    const context = canvas.getContext('2d');
    if (!context) return '';
    context.fillStyle = ink;
    drawSymbol(context, color, 32, 32, 26);
    url = canvas.toDataURL();
    icons.set(key, url);
  }
  return url;
}

// Neutral cargo needs an edge against both the ivory current card and its dark rail.
const cargoEdge = (color: Color): string => color === 'white' ? `inset 0 0 0 1px ${INK}`
  : color === 'black' ? `inset 0 0 0 1px ${COLORS.black.light}` : '0 0 #0000';

/** A card changing size carries its cab, cargo and numbers on one clock: every frame in between then blends two readable layouts. */
const RESIZE = '0.3s ease 0.1s', RESIZE_MS = 400;
const STYLE = `
.lr { position: fixed; inset: 0; pointer-events: none; font-family: Fredoka, "Trebuchet MS", sans-serif; }
.lr-backplate { position: absolute; pointer-events: none; box-sizing: border-box; border-radius: 13px;
  background: #262c45; border: 2px solid #e9c181; box-shadow: inset 0 3px 5px rgb(6 9 24 / 0.6), 0 3px 0 #a87b45, 0 6px 10px rgb(10 16 30 / 0.35); }
.lr-tag, .lr-pin { position: absolute; width: 18px; height: 18px; border-radius: 50%; background: ${IVORY}; color: ${INK}; display: grid; place-items: center; font-weight: 600; font-size: 12px; line-height: 1; }
.lr-pin { transform: translate(-50%, -50%); box-shadow: 0 1px 3px rgb(0 0 0 / 0.45); }
.lr-card { position: absolute; display: flex; gap: 3px; padding: 3px 4px 2px 3px; border-radius: 11px 8px 8px 11px; box-sizing: border-box; transition: left 0.36s cubic-bezier(0.2, 0.9, 0.3, 1) 0.1s, width ${RESIZE}, opacity 0.2s ease; }
.lr-card.now { background: linear-gradient(#fffdf7, #fbf0da 62%, #ecdab8); color: ${INK}; box-shadow: inset 0 1.5px 0 #fff, inset 0 -1px 0 #d3b988, 0 3px 0 #a9865a, 0 6px 8px rgb(4 8 20 / 0.5); }
.lr-card.waiting { background: linear-gradient(#141a30, #1b2239); box-shadow: inset 0 0 0 1px #434d72; color: #eef2f5; }
.lr-card.leaving { opacity: 0; }
.lr-card.off { opacity: 1; z-index: 2; animation: lr-off 0.5s linear forwards; }
@keyframes lr-off { 0% { transform: none; animation-timing-function: cubic-bezier(0.2, 0.8, 0.4, 1); } 28% { transform: translateX(7px) scaleX(0.97); animation-timing-function: cubic-bezier(0.6, 0, 1, 0.7); } 85% { opacity: 1; } 100% { transform: translateX(calc(-100% - 40px)); opacity: 0; } }
.lr-card.pouring { outline: 2px solid #ffd98a; outline-offset: 1px; animation: lr-pour 0.34s ease-out; }
@keyframes lr-pour { 25% { transform: translateX(-5px) rotate(-0.8deg); } 60% { transform: translateX(2px) rotate(0.4deg); } }
.lr-cab { flex: none; position: relative; border-radius: 8px 3px 3px 8px; display: grid; place-items: center; transition: width ${RESIZE}; }
.lr-cab, .lr-fill:not(.free) { box-shadow: var(--edge, 0 0 #0000), inset 0 2px 0 rgb(255 255 255 / 0.3), inset 0 -3px 0 rgb(10 10 40 / 0.24); }
.lr-cab img { width: 76%; aspect-ratio: 1; object-fit: contain; }
.lr-card.now .lr-cab::after { content: ""; position: absolute; left: 1px; right: 0; bottom: -7px; height: 10px; background: radial-gradient(circle at 26% 50%, #bccbdc 1.6px, #20243a 2px 4.4px, transparent 4.9px), radial-gradient(circle at 76% 50%, #bccbdc 1.6px, #20243a 2px 4.4px, transparent 4.9px); }
.lr-load { flex: 1; min-width: 0; display: flex; flex-direction: column; }
.lr-rail { flex: none; background: #10182e; border-radius: 6px; padding: 2px; box-shadow: inset 0 2px 3px rgb(0 0 0 / 0.55), 0 1px 0 rgb(255 255 255 / 0.5); display: flex; gap: ${ROSTER.stretchGap}px; }
.lr-fill { flex: 1 1 0; min-width: 0; box-sizing: border-box; border-radius: 4px; display: grid; place-items: center; transition: flex-grow var(--clock, 0.18s linear); overflow: hidden; }
.lr-fill img { width: var(--pattern); height: var(--pattern); max-width: 100%; object-fit: contain; }
.lr-fill.free { border: 1.5px dashed #8fa3b5; }
.lr-numbers { display: flex; gap: ${ROSTER.stretchGap}px; padding: 0 2px; }
.lr-number { flex: 1 1 0; min-width: 0; box-sizing: border-box; text-align: center; white-space: nowrap; font-weight: 600; transition: flex-grow var(--clock, 0.18s linear); }
.lr-number small { font-size: 0.68em; font-weight: 500; opacity: 0.8; }
.lr-number.free { opacity: 0.75; }
.lr-state { position: absolute; right: 7px; top: 6px; width: 12px; height: 12px; }
.lr-fold { position: absolute; display: grid; place-items: center; border-radius: 9px; background: #171e35; box-shadow: inset 0 0 0 1px #434d72; color: #eef2f5; font-weight: 600; font-size: 12px; transition: left 0.3s ease; }
.lr-delivered { position:absolute; box-sizing:border-box; border-radius:9px; background:#171e35; box-shadow:inset 0 2px 4px #0a0f22; display:flex; align-items:center; justify-content:space-around; }
.lr-delivered::before { content:''; position:absolute; inset:50% 5% auto; border-top:2px solid #aa8a57; }
.lr-medal { position:relative; display:grid; place-items:center; border-radius:50%; border:2px solid #ecce91; box-sizing:border-box; color:#fff6db; box-shadow:0 2px 1px #122630; }
.lr-medal img { width:74%; height:74%; }
.lr-peek { position: absolute; display: flex; flex-direction: column; gap: 4px; padding: 6px; border-radius: 11px; background: #0d1b2e; box-shadow: 0 4px 14px rgb(0 0 0 / 0.5); }
.lr-peek .lr-card { position: relative; }
.lr-latch { position:absolute; right:5px; top:12px; width:20px; height:21px; border-radius:3px; background:#fff7e5; border:2px solid #20363b; box-sizing:border-box; }
.lr-latch::before { content:''; position:absolute; width:10px; height:8px; border:2px solid #20363b; border-bottom:0; border-radius:7px 7px 0 0; left:3px; top:-9px; box-sizing:border-box; }
.lr-latch b { position:absolute; right:-4px; top:-11px; min-width:12px; height:12px; line-height:12px; font-size:11px; text-align:center; border-radius:50%; color:#20363b; background:#fff7e5; }
.lr-latch img { width:16px; height:16px; }
.lr-link { position:absolute; right:5px; bottom:4px; height:16px; padding:0 3px; box-sizing:border-box; border-radius:3px; background:#20243a; color:#fff7e5; display:flex; align-items:center; gap:2px; }
.lr-link svg { width:10px; height:10px; }
.lr-link b { font-size:11px; font-weight:600; line-height:16px; }
@media (prefers-reduced-motion: reduce) { .lr-backplate, .lr-tag, .lr-card, .lr-cab, .lr-fill, .lr-number, .lr-fold { transition: none; animation: none; } .lr-card:is(.off, .pouring) { animation: none; } .lr-card.off { opacity: 0; } }
`;

/** Two interlocking links, ivory on the dark chip: readable by shape in grayscale. */
const CHAIN = '<svg viewBox="0 0 12 12" fill="none" stroke="#fff7e5" stroke-width="1.6" aria-hidden="true"><rect x="0.8" y="3.5" width="6.5" height="5" rx="2.5"/><rect x="4.7" y="3.5" width="6.5" height="5" rx="2.5"/></svg>';

interface Stretch { readonly color: Color | null; readonly units: number }
interface Lorry { readonly chip: boolean; readonly capacity: number; readonly latchColor: Color | null; readonly latchLane: number | null; readonly linkLane: number | null; readonly truck: number; readonly finalColor: Color; readonly stretches: readonly Stretch[]; readonly state: 'pouring' | 'waiting' | null }
interface CardView { readonly element: HTMLElement; readonly cab: HTMLElement; readonly rail: HTMLElement; readonly numbers: HTMLElement; signature: string; truckKey: string; width: number; resized: number }
export interface RosterPick { readonly lane: number; readonly kind: 'now' | 'waiting' | 'more' }
/** Ivory with a dark edge, so both marks read on the dark free room and on a cargo colour alike. */
const CHEVRONS = 'data:image/svg+xml,' + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 12 12"><g fill="none" stroke="${INK}" stroke-width="4"><path d="M2 2l4 4-4 4M6.5 2l4 4-4 4"/></g><path fill="none" stroke="#fff4d9" stroke-width="2" d="M2 2l4 4-4 4M6.5 2l4 4-4 4"/></svg>`);
const PAUSE = 'data:image/svg+xml,' + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 12 12"><path fill="#fff4d9" stroke="${INK}" d="M2.5 1.5h2.5v9H2.5zM7 1.5h2.5v9H7z"/></svg>`);

/** The lorry cards under the toy: one row per lane, each lorry a card heading left with the next one following it. */
export class LoopRoster {
  private readonly element = document.createElement('div');
  private readonly backplate = document.createElement('div');
  private readonly style = document.createElement('style');
  private readonly cards = new Map<string, CardView>();
  private readonly tags: HTMLElement[] = [];
  private readonly deliveries: HTMLElement[] = [];
  private readonly folds: HTMLElement[] = [];
  private readonly pins: HTMLElement[] = [];
  private readonly levelLines: number[][];
  /** Which lorries keep a latch/link chip slot, by board identity: [lane][original truck index]. */
  private readonly levelChips: boolean[][];
  private layoutNow: RosterLayout;
  private key = '';
  private peek: { lane: number; element: HTMLElement } | null = null;

  constructor(private readonly machine: LoopMachine) {
    this.element.className = 'lr';
    this.element.setAttribute('aria-hidden', 'true');
    this.backplate.className = 'lr-backplate';
    this.element.append(this.backplate);
    this.style.textContent = STYLE;
    document.head.append(this.style);
    document.body.insertBefore(this.element, document.getElementById('hud'));
    // The level's own shape sets the sizes, so they hold still for the whole level.
    this.levelLines = machine.board.lanes.map((line) => line.map((truck) => truck.segments.length + (truck.segments.reduce((sum, s) => sum + s.count, 0) < (truck.capacity ?? machine.board.truckCapacity) ? 1 : 0)));
    this.levelChips = rosterChips(machine.board);
    this.layoutNow = rosterLayout(this.levelLines, window.innerWidth, window.innerHeight, this.levelChips);
    machine.board.lanes.forEach((_, lane) => {
      const tag = document.createElement('span');
      tag.className = 'lr-tag'; tag.textContent = String(lane + 1);
      const fold = document.createElement('span');
      fold.className = 'lr-fold'; fold.hidden = true;
      const pin = document.createElement('span');
      pin.className = 'lr-pin'; pin.textContent = String(lane + 1);
      this.tags.push(tag); this.folds.push(fold); this.pins.push(pin);
      this.element.append(tag, fold, pin);
    });
  }

  /** Sizes everything for the viewport and answers with the rectangle the toy may fill. */
  layout(width: number, height: number): Rect {
    this.layoutNow = rosterLayout(this.levelLines, width, height, this.levelChips);
    const { panel } = this.layoutNow;
    const lip = ROSTER.seam / 2;
    Object.assign(this.backplate.style, {
      left: `${panel.x + 2}px`, top: `${panel.y - lip}px`,
      width: `${panel.width - 4}px`, height: `${panel.height + 2 * lip}px`,
    });
    this.key = '';
    this.closePeek();
    this.sync();
    // Toasts float above the cards rather than over them.
    if (this.layoutNow.wide) document.documentElement.style.removeProperty('--toast-bottom');
    else document.documentElement.style.setProperty('--toast-bottom', `${height - this.layoutNow.panel.y + 6}px`);
    return this.layoutNow.toy;
  }

  /** Marks each lane's lorry on the toy with the number of its row of cards. */
  placePins(at: (lane: number) => { x: number; y: number }): void {
    this.pins.forEach((pin, lane) => { const point = at(lane); pin.style.left = `${point.x}px`; pin.style.top = `${point.y}px`; });
  }

  private readLines(trucks = this.machine.readTrucks()): Lorry[][] {
    return this.machine.board.lanes.map((_, lane) => {
      const front = this.machine.rules.front(lane);
      const inLane = trucks.filter((truck) => truck.lane === lane);
      const docked = inLane.find((truck) => truck.index === front?.index);
      const waiting = inLane.filter((truck) => truck.queueSlot !== null && truck !== docked).sort((a, b) => a.queueSlot! - b.queueSlot!);
      return [...(docked ? [docked] : []), ...waiting].map((truck): Lorry => {
        const capacity = truck.capacity;
        const stretches: Stretch[] = [...truck.blocks].reverse().filter((block) => block.units > 0).map((block) => ({ color: block.color, units: block.units }));
        const load = stretches.reduce((sum, stretch) => sum + stretch.units, 0);
        if (load < capacity) stretches.push({ color: null, units: capacity - load });
        const linkLane = truck.coupledWith ? this.machine.truckReference(truck.coupledWith)?.lane ?? null : null;
        return { chip: this.levelChips[lane]?.[truck.index] ?? false, capacity, latchColor: truck.latchColor, latchLane: truck.latchLane, linkLane, truck: truck.index, finalColor: truck.finalColor, stretches, state: truck === docked ? truck.unloading : null };
      });
    });
  }

  /** After an undo or a jump: every card is laid out afresh, so none is still driving off, or sliding back, over the lorry that returned. */
  settle(): void {
    for (const card of this.element.querySelectorAll('.lr-card')) card.remove();
    this.cards.clear();
    this.key = '';
  }

  sync(trucks?: ReturnType<LoopMachine['readTrucks']>): void {
    const finished = this.machine.rules.status === 'won';
    if (finished) {
      if (this.key !== 'delivered') this.showDeliveries();
      return;
    }
    if (this.deliveries.length) this.clearDeliveries();
    const lines = this.readLines(trucks);
    const key = JSON.stringify(lines);
    if (key === this.key) return;
    this.key = key;
    const layout = this.layoutNow;
    const live = new Set<string>();
    lines.forEach((line, lane) => {
      const y = layout.panel.y + lane * (layout.rowHeight + ROSTER.rowGap);
      const tag = this.tags[lane]!;
      tag.style.left = `${layout.panel.x + ROSTER.margin - 3}px`;
      tag.style.top = `${y + (layout.rowHeight - 18) / 2}px`;
      const placed = this.place(line);
      this.placeCards(lane, line, placed, y, live);
      const fold = this.folds[lane]!;
      fold.hidden = placed.foldedFrom === null;
      if (placed.foldedFrom !== null) {
        const left = layout.panel.x + ROSTER.margin + ROSTER.tag;
        fold.textContent = `+${line.length - placed.foldedFrom}`;
        fold.dataset['lane'] = String(lane);
        Object.assign(fold.style, { left: `${left + placed.foldX}px`, top: `${y}px`, width: `${ROSTER.foldWidth}px`, height: `${layout.rowHeight}px` });
      }
    });
    for (const [id, view] of this.cards) {
      if (live.has(id)) continue;
      this.cards.delete(id);
      const { lane, truck, kind } = view.element.dataset, front = this.machine.rules.front(Number(lane));
      view.element.classList.remove('pouring');
      view.element.classList.add('leaving');
      if (kind === 'now' && (!front || front.index > Number(truck))) {
        // The finished lorry's card fills to the brim, rocks back and drives off cab first; the row rolls up behind it.
        const done = this.machine.board.lanes[Number(lane)]![Number(truck)]!, capacity = done.capacity ?? this.machine.board.truckCapacity;
        const finalColor = done.segments.at(-1)!.color;
        this.paint(view, { chip: false, capacity, latchColor: null, latchLane: null, linkLane: null, truck: Number(truck), finalColor, stretches: [{ color: finalColor, units: capacity }], state: null }, Number.parseFloat(view.element.style.width), 'now', 0);
        view.element.classList.add('off');
      }
      window.setTimeout(() => view.element.remove(), 520);
    }
    if (this.peek) { const lane = this.peek.lane; this.closePeek(); if (this.place(lines[lane]!).foldedFrom !== null) this.openPeek(lane, lines[lane]!); }
  }

  /** One lane's cards as the layout places them, each with its own capacity and chip slot. */
  private place(line: readonly Lorry[]): LanePlacement {
    return placeLane(line.map((lorry) => lorry.stretches.length), this.layoutNow,
      line.map((lorry) => lorry.capacity / this.machine.board.truckCapacity), line.map((lorry) => lorry.chip));
  }

  private clearDeliveries(): void {
    for (const row of this.deliveries) row.remove();
    this.deliveries.length = 0;
  }

  private showDeliveries(): void {
    this.key = 'delivered';
    this.closePeek();
    this.clearDeliveries();
    this.element.querySelectorAll('.lr-card').forEach(card => card.remove());
    this.cards.clear();
    const { panel, rowHeight, cardsWidth } = this.layoutNow;
    const size = Math.min(36, rowHeight - 8);
    const slots = Math.max(1, Math.floor(cardsWidth / (size + 6)));
    this.machine.board.lanes.forEach((line, lane) => {
      this.folds[lane]!.hidden = true;
      const y = panel.y + lane * (rowHeight + ROSTER.rowGap);
      Object.assign(this.tags[lane]!.style, { left: `${panel.x + ROSTER.margin - 3}px`, top: `${y + (rowHeight - 18) / 2}px` });
      const row = document.createElement('div');
      row.className = 'lr-delivered';
      Object.assign(row.style, { left: `${panel.x + ROSTER.margin + ROSTER.tag}px`, top: `${y + 2}px`, width: `${cardsWidth}px`, height: `${rowHeight - 4}px` });
      line.slice(0, slots).forEach((truck, index) => {
        const medal = document.createElement('span');
        medal.className = 'lr-medal';
        medal.style.width = medal.style.height = `${size}px`;
        const color = truck.segments.at(-1)!.color;
        const folded = index === slots - 1 && line.length > slots;
        medal.style.background = folded ? INK : COLORS[color].base;
        if (folded) medal.textContent = `+${line.length - index}`;
        else {
          const print = document.createElement('img');
          print.alt = '';
          print.src = pattern(color, cargoInk(color));
          medal.append(print);
        }
        row.append(medal);
      });
      this.element.append(row);
      this.deliveries.push(row);
    });
  }

  bow(lane: number, strength: number): void {
    const row = this.deliveries[lane];
    if (row) row.style.transform = strength > 0 ? `translateY(${-3 * strength}px)` : '';
  }

  private placeCards(lane: number, line: readonly Lorry[], placed: LanePlacement, y: number, live: Set<string>): void {
    const layout = this.layoutNow;
    const left = layout.panel.x + ROSTER.margin + ROSTER.tag;
    for (const box of placed.cards) {
      const lorry = line[box.truck]!;
      const id = `${lane}:${lorry.truck}`;
      live.add(id);
      let view = this.cards.get(id);
      if (!view) { view = this.makeCard(); this.cards.set(id, view); this.element.append(view.element); }
      const kind = box.truck === 0 ? 'now' : 'waiting';
      view.element.className = `lr-card ${kind}${lorry.state === 'pouring' ? ' pouring' : ''}`;
      view.element.dataset['lane'] = String(lane);
      view.element.dataset['truck'] = String(lorry.truck);
      view.element.dataset['kind'] = kind;
      view.element.style.left = `${left + box.x}px`;
      view.element.style.top = `${y}px`;
      view.element.style.width = `${box.width}px`;
      view.element.style.height = `${layout.rowHeight}px`;
      this.paint(view, lorry, box.width, kind, box.rule);
    }
  }

  private makeCard(): CardView {
    const element = document.createElement('div');
    const cab = document.createElement('span'); cab.className = 'lr-cab';
    const load = document.createElement('div'); load.className = 'lr-load';
    const rail = document.createElement('div'); rail.className = 'lr-rail';
    const numbers = document.createElement('div'); numbers.className = 'lr-numbers';
    load.append(rail, numbers);
    element.append(cab, load);
    return { element, cab, rail, numbers, signature: '', truckKey: '', width: 0, resized: -Infinity };
  }

  private paint(view: CardView, lorry: Lorry, width: number, kind: 'now' | 'waiting', rule: number): void {
    const layout = this.layoutNow;
    const capacity = lorry.capacity;
    const cab = kind === 'now' ? ROSTER.cabNow : ROSTER.cabWaiting;
    if (view.truckKey !== lorry.finalColor) {
      view.truckKey = lorry.finalColor;
      view.cab.style.background = COLORS[lorry.finalColor].base;
      view.cab.style.setProperty('--edge', cargoEdge(lorry.finalColor));
      view.cab.innerHTML = `<img alt="" src="${pattern(lorry.finalColor, cargoInk(lorry.finalColor))}">`;
    }
    view.cab.style.width = `${cab}px`;
    if (width !== view.width) { view.width = width; view.resized = performance.now(); }
    if (performance.now() - view.resized < RESIZE_MS) view.element.style.setProperty('--clock', RESIZE); else view.element.style.removeProperty('--clock');
    // The rail ends where the bed does; a dark strip behind the chip would read as free room.
    view.rail.style.marginRight = view.numbers.style.marginRight = `${rule}px`;
    const stretches = lorry.stretches;
    const signature = stretches.map((stretch) => stretch.color ?? 'free').join();
    if (signature !== view.signature) {
      view.signature = signature;
      view.rail.replaceChildren(...stretches.map((stretch) => {
        const fill = document.createElement('i');
        fill.className = `lr-fill${stretch.color ? '' : ' free'}`;
        if (stretch.color) { fill.style.background = COLORS[stretch.color].base; fill.style.setProperty('--edge', cargoEdge(stretch.color)); fill.innerHTML = `<img alt="" src="${pattern(stretch.color, cargoInk(stretch.color))}">`; }
        return fill;
      }));
      view.numbers.replaceChildren(...stretches.map((stretch) => {
        const number = document.createElement('b');
        number.className = `lr-number${stretch.color ? '' : ' free'}`;
        return number;
      }));
    }
    const inner = Math.max(0, width - cab - ROSTER.chrome - rule - (stretches.length - 1) * ROSTER.stretchGap);
    const spans = bedSpans(stretches.map((stretch) => stretch.units), capacity, inner, Math.min(ROSTER.stretchLeast, inner / stretches.length));
    stretches.forEach((stretch, index) => {
      const fill = view.rail.children.item(index) as HTMLElement | null;
      const number = view.numbers.children.item(index) as HTMLElement | null;
      if (!fill || !number) return;
      // Shares of the rail, not widths: a card still growing into its place keeps its cargo inside the rail.
      fill.style.flexGrow = `${spans[index]}`;
      fill.style.height = `${layout.fillHeight}px`;
      fill.style.setProperty('--pattern', `${Math.round(layout.fillHeight * 0.76)}px`);
      number.style.flexGrow = `${spans[index]}`;
      number.style.fontSize = `${layout.numberSize}px`;
      number.style.lineHeight = `${layout.numberSize + 2}px`;
      const percent = String(sharePercent(stretch.units, capacity));
      if (number.dataset['percent'] !== percent) { number.dataset['percent'] = percent; number.innerHTML = `${percent}<small>%</small>`; }
    });
    let latch = view.element.querySelector<HTMLElement>('.lr-latch');
    if (lorry.latchColor) {
      if (!latch) { latch = document.createElement('span'); latch.className = 'lr-latch'; view.element.append(latch); }
      latch.innerHTML = `<img alt="" src="${pattern(lorry.latchColor, INK)}"><b>${lorry.latchLane! + 1}</b>`;
    } else latch?.remove();
    // A linked truck's chip names its partner's lane, bottom right: a pouring truck's top right holds its chevrons.
    let link = view.element.querySelector<HTMLElement>('.lr-link');
    if (lorry.linkLane !== null) {
      if (!link) { link = document.createElement('span'); link.className = 'lr-link'; view.element.append(link); }
      link.innerHTML = `${CHAIN}<b>${lorry.linkLane + 1}</b>`;
    } else link?.remove();
    let state = view.element.querySelector<HTMLImageElement>('.lr-state');
    if (lorry.state) {
      if (!state) { state = document.createElement('img'); state.className = 'lr-state'; state.alt = ''; view.element.append(state); }
      state.src = lorry.state === 'pouring' ? CHEVRONS : PAUSE;
    } else state?.remove();
  }

  /** What is under a screen point. The peek panel is on top of everything while it is open. */
  pick(x: number, y: number): RosterPick | null {
    if (this.machine.rules.status === 'won') return null;
    const inside = (element: HTMLElement): boolean => { const r = element.getBoundingClientRect(); return x >= r.left && x <= r.right && y >= r.top && y <= r.bottom; };
    // The panel covers part of the toy: a tap on it only closes it, and must never reach a lorry underneath.
    if (this.peek && inside(this.peek.element)) return { lane: this.peek.lane, kind: 'more' };
    for (const fold of this.folds) if (!fold.hidden && inside(fold)) return { lane: Number(fold.dataset['lane']), kind: 'more' };
    for (const view of this.cards.values()) {
      if (!inside(view.element)) continue;
      return { lane: Number(view.element.dataset['lane']), kind: view.element.dataset['kind'] === 'now' ? 'now' : 'waiting' };
    }
    return null;
  }

  togglePeek(lane: number): void {
    if (this.machine.rules.status === 'won') return;
    const open = this.peek?.lane === lane;
    this.closePeek();
    if (!open) this.openPeek(lane, this.readLines()[lane]!);
  }

  closePeek(): void { this.peek?.element.remove(); this.peek = null; }

  /** The lorries folded behind a lane's "+n" tile, one gesture away, numbers and all. */
  private openPeek(lane: number, line: readonly Lorry[]): void {
    const layout = this.layoutNow;
    const placed = this.place(line);
    if (placed.foldedFrom === null) return;
    const panel = document.createElement('div');
    panel.className = 'lr-peek';
    const width = layout.cardsWidth * 0.62;
    for (const lorry of line.slice(placed.foldedFrom)) {
      const view = this.makeCard();
      view.element.className = 'lr-card waiting';
      view.element.style.width = `${width}px`;
      view.element.style.height = `${layout.rowHeight}px`;
      this.paint(view, lorry, width, 'waiting', lorry.chip ? layout.ruleWidth : 0);
      panel.append(view.element);
    }
    const count = line.length - placed.foldedFrom;
    const y = layout.panel.y + lane * (layout.rowHeight + ROSTER.rowGap);
    const height = count * layout.rowHeight + (count - 1) * 4 + 12;
    Object.assign(panel.style, { left: `${layout.panel.x + layout.panel.width - width - 20}px`, top: `${Math.max(ROSTER.top, y - height - 2)}px` });
    this.element.append(panel);
    this.peek = { lane, element: panel };
  }

  waitingBounds(): { lane: number; slot: number; visible: boolean; left: number; right: number; top: number; bottom: number }[] {
    if (this.machine.rules.status === 'won') return [];
    const out: { lane: number; slot: number; visible: boolean; left: number; right: number; top: number; bottom: number }[] = [];
    for (const view of this.cards.values()) {
      if (view.element.dataset['kind'] !== 'waiting') continue;
      const r = view.element.getBoundingClientRect();
      out.push({ lane: Number(view.element.dataset['lane']), slot: Number(view.element.dataset['truck']), visible: true, left: r.left, right: r.right, top: r.top, bottom: r.bottom });
    }
    return out;
  }

  /** Every printed number as the browser draws it, for the tests that hold it to a readable size. */
  printedNumbers(): { lane: number; waiting: boolean; font: number; clipped: boolean; text: string }[] {
    if (this.machine.rules.status === 'won') return [];
    return [...this.cards.values()].flatMap((view) => [...view.numbers.children].map((child) => {
      const number = child as HTMLElement;
      return { lane: Number(view.element.dataset['lane']), waiting: view.element.dataset['kind'] === 'waiting', font: Number.parseFloat(getComputedStyle(number).fontSize), clipped: number.scrollWidth > number.clientWidth + 1, text: number.textContent ?? '' };
    }));
  }

  dockedCardHeight(): number { return this.layoutNow.rowHeight; }

  dispose(): void {
    this.closePeek();
    this.element.remove();
    this.style.remove();
    document.documentElement.style.removeProperty('--toast-bottom');
  }
}
