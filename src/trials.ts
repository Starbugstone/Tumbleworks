import type { GameLevel } from './engine/contracts';
import { GAME_NAMES } from './gameplays/names';
import { SwitchRuntime } from './gameplays/switch';
import { t } from './i18n';
import { SWITCH_BOARDS } from './switch/boards';
import { trialCards } from './trial-cards';

const TITLES: Readonly<Record<string, readonly [english: string, french: string]>> = {
  'switch-1': ['First fork', 'Premier aiguillage'],
  'switch-2': ['Four forks', 'Quatre aiguillages'],
  'switch-3': ['Both ways in', 'Deux entrées'],
};

/** The Marble Switch Machine, on trial (docs/switch-machine.md). Only testers download this file: main.ts asks for it. */
const LEVELS = SWITCH_BOARDS.map((board): GameLevel => ({
  id: board.id, kind: 'switch', name: GAME_NAMES.switch, difficulty: 'Thinking ahead', target: board.runs,
  get title() { return t(...TITLES[board.id]!); },
  get instructions() {
    return t('Set the forks, then start the marbles. Each group must reach the jar with its pattern. A light fork takes turns; a dark one always sends the same way.',
      'Réglez les aiguillages, puis lancez les billes. Chaque groupe doit atteindre le bocal à son motif. Un aiguillage clair alterne ; un foncé envoie toujours du même côté.');
  },
  create: (services) => new SwitchRuntime(board, services),
}));

export const TRIALS = trialCards(GAME_NAMES.switch, LEVELS);
