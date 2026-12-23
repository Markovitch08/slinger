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

/*
 * World colliders are packed into one Float64Array and swept from there. A line of sight tests
 * every collider in town each frame, and reading loose object fields or returning fractions
 * would leave a trail of boxed numbers for the garbage collector.
 */
const STRIDE = 7; // round?, minY, maxY, then minX, maxX, minZ, maxZ or x, z, radius
/** Segment being swept: start xyz, then delta xyz. */
const ray = new Float64Array(6);
/** Last hit: fraction along the segment, then the axis it met (0 x, 1 y, 2 z, 3 round side). */
const entry = new Float64Array(2);

function pack(colliders: readonly Collider[]): Float64Array {
  const data = new Float64Array(colliders.length * STRIDE);
  colliders.forEach((c, i) => {
    const shape = c.shape === 'box' ? [c.minX, c.maxX, c.minZ, c.maxZ] : [c.x, c.z, c.radius];
    data.set([c.shape === 'box' ? 0 : 1, c.minY, c.maxY, ...shape], i * STRIDE);
  });
  return data;
}

function setRay(a: THREE.Vector3, d: THREE.Vector3): void {
  ray[0] = a.x;
  ray[1] = a.y;
  ray[2] = a.z;
  ray[3] = d.x;
  ray[4] = d.y;
  ray[5] = d.z;
}

/** Sweeps `ray` against the collider at `o`. On a hit, fills `entry`. */
function sweep(data: Float64Array, o: number): boolean {
  const ax = ray[0]!, ay = ray[1]!, az = ray[2]!;
  const dx = ray[3]!, dy = ray[4]!, dz = ray[5]!;
  const minY = data[o + 1]!, maxY = data[o + 2]!;
  let enter = 0;
  let exit = 1;
  let axis = -1;
  // Vertical extent is shared by both shapes.
  if (Math.abs(dy) < 1e-9) {
    if (ay < minY || ay > maxY) return false;
  } else {
    const t0 = ((dy > 0 ? minY : maxY) - ay) / dy;
    const t1 = ((dy > 0 ? maxY : minY) - ay) / dy;
    if (t0 > enter) { enter = t0; axis = 1; }
    if (t1 < exit) exit = t1;
  }
  if (data[o] === 0) {
    const minX = data[o + 3]!, maxX = data[o + 4]!, minZ = data[o + 5]!, maxZ = data[o + 6]!;
    if (Math.abs(dx) < 1e-9) {
      if (ax < minX || ax > maxX) return false;
    } else {
      const t0 = ((dx > 0 ? minX : maxX) - ax) / dx;
      const t1 = ((dx > 0 ? maxX : minX) - ax) / dx;
      if (t0 > enter) { enter = t0; axis = 0; }
      if (t1 < exit) exit = t1;
    }
    if (Math.abs(dz) < 1e-9) {
      if (az < minZ || az > maxZ) return false;
    } else {
      const t0 = ((dz > 0 ? minZ : maxZ) - az) / dz;
      const t1 = ((dz > 0 ? maxZ : minZ) - az) / dz;
      if (t0 > enter) { enter = t0; axis = 2; }
      if (t1 < exit) exit = t1;
    }
  } else {
    const mx = ax - data[o + 3]!, mz = az - data[o + 4]!, radius = data[o + 5]!;
    const A = dx * dx + dz * dz;
    const B = mx * dx + mz * dz;
    const C = mx * mx + mz * mz - radius * radius;
    if (A < 1e-9) {
      if (C > 0) return false;
    } else {
      const disc = B * B - A * C;
      if (disc < 0) return false;
      const root = Math.sqrt(disc);
      const t0 = (-B - root) / A;
      const t1 = (-B + root) / A;
      if (t0 > enter) { enter = t0; axis = 3; }
      if (t1 < exit) exit = t1;
    }
  }
  if (enter > exit || axis < 0) return false; // missed, or started inside
  entry[0] = enter;
  entry[1] = axis;
  return true;
}

/** Surface normal for the hit in `entry`. */
function surfaceNormal(data: Float64Array, o: number, out: THREE.Vector3): void {
  const axis = entry[1]!;
  if (axis === 0) out.set(-Math.sign(ray[3]!), 0, 0);
  else if (axis === 1) out.set(0, -Math.sign(ray[4]!), 0);
  else if (axis === 2) out.set(0, 0, -Math.sign(ray[5]!));
  else out.set(ray[0]! + ray[3]! * entry[0]! - data[o + 3]!, 0, ray[2]! + ray[5]! * entry[0]! - data[o + 4]!).normalize();
}

/** First hit on one world collider, as a fraction of the segment, or -1. Writes the surface normal. */
export function segmentCollider(
  a: THREE.Vector3, d: THREE.Vector3, c: Collider, normal: THREE.Vector3,
): number {
  const data = pack([c]);
  setRay(a, d);
  if (!sweep(data, 0)) return -1;
  surfaceNormal(data, 0, normal);
  return entry[0]!;
}

export type HitZone = 'head' | 'hat' | 'heart' | 'gut' | 'gunHand' | 'arm' | 'leg' | 'prop';

/** Anything that can be shot. Zones move with the body and live in world space. */
export interface Target {
  readonly name: 'player' | 'outlaw' | 'prop';
  /** Index of the first zone hit, with the segment fraction written to `out.t`. */
  intersect(a: THREE.Vector3, d: THREE.Vector3, out: TargetHit): boolean;
}

export interface TargetHit {
  t: number;
  zone: HitZone;
}

/** Many targets behind one: a bullet fired at the set strikes whichever member it meets first. */
export class TargetSet implements Target {
  /** The member hit by the last `intersect`, or null. Read it inside `onTarget`. */
  struck: Target | null = null;
  private readonly members: Target[] = [];
  private readonly trial: TargetHit = { t: 0, zone: 'prop' };

  /** Answers for the member struck, so listeners can tell a man from a bottle. */
  get name(): Target['name'] {
    return this.struck ? this.struck.name : 'prop';
  }

  add(target: Target): void {
    if (!this.members.includes(target)) this.members.push(target);
  }

  remove(target: Target): void {
    const at = this.members.indexOf(target);
    if (at >= 0) this.members.splice(at, 1);
    if (this.struck === target) this.struck = null;
  }

  clear(): void {
    this.members.length = 0;
    this.struck = null;
  }

  intersect(a: THREE.Vector3, d: THREE.Vector3, out: TargetHit): boolean {
    const { members, trial } = this;
    this.struck = null;
    for (let i = 0; i < members.length; i++) {
      const member = members[i]!;
      if (!member.intersect(a, d, trial) || (this.struck && trial.t >= out.t)) continue;
      this.struck = member;
      out.t = trial.t;
      out.zone = trial.zone;
    }
    return this.struck !== null;
  }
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
const bestNormal = new THREE.Vector3();
const direction = new THREE.Vector3();
const UP = new THREE.Vector3(0, 1, 0);
const hit: TargetHit = { t: 0, zone: 'heart' };

/** Flying bullets, swept against targets and the town so nothing tunnels at any frame rate. */
export class Ballistics {
  private readonly bullets: Bullet[] = [];
  private colliders: readonly Collider[];
  private packed: Float64Array;
  private readonly events: BallisticsEvents;

  constructor(colliders: readonly Collider[], events: BallisticsEvents, capacity = 12) {
    this.colliders = colliders;
    this.packed = pack(colliders);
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

  /** Swaps the world being shot at. Bullets still flying through the old one are dropped. */
  setColliders(colliders: readonly Collider[]): void {
    this.colliders = colliders;
    this.packed = pack(colliders);
    this.clear();
  }

  /** Whether nothing solid stands between two points. */
  sightline(from: THREE.Vector3, to: THREE.Vector3): boolean {
    setRay(from, step.subVectors(to, from));
    for (let o = 0; o < this.packed.length; o += STRIDE) if (sweep(this.packed, o)) return false;
    return true;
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
    setRay(bullet.position, step);
    for (let i = 0; i < this.colliders.length; i++) {
      if (sweep(this.packed, i * STRIDE) && entry[0]! < best) {
        best = entry[0]!;
        surface = this.colliders[i]!.kind;
        surfaceNormal(this.packed, i * STRIDE, bestNormal);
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
