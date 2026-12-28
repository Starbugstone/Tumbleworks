import { describe } from 'vitest';
import { CAMPAIGN } from '../../src/campaign';
import { LOOP_BOARDS } from '../../src/loop/boards';
import { loopJamsAreDead } from './jam-fixture';

const inCampaign = new Set(CAMPAIGN.map((level) => level.id));
describe('a declared jam is truly dead', () => loopJamsAreDead(LOOP_BOARDS.filter((board) => inCampaign.has(board.id))));
