import { describe } from 'vitest';
import { CAMPAIGN } from '../../src/campaign';
import { BOARDS } from '../../src/sim/boards';
import { funnelJamsAreDead } from './jam-fixture';

const inCampaign = new Set(CAMPAIGN.map((level) => level.id));
describe('a declared jam is truly dead', () => funnelJamsAreDead(BOARDS.filter((board) => inCampaign.has(board.id)).filter((_, index) => index % 3 === 0)));
