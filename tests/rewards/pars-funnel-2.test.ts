import { PLAY_ORDER } from '../../src/campaign';
import { checkPars } from './par-fixture';

checkPars(PLAY_ORDER.conveyor.filter((_, index) => index % 4 === 1));
