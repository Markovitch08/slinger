import * as THREE from 'three';
import type { InputFrame } from '../../engine/input.ts';
import { FAN, HOLSTER, RELOAD } from '../config.ts';
import { GUN_POINTS } from './revolverModel.ts';

const inverse = new THREE.Quaternion();

/**
 * Reads what the free hand is doing to the gun in VR: fanning the hammer, working the ejector
 * rod, taking cartridges from the pouch and offering them to the gate. Everything is measured
 * in the gun's own space, so it works however the gun is held.
 */
export class OffHand {
  /** Cartridges in the palm. */
  rounds = 0;
  /** Cartridges left on the belt: a handful can't be more than that. */
  stock = Infinity;
  /** How far the ejector rod is being pulled back, in metres. */
  rodPull = 0;
  /** True for the one frame each of these happens. */
  fanned = false;
  ejected = false;
  /** Took a handful from the pouch. */
  palmed = false;
  /** A cartridge is at the gate, ready to go in. Stays true until taken or withdrawn. */
  offering = false;
  private readonly local = new THREE.Vector3();
  private readonly last = new THREE.Vector3();
  private seen = false;
  private wasClosed = false;
  private holdingRod = false;
  private grabbedAt = 0;
  private rodArmed = true;
  private gateArmed = true;
  private swipeArmed = true;

  reset(): void {
    this.rounds = this.rodPull = 0;
    this.holdingRod = this.offering = this.seen = this.fanned = this.ejected = this.palmed = false;
  }

  /** A cartridge went in. The hand must draw back, or the cylinder turn, before the next. */
  spend(): void {
    this.rounds--;
    this.offering = this.gateArmed = false;
  }

  /** The cylinder turned, so a fresh chamber is at the gate. */
  chamberTurned(): void {
    this.gateArmed = true;
  }

  update(frame: InputFrame, position: THREE.Vector3, quaternion: THREE.Quaternion, drawn: boolean, gateOpen: boolean, dt: number): void {
    this.fanned = this.ejected = this.palmed = this.offering = false;
    if (!frame.offHand.tracked || dt <= 0) {
      this.seen = false;
      return;
    }
    const { local, last } = this;
    local.copy(frame.offHand.position).sub(position).applyQuaternion(inverse.copy(quaternion).invert());
    const closed = frame.offGrip;
    const grabbed = closed && !this.wasClosed;
    this.wasClosed = closed;

    if (!closed) {
      this.rounds = 0;
      this.holdingRod = false;
    } else if (grabbed) {
      if (frame.offHand.position.distanceTo(frame.pouch.position) < HOLSTER.pouch.radius) {
        this.rounds = Math.min(RELOAD.handful, this.stock);
        this.palmed = this.rounds > 0;
      } else if (drawn && gateOpen && local.distanceTo(GUN_POINTS.rod) < RELOAD.rodReach) {
        this.holdingRod = true;
        this.grabbedAt = local.z;
      }
    }

    if (!drawn || !gateOpen) this.holdingRod = false;
    this.rodPull = this.holdingRod ? THREE.MathUtils.clamp(local.z - this.grabbedAt, 0, RELOAD.rodTravel) : 0;
    if (this.rodPull < RELOAD.rodRearm) this.rodArmed = true;
    else if (this.rodPull >= RELOAD.rodStroke && this.rodArmed) {
      this.rodArmed = false;
      this.ejected = true;
    }

    const fromGate = local.distanceTo(GUN_POINTS.gate);
    if (fromGate > RELOAD.gateRearm) this.gateArmed = true;
    this.offering = drawn && gateOpen && this.rounds > 0 && this.gateArmed && fromGate < RELOAD.gateReach;

    if (this.seen) {
      // Only a stroke back towards the shooter catches the hammer spur, not the return.
      const speed = local.distanceTo(last) / dt;
      const back = (local.z - last.z) / dt;
      const near = local.distanceTo(GUN_POINTS.hammer) < FAN.reach;
      if (!near || speed < FAN.rearmSpeed || back < -FAN.rearmSpeed) this.swipeArmed = true;
      else if (this.swipeArmed && speed > FAN.swipeSpeed && back > 0 && drawn && !gateOpen && frame.triggerHeld) {
        this.swipeArmed = false;
        this.fanned = true;
      }
    }
    last.copy(local);
    this.seen = true;
  }
}
