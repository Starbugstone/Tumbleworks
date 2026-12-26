import type { WorkshopFaces } from './inland-craft';

/** A low round observatory with an ivory dome and a dark slit. The plinth continues below grade. */
function observatoryDome(g: WorkshopFaces) {
  g.turn(0, 0, [[1.12, -.5, 0], [1.12, .12, 0x7d8790], [1, .16, 0xd9d2bd], [1, .82, 0xd9d2bd], [1.08, .9, 0x636d99]], 12);
  g.crown(0, .88, 0, .98, .74, .98, 0xe9e4d2);
}

/** Starwatch Terrace's own buildings and terrace pieces. */
export const observatoryCraft = {
  'observatory-dome': observatoryDome,
};
