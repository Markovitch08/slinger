import * as THREE from 'three';
import type { AudioEngine } from '../../engine/audio.ts';
import { ground } from '../../world/ground.ts';
import { CASING } from '../config.ts';
import { cartridgeGeometry } from './revolverModel.ts';

const COUNT = CASING.capacity;
/** Half a case's thickness: how high it lies. */
const REST_HEIGHT = 0.0062;

const matrix = new THREE.Matrix4();
const unit = new THREE.Vector3(1, 1, 1);
const spinStep = new THREE.Quaternion();
const lying = new THREE.Vector3();
const BARREL = new THREE.Vector3(0, 0, -1);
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

  clear(): void {
    for (let i = 0; i < COUNT; i++) {
      this.casings[i]!.active = false;
      this.mesh.setMatrixAt(i, HIDDEN);
    }
    this.mesh.instanceMatrix.needsUpdate = true;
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
    const { velocity, scatter } = CASING;
    casing.velocity
      .set(velocity.x + Math.random() * scatter, velocity.y, velocity.z + Math.random() * scatter)
      .applyQuaternion(casing.rotation);
    casing.axis.set(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).normalize();
  }

  update(dt: number): void {
    let moved = false;
    for (let i = 0; i < COUNT; i++) {
      const casing = this.casings[i]!;
      if (!casing.active || casing.resting) continue;
      moved = true;
      casing.velocity.y -= CASING.gravity * dt;
      casing.position.addScaledVector(casing.velocity, dt);
      casing.rotation.premultiply(spinStep.setFromAxisAngle(casing.axis, (CASING.spin / (1 + casing.bounces * 1.6)) * dt));
      const floor = ground.floorAt(casing.position.x, casing.position.z) + REST_HEIGHT;
      if (casing.position.y < floor && casing.velocity.y < 0) {
        casing.position.y = floor;
        // Every bounce rings, each quieter and a little higher than the last.
        this.audio.play('brass', casing.position, {
          gain: 0.85 * 0.5 ** casing.bounces, rate: 0.93 + casing.bounces * 0.07 + Math.random() * 0.1,
        });
        casing.bounces++;
        casing.velocity.x *= CASING.friction;
        casing.velocity.z *= CASING.friction;
        casing.velocity.y *= -CASING.bounce;
        if (casing.bounces >= CASING.bounces) {
          casing.resting = true;
          // Settle on its side, pointing whichever way it had rolled.
          lying.set(0, 0, -1).applyQuaternion(casing.rotation).setY(0);
          if (lying.lengthSq() < 1e-4) lying.set(1, 0, 0);
          casing.rotation.setFromUnitVectors(BARREL, lying.normalize());
        }
      }
      this.mesh.setMatrixAt(i, matrix.compose(casing.position, casing.rotation, unit));
    }
    if (moved) this.mesh.instanceMatrix.needsUpdate = true;
  }
}
