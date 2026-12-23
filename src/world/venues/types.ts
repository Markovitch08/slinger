import type * as THREE from 'three';
import type { SoundName } from '../../engine/foley.ts';
import type { VenuePalette } from '../../game/config.ts';
import type { Collider } from '../colliders.ts';
import type { WorldMaterials } from '../materials.ts';

export interface VenueKit {
  /** Shared for the whole session: use them, never dispose them. */
  readonly materials: WorldMaterials;
  readonly palette: VenuePalette;
}

/** One location, built from scratch each time it is shown. */
export interface VenueSet {
  /** Every geometry in here belongs to the venue and is freed when it leaves the stage. */
  readonly group: THREE.Group;
  readonly colliders: readonly Collider[];
  /** Where the draw cue sounds from. */
  readonly bell: THREE.Vector3;
  /** How far the player may walk; PLAYER.bounds if left out. */
  readonly bounds?: { readonly x: number; readonly zMin: number; readonly zMax: number };
  /** Sounds that repeat for as long as the venue is up. */
  readonly ambience?: readonly { sound: SoundName; at: THREE.Vector3; gain: number; rate?: number }[];
  floorAt(x: number, z: number): number;
  update?(dt: number): void;
}

export type VenueBuilder = (kit: VenueKit) => VenueSet;
