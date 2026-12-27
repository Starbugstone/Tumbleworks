import type { GameLevel, Trials } from './engine/contracts';
import { t } from './i18n';
import { isCompleted } from './progress';
import { levelIcon } from './view/level-icon';
import './trials.css';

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
