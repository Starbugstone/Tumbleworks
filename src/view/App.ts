import { dressMachine } from '../rewards/trims';
import { setBoardVillage } from './yard-backdrop';
import { boardChapter } from '../world/board-village';
import { demoEntry, demoFilmChapter, readDemoRoute, returnToDemoMenu } from '../demo';
import { sfx } from '../audio';
import { CAMPAIGN, TRY_LEVEL } from '../campaign';
import { canEnterProject, workshopProject } from '../world/workshop-projects';
import type { Feedback, GameLevel, GameRuntime, GameServices, ScreenPoint, Trials } from '../engine/contracts';
import { FIXED_SECONDS, physics } from '../engine/physics';
import { frameDue } from '../engine/pacing';
import { replayLog, type ReplayLog } from '../engine/replay';
import { Stage } from '../engine/stage';
import { BoardPointer } from '../engine/pointer';
import { completedLevels, currentLevel, goldFor, goldTotal, isCompleted, markCompleted, selectLevel } from '../progress';
import { Combo } from '../rewards/combo';
import { Attempt, targetFor, type Gold } from '../rewards/gold';
import { RISE, goldLabel, WinSheet } from '../rewards/win-sheet';
import { ignoreSecondTap } from './second-tap';
import { COLORS, cargoInk, drawSymbol } from './art';
import { COLORS as PALETTE } from '../sim/types';
import { colorName, difficultyName, patternName, t } from '../i18n';
import { guideSeen, locale, onLocaleChange, setGuideSeen, setLocale } from '../preferences';
import { enterStop, LEVELS_PER_STOP, nextInStop, worldProgress, type WorldProgress } from '../world/progression';
import { filmSeen, initializeValley, markFilmSeen } from '../world/film-progress';
import { WorldView } from './world';
import { showVillageTheme, worldLocation } from '../world/locations';
import { levelIcon } from './level-icon';
import { previewAsked } from '../breaks/preview';
import type { StopBreaks } from '../breaks';
import './level-menu.css';
import './world.css';

const element = (id: string): HTMLElement => {
  const found = document.getElementById(id);
  if (!found) throw new Error(`Missing #${id}`);
  return found;
};
const button = (id: string): HTMLButtonElement => {
  const found = element(id);
  if (!(found instanceof HTMLButtonElement)) throw new Error(`#${id} must be a button`);
  return found;
};

/** Campaign, controls and feedback only. Gameplay rules and entities belong to registered runtimes. */
/** Ten rounds of the three games. */
const CHAPTER_LEVELS = 30;
const WIN_HOLD_SECONDS = 1.25;
/** The result sheet begins to rise this long after the last piece has burst, over the falling dust. */
const BURST_TO_SHEET = 0.15;

export class App {
  /** Held fast forward runs this many ticks per real tick: a lap of a full belt in a third or a fifth of the time. */
  static readonly FAST_SPEED = 3;
  static readonly FASTER_SPEED = 5;
  /** A chain that ran out stays in the pill this long while it fades, as in rewards.css. */
  private static readonly COMBO_FADE_TICKS = 42;
  /** Below about 40 fps, sustained over the sampling window, the stage steps down a pixel ratio. */
  static readonly SLOW_FRAME_SECONDS = 1 / 40;
  readonly stage: Stage;
  readonly services: GameServices;
  runtime!: GameRuntime;
  boardIndex = 0;
  manualClock = false;
  /** Startup resolves after the first screen is visible and can accept input. */
  private onFirstScreen?: () => void;
  private accumulator = 0;
  private lastFrame = performance.now();
  private slowTime = 0;
  private slowFrames = 0;
  /** Set by anything that changes the picture outside the simulation: input, undo, a resize, a new level. */
  private redraw = true;
  private ending: 'none' | 'won' | 'jammed' = 'none';
  private messageTimer = 0;
  private quietWin = false;
  private winTimer = 0;
  private winStarted = 0;
  private winElapsed = 0;
  /** When the last piece bursts, and how much later than usual the result comes for it. */
  private burstAt = 0;
  private sheetWait = 0;
  private winSettled = false;
  private gold: Gold = 1;
  /** This win completed the level for the first time. */
  private winFresh = false;
  private winSaved = false;
  private attempt!: Attempt;
  private combo!: Combo;
  private comboLeft = 0;
  /** The tick on which the pill last showed a running chain, and that chain's count. */
  private comboSeen = -Infinity;
  private comboCount = 0;
  /** Simulation ticks since the level opened. Undo does not wind them back. */
  private ticks = 0;
  /** A stop finished on this visit whose construction the map has not shown yet. */
  private unbuilt: number | null = null;
  private hintTimer = 0;
  private instructionTimer = 0;
  private targetKey = '';
  private focusTarget: string | null = null;
  /** An undo or a hint was used on this level: the send-off is a little smaller, never withheld. */
  private helped = false;
  private guiding = false;
  /** Simulation speed while the fast-forward button or key is held. Rules are unchanged; ticks just come faster. */
  private speed = 1;
  private readonly message = element('message');
  private readonly undoButton = button('undo');
  private readonly fastButtons: readonly { readonly speed: number; readonly element: HTMLButtonElement }[] = [
    { speed: App.FAST_SPEED, element: button('fast') },
    { speed: App.FASTER_SPEED, element: button('faster') },
  ];
  /** Independent inputs held right now; the fastest wins, and releasing it falls back to the other. */
  private readonly heldSpeeds = new Map<string, number>();
  private readonly card = element('card');
  private readonly win = new WinSheet();
  private readonly load = element('load');
  private readonly chips = element('chips');
  private readonly ring = element('focus-ring');
  private readonly pointer: BoardPointer;
  private readonly world: WorldView;
  private screen: 'game' | 'map' | 'film' | 'workshop' = 'game';
  private demoMenuOpen = false;
  private restoringOverlay = false;
  /** The menu was closed by its button; the browser reports the step back a moment later. */
  private leavingLevels = false;
  private source: 'campaign' | 'workshop' = 'campaign';
  private activeStop: { index: number; replay: boolean; alone?: boolean } | null = null;
  /** The optional break after a finished stop. Undefined for every player: only a tester's preview loads it. */
  private breaks?: StopBreaks;
  /** A window of the break covers the game: no input, sound or drawing under it. */
  private covered = false;

  private readonly workshopLevels: readonly GameLevel[];

  private get levels(): readonly GameLevel[] { return this.source === 'workshop' ? this.workshopLevels : CAMPAIGN; }
  private worldProgress(): WorldProgress {
    // Only the explicitly appended development trial is outside the registered triples.
    const extraTrial = TRY_LEVEL !== null && CAMPAIGN.length % 3 === 1 && CAMPAIGN.at(-1)?.id === TRY_LEVEL;
    const completed = new Set(completedLevels());
    if (demoFilmChapter >= 0) for (const level of CAMPAIGN.slice(0, (demoFilmChapter + 1) * CHAPTER_LEVELS)) completed.add(level.id);
    return worldProgress(extraTrial ? CAMPAIGN.slice(0, -1) : CAMPAIGN, completed);
  }

  constructor(canvas: HTMLCanvasElement, projects: readonly GameLevel[] = [], private readonly trials: readonly Trials[] = []) {
    this.workshopLevels = [...projects, ...trials.flatMap(({ levels }) => levels)];
    this.stage = new Stage(canvas);
    this.services = { stage: this.stage, physics };
    this.pointer = new BoardPointer(canvas, {
      unlock: () => sfx.unlock(),
      pick: (point) => this.screen === 'game' ? this.runtime.pick(point.x, point.y) : null,
      press: target => { if (this.screen === 'game') this.runtime.press?.(target); },
      tap: (target) => this.activate(target),
      start: (target, point) => {
        const started = this.screen === 'game' && (this.runtime.drag?.start(target, point) ?? false);
        if (started) this.dismissPrompts();
        return started;
      },
      move: (point, target) => { this.runtime.drag?.move(point, target); this.runtime.render(0, 0); },
      end: (target) => {
        // A hint asked for under the finger was for the board as it was, and a release can choose another piece without a move.
        this.dismissPrompts();
        this.feedback(this.runtime.drag?.end(target) ?? []); this.runtime.render(0, 0); this.checkEnding(); this.refresh();
      },
      cancel: () => { this.runtime.drag?.cancel(); this.runtime.render(0, 0); this.refresh(); },
    });
    this.world = new WorldView(this.stage, {
      screen: mode => {
        this.breaks?.leave();
        sfx.boardAmbience(false);
        this.pointer.cancel(); this.setFast(false);
        this.screen = mode === 'overview' ? 'map' : mode;
        document.body.dataset['screen'] = this.screen;
        if (mode === 'map' || mode === 'film') showVillageTheme(this.world.currentChapter);
        if (mode === 'film') {
          button('mute').classList.toggle('muted', !sfx.isUnlocked || sfx.isMuted);
          button('mute').setAttribute('aria-label', !sfx.isUnlocked ? t('Enable sound','Activer le son') : t('Sound','Son'));
        } else button('mute').classList.toggle('muted',sfx.isMuted);
        element('load').classList.remove('full', 'jammed');
        element('scene').setAttribute('aria-label', mode === 'film' ? t('Completed marble machine', 'Machine à billes terminée') : t('Village construction map', 'Carte de construction du village'));
        if (this.screen === 'map') {
          element('level-name').textContent = t('Levels', 'Niveaux');
        }
      },
      enter: index => this.startStop(index),
      replay: index => this.replayLevel(index),
      map: () => this.showMap(this.world.currentChapter),
      projectVillage: chapter => this.showMap(chapter),
      workshop: () => this.showWorkshop(),
      playWorkshop: index => { if (this.screen === 'workshop') { this.activeStop = null; this.loadBoard(index, 'workshop'); } },
      filmDone: (chapter, earned) => {
        const progress = this.worldProgress();
        const finished = progress.chapters[chapter];
        if (finished?.complete) markFilmSeen(finished.key);
        this.showMap(earned && progress.chapters[chapter + 1]?.available ? chapter + 1 : chapter);
      },
    });
    button('map-open').addEventListener('click', () => {
      sfx.unlock();
      if (demoEntry) returnToDemoMenu();
      else if (this.source === 'workshop' && this.screen === 'game') this.showWorkshop();
      else this.showMap(this.menuStop()?.chapter, this.unbuilt !== null, !this.activeStop?.alone);
    });
    button('menu-close').addEventListener('click', () => this.showLevels(false));
    element('levels-backdrop').addEventListener('click', () => this.showLevels(false));
    button('menu-settings').addEventListener('click', () => this.showMenuSettings(true));
    button('menu-back').addEventListener('click', () => this.showMenuSettings(false));
    this.undoButton.addEventListener('click', () => this.undo());
    button('restart').addEventListener('click', () => { sfx.unlock(); this.loadBoard(this.boardIndex); });
    button('hint').addEventListener('click', () => { this.hint(); this.refresh(); });
    button('card-action').addEventListener('click', () => { sfx.unlock(); this.leaveResult(); this.undo(); });
    for (const id of ['card-restart', 'win-replay']) button(id).addEventListener('click', () => { sfx.unlock(); this.leaveResult(); this.loadBoard(this.boardIndex); });
    button('win-next').addEventListener('click', () => { sfx.unlock(); this.continue(); });
    // `click`, not `pointerup`: the mouse event a tap still sends would take the focus off the button again.
    for (const surface of [canvas, this.win.element]) surface.addEventListener('click', (event) => {
      if (this.ending !== 'won' || (this.winSettled && this.win.shown) || this.screen !== 'game') return;
      if ((event.target as Element).closest('button')) return;
      window.clearTimeout(this.winTimer);
      this.finishWin('skip');
    });
    this.bindFastForward();
    const toggle = button('levels-toggle');
    toggle.addEventListener('click', () => {
      sfx.unlock();
      const open = element('levels').hidden !== false;
      if (open && demoEntry && !history.state?.overlay) history.pushState({ ...history.state, overlay: 'levels' }, '');
      this.showLevels(open);
    });
    const mute = button('mute');
    mute.classList.toggle('muted', sfx.isMuted);
    mute.addEventListener('click', () => {
      const enableFilm = this.screen === 'film' && !sfx.isUnlocked && !sfx.isMuted;
      sfx.unlock();
      mute.classList.toggle('muted', enableFilm ? false : sfx.toggleMute());
      mute.setAttribute('aria-label', t('Sound', 'Son'));
      mute.setAttribute('aria-pressed', String(sfx.isMuted));
    });
    this.world.element.addEventListener('pointerdown', () => {
      sfx.unlock();
      mute.classList.toggle('muted', sfx.isMuted);
      mute.setAttribute('aria-label', t('Sound', 'Son'));
    });
    window.addEventListener('resize', () => { this.pointer.cancel(); this.stage.resized(); this.redraw = true; if (this.screen === 'game') { this.runtime?.resize(); this.refresh(); } else this.world.resize(); });
    document.addEventListener('visibilitychange', () => { this.pointer.cancel(); this.setFast(false); if (document.hidden) { sfx.cancel(); if (this.ending === 'won' && !this.winSettled && !this.demoMenuOpen) { window.clearTimeout(this.winTimer); this.finishWin('skip'); } } this.lastFrame = performance.now(); this.accumulator = 0; this.redraw = true; });
    window.addEventListener('blur', () => { this.setFast(false); sfx.cancel(); });
    // Safari's gesture events have their own default zoom, alongside pointer input.
    for (const type of ['gesturestart', 'gesturechange']) document.addEventListener(type, (event) => {
      if (this.screen === 'game') event.preventDefault();
    }, { passive: false });
    document.addEventListener('keydown', (event) => this.key(event));
    document.addEventListener('keyup', (event) => {
      if (event.key === 'f' || event.key === 'F') this.holdSpeed('key:f', App.FAST_SPEED, false);
      if (event.key === 'g' || event.key === 'G') this.holdSpeed('key:g', App.FASTER_SPEED, false);
    });
    button('language-en').addEventListener('click', () => setLocale('en'));
    button('language-fr').addEventListener('click', () => setLocale('fr'));
    button('guide-skip').addEventListener('click', () => { this.say(''); this.finishGuide(); this.refresh(); });
    button('guide-replay').addEventListener('click', () => {
      const id = this.runtime.guideId;
      if (!id) return;
      setGuideSeen(id, false);
      this.loadBoard(this.boardIndex);
    });
    button('copy-replay').addEventListener('click', () => void this.copyReplay());
    onLocaleChange(() => {
      this.pointer.cancel();
      this.setMessage('');
      this.redraw = true;
      this.localize();
      if (!this.card.hidden) this.jamCard();
      if (this.ending === 'won') this.fillWin();
      if (this.screen === 'game') this.refresh();
      else if (this.screen === 'workshop') this.showWorkshop();
      else if (this.screen === 'map') this.showMap(this.world.currentChapter);
    });
  }

  /** Press and hold, on any pointer: capture keeps the release even when the finger slides off. */
  private bindFastForward(): void {
    for (const { speed, element: fast } of this.fastButtons) {
      fast.addEventListener('contextmenu', (event) => event.preventDefault());
      fast.addEventListener('touchstart', (event) => event.preventDefault(), { passive: false });
      fast.addEventListener('pointerdown', (event) => {
        if (fast.disabled) return;
        event.preventDefault();
        sfx.unlock();
        fast.setPointerCapture(event.pointerId);
        this.holdSpeed(`pointer:${speed}:${event.pointerId}`, speed, true);
      });
      for (const type of ['pointerup', 'pointercancel', 'lostpointercapture'] as const) fast.addEventListener(type, (event) => this.holdSpeed(`pointer:${speed}:${event.pointerId}`, speed, false));
      fast.addEventListener('keydown', (event) => { if ((event.key === ' ' || event.key === 'Enter') && !event.repeat) { event.preventDefault(); this.holdSpeed(`button-key:${speed}:${event.key}`, speed, true); } });
      fast.addEventListener('keyup', (event) => { if (event.key === ' ' || event.key === 'Enter') this.holdSpeed(`button-key:${speed}:${event.key}`, speed, false); });
      fast.addEventListener('blur', () => {
        this.holdSpeed(`button-key:${speed}: `, speed, false);
        this.holdSpeed(`button-key:${speed}:Enter`, speed, false);
      });
    }
  }

  get fastForward(): boolean { return this.speed > 1; }

  private holdSpeed(source: string, speed: number, on: boolean): void {
    if (on) this.heldSpeeds.set(source, speed); else this.heldSpeeds.delete(source);
    this.applySpeed();
  }

  /** Hold at this speed, or release every held speed. */
  setFast(on: boolean, speed: number = App.FAST_SPEED): void {
    if (on) this.holdSpeed('manual', speed, true);
    else {
      this.heldSpeeds.clear();
      this.applySpeed();
    }
  }

  private applySpeed(): void {
    const playing = this.screen === 'game' && Boolean(this.runtime) && this.runtime.status === 'playing';
    if (!playing) this.heldSpeeds.clear();
    this.speed = Math.max(1, ...this.heldSpeeds.values());
    sfx.boardFastForward(this.speed > 1);
    if (this.runtime) this.runtime.pace?.(this.speed);
    for (const { speed, element: fast } of this.fastButtons) {
      const active = this.speed === speed;
      fast.classList.toggle('active', active);
      fast.setAttribute('aria-pressed', String(active));
    }
  }

  static async start(canvas: HTMLCanvasElement, projects: readonly GameLevel[] = [], trials?: readonly Trials[]): Promise<App> {
    await physics.init();
    const app = new App(canvas, projects, trials);
    void app.loadBreaks();
    const saved = currentLevel();
    const tried = CAMPAIGN.findIndex((level) => level.id === (demoEntry ?? TRY_LEVEL));
    const selected = CAMPAIGN.findIndex((level) => level.id === saved && !isCompleted(level.id));
    const open = CAMPAIGN.findIndex((level) => !isCompleted(level.id));
    const workshopId = new URLSearchParams(location.search).get('workshop');
    const workshop = app.workshopLevels.findIndex(level => level.id === workshopId);
    initializeValley(app.worldProgress().chapters);
    app.loadBoard(tried >= 0 ? tried : selected >= 0 ? selected : Math.max(0, open));
    if (demoEntry) document.body.classList.add('demo');
    if (demoEntry === 'levels') app.showLevels(true);
    else if (demoFilmChapter >= 0 && demoFilmChapter < app.worldProgress().chapters.length) {
      app.showMap(demoFilmChapter);
      app.world.playFilm(demoFilmChapter);
    } else if (workshop >= 0) {
      if (app.mayEnter(workshopId!)) app.loadBoard(workshop, 'workshop');
      else app.showWorkshop(workshopId!);
    }
    else if (tried < 0) app.showMap(undefined, false, true);
    await new Promise<void>(resolve => {
      app.onFirstScreen = resolve;
      requestAnimationFrame(app.frame);
    });
    return app;
  }

  private async loadBreaks(): Promise<void> {
    if (document.documentElement.dataset.demoSession || TRY_LEVEL || !previewAsked(location, import.meta.env.DEV)) return;
    try {
      const { createBreaks } = await import('../breaks');
      this.breaks = createBreaks(on => { this.covered = on; sfx.hush(on); this.redraw = true; });
    } catch { /* Blocked or offline: the game has no breaks. */ }
  }

  restoreDemoOverlay(overlay: unknown): void {
    this.restoringOverlay = true;
    const closing = (this.leavingLevels || !element('levels').hidden) && overlay !== 'result' && overlay !== 'levels';
    this.leavingLevels = false;
    this.showLevels(overlay === 'levels');
    // Only the menu closed: a win that arrived behind it still has its sheet to show.
    if (closing) { this.restoringOverlay = false; return; }
    this.card.hidden = true;
    this.win.close();
    // A sheet closed while it was still filling stays closed.
    window.clearTimeout(this.winTimer);
    this.winSettled = true;
    if (overlay !== 'result' && this.ending === 'won') { this.runtime.finishCelebration?.(); this.redraw = true; }
    if (overlay === 'result' && this.ending === 'won') this.finishWin('skip');
    else if (overlay === 'result' && this.ending === 'jammed') this.jamCard();
    this.restoringOverlay = false;
  }

  pauseForDemos(): void {
    this.leaveBoard();
    this.world.hide();
    this.demoMenuOpen = true;
  }

  openDemoRoute(): void {
    readDemoRoute();
    this.demoMenuOpen = false;
    this.activeStop = null;
    const index = CAMPAIGN.findIndex(level => level.id === demoEntry);
    if (demoFilmChapter >= 0 && demoFilmChapter < this.worldProgress().chapters.length) {
      this.showMap(demoFilmChapter);
      this.world.playFilm(demoFilmChapter);
    } else {
      this.loadBoard(Math.max(0, index), 'campaign');
      if (demoEntry === 'levels') this.showLevels(true);
    }
  }

  private mayEnter(id: string): boolean { return this.trialOf(id) !== undefined || canEnterProject(id, this.worldProgress(), new Set(completedLevels())); }
  /** The puzzles of the prototype this level belongs to. */
  private trialOf(id: string): readonly GameLevel[] | undefined { return this.trials.find(({ levels }) => levels.some((level) => level.id === id))?.levels; }
  /** The number a player reads: a puzzle on trial counts from the first of its own game. */
  private numberOf(level: GameLevel, index: number): number { return (this.trialOf(level.id)?.findIndex(({ id }) => id === level.id) ?? index) + 1; }
  /** The next puzzle of the same prototype, as a Workshop index. */
  private nextTrial(): number | null {
    const next = this.boardIndex + 1, level = this.levels[this.boardIndex], after = this.levels[next];
    return this.source === 'workshop' && level && after && this.trialOf(level.id)?.includes(after) ? next : null;
  }

  private loadBoard(index: number, source = this.source): void {
    this.pointer.cancel();
    const level = (source === 'workshop' ? this.workshopLevels : CAMPAIGN)[index];
    if (!level) throw new Error(`No campaign level ${index}`);
    if (source === 'workshop' && !this.mayEnter(level.id)) { this.showWorkshop(level.id); return; }
    this.breaks?.leave();
    sfx.cancel();
    window.clearTimeout(this.winTimer);
    window.clearTimeout(this.hintTimer);
    this.setFast(false);
    const transition = Boolean(this.runtime) && (index !== this.boardIndex || source !== this.source || this.screen !== 'game');
    if (transition && element('boot').hidden) { if (this.screen === 'game') this.runtime.render(0, 0); this.world.cover(); }
    this.world.hide();
    if (source === 'workshop') this.workshopRoute(level.id);
    else if (this.source === 'workshop') this.workshopRoute(null);
    this.source = source;
    this.screen = 'game'; document.body.dataset['screen'] = 'game';
    this.runtime?.dispose();
    this.boardIndex = index;
    // The board stands in its own village: a campaign level in the chapter it belongs to, a Workshop project in the village it builds for.
    const chapter = boardChapter(source,index,level.id);
    setBoardVillage(chapter);
    dressMachine(goldTotal(CAMPAIGN.map((entry) => entry.id)));
    sfx.boardAmbience(true, chapter ?? 0);
    if (chapter !== null) showVillageTheme(chapter);
    this.runtime = level.create(this.services);
    this.runtime.pace?.(this.speed);
    this.helped = false;
    this.attempt = new Attempt(this.runtime.game.actions, level.target ?? targetFor(level.id), this.runtime.moves !== undefined);
    this.combo = new Combo(this.runtime.comboWindow);
    this.ticks = 0;
    this.comboSeen = -Infinity;
    this.stage.resized();
    this.redraw = true;
    this.guiding = Boolean(this.runtime.guideId && !guideSeen(this.runtime.guideId));
    if (source === 'campaign') selectLevel(level.id);
    this.accumulator = 0;
    this.lastFrame = performance.now();
    this.ending = 'none';
    this.winSaved = false;
    this.quietWin = false;
    this.targetKey = '';
    this.focusTarget = null;
    this.ring.hidden = true;
    this.card.hidden = true;
    this.win.close();
    this.setMessage('');
    this.say('');
    this.localize();
    // The written instruction belongs to onboarding: every other level lives behind the level pill.
    element('instruction').hidden = !this.guiding;
    window.clearTimeout(this.instructionTimer);
    this.showLevels(false);
    this.renderChips();
    this.runtime.resize();
    // During boot the first frame draws the selected destination, which may be the village.
    if (element('boot').hidden) this.runtime.render(0, 0);
    this.lastFrame = performance.now();
    this.instructionTimer = window.setTimeout(() => { element('instruction').hidden = true; }, 6000);
    this.refresh();
    this.world.reveal();
  }

  private startStop(index: number): void {
    if (this.screen !== 'map') return;
    const stop = this.worldProgress().stops[index];
    if (!stop) return;
    const entry = enterStop(stop, new Set(completedLevels()));
    if (!entry) return;
    this.breaks?.leave();
    sfx.unlock(); this.activeStop = { index, replay: entry.replay };
    if (!entry.replay && this.source === 'campaign' && entry.index === this.boardIndex && this.runtime.game.actions.length > 0) {
      this.world.cover(); this.world.hide();
      sfx.boardAmbience(true, stop.chapter);
      this.screen = 'game'; document.body.dataset['screen'] = 'game';
      this.accumulator = 0; this.redraw = true;
      this.localize(); this.runtime.resize(); this.runtime.render(0, 0);
      this.lastFrame = performance.now();
      if (this.runtime.status === 'jammed' && !this.runtime.busy) this.jamCard();
      this.checkEnding(); this.refresh(); this.world.reveal();
      return;
    }
    this.loadBoard(entry.index, 'campaign');
  }

  /** One built level again for its gold: its win leads back to the island, not on to the next puzzle. */
  private replayLevel(index: number): void {
    if (this.screen !== 'map') return;
    sfx.unlock(); this.activeStop = { index: Math.floor(index / LEVELS_PER_STOP), replay: true, alone: true };
    this.loadBoard(index, 'campaign');
  }

  private nextRoundLevel(): number | null {
    if (this.activeStop?.alone) return null;
    const index = this.activeStop?.index ?? Math.floor(this.boardIndex / 3);
    const stop = this.worldProgress().stops[index];
    // A stop that has just been finished is built first, also after one of its levels was played again from the menu.
    if (!stop || (!demoEntry && this.unbuilt === stop.index)) return null;
    return nextInStop(stop, this.boardIndex, new Set(completedLevels()), this.activeStop?.replay ?? false);
  }

  private leaveBoard(preserveFinalLoad = false): void {
    this.pointer.cancel(); this.setFast(false);
    if (!preserveFinalLoad) sfx.cancel();
    sfx.boardAmbience(false);
    window.clearTimeout(this.winTimer); window.clearTimeout(this.hintTimer); window.clearTimeout(this.instructionTimer);
    this.card.hidden = true; this.win.close(); this.ring.hidden = true; this.setMessage('');
    // Closing the picker refreshes the guide, so what it shows and says is put away after that.
    this.showLevels(false);
    element('guide').hidden = element('guide-pointer').hidden = element('instruction').hidden = true;
    this.say('');
    if (element('boot').hidden) {
      if (this.screen === 'game') this.runtime.render(0, 0);
      this.world.cover();
    }
    this.accumulator = 0; this.lastFrame = performance.now();
  }

  private showMap(chapter?: number, construct = false, earnedFilm = false, preserveFinalLoad = false): void {
    this.workshopRoute(null);
    this.leaveBoard(preserveFinalLoad);
    this.unbuilt = null;
    const progress = this.worldProgress();
    const current = chapter ?? Math.floor(Math.min(progress.frontier, Math.max(0, progress.stops.length - 1)) / 10);
    this.world.show(progress, current, construct);
    element('level-name').textContent = t('Levels', 'Niveaux');
    if (earnedFilm) {
      const pending = progress.chapters.find(item => item.complete && !filmSeen(item.key));
      if (pending) this.world.playFilm(pending.index, true);
    }
    this.world.reveal();
  }

  private showWorkshop(focusId?: string): void {
    this.workshopRoute(null);
    this.leaveBoard();
    this.world.workshop(this.workshopLevels, this.worldProgress(), focusId, this.trials.map(({ cards }) => cards((id) => this.loadBoard(this.workshopLevels.findIndex((level) => level.id === id), 'workshop'))));
    element('level-name').textContent = t('Levels', 'Niveaux');
    this.world.reveal();
  }

  private workshopRoute(id: string | null): void {
    const url = new URL(location.href);
    if (id === null) url.searchParams.delete('workshop'); else url.searchParams.set('workshop', id);
    if (url.href !== location.href) history.replaceState(null, '', url);
  }

  private readonly frame = (now: number): void => {
    requestAnimationFrame(this.frame);
    if (!frameDue(now, this.lastFrame)) return;
    const seconds = Math.min(Math.max((now - this.lastFrame) / 1000, 0), 0.25);
    this.lastFrame = now;
    if (!this.manualClock && !this.demoMenuOpen && !this.covered && !document.hidden) {
      const drawn = this.advance(seconds, true, now);
      if (this.onFirstScreen && (this.screen === 'game' || this.screen === 'workshop' ||
          (this.screen === 'film' ? ['ready','unavailable'].includes(this.stage.canvas.dataset.worldFilm ?? '') :
            ['ready','unavailable'].includes(this.stage.canvas.dataset.worldScene ?? '')))) {
        element('boot').hidden = true;
        this.world.arrive();
        element('hud').removeAttribute('inert');
        this.onFirstScreen();
        this.onFirstScreen = undefined;
      }
      // Only drawn frames say anything about the device: a still board skips drawing and costs nothing.
      if (drawn && this.screen === 'game') {
        this.slowTime += seconds;
        this.slowFrames++;
      }
      if (this.slowTime >= 2.5) {
        if (this.slowTime / this.slowFrames > App.SLOW_FRAME_SECONDS && this.stage.lowerQuality()) this.redraw = true;
        this.slowTime = 0;
        this.slowFrames = 0;
      }
    }
  };

  /** Runs the ticks due and draws, unless the board was still before and after; true when it drew. */
  advance(seconds: number, draw = true, frameTime?: number): boolean {
    if (this.screen !== 'game') {
      const drawn = draw && this.world.advance(this.screen === 'film' ? seconds : Math.min(seconds, 0.05));
      this.breaks?.rest(seconds, this.world.settled);
      return drawn;
    }
    const wasStill = this.runtime.still === true;
    if (this.ending === 'won' && !this.winSettled) {
      // RAF and the footer share a wall-clock deadline. Manual playback advances by supplied intervals.
      this.advanceWinTo(frameTime === undefined ? this.winElapsed + seconds : (frameTime - this.winStarted) / 1000);
    }
    this.accumulator += Math.min(seconds * this.speed, 0.25);
    const limit = 8 * this.speed;
    let steps = 0;
    while (this.accumulator >= FIXED_SECONDS && steps < limit) {
      this.accumulator -= FIXED_SECONDS;
      this.ticks++;
      this.feedback(this.runtime.step());
      steps++;
    }
    if (steps === limit) this.accumulator = 0;
    const drawn = draw && (this.redraw || !wasStill || this.runtime.still !== true);
    if (drawn) {
      this.redraw = false;
      this.runtime.render(this.accumulator / FIXED_SECONDS, seconds);
    }
    this.checkEnding();
    if (drawn || !wasStill || this.load.dataset['ended'] !== undefined) this.refresh();
    return drawn;
  }

  private activate(target: string, keepFocus = false): void {
    if (this.screen !== 'game') return;
    this.redraw = true;
    this.dismissPrompts();
    if (keepFocus) this.pointAt(target, 'keys');
    this.feedback(this.runtime.activate(target));
    this.checkEnding();
    this.refresh();
  }

  /** Picking up a piece answers the hint and the instruction, whether by tap or by drag. */
  private dismissPrompts(): void {
    this.dropHint();
    element('instruction').hidden = true;
  }
  /** A hint belongs to the position it was asked in: its ring and its words go with the next tap or drop, Undo or Restart. */
  private dropHint(): void {
    window.clearTimeout(this.hintTimer);
    this.ring.hidden = true;
    this.focusTarget = null;
    this.setMessage('');
  }

  /** One ring, two meanings: a hint pulses and leaves by itself; the place the keys have reached is dashed, still, and stays. */
  private pointAt(target: string, by: 'hint' | 'keys'): void {
    window.clearTimeout(this.hintTimer);
    this.focusTarget = target;
    this.ring.hidden = false;
    this.ring.classList.toggle('keys', by === 'keys');
    this.placeRing();
    if (by === 'hint') this.hintTimer = window.setTimeout(() => { this.ring.hidden = true; this.focusTarget = null; }, 6000);
  }

  private placeRing(targets = this.runtime.targets()): void {
    const focus = this.focusTarget ? targets[this.focusTarget] : undefined;
    if (focus) {
      this.ring.style.left = `${focus.x}px`;
      this.ring.style.top = `${focus.y}px`;
    } else if (!this.ring.hidden) this.ring.hidden = true;
  }

  private hint(): void {
    if (this.screen !== 'game') return;
    if (this.runtime.status !== 'playing') return;
    sfx.unlock();
    this.dropHint();
    this.helped = true;
    const events = this.runtime.hint();
    // "Wait for the belt" is not a hint: only a move shown to the player counts.
    if (events.some((event) => event.target)) this.attempt.hinted = true;
    this.feedback(events);
  }

  /** A crate, lorry or tube is finished: the combo grows in the counter pill. Returns the links before this one. */
  private finished(): number {
    const links = this.combo.finish(this.comboClock);
    this.observe();
    if (links && !matchMedia('(prefers-reduced-motion: reduce)').matches) this.load.animate([{ scale: '1' }, { scale: '1.14' }, { scale: '1' }], { duration: 260, easing: 'ease-out' });
    return links;
  }
  private get comboClock(): number { return this.runtime.moves ?? this.ticks * FIXED_SECONDS; }
  private observe(): void { this.attempt.observe(this.runtime.moves ?? this.combo.count); }

  /** Written only when the picture changes: the line moves in steps of a pixel or so. */
  private refreshCombo(): void {
    const { attempt, runtime: { moves } } = this;
    // Tube Sort is judged on moves, so its pill counts them instead of a chain.
    const spent = moves === undefined || attempt.target === undefined ? undefined : `${moves}/${attempt.target}`;
    if (this.load.dataset['moves'] !== spent) { if (spent) this.load.dataset['moves'] = spent; else delete this.load.dataset['moves']; }
    this.load.classList.toggle('over', spent !== undefined && !attempt.reached);
    const now = this.comboClock, open = this.ending === 'none' && moves === undefined, live = open && this.combo.alive(now);
    const left = live ? Math.ceil(this.combo.left(now) * 80) / 80 : 0;
    if (left !== this.comboLeft) { this.comboLeft = left; this.load.style.setProperty('--combo-left', String(left)); }
    // From the first finish the dots still to come show what the third marble asks for. They stay until it is reached, so the pill keeps its width.
    const aim = open && attempt.best && !attempt.reached ? attempt.target! : 0;
    // A lone finish shows only against the dim dots.
    const shown = live && (aim > 0 || this.combo.count > 1);
    if (shown) { this.comboSeen = this.ticks; this.comboCount = this.combo.count; }
    // A chain that ran out fades from its last count, also when the next one starts; an undone one is gone at once.
    if (!this.combo.count) this.comboSeen = -Infinity;
    const count = shown || aim ? this.combo.count : this.ticks - this.comboSeen < App.COMBO_FADE_TICKS * this.speed ? this.comboCount : 0;
    const dots = aim || count > 1 ? `${count}/${Math.max(count, aim)}` : undefined;
    const { dataset, style } = this.load;
    if (dots !== undefined && !shown) dataset['ended'] = aim ? 'aim' : 'gone'; else delete dataset['ended'];
    if (dots === dataset['combo']) return;
    delete dataset['combo'];
    delete dataset['more'];
    if (!dots) return;
    dataset['combo'] = dots;
    if (count > 5) dataset['more'] = `x${count}`;
    style.setProperty('--combo', String(count));
    style.setProperty('--combo-aim', String(Math.max(count, aim)));
  }

  private feedback(events: readonly Feedback[]): void {
    this.observe();
    // Fast forward triples the event rate, so the small per-marble sounds rest and only the payoffs play.
    const quiet = this.speed > 1;
    if (events.length) this.redraw = true;
    for (const event of events) {
      switch (event.type) {
        case 'tap': if (!quiet) { sfx.tap(); } break;
        case 'move': sfx.release(); break;
        case 'match': sfx.boxFilled(this.finished()); break;
        case 'blocked': sfx.blocked(); break;
        case 'impact': if (!quiet) sfx.impact(event.strength ?? 0.2); break;
        case 'deliver': if (!quiet) sfx.deliver(event.slot ?? 0); break;
        case 'landing': if (event.arrival === 3) sfx.landing(3, this.finished()); else if (!quiet) sfx.landing(event.arrival); break;
        case 'message': break;
      }
      if (event.text) this.setMessage(event.text, 5500, event.type === 'blocked');
      if (event.target) {
        this.pointAt(event.target, 'hint');
      }
    }
  }

  private undo(): void {
    if (this.screen !== 'game') return;
    this.pointer.cancel();
    sfx.unlock();
    if (!this.runtime.undo()) return;
    this.helped = true;
    this.combo.clear();
    this.observe();
    sfx.cancel();
    this.redraw = true;
    window.clearTimeout(this.winTimer);
    sfx.undo();
    this.ending = 'none';
    this.winSaved = false;
    this.quietWin = false;
    this.card.hidden = true;
    this.win.close();
    this.dropHint();
    this.runtime.render(0, 0);
    this.refresh();
  }

  /** The rules have a win before its last marbles land, so it is saved at once: closing the page then loses nothing. */
  private saveWin(): void {
    const level = this.levels[this.boardIndex];
    if (this.runtime.status !== 'won' || !level) return;
    const { gold } = this.attempt;
    if (this.winSaved) {
      // The last lorry can still lengthen the chain while it leaves.
      if (gold > this.gold && this.ending === 'none') { this.gold = gold; markCompleted(level.id, gold); }
      return;
    }
    this.winSaved = true;
    this.gold = gold;
    this.winFresh = !isCompleted(level.id);
    markCompleted(level.id, gold);
    const stop = this.campaignStop();
    if (this.winFresh && stop?.status === 'built') this.unbuilt = stop.index;
  }

  private checkEnding(): void {
    this.saveWin();
    if (this.runtime.busy || this.runtime.status === 'playing' || this.ending !== 'none') return;
    this.ending = this.runtime.status;
    if (this.ending === 'won') {
      const level = this.levels[this.boardIndex];
      if (!level) return;
      sfx.finalLoad();
      this.renderChips();
      element('guide').hidden = element('instruction').hidden = true;
      this.burstAt = this.runtime.celebrate?.(this.quietWin || this.speed > 1 ? .45 : this.helped ? .65 : 1) ?? 0;
      this.sheetWait = Math.max(0, this.burstAt + BURST_TO_SHEET - RISE);
      this.winStarted = performance.now();
      this.winElapsed = 0;
      this.winSettled = false;
      this.fillWin();
      this.winTimer = window.setTimeout(() => this.finishWin('timeout'), this.winHold * 1000);
    } else {
      sfx.jam();
      this.jamCard();
    }
  }

  private get winHold(): number { return WIN_HOLD_SECONDS + this.burstAt; }

  private advanceWinTo(seconds: number): void {
    const elapsed = Math.min(seconds, this.winHold);
    if (elapsed <= this.winElapsed) return;
    this.runtime.advanceCelebration?.(elapsed - this.winElapsed);
    // A slow page hears it as late as it sees it; one that goes straight to the result hears nothing.
    if (this.winElapsed < this.burstAt && elapsed >= this.burstAt && elapsed < this.winHold) sfx.lastBurst();
    this.winElapsed = elapsed;
    this.win.advance(elapsed - this.sheetWait);
    if (this.win.shown) this.noteResult();
  }

  private finishWin(reason: 'timeout' | 'skip'): void {
    if (this.screen !== 'game' || this.runtime.status !== 'won') return;
    if (reason === 'timeout') this.advanceWinTo(this.winHold);
    this.winSettled = true;
    this.runtime.finishCelebration?.();
    if (reason === 'skip') sfx.cancel();
    this.redraw = document.hidden;
    if (!document.hidden) this.runtime.render(this.accumulator / FIXED_SECONDS, 0);
    this.win.finish(reason === 'skip' || document.hidden);
    this.noteResult();
  }

  /** The map builds a finished stop; every other win goes on inside its stop, or back to where the level came from. */
  private continue(): void {
    ignoreSecondTap(element('win-next'));
    if (demoEntry) returnToDemoMenu();
    else if (this.source === 'workshop') { const next = this.nextTrial(); if (next === null) this.showWorkshop(); else this.loadBoard(next, 'workshop'); }
    else {
      const next = this.nextRoundLevel();
      if (next !== null) { this.loadBoard(next); return; }
      const built = this.unbuilt;
      // A replay for gold comes back to its own island, whatever film another one still holds.
      const earning = !this.activeStop?.alone;
      this.showMap(Math.floor(this.boardIndex / CHAPTER_LEVELS), earning, earning, true);
      // An island's last stop leads to its film instead.
      if (built !== null && this.world.mode === 'map') this.breaks?.built(built);
    }
  }

  private refresh(): void {
    const level = this.levels[this.boardIndex];
    if (!level) return;
    const counter = this.runtime.counter;
    const loadText = `${counter.label} ${counter.value}`;
    if (this.load.textContent !== loadText) this.load.textContent = loadText;
    this.load.classList.toggle('full', Boolean(counter.full) && this.runtime.status === 'playing');
    this.load.classList.toggle('jammed', this.runtime.status === 'jammed');
    this.refreshCombo();
    this.undoButton.disabled = !this.runtime.canUndo;
    this.undoButton.classList.toggle('attention', this.runtime.status === 'jammed' || this.runtime.deadEnd === true);
    button('hint').disabled = this.runtime.status !== 'playing';
    const ended = this.runtime.status !== 'playing';
    // Writing an unchanged value still dirties the page's layout, so only real changes are written.
    for (const { element: fast } of this.fastButtons) if (fast.disabled !== ended) fast.disabled = ended;
    if (this.runtime.status === 'won' && this.speed > 1) this.quietWin = true;
    if (ended) this.setFast(false);
    const targets = this.runtime.targets();
    const targetKey = Object.keys(targets).join(',');
    if (targetKey !== this.targetKey) {
      this.targetKey = targetKey;
      element('board-controls').replaceChildren(...Object.entries(targets).map(([id, point]) => {
        const control = document.createElement('button');
        control.textContent = point.label ?? id;
        control.addEventListener('click', () => { sfx.unlock(); this.activate(id); });
        control.addEventListener('focus', () => this.pointAt(id, 'keys'));
        return control;
      }));
    }
    Object.entries(targets).forEach(([id, point], index) => {
      const control = element('board-controls').children.item(index);
      const label = point.label ?? id;
      if (control && control.textContent !== label) control.textContent = label;
    });
    this.placeRing(targets);
    this.refreshGuide(targets);
  }

  private finishGuide(): void {
    if (this.runtime.guideId) setGuideSeen(this.runtime.guideId);
    this.guiding = false;
    element('guide').hidden = true;
    element('guide-pointer').hidden = true;
    element('instruction').hidden = true;
  }

  private refreshGuide(targets: Record<string, ScreenPoint>): void {
    const step = this.screen === 'game' && this.guiding ? this.runtime.guide?.() : undefined;
    const panel = element('guide');
    const pointer = element('guide-pointer');
    if (!step) {
      if (!panel.hidden) panel.hidden = true;
      if (!pointer.hidden) pointer.hidden = true;
      if (this.screen === 'game' && this.runtime.readout !== undefined) this.say(this.runtime.readout);
      return;
    }
    if (step.done) { this.say(step.text); this.finishGuide(); return; }
    panel.hidden = !element('levels').hidden || this.ending !== 'none';
    this.say(step.text);
    const at = step.target ? targets[step.target] : undefined;
    pointer.hidden = !at || panel.hidden;
    if (at) { pointer.style.left = `${at.x}px`; pointer.style.top = `${at.y}px`; }
  }

  private localize(): void {
    document.documentElement.lang = locale();
    for (const [id, label] of Object.entries({
      undo: t('Undo', 'Annuler'), restart: t('Restart', 'Recommencer'), hint: t('Hint', 'Indice'), fast: t('Fast forward ×3 (hold)', 'Avance rapide ×3 (maintenir)'), faster: t('Fast forward ×5 (hold)', 'Avance rapide ×5 (maintenir)'), mute: t('Sound', 'Son'),
      scene: t('Puzzle board', 'Plateau de jeu'), chips: t('Round levels', 'Niveaux de l’étape'), 'board-controls': t('Board pieces', 'Pièces du plateau'), patterns: t('Container patterns', 'Motifs des contenants'),
      'guide-skip': t('Skip guide', 'Passer le guide'), levels: t('Levels', 'Niveaux'), 'levels-toggle': t('Levels', 'Niveaux'), 'menu-close': t('Close menu', 'Fermer le menu'), 'menu-settings': t('Settings and help', 'Réglages et aide'), 'menu-back': t('Back to levels', 'Retour aux niveaux'),
    })) element(id).setAttribute('aria-label', label);
    for (const [id, text] of Object.entries({
      'language-label': t('Language', 'Langue'), 'skip-label': t('Skip guide', 'Passer le guide'), 'menu-heading': t('Settings and help', 'Réglages et aide'), 'help-label': t('How to play', 'Comment jouer'),
      'guide-replay': t('Restart with guide', 'Recommencer avec le guide'), 'copy-replay': t('Copy this game for a bug report', 'Copier cette partie pour signaler un bug'), 'guide-pointer-label': t('Tap here', 'Touchez ici'),
    })) element(id).textContent = text;
    for (const language of ['en', 'fr'] as const) button(`language-${language}`).setAttribute('aria-pressed', String(locale() === language));
    button('guide-replay').hidden = !this.runtime.guideId;
    button('copy-replay').hidden = !new URLSearchParams(location.search).has('diagnostics');
    element('patterns').replaceChildren(...PALETTE.map((color) => {
      const item = document.createElement('span');
      const icon = document.createElement('canvas');
      icon.width = icon.height = 64;
      icon.style.width = icon.style.height = '24px';
      icon.style.verticalAlign = 'middle';
      icon.setAttribute('aria-hidden', 'true');
      const context = icon.getContext('2d');
      if (context) {
        context.fillStyle = COLORS[color].base;
        context.fillRect(0, 0, 64, 64);
        context.fillStyle = cargoInk(color);
        drawSymbol(context, color, 32, 32, 19);
      }
      item.append(icon, ` ${colorName(color)}`);
      item.setAttribute('role', 'img');
      item.setAttribute('aria-label', `${patternName(color)} = ${colorName(color)}`);
      return item;
    }));
    const level = this.levels[this.boardIndex];
    if (!level) return;
    element('level-name').textContent = `${this.numberOf(level, this.boardIndex)} · ${level.name}`;
    element('level-title').textContent = `${level.title} · ${difficultyName(level.difficulty)}`;
    element('level-help').textContent = level.instructions;
    element('instruction').textContent = this.runtime.guide?.().prompt ?? t('Follow the hand', 'Suivez la main');
    this.renderChips();
  }

  private jamCard(): void {
    element('guide').hidden = element('instruction').hidden = true;
    element('card-title').textContent = this.runtime.jamSummary ?? t('No moves left', 'Aucun coup possible');
    element('card-body').textContent = this.runtime.jamReason;
    button('card-restart').textContent = t('Restart', 'Recommencer');
    button('card-action').textContent = t('Undo', 'Annuler');
    this.card.hidden = false;
    this.noteResult();
  }

  /** In a demo the browser's Back button closes a result, so showing one adds a history entry. */
  private noteResult(): void {
    if (demoEntry && !this.restoringOverlay && !history.state?.overlay) history.pushState({ ...history.state, overlay: 'result' }, '');
  }
  private leaveResult(): void {
    if (demoEntry && history.state?.overlay === 'result') history.back();
  }

  private campaignStop() { return this.source === 'campaign' ? this.worldProgress().stops[Math.floor(this.boardIndex / 3)] : undefined; }

  private fillWin(): void {
    const level = this.levels[this.boardIndex]!;
    const project = this.source === 'workshop' ? workshopProject(level.id) : undefined;
    const stop = this.campaignStop();
    const island = worldLocation(project?.chapter ?? stop?.chapter ?? 0).name;
    const build = !demoEntry && !!stop && this.unbuilt === stop.index;
    this.win.fill({
      gold: this.gold, seats: this.attempt.seats, hinted: this.attempt.hinted, best: this.attempt.best, target: this.attempt.target, moves: this.runtime.moves !== undefined, movesLabel: this.runtime.movesLabel,
      place: project ? island : stop ? t(`${island} · Stop ${stop.local + 1}`, `${island} · Étape ${stop.local + 1}`) : level.title,
      pips: stop?.levels.map((entry) => ({ kind: entry.kind, done: isCompleted(entry.id), fresh: this.winFresh && entry.id === level.id })) ?? [],
      build,
      action: demoEntry ? t('Back to demos', 'Retour aux démos') : this.source === 'workshop' && this.nextTrial() === null ? t('Back to workshop', 'Retour à l’atelier')
        : build ? t('Build', 'Construire') : this.source === 'campaign' && this.nextRoundLevel() === null ? t('Back to village', 'Retour au village') : t('Play next', 'Niveau suivant'),
    });
  }

  replay(): ReplayLog {
    const level = this.levels[this.boardIndex];
    if (!level) throw new Error(`No campaign level ${this.boardIndex}`);
    return replayLog(level.id, this.runtime.game);
  }

  /** The clipboard needs HTTPS. The development server on a phone falls back to a box to copy from. */
  private async copyReplay(): Promise<void> {
    sfx.unlock();
    const text = JSON.stringify(this.replay());
    this.showLevels(false);
    try {
      await navigator.clipboard.writeText(text);
      this.setMessage(t('Game copied. Paste it into your bug report.', 'Partie copiée. Collez-la dans votre signalement.'), 3000);
    } catch {
      window.prompt(t('Copy this game for your bug report', 'Copiez cette partie pour votre signalement'), text);
    }
  }

  private showLevels(open: boolean): void {
    const wasOpen = !element('levels').hidden;
    if (!open && wasOpen && demoEntry && !this.restoringOverlay && history.state?.overlay === 'levels') { this.leavingLevels = true; history.back(); }
    if (open) {
      this.breaks?.leave();
      this.pointer.cancel();
      this.setFast(false);
      this.renderChips(true);
      this.showMenuSettings(false, false);
    }
    element('levels').hidden = !open;
    element('levels-backdrop').hidden = !open;
    button('levels-toggle').setAttribute('aria-expanded', String(open));
    if (open) button('menu-close').focus({ preventScroll: true });
    else if (wasOpen) button(this.win.shown ? 'win-next' : 'levels-toggle').focus({ preventScroll: true });
    if (this.runtime) this.refreshGuide(this.runtime.targets());
  }

  private showMenuSettings(settings: boolean, focus = true): void {
    element('menu-main').hidden = settings;
    element('menu-secondary').hidden = !settings;
    button('map-open').hidden = settings || (!demoEntry && this.screen === 'map');
    button('menu-settings').hidden = settings;
    button('menu-back').hidden = !settings;
    element('menu-heading').hidden = !settings;
    if (focus) button(settings ? 'menu-back' : 'menu-settings').focus({ preventScroll: true });
  }

  private menuStop() {
    const progress = this.worldProgress();
    if (this.screen === 'map' || this.screen === 'workshop') {
      const stops = progress.chapters[this.world.currentChapter]?.stops;
      return stops?.find(stop => stop.status === 'available') ?? stops?.at(-1);
    }
    if (this.source === 'workshop') return undefined;
    return progress.stops.find(stop => this.boardIndex >= stop.firstLevel && this.boardIndex < stop.firstLevel + stop.levels.length);
  }

  /** The village owns the campaign; this menu only selects among one stop's three puzzles. */
  private renderChips(opening = false): void {
    if (demoEntry && this.source === 'campaign') {
      if (opening || !element('levels').hidden) {
        element('map-label').textContent = t('Back to demos', 'Retour aux démos');
        element('menu-round').textContent = t('All levels', 'Tous les niveaux');
        this.chips.replaceChildren(...CAMPAIGN.map((_, index) => this.chip(index)));
      }
      return;
    }
    const stop = this.menuStop();
    const project = this.source === 'workshop' && this.screen === 'game';
    element('map-label').textContent = project ? t('Back to workshop', 'Retour à l’atelier') : t('Back to village', 'Retour au village');
    element('menu-round').textContent = stop
      ? `${worldLocation(stop.chapter).name} · ${t(`Round ${stop.index + 1}`, `Étape ${stop.index + 1}`)}`
      : project ? t('Workshop', 'Atelier') : t('Trial level', 'Niveau d’essai');
    const indexes = stop ? stop.levels.map((_, offset) => stop.firstLevel + offset) : [this.boardIndex];
    this.chips.replaceChildren(...indexes.map(index => this.chip(index, this.screen !== 'game' && stop?.status === 'locked')));
  }

  private chip(index: number, locked = false): HTMLButtonElement {
    const menuSource = this.screen === 'game' ? this.source : 'campaign';
    const level = (menuSource === 'campaign' ? CAMPAIGN : this.workshopLevels)[index]!;
    const chip = document.createElement('button');
    const active = this.screen === 'game' && index === this.boardIndex, shown = this.numberOf(level, index);
    const completed = isCompleted(level.id);
    chip.className = 'chip';
    chip.dataset['level'] = String(index);
    chip.dataset['kind'] = level.kind;
    chip.classList.toggle('active', active);
    chip.classList.toggle('completed', completed);
    const name = document.createElement('span');
    name.className = 'level-game';
    name.textContent = level.name;
    const gold = goldFor(level.id);
    const number = document.createElement('span');
    number.className = gold ? 'level-gold' : 'level-number';
    number.setAttribute('aria-hidden', 'true');
    if (gold) for (let marble = 1; marble <= 3; marble++) number.append(Object.assign(document.createElement('i'), { className: marble <= gold ? 'on' : '' }));
    else number.textContent = String(shown);
    chip.append(levelIcon(level.kind), name, number);
    chip.setAttribute('aria-label', t(`Level ${shown}: ${level.name}${gold ? `, completed, ${goldLabel(gold)}` : ''}`, `Niveau ${shown} : ${level.name}${gold ? `, terminé, ${goldLabel(gold)}` : ''}`));
    chip.setAttribute('aria-current', active ? 'step' : 'false');
    chip.setAttribute('aria-disabled', String(locked));
    chip.addEventListener('click', () => {
      if (locked) return;
      sfx.unlock(); this.showLevels(false);
      const stop = menuSource === 'campaign' ? this.worldProgress().stops.find(stop => index >= stop.firstLevel && index < stop.firstLevel + stop.levels.length) : undefined;
      this.activeStop = stop ? { index: stop.index, replay: stop.status === 'built' } : null;
      if (!active) {
        if (this.screen === 'map' && stop && enterStop(stop, new Set(completedLevels()))?.index === index) this.startStop(stop.index);
        else this.loadBoard(index, menuSource);
      }
    });
    return chip;
  }

  /** The line only a screen reader hears. It belongs to the board on show, so every way in or out of a board clears it. */
  private say(text: string): void {
    const line = element('guide-text');
    if (line.textContent !== text) line.textContent = text;
  }

  private setMessage(text: string, hold = 0, alarm = false): void {
    window.clearTimeout(this.messageTimer);
    this.message.textContent = text;
    this.message.hidden = !text;
    this.message.classList.toggle('alarm', alarm);
    // The readout has said it already, and more fully.
    this.message.ariaHidden = text && this.runtime?.readout?.includes(text) ? 'true' : null;
    if (hold) this.messageTimer = window.setTimeout(() => this.setMessage(''), hold);
  }
  private key(event: KeyboardEvent): void {
    if (this.covered) return;
    if (!element('levels').hidden) {
      if (event.key === 'Escape') { event.preventDefault(); this.showLevels(false); }
      else if (event.key === 'Tab') {
        const controls = [...element('levels').querySelectorAll<HTMLElement>('button, summary')].filter(control => control.getClientRects().length > 0);
        const first = controls[0], last = controls.at(-1);
        if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last?.focus(); }
        else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus(); }
      }
      return;
    }
    if (this.demoMenuOpen || this.screen !== 'game') return;
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    if (event.target instanceof HTMLButtonElement && (event.key === 'Enter' || event.key === ' ')) return;
    if (event.key === 'u') this.undo();
    else if (event.key === 'f' || event.key === 'F') { if (!event.repeat) { sfx.unlock(); this.holdSpeed('key:f', App.FAST_SPEED, true); } }
    else if (event.key === 'g' || event.key === 'G') { if (!event.repeat) { sfx.unlock(); this.holdSpeed('key:g', App.FASTER_SPEED, true); } }
    else if (event.key === 'h' && !event.repeat) this.hint();
    else if (event.key === 'r' && !event.repeat) this.loadBoard(this.boardIndex);
    else if (event.key.startsWith('Arrow')) {
      event.preventDefault();
      this.stage.canvas.focus({ preventScroll: true });
      const keys = Object.keys(this.runtime.targets());
      const index = this.focusTarget ? keys.indexOf(this.focusTarget) : -1;
      const delta = event.key === 'ArrowLeft' || event.key === 'ArrowUp' ? -1 : 1;
      const next = keys[(index + delta + keys.length) % keys.length];
      if (next) this.pointAt(next, 'keys');
    } else if ((event.key === 'Enter' || event.key === ' ') && this.focusTarget) {
      event.preventDefault(); sfx.unlock(); this.activate(this.focusTarget, true);
    }
    this.refresh();
  }
  debugTargets(): Record<string, ScreenPoint> {
    const targets = this.runtime.targets();
    const result = this.win.shown ? 'win-next' : 'card-action';
    for (const id of ['undo', 'restart', 'hint', 'fast', 'faster', result]) {
      const rect = element(id).getBoundingClientRect();
      targets[id === result ? 'card' : id] = { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
    }
    return targets;
  }
  debugState(): Record<string, unknown> {
    const level = this.levels[this.boardIndex];
    return { screen: this.screen, source: this.source, worldChapter: this.world.currentChapter, worldView: this.world.mode,
      levelIndex: this.boardIndex, levelId: level?.id, kind: level?.kind, difficulty: level?.difficulty,
      ...this.runtime.inspect(), status: this.runtime.status, busy: this.runtime.busy, speed: this.speed, entities: this.stage.marbles.count };
  }
}
