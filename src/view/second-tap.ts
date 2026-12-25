/** How long, and how near in CSS pixels, a tap still counts as the second half of a double tap. */
const SECONDS = 0.4, REACH = 40;

let until = 0, box = { left: 0, right: 0, top: 0, bottom: 0 };
/** Fingers whose tap is being ignored, from press to click: another finger on the screen keeps its own. */
const ignored = new Set<number>();
const stop = (event: Event): void => { event.stopImmediatePropagation(); event.preventDefault(); };
const near = ({ clientX: x, clientY: y }: MouseEvent): boolean =>
  performance.now() < until && x > box.left - REACH && x < box.right + REACH && y > box.top - REACH && y < box.bottom + REACH;

function listen(): void {
  // On the window, ahead of every other listener, so nothing below sees half a tap.
  window.addEventListener('pointerdown', (event) => { ignored.delete(event.pointerId); if (near(event)) { ignored.add(event.pointerId); stop(event); } }, true);
  window.addEventListener('pointerup', (event) => { if (ignored.has(event.pointerId)) stop(event); }, true);
  window.addEventListener('pointercancel', (event) => { ignored.delete(event.pointerId); }, true);
  // The click carries its finger too; a browser that sends a plain mouse event is judged by the place alone.
  window.addEventListener('click', (event) => {
    if (event.detail === 0) return;
    if (event instanceof PointerEvent && event.pointerId > 0 ? ignored.delete(event.pointerId) : near(event)) stop(event);
  }, true);
}
let listening = false;

/**
 * A button that has just changed the screen: a quick second tap in the same place belongs to it, not to whatever the
 * new screen put there. After Build that is the map's own Play button, after Play next it is Hint.
 */
export function ignoreSecondTap(button: HTMLElement): void {
  if (!listening) { listening = true; listen(); }
  const { left, right, top, bottom } = button.getBoundingClientRect();
  box = { left, right, top, bottom };
  until = performance.now() + SECONDS * 1000;
}
