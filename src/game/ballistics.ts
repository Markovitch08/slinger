import * as THREE from 'three';
import type { Collider, SurfaceKind } from '../world/colliders.ts';
import { BALLISTICS } from './config.ts';

/** Fraction along the segment [0, 1] where it first meets the sphere, or -1. */
export function segmentSphere(
  a: THREE.Vector3, d: THREE.Vector3, centre: THREE.Vector3, radius: number,
): number {
  const mx = a.x - centre.x;
  const my = a.y - centre.y;
  const mz = a.z - centre.z;
  const c = mx * mx + my * my + mz * mz - radius * radius;
  if (c <= 0) return 0;
  const dd = d.x * d.x + d.y * d.y + d.z * d.z;
  const b = mx * d.x + my * d.y + mz * d.z;
  const disc = b * b - dd * c;
  if (b >= 0 || disc < 0) return -1;
  const t = (-b - Math.sqrt(disc)) / dd;
  return t <= 1 ? t : -1;
}

/** As segmentSphere, for a capsule running from p to q. */
export function segmentCapsule(
  a: THREE.Vector3, d: THREE.Vector3, p: THREE.Vector3, q: THREE.Vector3, radius: number,
): number {
  let best = -1;
  const ux = q.x - p.x, uy = q.y - p.y, uz = q.z - p.z;
  const mx = a.x - p.x, my = a.y - p.y, mz = a.z - p.z;
  const uu = ux * ux + uy * uy + uz * uz;
  if (uu > 1e-9) {
    // Infinite cylinder first, then keep the hit only if it lies between the ends.
    const ud = ux * d.x + uy * d.y + uz * d.z;
    const um = ux * mx + uy * my + uz * mz;
    const dd = d.x * d.x + d.y * d.y + d.z * d.z;
    const md = mx * d.x + my * d.y + mz * d.z;
    const mm = mx * mx + my * my + mz * mz;
    const A = uu * dd - ud * ud;
    const B = uu * md - um * ud;
    const C = uu * (mm - radius * radius) - um * um;
    const disc = B * B - A * C;
    if (A > 1e-9 && disc >= 0) {
      const t = (-B - Math.sqrt(disc)) / A;
      const along = um + t * ud;
      if (t >= 0 && t <= 1 && along >= 0 && along <= uu) best = t;
    }
  }
  const s0 = segmentSphere(a, d, p, radius);
  if (s0 >= 0 && (best < 0 || s0 < best)) best = s0;
  const s1 = segmentSphere(a, d, q, radius);
  if (s1 >= 0 && (best < 0 || s1 < best)) best = s1;
  return best;
}

/** First hit on a world collider. On a hit, writes the surface normal to `normal`. */
export function segmentCollider(
  a: THREE.Vector3, d: THREE.Vector3, c: Collider, normal: THREE.Vector3,
): number {
  let enter = 0;
  let exit = 1;
  let axis = -1; // 0 x, 1 y, 2 z, 3 round side
  // Vertical extent is shared by both shapes.
  if (Math.abs(d.y) < 1e-9) {
    if (a.y < c.minY || a.y > c.maxY) return -1;
  } else {
    const t0 = ((d.y > 0 ? c.minY : c.maxY) - a.y) / d.y;
    const t1 = ((d.y > 0 ? c.maxY : c.minY) - a.y) / d.y;
    if (t0 > enter) { enter = t0; axis = 1; }
    if (t1 < exit) exit = t1;
  }
  if (c.shape === 'box') {
    if (Math.abs(d.x) < 1e-9) {
      if (a.x < c.minX || a.x > c.maxX) return -1;
    } else {
      const t0 = ((d.x > 0 ? c.minX : c.maxX) - a.x) / d.x;
      const t1 = ((d.x > 0 ? c.maxX : c.minX) - a.x) / d.x;
      if (t0 > enter) { enter = t0; axis = 0; }
      if (t1 < exit) exit = t1;
    }
    if (Math.abs(d.z) < 1e-9) {
      if (a.z < c.minZ || a.z > c.maxZ) return -1;
    } else {
      const t0 = ((d.z > 0 ? c.minZ : c.maxZ) - a.z) / d.z;
      const t1 = ((d.z > 0 ? c.maxZ : c.minZ) - a.z) / d.z;
      if (t0 > enter) { enter = t0; axis = 2; }
      if (t1 < exit) exit = t1;
    }
  } else {
    const mx = a.x - c.x, mz = a.z - c.z;
    const A = d.x * d.x + d.z * d.z;
    const B = mx * d.x + mz * d.z;
    const C = mx * mx + mz * mz - c.radius * c.radius;
    if (A < 1e-9) {
      if (C > 0) return -1;
    } else {
      const disc = B * B - A * C;
      if (disc < 0) return -1;
      const root = Math.sqrt(disc);
      const t0 = (-B - root) / A;
      const t1 = (-B + root) / A;
      if (t0 > enter) { enter = t0; axis = 3; }
      if (t1 < exit) exit = t1;
    }
  }
  if (enter > exit || axis < 0) return -1; // missed, or started inside
  if (axis === 0) normal.set(-Math.sign(d.x), 0, 0);
  else if (axis === 1) normal.set(0, -Math.sign(d.y), 0);
  else if (axis === 2) normal.set(0, 0, -Math.sign(d.z));
  else if (c.shape === 'cylinder') {
    normal.set(a.x + d.x * enter - c.x, 0, a.z + d.z * enter - c.z).normalize();
  }
  return enter;
}

export type HitZone = 'head' | 'hat' | 'torso' | 'gunHand' | 'limb';

/** A person who can be shot. Zones move with the body and live in world space. */
export interface Target {
  readonly name: 'player' | 'outlaw';
  /** Index of the first zone hit, with the segment fraction written to `out.t`. */
  intersect(a: THREE.Vector3, d: THREE.Vector3, out: TargetHit): boolean;
}

export interface TargetHit {
  t: number;
  zone: HitZone;
}

export interface BallisticsEvents {
  onTarget(target: Target, zone: HitZone, point: THREE.Vector3, direction: THREE.Vector3): void;
  onSurface(kind: SurfaceKind, point: THREE.Vector3, normal: THREE.Vector3): void;
}

interface Bullet {
  active: boolean;
  travelled: number;
  target: Target;
  readonly position: THREE.Vector3;
  readonly velocity: THREE.Vector3;
}

const step = new THREE.Vector3();
const point = new THREE.Vector3();
const normal = new THREE.Vector3();
const bestNormal = new THREE.Vector3();
const direction = new THREE.Vector3();
const UP = new THREE.Vector3(0, 1, 0);
const hit: TargetHit = { t: 0, zone: 'torso' };

/** Flying bullets, swept against targets and the town so nothing tunnels at any frame rate. */
export class Ballistics {
  private readonly bullets: Bullet[] = [];
  private readonly colliders: readonly Collider[];
  private readonly events: BallisticsEvents;

  constructor(colliders: readonly Collider[], events: BallisticsEvents, capacity = 12) {
    this.colliders = colliders;
    this.events = events;
    const nobody: Target = { name: 'outlaw', intersect: () => false };
    for (let i = 0; i < capacity; i++) {
      this.bullets.push({
        active: false, travelled: 0, target: nobody,
        position: new THREE.Vector3(), velocity: new THREE.Vector3(),
      });
    }
  }

  fire(origin: THREE.Vector3, aim: THREE.Vector3, speed: number, target: Target): void {
    const bullet = this.bullets.find((b) => !b.active);
    if (!bullet) return;
    bullet.active = true;
    bullet.travelled = 0;
    bullet.target = target;
    bullet.position.copy(origin);
    bullet.velocity.copy(aim).normalize().multiplyScalar(speed);
  }

  clear(): void {
    for (const bullet of this.bullets) bullet.active = false;
  }

  update(dt: number): void {
    for (let i = 0; i < this.bullets.length; i++) {
      const bullet = this.bullets[i]!;
      if (bullet.active) this.advance(bullet, dt);
    }
  }

  private advance(bullet: Bullet, dt: number): void {
    bullet.velocity.y -= BALLISTICS.gravity * dt;
    step.copy(bullet.velocity).multiplyScalar(dt);
    let best = 2;
    let surface: SurfaceKind | null = null;
    for (const collider of this.colliders) {
      const t = segmentCollider(bullet.position, step, collider, normal);
      if (t >= 0 && t < best) {
        best = t;
        surface = collider.kind;
        bestNormal.copy(normal);
      }
    }
    if (step.y < 0) {
      const t = -bullet.position.y / step.y;
      if (t >= 0 && t <= 1 && t < best) {
        best = t;
        surface = 'dirt';
        bestNormal.copy(UP);
      }
    }
    if (bullet.target.intersect(bullet.position, step, hit) && hit.t < best) {
      bullet.active = false;
      point.copy(bullet.position).addScaledVector(step, hit.t);
      direction.copy(bullet.velocity).normalize();
      this.events.onTarget(bullet.target, hit.zone, point, direction);
      return;
    }
    if (surface) {
      bullet.active = false;
      point.copy(bullet.position).addScaledVector(step, best);
      this.events.onSurface(surface, point, bestNormal);
      return;
    }
    bullet.position.add(step);
    bullet.travelled += step.length();
    if (bullet.travelled > BALLISTICS.maxRange) bullet.active = false;
  }
}
