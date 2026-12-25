import { PLAY_ORDER } from '../../src/campaign';
import { checkTargets } from './target-fixture';

checkTargets(PLAY_ORDER.conveyor.filter((_, index) => index % 4 === 1));
