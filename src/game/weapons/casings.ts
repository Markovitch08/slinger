import * as THREE from 'three';
import type { AudioEngine } from '../../engine/audio.ts';
import { cartridgeGeometry } from './revolverModel.ts';

const COUNT = 12;
const GRAVITY = 9.81;

const matrix = new THREE.Matrix4();
const unit = new THREE.Vector3(1, 1, 1);
const spinStep = new THREE.Quaternion();
const HIDDEN = new THREE.Matrix4().makeScale(0, 0, 0);

interface Casing {
  active: boolean;
  resting: boolean;
  bounces: number;
  readonly position: THREE.Vector3;
  readonly velocity: THREE.Vector3;
  readonly rotation: THREE.Quaternion;
  readonly axis: THREE.Vector3;
}

/** Spent brass that falls, bounces, rings and stays in the dirt until recycled. */
export class Casings {
  readonly mesh: THREE.InstancedMesh;
  private readonly audio: AudioEngine;
  private readonly casings: Casing[] = [];
  private next = 0;

  constructor(material: THREE.Material, audio: AudioEngine) {
    this.audio = audio;
    this.mesh = new THREE.InstancedMesh(cartridgeGeometry(false), material, COUNT);
    this.mesh.castShadow = true;
    this.mesh.frustumCulled = false;
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    for (let i = 0; i < COUNT; i++) {
      this.mesh.setMatrixAt(i, HIDDEN);
      this.casings.push({
        active: false, resting: false, bounces: 0,
        position: new THREE.Vector3(), velocity: new THREE.Vector3(),
        rotation: new THREE.Quaternion(), axis: new THREE.Vector3(1, 0, 0),
      });
    }
  }

  drop(from: THREE.Object3D): void {
    const casing = this.casings[this.next]!;
    this.next = (this.next + 1) % COUNT;
    casing.active = true;
    casing.resting = false;
    casing.bounces = 0;
    from.getWorldPosition(casing.position);
    from.getWorldQuaternion(casing.rotation);
    // Punched rearwards by the ejector rod, tipping out to the right.
    casing.velocity.set(0.25 + Math.random() * 0.3, -0.1, 0.55 + Math.random() * 0.3).applyQuaternion(casing.rotation);
    casing.axis.set(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).normalize();
  }

  update(dt: number): void {
    let moved = false;
    for (let i = 0; i < COUNT; i++) {
      const casing = this.casings[i]!;
      if (!casing.active || casing.resting) continue;
      moved = true;
      casing.velocity.y -= GRAVITY * dt;
      casing.position.addScaledVector(casing.velocity, dt);
      casing.rotation.premultiply(spinStep.setFromAxisAngle(casing.axis, (14 - casing.bounces * 4) * dt));
      if (casing.position.y < 0.008) {
        casing.position.y = 0.008;
        if (casing.bounces === 0) {
          this.audio.play('brass', casing.position, { gain: 0.75, rate: 0.95 + Math.random() * 0.12 });
        }
        casing.bounces++;
        casing.velocity.multiplyScalar(0.42);
        casing.velocity.y = Math.abs(casing.velocity.y);
        if (casing.bounces > 3) casing.resting = true;
      }
      this.mesh.setMatrixAt(i, matrix.compose(casing.position, casing.rotation, unit));
    }
    if (moved) this.mesh.instanceMatrix.needsUpdate = true;
  }
}
