import * as THREE from 'three';
import type { AudioEngine, LoopHandle } from '../engine/audio.ts';
import { disposeTree } from '../engine/geometry.ts';
import type { Terrain } from '../engine/input.ts';
import { setBacklight, setSkyDitherScale } from '../engine/retroMaterial.ts';
import { PLAYER, VENUES } from '../game/config.ts';
import type { VenueId } from '../game/config.ts';
import type { Collider } from './colliders.ts';
import { ground } from './ground.ts';
import { aimSun, createSun, EnvironmentBaker } from './lighting.ts';
import type { WorldMaterials } from './materials.ts';
import { DustMotes } from './props.ts';
import { Sky } from './sky.ts';
import { VENUE_BUILDERS } from './venues/index.ts';
import type { VenueSet } from './venues/types.ts';

/**
 * Shows one venue at a time. The sky, sun and dust stay put and are only repainted, and
 * the number of lights never changes: either would make three.js recompile every material.
 */
export class Stage implements Terrain {
  id: VenueId = 'mainStreet';
  /** What bullets and boots meet: the venue, plus the fixtures that stand in all of them. */
  colliders: readonly Collider[] = [];
  bounds: NonNullable<Terrain['bounds']> = PLAYER.bounds;
  private set: VenueSet | null = null;
  private readonly scene: THREE.Scene;
  private readonly renderer: THREE.WebGLRenderer;
  private readonly materials: WorldMaterials;
  private readonly audio: AudioEngine;
  private readonly fixtures: readonly Collider[];
  private readonly sky = new Sky();
  private readonly sun = createSun();
  private readonly motes = new DustMotes();
  private readonly fog = new THREE.Fog(0, 1, 2);
  private readonly baker: EnvironmentBaker;
  private ambience: LoopHandle[] = [];
  private exposure = 1;
  private light = 1;

  constructor(
    scene: THREE.Scene, renderer: THREE.WebGLRenderer, materials: WorldMaterials,
    audio: AudioEngine, fixtures: readonly Collider[], first: VenueId,
  ) {
    this.scene = scene;
    this.renderer = renderer;
    this.materials = materials;
    this.audio = audio;
    this.fixtures = fixtures;
    this.baker = new EnvironmentBaker(renderer, this.sky.mesh);
    scene.fog = this.fog;
    scene.add(this.sky.mesh, this.sun, this.sun.target, this.motes.mesh);
    this.show(first);
  }

  /** The draw cue sounds from here. */
  get bell(): THREE.Vector3 {
    return this.set!.bell;
  }

  floorAt(x: number, z: number): number {
    return this.set!.floorAt(x, z);
  }

  /** Swaps the venue. Colliders are replaced, so anything holding them must read them again. */
  show(id: VenueId): void {
    if (this.set && id === this.id) {
      if (this.ambience.some((loop) => loop.stopped)) this.startAmbience(this.set);
      return;
    }
    if (this.set) disposeTree(this.set.group);
    const { palette } = VENUES[id];
    const set = VENUE_BUILDERS[id]({ materials: this.materials, palette });
    this.id = id;
    this.set = set;
    this.colliders = [...set.colliders, ...this.fixtures];
    this.bounds = set.bounds ?? PLAYER.bounds;
    ground.floorAt = set.floorAt;
    this.scene.add(set.group);

    this.sky.paint(palette);
    this.motes.paint(palette);
    aimSun(this.sun, palette);
    this.fog.color.set(palette.fog);
    this.fog.near = palette.fogNear;
    this.fog.far = palette.fogFar;
    setBacklight(palette.rim, palette.tell, palette.sunDirection);
    setSkyDitherScale(palette.skyDither);
    this.scene.environment = this.baker.for(palette);
    this.scene.environmentIntensity = palette.environment;
    this.exposure = palette.exposure;
    this.daylight(this.light);
    this.renderer.shadowMap.needsUpdate = true;
    this.startAmbience(set);
  }

  /** Dims the whole picture: 1 is the venue as painted, 0 is black. */
  daylight(level: number): void {
    this.light = level;
    this.renderer.toneMappingExposure = this.exposure * level;
  }

  update(dt: number): void {
    this.set!.update?.(dt);
    this.motes.update(dt);
  }

  private startAmbience(set: VenueSet): void {
    for (const loop of this.ambience) loop.stop();
    this.ambience = (set.ambience ?? []).map(({ sound, at, gain, rate }) => this.audio.loop(sound, at, { gain, rate }));
  }
}
