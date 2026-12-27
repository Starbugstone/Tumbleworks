import type { GameLevel } from './engine/contracts';
import { GAME_NAMES } from './gameplays/names';
import { RelayRuntime } from './gameplays/relay';
import { t } from './i18n';
import { RELAY_BOARDS, type RelayId } from './relay/boards';
import { trialCards } from './trial-cards';

const TITLES: Readonly<Record<RelayId, readonly [english: string, french: string]>> = {
  'relay-1': ['First crates', 'Premières caisses'],
  'relay-2': ['One to keep', 'Une à garder'],
  'relay-3': ['Three waiting', 'Trois en attente'],
};

/** Relay, on trial (docs/relay.md). Only testers download this file: main.ts asks for it, and it takes nothing from the other trial. */
const LEVELS = RELAY_BOARDS.map((board): GameLevel => ({
  id: board.id, kind: 'relay', name: GAME_NAMES.relay, difficulty: 'Thinking ahead', target: board.target,
  get title() { return t(...TITLES[board.id]); },
  get instructions() {
    return t('Fill a tube with one colour: it closes and becomes a crate. Tap a crate to tip it. Keep it shut until a box below wants its colour.',
      'Remplissez un tube d’une seule couleur : il se ferme et devient une caisse. Touchez une caisse pour la vider. Gardez-la fermée tant qu’aucune boîte ne demande sa couleur.');
  },
  create: (services) => new RelayRuntime(board, services),
}));

export const TRIALS = trialCards(GAME_NAMES.relay, LEVELS);
