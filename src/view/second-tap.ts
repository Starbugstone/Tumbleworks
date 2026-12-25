/** How long, and how near in CSS pixels, a tap still counts as the second half of a double tap. */
const SECONDS = 0.4, REACH = 40;

let until = 0, box = { left: 0, right: 0, top: 0, bottom: 0 }, swallowed = false;
const stop = (event: Event): void => { event.stopImmediatePropagation(); event.preventDefault(); };
const near = ({ clientX: x, clientY: y }: MouseEvent): boolean =>
  performance.now() < until && x > box.left - REACH && x < box.right + REACH && y > box.top - REACH && y < box.bottom + REACH;

function listen(): void {
  // On the window, ahead of every other listener, so nothing below sees half a tap.
  window.addEventListener('pointerdown', (event) => { swallowed = near(event); if (swallowed) stop(event); }, true);
  window.addEventListener('pointerup', (event) => { if (swallowed) stop(event); }, true);
  window.addEventListener('click', (event) => { if (event.detail > 0 && swallowed) stop(event); }, true);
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
