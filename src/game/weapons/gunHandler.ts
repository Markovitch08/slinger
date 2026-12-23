import * as THREE from 'three';
import type { AudioEngine } from '../../engine/audio.ts';
import type { InputFrame, InputManager } from '../../engine/input.ts';
import { merge, tint } from '../../engine/geometry.ts';
import type { Particles } from '../../engine/particles.ts';
import type { Settings } from '../../engine/settings.ts';
import { DUEL, FAN, NERVE, RECOIL, RELOAD, REVOLVER } from '../config.ts';
import type { HeroMaterials } from '../heroMaterials.ts';
import { Casings } from './casings.ts';
import { Nerve } from './nerve.ts';
import { OffHand } from './offHand.ts';
import { Revolver } from './revolver.ts';
import {
  cartridgeGeometry, gloveGeometry, GUN_POINTS, holsterGeometry, pouchGeometry, RevolverModel,
} from './revolverModel.ts';

const muzzlePosition = new THREE.Vector3();
const shotDirection = new THREE.Vector3();
const offset = new THREE.Vector3();
const turn = new THREE.Quaternion();
const twist = new THREE.Euler(0, 0, 0, 'YXZ');
const roundMatrix = new THREE.Matrix4();

/** Desktop only: how the gun is brought up and rolled over to work on it, and where the off hand goes. */
const INSPECT = {
  offset: new THREE.Vector3(-0.09, 0.055, 0.1),
  turn: new THREE.Quaternion().setFromEuler(new THREE.Euler(0.5, 0.62, 0.38, 'YXZ')),
};
const DESKTOP_HAND = {
  rest: new THREE.Vector3(-0.1, -0.16, -0.06),
  rod: new THREE.Vector3(0.02, 0.0, -0.19),
  gate: new THREE.Vector3(0.05, 0.02, 0.03),
  hammer: new THREE.Vector3(-0.035, 0.105, -0.005),
};

export type FireListener = (origin: THREE.Vector3, direction: THREE.Vector3) => void;

/** The player's side of the gun: holster, draw, cock, fan, fire, reload, and the hands themselves. */
export class GunHandler {
  readonly group = new THREE.Group();
  readonly revolver = new Revolver();
  readonly nerve = new Nerve();
  /** Out of the leather. */
  drawn = false;
  /** Set by the duel: solid cover between the player and the outlaw. */
  sheltered = false;
  /** Set by the duel: a wound that spoils the player's aim. */
  wounded = false;
  /** Cartridges left on the belt. Every loading, by hand or quick, takes from here. */
  spare = Infinity;
  private readonly model: RevolverModel;
  private readonly casings: Casings;
  private readonly offHand = new OffHand();
  private readonly holster: THREE.Mesh;
  private readonly pouch: THREE.Mesh;
  private readonly gunGlove: THREE.Mesh;
  private readonly offGlove: THREE.Mesh;
  private readonly palm: THREE.InstancedMesh;
  private readonly aimDot: THREE.Mesh;
  private readonly audio: AudioEngine;
  private readonly particles: Particles;
  private readonly input: InputManager;
  private readonly settings: Settings;
  private readonly onFire: FireListener;
  /** True barrel direction: the hand, plus sway and muzzle climb. Bullets follow this. */
  private readonly aim = new THREE.Quaternion();
  private held = false;
  /** Visual snap of the gun after a shot. Never affects aim. */
  private kick = 0;
  /** What `kick` rises towards, so the barrel is still under its own flash as it lifts. */
  private kickGoal = 0;
  private climb = 0;
  private drift = 0;
  private cockCooldown = 0;
  private fanCooldown = 0;
  private fanSwing = 0;
  /** Cock-and-fire: time until the hammer that the trigger raised falls, or -1. */
  private pendingShot = -1;
  private quickReloading = false;
  private reloadTimer = 0;
  /** Desktop: 0 aiming .. 1 gun rolled over to load. */
  private inspect = 0;
  private readonly desktopHand = DESKTOP_HAND.rest.clone();
  private desktopWork: 'rest' | 'rod' | 'gate' = 'rest';

  constructor(
    materials: HeroMaterials, audio: AudioEngine, particles: Particles,
    input: InputManager, settings: Settings, onFire: FireListener,
  ) {
    this.audio = audio;
    this.particles = particles;
    this.input = input;
    this.settings = settings;
    this.onFire = onFire;
    this.model = new RevolverModel(materials);
    this.casings = new Casings(materials.brass, audio);
    const { leather } = materials;
    const glove = gloveGeometry();
    this.gunGlove = new THREE.Mesh(glove, leather);
    this.offGlove = new THREE.Mesh(glove, leather);
    this.holster = new THREE.Mesh(holsterGeometry(), leather);
    this.pouch = new THREE.Mesh(pouchGeometry(), leather);
    for (const mesh of [this.gunGlove, this.offGlove, this.holster, this.pouch]) {
      mesh.castShadow = mesh.receiveShadow = true;
    }
    // Cartridges held between the fingers of the off hand.
    this.palm = new THREE.InstancedMesh(cartridgeGeometry(true), materials.brass, RELOAD.handful);
    this.palm.frustumCulled = false;
    this.palm.visible = false;
    for (let i = 0; i < RELOAD.handful; i++) {
      this.palm.setMatrixAt(i, roundMatrix.makeTranslation((i - 1) * 0.014, 0.012, -0.03));
    }
    this.aimDot = new THREE.Mesh(
      merge([
        tint(new THREE.CircleGeometry(1, 12), 0x2a1710),
        tint(new THREE.CircleGeometry(0.62, 12).translate(0, 0, 0.01), 0xffe9bd),
      ]),
      materials.aimDot,
    );
    this.aimDot.renderOrder = 40;
    this.aimDot.visible = false;
    this.group.add(
      this.model.group, this.gunGlove, this.offGlove, this.holster, this.pouch, this.palm, this.casings.mesh, this.aimDot,
    );
    this.model.sync(this.revolver);
  }

  /** Fresh cylinder, hammer down, steady hand. */
  reset(): void {
    this.revolver.refill();
    this.nerve.reset();
    this.offHand.reset();
    this.pendingShot = -1;
    this.quickReloading = this.wounded = false;
    this.climb = this.drift = 0;
    this.model.sync(this.revolver);
  }

  /** Sweeps up spent brass, for a change of scene. */
  clearBrass(): void {
    this.casings.clear();
  }

  /** A bullet struck the gun hand: the gun is knocked off line and the hammer falls to safe. */
  jolt(): void {
    this.revolver.cocked = false;
    this.pendingShot = -1;
    this.kickGoal = RECOIL.fanKick;
    this.climb = RECOIL.maxClimb;
    this.drift = (Math.random() - 0.5) * RECOIL.maxClimb;
  }

  /** `triggerIsClick` is set while the pointer is on the menu: the trigger mustn't fire then. */
  update(frame: InputFrame, dt: number, triggerIsClick: boolean): void {
    this.updateHold(frame);
    this.updateAim(frame, dt);
    this.cockCooldown = Math.max(0, this.cockCooldown - dt);
    this.fanCooldown = Math.max(0, this.fanCooldown - dt);

    const usable = this.drawn && frame.presented > 0.85;
    if (frame.source === 'xr') {
      this.offHand.stock = this.spare;
      this.offHand.update(frame, frame.gunHand.position, this.aim, this.drawn, this.revolver.gateOpen, dt);
      if (this.offHand.palmed) {
        this.play('insert', 0.4, 1.4);
        this.input.pulse('off', 0.4, 25);
      }
    } else this.offHand.reset();
    if (usable) {
      if (this.revolver.gateOpen && !this.settings.quickReload) {
        if (frame.cock) this.indexCylinder();
      } else if (frame.cock) this.cock();
      if (frame.trigger && !triggerIsClick) this.pullTrigger();
      if ((frame.fan || this.offHand.fanned) && !triggerIsClick) this.fanHammer();
      this.updateReload(frame, dt);
    }
    if (this.pendingShot >= 0) {
      this.pendingShot -= dt;
      if (this.pendingShot < 0 && this.drawn) this.drop(false);
    }
    this.model.rodPull = this.offHand.rodPull;
    this.pose(frame, dt);
    this.model.update(this.revolver, dt);
    this.casings.update(dt);
    // A desktop screen has no iron sights to line up by eye, so mark where the barrel points.
    this.aimDot.visible = frame.source === 'desktop' && frame.engaged && usable && !this.revolver.gateOpen && !triggerIsClick;
  }

  private play(name: 'insert' | 'index' | 'rod' | 'gate', gain: number, rate: number): void {
    this.audio.play(name, this.model.group.position, { gain, rate: rate * (0.97 + Math.random() * 0.06) });
  }

  private updateHold(frame: InputFrame): void {
    const wasDrawn = this.drawn;
    if (!frame.grip) this.held = false;
    else if (frame.handAtHolster || frame.source === 'desktop') this.held = true;
    this.drawn = this.held && !frame.handAtHolster;
    if (this.drawn === wasDrawn) return;
    this.audio.play('leather', frame.holster.position, { gain: 0.9, rate: this.drawn ? 1.25 : 0.95 });
    this.input.pulse('gun', this.drawn ? 0.5 : 0.25, this.drawn ? 35 : 20);
    if (!this.drawn) {
      // Nobody holsters a cocked single-action, or one with its gate hanging open.
      this.revolver.cocked = false;
      this.revolver.closeGate();
      this.quickReloading = false;
      this.pendingShot = -1;
    }
  }

  private updateAim(frame: InputFrame, dt: number): void {
    const { quaternion } = frame.gunHand;
    shotDirection.set(0, 0, -1).applyQuaternion(quaternion);
    const raised = this.drawn && frame.presented > 0.85 && !this.revolver.gateOpen && shotDirection.y > Math.sin(NERVE.loweredPitch);
    this.nerve.update(dt, raised, this.sheltered, this.wounded);
    const settle = Math.exp(-RECOIL.climbRecover * dt);
    this.climb *= settle;
    this.drift *= settle;
    this.kick += (this.kickGoal - this.kick) * (1 - Math.exp(-RECOIL.kickAttack * dt));
    this.kickGoal *= Math.exp(-RECOIL.kickRecover * dt);
    this.aim.copy(quaternion);
    if (this.drawn) {
      twist.set(this.climb + this.nerve.pitch, this.drift + this.nerve.yaw, 0);
      this.aim.multiply(turn.setFromEuler(twist));
    }
  }

  private pose(frame: InputFrame, dt: number): void {
    const { gunHand, holster, offHand, pouch } = frame;
    const desktop = frame.source === 'desktop';
    const gun = this.model.group;
    if (this.drawn || desktop) {
      const goal = desktop && this.revolver.gateOpen && this.drawn ? 1 : 0;
      this.inspect += (goal - this.inspect) * (1 - Math.exp(-13 * dt));
      gun.quaternion.copy(this.aim);
      gun.position.copy(gunHand.position);
      if (this.inspect > 0.001) {
        gun.position.add(offset.copy(INSPECT.offset).multiplyScalar(this.inspect).applyQuaternion(gunHand.quaternion));
        gun.quaternion.multiply(turn.identity().slerp(INSPECT.turn, this.inspect));
      }
      // Kick about the palm. In VR this is purely visual; the real wrist does the recovering.
      gun.position.add(offset.set(0, 0, this.kick * RECOIL.kickBack).applyQuaternion(gun.quaternion));
      gun.quaternion.multiply(turn.setFromEuler(twist.set(this.kick * RECOIL.kickPitch, 0, 0)));
    } else {
      gun.position.copy(holster.position);
      gun.quaternion.copy(holster.quaternion);
    }
    this.holster.position.copy(holster.position);
    this.holster.quaternion.copy(holster.quaternion);
    this.pouch.position.copy(pouch.position);
    this.pouch.quaternion.copy(pouch.quaternion);

    const mirror = this.input.gunHand === 'right' ? 1 : -1;
    const gripping = this.drawn || (desktop && frame.presented > 0.02);
    this.gunGlove.visible = gunHand.tracked && (!desktop || gripping);
    this.gunGlove.position.copy(gripping ? gun.position : gunHand.position);
    this.gunGlove.quaternion.copy(gripping ? gun.quaternion : gunHand.quaternion);
    this.gunGlove.scale.x = mirror;

    if (desktop) this.poseDesktopHand(gun, dt);
    else {
      this.offGlove.visible = offHand.tracked;
      this.offGlove.position.copy(offHand.position);
      this.offGlove.quaternion.copy(offHand.quaternion);
    }
    this.offGlove.scale.x = -mirror;
    const rounds = desktop ? (this.offGlove.visible && this.desktopWork === 'gate' ? 1 : 0) : this.offHand.rounds;
    this.palm.visible = rounds > 0 && this.offGlove.visible;
    this.palm.count = Math.max(1, rounds);
    this.palm.position.copy(this.offGlove.position);
    this.palm.quaternion.copy(this.offGlove.quaternion);

    this.locateMuzzle(gunHand.position);
    this.aimDot.position.copy(muzzlePosition).addScaledVector(shotDirection.set(0, 0, -1).applyQuaternion(this.aim), DUEL.distance);
    this.aimDot.quaternion.copy(gunHand.quaternion);
    this.aimDot.scale.setScalar(this.input.aimDotRadius(DUEL.distance));
    this.group.updateMatrixWorld(true);
  }

  /** Desktop has no second controller, so the off hand acts out whatever the keys are doing. */
  private poseDesktopHand(gun: THREE.Object3D, dt: number): void {
    this.fanSwing = Math.max(0, this.fanSwing - dt / 0.3);
    const fanning = this.fanSwing > 0;
    this.offGlove.visible = this.drawn && (fanning || this.inspect > 0.25);
    if (!this.offGlove.visible) {
      this.desktopHand.copy(DESKTOP_HAND.rest);
      this.desktopWork = 'rest';
      return;
    }
    offset.copy(fanning ? DESKTOP_HAND.hammer : DESKTOP_HAND[this.desktopWork]);
    if (fanning) offset.z += Math.sin(this.fanSwing * 21) * 0.05;
    this.desktopHand.lerp(offset, 1 - Math.exp(-24 * dt));
    this.offGlove.position.copy(this.desktopHand).applyQuaternion(gun.quaternion).add(gun.position);
    this.offGlove.quaternion.copy(gun.quaternion).multiply(turn.setFromEuler(fanning ? twist.set(0.5, -1.35, 0) : twist.set(0.5, -0.5, 0.5)));
  }

  /** Muzzle position along the true aim, ignoring the visual kick. */
  private locateMuzzle(hand: THREE.Vector3): THREE.Vector3 {
    return muzzlePosition.copy(GUN_POINTS.muzzle).applyQuaternion(this.aim).add(hand);
  }

  private cock(): void {
    if (this.cockCooldown > 0 || !this.revolver.cock()) return;
    this.quickReloading = false;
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
    this.drop(false);
  }

  private fanHammer(): void {
    if (this.fanCooldown > 0 || this.revolver.gateOpen) return;
    this.fanCooldown = FAN.interval;
    this.pendingShot = -1;
    this.fanSwing = 1;
    this.model.kickTrigger();
    this.audio.play('cock', this.model.group.position, { gain: 0.7, rate: 1.5 });
    this.drop(true);
  }

  /** Lets the hammer fall. */
  private drop(fanned: boolean): void {
    const result = fanned ? this.revolver.fan() : this.revolver.pull();
    if (result !== 'fired') {
      // Hammer already down (or gate open): the trigger just rattles.
      const falls = result === 'dry';
      this.audio.play('dryFire', this.model.group.position, { gain: falls ? 1 : 0.35, rate: falls ? 1 : 1.5 });
      this.input.pulse('gun', falls ? 0.35 : 0.12, 20);
      return;
    }
    this.locateMuzzle(this.input.frame.gunHand.position);
    // Uniform over the cone's cross-section.
    const stray = (fanned ? FAN.spread : REVOLVER.spread) * Math.sqrt(Math.random());
    const around = Math.random() * Math.PI * 2;
    shotDirection.set(Math.cos(around) * stray, Math.sin(around) * stray, -1).normalize().applyQuaternion(this.aim);
    this.model.sync(this.revolver);
    this.particles.muzzle(muzzlePosition, shotDirection);
    this.audio.play('gunshot', muzzlePosition, { gain: 1.25, echo: 0.5, rate: 0.96 + Math.random() * 0.08 });
    this.audio.play('echo', muzzlePosition, { gain: 0.5, delay: 0.12, rate: 0.9 + Math.random() * 0.2 });
    const haptic = fanned ? RECOIL.fanHaptic : RECOIL.haptic;
    this.input.pulse('gun', haptic.strength, haptic.ms);
    if (fanned) this.input.pulse('off', 0.6, 40);
    this.kickGoal = fanned ? RECOIL.fanKick : 1;
    this.climb = Math.min(RECOIL.maxClimb, this.climb + (fanned ? RECOIL.fanClimb : RECOIL.climb));
    if (fanned) this.drift += (Math.random() * 2 - 1) * RECOIL.fanDrift;
    this.onFire(muzzlePosition, shotDirection);
  }

  private indexCylinder(): void {
    if (this.cockCooldown > 0 || !this.revolver.index()) return;
    this.cockCooldown = REVOLVER.cockTime * 0.6;
    this.offHand.chamberTurned();
    this.play('index', 0.9, 1);
    this.input.pulse('gun', 0.3, 15);
  }

  private updateReload(frame: InputFrame, dt: number): void {
    this.reloadTimer = Math.max(0, this.reloadTimer - dt);
    if (this.settings.quickReload) {
      if (frame.reload) this.quickReloading = true;
      if (this.quickReloading && this.reloadTimer === 0) this.quickStep();
      return;
    }
    this.quickReloading = false;
    if (frame.reload) {
      const opened = !this.revolver.gateOpen;
      if (opened) this.revolver.openGate();
      else this.revolver.closeGate();
      this.pendingShot = -1;
      this.desktopWork = 'rest';
      this.play('gate', opened ? 0.9 : 1.1, opened ? 1 : 0.86);
      this.input.pulse('gun', opened ? 0.35 : 0.6, 22);
    }
    if (!this.revolver.gateOpen) return;
    if (this.offHand.ejected || (frame.eject && this.reloadTimer === 0)) {
      this.desktopWork = 'rod';
      this.punchRod();
    }
    if (this.offHand.offering || (frame.load && this.reloadTimer === 0)) {
      this.desktopWork = 'gate';
      if (this.spare > 0 && this.revolver.load()) {
        this.spare--;
        if (this.offHand.offering) this.offHand.spend();
        this.thumbIn();
      }
    }
  }

  private punchRod(): void {
    this.reloadTimer = RELOAD.actionTime;
    if (this.input.frame.source === 'desktop') this.model.kickEjector();
    this.play('rod', 0.8, 1);
    this.input.pulse('off', 0.5, 20);
    if (!this.revolver.eject()) return;
    this.casings.drop(this.model.gate);
    this.input.pulse('gun', 0.35, 18);
    this.model.sync(this.revolver);
  }

  private thumbIn(): void {
    this.reloadTimer = RELOAD.actionTime;
    this.play('insert', 0.9, 1);
    this.input.pulse('gun', 0.3, 18);
    this.input.pulse('off', 0.3, 18);
    this.model.sync(this.revolver);
  }

  private quickStep(): void {
    this.pendingShot = -1;
    const step = this.revolver.reloadStep(this.spare > 0);
    if (step === null || step === 'closeGate') this.quickReloading = false;
    if (step === null) return;
    this.reloadTimer = REVOLVER.quickReloadStep;
    if (step === 'eject') {
      this.model.kickEjector();
      this.casings.drop(this.model.gate);
      this.play('rod', 0.6, 1.2);
      this.desktopWork = 'rod';
    } else if (step === 'insert') {
      this.spare--;
      this.play('insert', 0.9, 1);
      this.desktopWork = 'gate';
    } else this.play('gate', 0.9, step === 'openGate' ? 1 : 0.88);
    this.input.pulse('gun', 0.3, 18);
    this.model.sync(this.revolver);
  }
}
