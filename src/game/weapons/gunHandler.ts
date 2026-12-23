import * as THREE from 'three';
import type { AudioEngine } from '../../engine/audio.ts';
import type { InputFrame, InputManager } from '../../engine/input.ts';
import type { Particles } from '../../engine/particles.ts';
import { retroStandard } from '../../engine/retroMaterial.ts';
import type { Settings } from '../../engine/settings.ts';
import { REVOLVER } from '../config.ts';
import type { HeroTextures } from '../heroTextures.ts';
import { Casings } from './casings.ts';
import { Revolver } from './revolver.ts';
import { gloveGeometry, holsterGeometry, RevolverModel } from './revolverModel.ts';

const muzzlePosition = new THREE.Vector3();
const muzzleQuaternion = new THREE.Quaternion();
const muzzleDirection = new THREE.Vector3();
const recoilOffset = new THREE.Vector3();
const recoilRotation = new THREE.Quaternion();
const RIGHT = new THREE.Vector3(1, 0, 0);

export type FireListener = (origin: THREE.Vector3, direction: THREE.Vector3) => void;

/** The player's side of the gun: holster, draw, cock, fire, reload, and the hands themselves. */
export class GunHandler {
  readonly group = new THREE.Group();
  readonly revolver = new Revolver();
  /** Out of the leather. */
  drawn = false;
  private readonly model: RevolverModel;
  private readonly casings: Casings;
  private readonly holster: THREE.Mesh;
  private readonly gunGlove: THREE.Mesh;
  private readonly offGlove: THREE.Mesh;
  private readonly audio: AudioEngine;
  private readonly particles: Particles;
  private readonly input: InputManager;
  private readonly settings: Settings;
  private readonly onFire: FireListener;
  private held = false;
  private recoil = 0;
  private cockCooldown = 0;
  /** Cock-and-fire: time until the hammer that the trigger raised falls, or -1. */
  private pendingShot = -1;
  private reloadHeld = false;
  private reloadTimer = 0;

  constructor(
    textures: HeroTextures, audio: AudioEngine, particles: Particles,
    input: InputManager, settings: Settings, onFire: FireListener,
  ) {
    this.audio = audio;
    this.particles = particles;
    this.input = input;
    this.settings = settings;
    this.onFire = onFire;
    this.model = new RevolverModel(textures);
    this.casings = new Casings(this.model.materials.brass, audio);
    const leather = retroStandard({ map: textures.outlaw, vertexColors: true, roughness: 0.72, side: THREE.DoubleSide });
    const glove = gloveGeometry();
    this.gunGlove = new THREE.Mesh(glove, leather);
    this.offGlove = new THREE.Mesh(glove, leather);
    this.holster = new THREE.Mesh(holsterGeometry(), leather);
    for (const mesh of [this.gunGlove, this.offGlove, this.holster]) {
      mesh.castShadow = mesh.receiveShadow = true;
    }
    this.group.add(this.model.group, this.gunGlove, this.offGlove, this.holster, this.casings.mesh);
    this.model.sync(this.revolver);
  }

  /** Fresh cylinder, hammer down. */
  reset(): void {
    this.revolver.refill();
    this.pendingShot = -1;
    this.model.sync(this.revolver);
  }

  /** `triggerIsClick` is set while the pointer is on the menu: the trigger mustn't fire then. */
  update(frame: InputFrame, dt: number, triggerIsClick: boolean): void {
    this.updateHold(frame);
    this.pose(frame, dt);
    this.cockCooldown = Math.max(0, this.cockCooldown - dt);

    const usable = this.drawn && frame.presented > 0.85;
    if (usable) {
      if (frame.cock) this.cock();
      if (frame.trigger && !triggerIsClick) this.pullTrigger();
    }
    if (this.pendingShot >= 0) {
      this.pendingShot -= dt;
      if (this.pendingShot < 0 && this.drawn) this.drop();
    }
    this.updateReload(frame, dt, usable);
    this.model.update(this.revolver, dt);
    this.casings.update(dt);
  }

  private updateHold(frame: InputFrame): void {
    const wasDrawn = this.drawn;
    if (!frame.grip) this.held = false;
    else if (frame.handAtHolster || frame.source === 'desktop') this.held = true;
    this.drawn = this.held && !frame.handAtHolster;
    if (this.drawn === wasDrawn) return;
    this.audio.play('leather', frame.holster.position, { gain: 0.9, rate: this.drawn ? 1.25 : 0.95 });
    this.input.pulse('gun', this.drawn ? 0.5 : 0.25, this.drawn ? 35 : 20);
    if (!this.drawn && this.revolver.cocked) {
      // Nobody holsters a cocked single-action: ease the hammer down.
      this.revolver.cocked = false;
      this.pendingShot = -1;
    }
  }

  private pose(frame: InputFrame, dt: number): void {
    const { gunHand, holster, offHand } = frame;
    const from = this.drawn || frame.source === 'desktop' ? gunHand : holster;
    this.recoil *= Math.exp(-REVOLVER.recoil.recover * dt);
    const gun = this.model.group;
    // Kick about the palm. In VR this is purely visual; the real wrist does the recovering.
    recoilRotation.setFromAxisAngle(RIGHT, this.recoil * REVOLVER.recoil.pitch);
    gun.quaternion.copy(from.quaternion).multiply(recoilRotation);
    recoilOffset.set(0, 0, this.recoil * REVOLVER.recoil.back).applyQuaternion(from.quaternion);
    gun.position.copy(from.position).add(recoilOffset);

    this.holster.position.copy(holster.position);
    this.holster.quaternion.copy(holster.quaternion);

    const mirror = this.input.gunHand === 'right' ? 1 : -1;
    const gripping = this.drawn || (frame.source === 'desktop' && frame.presented > 0.02);
    this.gunGlove.visible = gunHand.tracked && (frame.source === 'xr' || gripping);
    this.gunGlove.position.copy(gripping ? gun.position : gunHand.position);
    this.gunGlove.quaternion.copy(gripping ? gun.quaternion : gunHand.quaternion);
    this.gunGlove.scale.x = mirror;
    this.offGlove.visible = offHand.tracked;
    this.offGlove.position.copy(offHand.position);
    this.offGlove.quaternion.copy(offHand.quaternion);
    this.offGlove.scale.x = -mirror;
    this.group.updateMatrixWorld(true);
  }

  private cock(): void {
    if (this.cockCooldown > 0 || !this.revolver.cock()) return;
    this.cockCooldown = REVOLVER.cockTime;
    this.audio.play('cock', this.model.group.position, { gain: 1.1, rate: 0.97 + Math.random() * 0.06 });
    this.input.pulse('gun', 0.45, 30);
  }

  private pullTrigger(): void {
    if (this.pendingShot >= 0) return;
    this.model.kickTrigger();
    if (this.settings.hammerMode === 'cockAndFire' && !this.revolver.cocked && !this.revolver.gateOpen) {
      this.cock();
      if (this.revolver.cocked) this.pendingShot = REVOLVER.autoCockDelay;
      return;
    }
    this.drop();
  }

  private drop(): void {
    const result = this.revolver.pull();
    if (result !== 'fired') {
      // Hammer already down (or gate open): the trigger just rattles.
      const falls = result === 'dry';
      this.audio.play('dryFire', this.model.group.position, { gain: falls ? 1 : 0.35, rate: falls ? 1 : 1.5 });
      this.input.pulse('gun', falls ? 0.35 : 0.12, 20);
      return;
    }
    this.model.muzzle.getWorldPosition(muzzlePosition);
    this.model.muzzle.getWorldQuaternion(muzzleQuaternion);
    muzzleDirection.set(0, 0, -1).applyQuaternion(muzzleQuaternion);
    this.model.sync(this.revolver);
    this.particles.muzzle(muzzlePosition, muzzleDirection);
    this.audio.play('gunshot', muzzlePosition, { gain: 1.25, echo: 0.5, rate: 0.96 + Math.random() * 0.08 });
    this.audio.play('echo', muzzlePosition, { gain: 0.5, delay: 0.12, rate: 0.9 + Math.random() * 0.2 });
    this.input.pulse('gun', 1, 90);
    this.recoil = 1;
    this.onFire(muzzlePosition, muzzleDirection);
  }

  private updateReload(frame: InputFrame, dt: number, usable: boolean): void {
    if (!frame.reload || !usable) {
      this.reloadHeld = false;
      return;
    }
    this.reloadTimer -= dt;
    if (this.reloadHeld && this.reloadTimer > 0) return;
    this.reloadHeld = true;
    this.reloadTimer = REVOLVER.reloadRepeat;
    this.pendingShot = -1;
    const step = this.revolver.reloadStep();
    if (!step) return;
    const at = this.model.group.position;
    if (step === 'eject') {
      this.model.kickEjector();
      this.casings.drop(this.model.gate);
      this.audio.play('insert', at, { gain: 0.6, rate: 1.35 });
    } else if (step === 'insert') this.audio.play('insert', at, { gain: 0.9, rate: 0.95 + Math.random() * 0.1 });
    else this.audio.play('gate', at, { gain: 0.9, rate: step === 'openGate' ? 1 : 0.88 });
    this.input.pulse('gun', 0.3, 18);
    // Reload finished on a held button: wait for a fresh press before opening again.
    if (step === 'closeGate') this.reloadTimer = Infinity;
    this.model.sync(this.revolver);
  }
}
