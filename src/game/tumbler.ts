import * as THREE from 'three';
import { ground } from '../world/ground.ts';

export interface TumbleTuning {
  readonly gravity: number;
  readonly lift: number;
  readonly push: number;
  readonly spin: number;
  readonly bounce: number;
  readonly friction: number;
  readonly bounces: number;
}

const step = new THREE.Quaternion();

/** Throws an object into the scene, spins it, bounces it and lets it come to rest. */
export class Tumbler {
  flying = false;
  /** What it lands on. Swapped for a man on a balcony, whose floor hangs over another. */
  floorAt: (x: number, z: number) => number = (x, z) => ground.floorAt(x, z);
  private readonly velocity = new THREE.Vector3();
  private readonly axis = new THREE.Vector3();
  private readonly rest: THREE.Quaternion;
  private readonly tuning: TumbleTuning;
  private readonly clearance: number;
  private spin = 0;
  private hits = 0;

  /** `rest` is how it lies once settled; `clearance` how high its origin then sits. */
  constructor(tuning: TumbleTuning, rest: THREE.Quaternion, clearance: number) {
    this.tuning = tuning;
    this.rest = rest;
    this.clearance = clearance;
  }

  launch(direction: THREE.Vector3): void {
    const { tuning } = this;
    this.flying = true;
    this.hits = 0;
    this.velocity.set(
      direction.x * tuning.push + (Math.random() - 0.5) * tuning.push * 0.8,
      tuning.lift * (0.85 + Math.random() * 0.3),
      direction.z * tuning.push,
    );
    this.axis.set(-1, (Math.random() - 0.5) * 1.4, (Math.random() - 0.5) * 1.2).normalize();
    this.spin = tuning.spin;
  }

  stop(): void {
    this.flying = false;
  }

  /** Returns true on the frame it strikes the ground. */
  update(object: THREE.Object3D, dt: number): boolean {
    if (!this.flying) return false;
    const { tuning, velocity } = this;
    velocity.y -= tuning.gravity * dt;
    object.position.addScaledVector(velocity, dt);
    object.quaternion.premultiply(step.setFromAxisAngle(this.axis, this.spin * dt));
    // After the first touch it starts to settle onto its side.
    if (this.hits > 0) object.quaternion.slerp(this.rest, 1 - Math.exp(-5 * this.hits * dt));
    const floor = this.floorAt(object.position.x, object.position.z) + this.clearance;
    if (object.position.y > floor || velocity.y > 0) return false;
    object.position.y = floor;
    velocity.set(velocity.x * tuning.friction, -velocity.y * tuning.bounce, velocity.z * tuning.friction);
    this.spin *= 0.5;
    if (++this.hits >= tuning.bounces) {
      this.flying = false;
      object.quaternion.copy(this.rest);
    }
    return true;
  }
}
