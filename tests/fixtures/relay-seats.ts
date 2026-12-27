import { FIRST, LIFT, rackPoint, STEP, tubeX } from '../../src/relay/layout';

const SIX = [0, 1, 2, 3, 4, 5];
/** Every place where a marble can rest in the rack, chosen or not. */
export const SEATS = SIX.flatMap((tube) => SIX.flatMap((slot) => [0, LIFT].map((up) => rackPoint(tubeX(tube), FIRST + slot * STEP + up, 0))));
/** The dish and all below it begin well under the lowest seat; higher than this a marble is in the rack or on its way. */
export const DISH = 4.6;
