import type * as THREE from 'three';
import type { AudioEngine } from '../../engine/audio.ts';
import type { InputFrame, InputManager } from '../../engine/input.ts';
import type { Particles } from '../../engine/particles.ts';
import type { Settings } from '../../engine/settings.ts';
import type { Caption } from '../../world/caption.ts';
import type { Collider } from '../../world/colliders.ts';
import type { MenuState } from '../../world/menuBoard.ts';
import type { HeroTextures } from '../heroTextures.ts';
import { HighNoonDuel } from './highNoonDuel.ts';

/** What the game shell lends to whichever mode is running. */
export interface ModeContext {
  readonly scene: THREE.Scene;
  readonly audio: AudioEngine;
  readonly input: InputManager;
  readonly particles: Particles;
  readonly caption: Caption;
  readonly colliders: readonly Collider[];
  readonly textures: HeroTextures;
  readonly settings: Settings;
  /** Score and labels shown on the board; call refreshMenu after changing it. */
  readonly menu: MenuState;
  refreshMenu(): void;
  /** Fades the picture as the player weakens: 1 is normal daylight. */
  setDaylight(level: number): void;
}

export interface GameMode {
  /** The board's main button, the confirm control, or Enter. */
  primaryAction(): void;
  /** The player let go of the mouse or left VR: abandon anything in progress. */
  suspend(): void;
  /** The board's rival button: puts the next man in the street. */
  nextRival(): void;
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
  create(context: ModeContext): GameMode;
}

/** Add future modes here; the shell only ever talks to the GameMode interface. */
export const MODES: readonly ModeDefinition[] = [
  { id: 'high-noon', name: 'High Noon Duel', create: (context) => new HighNoonDuel(context) },
];
