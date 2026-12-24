import { homePlaques } from './home-plaques';
import { tubeContainer } from './rules';
import type { TubeDef } from './types';

/** Height of one marble's place, of the deck's face and of the seat a tube stands on. */
export const TUBE_STEP = 1.02, RACK_DECK = .45, TUBE_SEAT = .7;
/** Neighbours keep their pattern rails and their rocking apart; a wide phone margin goes into the gaps. */
const PITCH_X = 2.3, CUP_PITCH_X = 2.45, MAX_PITCH_X = 4.1;
/** What one unit of height and of depth cover on the screen from the board camera. */
const RISE = .492, DEPTH = .87;
/** Width over height of the part of the reference phone that the buttons leave free. */
const SCREEN = .65;
/** Half the room one tube takes with its foot and rail, and how far it stands left of that room's middle. */
const HALF_TUBE = 1.28, HALF_CUP = 1.4, RAIL_SHIFT = .16;
/** The most air a wide, shallow rack may take between its rows to fill the phone. */
const MAX_ROW_AIR = 1.7;

type RackBoard = Pick<TubeDef, 'tubes' | 'rows' | 'capacity' | 'containers' | 'colorCapacities'>;

export const rimHeight = (board: RackBoard, index: number): number =>
  TUBE_SEAT + tubeContainer(board as TubeDef, index).capacity * TUBE_STEP + .2;

/** The highest fixed part of a tube: its rim, the lock on a capped one or the plaques over its rail. */
export function tubeTop(board: RackBoard, index: number): number {
  const plaques = homePlaques(board as TubeDef)[index]!.length;
  return rimHeight(board, index) + (plaques ? plaques * .7 - .08 : tubeContainer(board as TubeDef, index).role === 'capped' ? .34 : .07);
}

function arrange(board: RackBoard, rows: readonly number[]) {
  let index = 0, z = 0, back = 0;
  const lines = rows.map((width, row) => {
    const reach = Math.max(...Array.from({ length: width }, () => tubeTop(board, index++))) * RISE + .74 * DEPTH;
    // A row stands far enough forward that its rims leave every marble behind them in sight.
    if (row) z += Math.max(2.6, (reach + .15) / DEPTH);
    else back = reach;
    return { width, z };
  });
  const cups = board.containers?.some(({ role }) => role === 'cup');
  const half = cups ? HALF_CUP : HALF_TUBE, gaps = Math.max(1, Math.max(...rows) - 1);
  const height = back + z * DEPTH + 1.2;
  const pitch = Math.min(MAX_PITCH_X, Math.max(cups ? CUP_PITCH_X : PITCH_X, (SCREEN * height - half * 2) / gaps));
  const halfWidth = (Math.max(...rows) - 1) * pitch / 2 + half;
  const size = Math.min(SCREEN / (halfWidth * 2), 1 / height);
  const air = rows.length > 1 ? Math.min(MAX_ROW_AIR, Math.max(0, (1 / size - height) / DEPTH / (rows.length - 1))) : 0;
  lines.forEach((line, row) => { line.z += row * air; });
  return { lines, depth: lines.at(-1)!.z, pitch, halfWidth, size };
}

/** Place tubes in board order. A board without authored rows takes the columns that draw its marbles largest. */
export function tubeRack(board: RackBoard) {
  const count = board.tubes.length;
  if (board.rows && (!Array.isArray(board.rows) || board.rows.length === 0 || board.rows.some(n => !Number.isSafeInteger(n) || n < 1) ||
      board.rows.reduce((sum, n) => sum + n, 0) !== count)) {
    throw new Error('Rack rows must contain a positive whole number of tubes and fit the board exactly');
  }
  const [rack, other] = (board.rows ? [board.rows] : [2, 3].map(columns => {
    const rows = Math.ceil(count / columns);
    return Array.from({ length: rows }, (_, row) => Math.floor(count / rows) + (row < count % rows ? 1 : 0));
  })).map(rows => arrange(board, rows));
  const { lines, depth, pitch, halfWidth } = other && other.size > rack!.size * 1.03 ? other : rack!;
  const places = lines.flatMap(({ width, z }) => Array.from({ length: width }, (_, column) => ({
    x: (column - (width - 1) / 2) * pitch - RAIL_SHIFT,
    z: z - depth / 2,
  })));
  return { places, pitch, halfWidth, back: -depth / 2 - 1.25, front: depth / 2 + 1.3 };
}
