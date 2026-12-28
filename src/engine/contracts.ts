import type { Replayable } from './replay';
import type { PhysicsService } from './physics';
import type { Stage } from './stage';

export type GameStatus = 'playing' | 'won' | 'jammed';
export type Difficulty = 'Getting started' | 'Finding a rhythm' | 'Thinking ahead' | 'Full spectrum';
export interface ScreenPoint { x: number; y: number; label?: string }
export interface GuideStep { readonly text: string; readonly prompt?: string; readonly target?: string; readonly done?: boolean }
interface FeedbackDetails {
  readonly text?: string;
  readonly strength?: number;
  readonly slot?: number;
  readonly target?: string;
}
export type Feedback = FeedbackDetails & (
  { readonly type: 'tap' | 'move' | 'match' | 'blocked' | 'impact' | 'deliver' | 'message' }
  | { readonly type: 'landing'; readonly arrival: number }
);
export interface GameServices { readonly stage: Stage; readonly physics: PhysicsService }
export interface GameLevel {
  readonly id: string;
  readonly kind: string;
  readonly name: string;
  readonly title: string;
  readonly difficulty: Difficulty;
  readonly instructions: string;
  readonly create: (services: GameServices) => GameRuntime;
  /** What the third gold marble asks for, where the campaign's list does not say. */
  readonly target?: number;
}

/** One prototype on trial, for testers only: its puzzles open without a village and lead to one another, then back to the Workshop. */
export interface Trials {
  readonly levels: readonly GameLevel[];
  /** Their part of the Workshop screen. */
  cards(play: (id: string) => void): HTMLElement;
}

/** No gameplay-specific state or branch belongs in the campaign controller. */
export interface GameRuntime {
  readonly guideId?: string;
  guide?(): GuideStep;
  /** Where the board stands, for a screen reader, whenever no guide is talking. A board without one stays silent. */
  readonly readout?: string;
  /** Immediate visual selection while the pointer is held. Actions still commit on release. */
  press?(target: string | null): void;
  readonly drag?: {
    start(target: string, point: ScreenPoint): boolean;
    move(point: ScreenPoint, target: string | null): void;
    end(target: string | null): readonly Feedback[];
    cancel(): void;
  };
  /** The rule state underneath, recording every accepted action. */
  readonly game: Replayable;
  readonly status: GameStatus;
  readonly busy: boolean;
  /**
   * True when drawing again would show the same picture. The app then skips drawing until something
   * moves or the player acts. Leave it out when the board never rests, as a running belt doesn't.
   */
  readonly still?: boolean;
  readonly canUndo: boolean;
  /** Moves made on this line, where the game counts moves: its target limits them. Elsewhere the target is a chain of finishes. */
  readonly moves?: number;
  /** What `moves` counts, for the win sheet, where that is not moves between tubes. With its colon: French puts a space before it. */
  readonly movesLabel?: string;
  /** Finishes this close together form a chain, in simulation seconds, or in moves where the game counts them. */
  readonly comboWindow: number;
  readonly counter: { label: string; value: string; full?: boolean };
  /** The last hint found no way on from here: Undo is pointed at until the player acts. */
  readonly deadEnd?: boolean;
  readonly jamSummary?: string;
  readonly jamReason: string;
  activate(target: string): readonly Feedback[];
  pick(x: number, y: number): string | null;
  hint(): readonly Feedback[];
  undo(): boolean;
  step(): readonly Feedback[];
  render(alpha: number, seconds: number): void;
  /** Ticks per display frame changed (1, or the held fast-forward speed): presentation only, so landings can calm down. */
  pace?(speed: number): void;
  /** The level has just been won: the board's own send-off, if it has one. Answers in how many seconds its last piece bursts; the result waits for that. */
  celebrate?(clean?: number): number | void;
  /** Presentation seconds, independent of the number of physics ticks due. */
  advanceCelebration?(seconds: number): void;
  finishCelebration?(): void;
  resize(): void;
  targets(): Record<string, ScreenPoint>;
  inspect(): Record<string, unknown>;
  dispose(): void;
}

export interface GameplayPack { readonly kind: string; readonly levels: readonly GameLevel[] }

export class CampaignRegistry {
  private readonly packs: GameplayPack[] = [];
  register(pack: GameplayPack): this {
    if (!pack.kind || this.packs.some((existing) => existing.kind === pack.kind)) throw new Error('Duplicate gameplay kind');
    const ids = new Set(this.packs.flatMap((existing) => existing.levels.map((level) => level.id)));
    for (const level of pack.levels) {
      if (!level.id || level.kind !== pack.kind || ids.has(level.id)) throw new Error('Invalid or duplicate campaign level');
      ids.add(level.id);
    }
    this.packs.push(pack);
    return this;
  }

  /** Interleave each pack's difficulty bank; uneven banks work without changing the engine. */
  levels(): readonly GameLevel[] {
    const result: GameLevel[] = [];
    const rounds = Math.max(0, ...this.packs.map((pack) => pack.levels.length));
    for (let round = 0; round < rounds; round++) {
      for (const pack of this.packs) {
        const level = pack.levels[round];
        if (level) result.push(level);
      }
    }
    return result;
  }
}
