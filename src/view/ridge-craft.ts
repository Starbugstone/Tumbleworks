import type { WorkshopFaces } from './inland-craft';

/** A slatted snow fence on two raking posts. Its feet reach below grade so a slope never shows a gap. */
function snowFence(g: WorkshopFaces) {
  for (const x of [-.7, .7]) g.block(x, -.5, 0, .13, 1.55, .13, 0x4a5257);
  for (let row = 0; row < 3; row++) g.block(0, .2 + row * .3, .085, 1.72, .19, .05, 0x5c666b);
}

/** Windward Ridge's own buildings and yard pieces. */
export const ridgeCraft = {
  'snow-fence': snowFence,
};
