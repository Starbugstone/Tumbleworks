import type { GameLevel, Trials } from './engine/contracts';
import { GAME_NAMES } from './gameplays/names';
import { SwitchRuntime } from './gameplays/switch';
import { t } from './i18n';
import { isCompleted } from './progress';
import { SWITCH_BOARDS } from './switch/boards';
import { levelIcon } from './view/level-icon';
import './trials.css';

const TITLES: Readonly<Record<string, readonly [english: string, french: string]>> = {
  'switch-1': ['First fork', 'Premier aiguillage'],
  'switch-2': ['Four forks', 'Quatre aiguillages'],
  'switch-3': ['Both ways in', 'Deux entrées'],
};

/** The Marble Switch Machine, on trial (docs/switch-machine.md). Only testers download this file: main.ts asks for it. */
const levels = SWITCH_BOARDS.map((board): GameLevel => ({
  id: board.id, kind: 'switch', name: GAME_NAMES.switch, difficulty: 'Thinking ahead', target: board.runs,
  get title() { return t(...TITLES[board.id]!); },
  get instructions() {
    return t('Set the forks, then start the marbles. Each group must reach the jar with its pattern. A light fork takes turns; a dark one always sends the same way.',
      'Réglez les aiguillages, puis lancez les billes. Chaque groupe doit atteindre le bocal à son motif. Un aiguillage clair alterne ; un foncé envoie toujours du même côté.');
  },
  create: (services) => new SwitchRuntime(board, services),
}));

/** The cards of one prototype in the Workshop. */
export function trialCards(name: string, levels: readonly GameLevel[]): Trials {
  return { levels, cards(play) {
    const group = document.createElement('section');
    group.className = 'trials';
    const heading = document.createElement('h2'), tag = document.createElement('small');
    tag.textContent = t('prototype', 'prototype');
    heading.append(name, tag);
    group.append(heading);
    levels.forEach((level, index) => {
      const card = document.createElement('button'), title = document.createElement('strong'), done = isCompleted(level.id);
      card.type = 'button';
      card.className = 'wv-experiment';
      card.dataset['trial'] = level.id;
      card.dataset['status'] = done ? 'completed' : 'available';
      title.textContent = `${index + 1} · ${level.title}`;
      card.append(levelIcon(level.kind), title);
      if (done) { const check = document.createElement('b'); check.className = 'wv-workshop-check'; check.textContent = '✓'; check.setAttribute('aria-hidden', 'true'); card.append(check); }
      card.setAttribute('aria-label', `${name}, ${t('prototype', 'prototype')}, ${level.title}${done ? `, ${t('completed', 'terminé')}` : ''}`);
      card.addEventListener('click', () => play(level.id));
      group.append(card);
    });
    return group;
  } };
}

export const TRIALS = trialCards(GAME_NAMES.switch, levels);
