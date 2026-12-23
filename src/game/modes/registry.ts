import type * as THREE from 'three';
import type { AudioEngine } from '../../engine/audio.ts';
import type { InputFrame, InputManager } from '../../engine/input.ts';
import type { Particles } from '../../engine/particles.ts';
import type { Settings } from '../../engine/settings.ts';
import type { Caption } from '../../world/caption.ts';
import type { MenuState } from '../../world/menuBoard.ts';
import type { Stage } from '../../world/stage.ts';
import type { VenueId } from '../config.ts';
import type { HeroMaterials } from '../heroMaterials.ts';
import type { RecordBook } from '../records.ts';
import { HighNoonLadder } from './highNoonLadder.ts';
import { PosseAmbush } from './posseAmbush.ts';
import { SuddenDeath } from './suddenDeath.ts';
import { TrickShotRange } from './trickShotRange.ts';

/** What the game shell lends to whichever mode is running. */
export interface ModeContext {
  readonly scene: THREE.Scene;
  readonly audio: AudioEngine;
  readonly input: InputManager;
  readonly particles: Particles;
  readonly caption: Caption;
  /** The venue on show: its colliders, floor, bell, and the daylight level. */
  readonly stage: Stage;
  readonly materials: HeroMaterials;
  readonly settings: Settings;
  readonly records: RecordBook;
  /** The chalkboard's title, buttons and score lines; call refreshMenu after changing it. */
  readonly menu: MenuState;
  refreshMenu(): void;
  /**
   * Fades out, moves to another venue with the player back on their mark, calls `arrive`
   * while it is still dark, then fades in. Sounds, puffs and slowed walking are cleared.
   * `arrive` must hand the new `stage.colliders` to its Ballistics.
   */
  travel(venue: VenueId, arrive: () => void): void;
  /** Between `travel` and `arrive`. */
  readonly travelling: boolean;
}

export interface GameMode {
  /** The board's main button, the confirm control, or Enter. */
  primaryAction(): void;
  /** One of `menu.options` was pressed. */
  option(id: string): void;
  /** The player let go of the mouse or left VR: abandon anything in progress. */
  suspend(): void;
  /**
   * Another mode is taking over. Everything added to the scene comes out and has its geometry
   * freed (see disposeTree), and nothing may call back afterwards. The shell itself clears
   * sounds, particles, captions, daylight, walking pace, field of view and the menu.
   */
  dispose(): void;
  /** Whether the menu may take the trigger right now. */
  readonly menuAvailable: boolean;
  /** Rounds, for the desktop readout. */
  readonly chambers: readonly string[];
  /** The chamber under the hammer, or at the gate while it is open. */
  readonly currentChamber: number;
  readonly hint: string;
  readonly gunRaised: boolean;
  update(frame: InputFrame, dt: number, triggerIsClick: boolean): void;
}

export interface ModeDefinition {
  readonly id: string;
  readonly name: string;
  readonly blurb: string;
  /** Where it opens. */
  readonly venue: VenueId;
  /** Personal bests, for the saloon board. */
  record(records: RecordBook): string;
  create(context: ModeContext): GameMode;
}

/** Everything on the saloon's board, in order. The first is what a visitor finds on arrival. */
export const MODES: readonly ModeDefinition[] = [
  {
    id: 'ladder', name: 'High Noon Ladder', venue: 'mainStreet',
    blurb: 'Five outlaws, five places, noon to midnight',
    record: (r) => `Rung ${r.count('ladder.rung', '0')} of 5   Draw ${r.time('ladder.draw')}`,
    create: (context) => new HighNoonLadder(context),
  },
  {
    id: 'range', name: 'Trick-Shot Range', venue: 'range',
    blurb: 'Gongs, bottles and cans against the clock',
    record: (r) => `Best ${r.count('range.score')}   Reload ${r.time('range.reload')}`,
    create: (context) => new TrickShotRange(context),
  },
  {
    id: 'posse', name: 'Posse Ambush', venue: 'ambush',
    blurb: 'Hold the street, wave after wave, with little brass',
    record: (r) => `Wave ${r.count('posse.wave')}   Best ${r.count('posse.score')}`,
    create: (context) => new PosseAmbush(context),
  },
  {
    id: 'sudden', name: 'Sudden Death', venue: 'mainStreet',
    blurb: 'Endless quick draws. Not every sound is the bell',
    record: (r) => `Streak ${r.count('sudden.streak')}   Draw ${r.time('sudden.draw')}`,
    create: (context) => new SuddenDeath(context),
  },
];
