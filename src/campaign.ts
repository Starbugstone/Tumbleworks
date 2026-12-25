import { levelTitle, t } from './i18n';
import { CampaignRegistry, type Difficulty, type GameplayPack } from './engine/contracts';
import { ConveyorRuntime } from './gameplays/conveyor';
import { LoopRuntime } from './gameplays/loop';
import { LOOP_BOARDS } from './loop/boards';
import { TubeRuntime } from './gameplays/tube';
import { GAME_NAMES } from './gameplays/names';
import { TUBE_BOARDS } from './puzzles/levels';
import { PLAY_ORDER } from './play-order';
import { BOARDS } from './sim/boards';
import type { Color } from './sim/types';

export { PLAY_ORDER };

const difficulties: readonly Difficulty[] = ['Getting started', 'Finding a rhythm', 'Thinking ahead'];
/** Full spectrum marks every board where the fifth colour appears; the first levels of each bank teach the controls. */
const hasOrange = (colors: readonly Color[]): boolean => colors.includes('orange');
/** Tube Sort tiers follow campaign position until orange in the board content marks Full spectrum. */
const difficulty = (index: number, colors: readonly Color[]): Difficulty => hasOrange(colors) ? 'Full spectrum' : difficulties[index] ?? 'Thinking ahead';
/** Conveyor games begin with two easy levels and one middle level; orange in the content overrides the tier. */
const conveyorDifficulty = (index: number, colors: readonly Color[]): Difficulty => hasOrange(colors) ? 'Full spectrum' : difficulties[index < 2 ? 0 : index < 3 ? 1 : 2] ?? 'Thinking ahead';

/**
 * Development only: `?try=<id>` adds a bank board that is not in the campaign yet after its game's last level and opens it,
 * so a new board or rule can be played from a link before it has a place.
 */
export const TRY_LEVEL = import.meta.env?.DEV && typeof location !== 'undefined' ? new URLSearchParams(location.search).get('try') : null;
const withTry = (ids: readonly string[], bank: readonly { readonly id: string }[]): readonly string[] =>
  TRY_LEVEL && !ids.includes(TRY_LEVEL) && bank.some((board) => board.id === TRY_LEVEL) ? [...ids, TRY_LEVEL] : ids;
const inOrder = <T extends { readonly id: string }>(bank: readonly T[], ids: readonly string[]): T[] => ids.map((id) => {
  const board = bank.find((candidate) => candidate.id === id);
  if (!board) throw new Error(`No board ${id}`);
  return board;
});

const conveyor: GameplayPack = {
  kind: 'conveyor', levels: inOrder(BOARDS, withTry(PLAY_ORDER.conveyor, BOARDS)).map((board, index) => ({
    id: board.id, kind: 'conveyor', name: GAME_NAMES.conveyor, get title() { return levelTitle(board.id, board.title); },
    difficulty: conveyorDifficulty(index, board.supplies.flat().map((tray) => tray.color)),
    get instructions() { return t('Tap a crate to pour it. Boxes fill as their color passes. Keep room on the belt.', 'Touchez une caisse pour la vider. Les boîtes prennent leur couleur au passage. Gardez de la place sur le tapis.'); },
    create: (services) => new ConveyorRuntime(board, services),
  })),
};
const loop: GameplayPack = {
  kind: 'loop', levels: inOrder(LOOP_BOARDS, withTry(PLAY_ORDER.loop, LOOP_BOARDS)).map((board, index) => ({
    id: board.id, kind: 'loop', name: GAME_NAMES.loop, get title() { return levelTitle(board.id, board.title); },
    difficulty: conveyorDifficulty(index, board.lanes.flat().flatMap((truck) => truck.segments.map((segment) => segment.color))),
    get instructions() { return t('Tap to pour. Trucks collect their open-end color. Fill each truck with the color marked on its cab.', 'Touchez un camion pour le vider. Il prend la couleur au bout de sa benne. Remplissez-le avec la couleur indiquée sur sa cabine.'); },
    create: (services) => new LoopRuntime(board, services),
  })),
};
const tube: GameplayPack = {
  kind: 'tube', levels: inOrder(TUBE_BOARDS, withTry(PLAY_ORDER.tube, TUBE_BOARDS)).map((board, index) => ({
    id: board.id, kind: 'tube', name: GAME_NAMES.tube, get title() { return levelTitle(board.id, board.title); }, difficulty: difficulty(index, board.tubes.flat()),
    get instructions() { return t('Drag a top group to an empty tube or matching color. Tapping two tubes works too.', 'Glissez un groupe du haut vers un tube vide ou la même couleur. Vous pouvez aussi toucher les deux tubes.'); },
    create: (services) => new TubeRuntime(board, services),
  })),
};
// Composition is the only place a gameplay pack is added. App never switches on kind.
export const CAMPAIGN = new CampaignRegistry().register(conveyor).register(loop).register(tube).levels();
