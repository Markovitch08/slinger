import * as THREE from 'three';
import { loft, merge, tint } from '../../engine/geometry.ts';
import { retroStandard } from '../../engine/retroMaterial.ts';
import { ground } from '../../world/ground.ts';
import { segmentSphere } from '../ballistics.ts';
import type { Target, TargetHit } from '../ballistics.ts';
import { BALLISTICS, RANGE } from '../config.ts';
import { Pendulum } from './pendulum.ts';
import type { TargetKind } from './tally.ts';

export interface RangeTarget extends Target {
  readonly kind: TargetKind;
  /** Reacts to a bullet. Returns the hits it has taken in a row: see Tally.hit. */
  strike(point: THREE.Vector3, direction: THREE.Vector3): number;
}

// Made once for the session. Both use the backlit variant, whose glint (aTell) keeps an edge bright at range.
const metal = retroStandard({ vertexColors: true, roughness: 0.36, metalness: 0.5 }, 'rim');
const glass = retroStandard({ vertexColors: true, roughness: 0.14, metalness: 0.1, emissive: 0x2c1405 }, 'rim');

const matrix = new THREE.Matrix4();
const scale = new THREE.Vector3(1, 1, 1);
const HIDDEN = new THREE.Matrix4().makeScale(0, 0, 0);
const UP = new THREE.Vector3(0, 1, 0);
const centre = new THREE.Vector3();
const across = new THREE.Vector3();
const normal = new THREE.Vector3();
const turn = new THREE.Quaternion();
const hang = new THREE.Euler();

function instanced(parts: THREE.BufferGeometry[], material: THREE.Material, count: number, glint: number): THREE.InstancedMesh {
  const geometry = merge(parts);
  const tell = new Float32Array(geometry.getAttribute('position').count).fill(glint);
  geometry.setAttribute('aTell', new THREE.BufferAttribute(tell, 1));
  const mesh = new THREE.InstancedMesh(geometry, material, count);
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  mesh.frustumCulled = false;
  mesh.castShadow = mesh.receiveShadow = true;
  for (let i = 0; i < count; i++) mesh.setMatrixAt(i, HIDDEN);
  return mesh;
}

/** An axis for a thrown thing to tumble about: mostly end over end. */
function tumbleAxis(axis: THREE.Vector3): void {
  axis.set(-1, (Math.random() - 0.5) * 0.8, (Math.random() - 0.5) * 0.8).normalize();
}

class Gong implements RangeTarget {
  readonly name = 'prop';
  readonly kind = 'gong';
  readonly swing: Pendulum;
  readonly pivot: THREE.Vector3;
  readonly turn = new THREE.Quaternion();
  readonly radius: number;
  /** Seconds until it pays again. */
  wait = 0;
  private readonly length: number;

  constructor({ x, z, beam, radius }: (typeof RANGE.gongs)[number]) {
    this.radius = radius;
    this.length = radius * RANGE.swing.hang;
    this.pivot = new THREE.Vector3(x, beam, z);
    this.swing = new Pendulum(this.length);
  }

  /** Middle of the plate, into `centre`. */
  private locate(): THREE.Vector3 {
    return centre.set(0, -this.length, 0).applyQuaternion(this.turn).add(this.pivot);
  }

  intersect(a: THREE.Vector3, d: THREE.Vector3, out: TargetHit): boolean {
    this.locate();
    normal.set(0, 0, 1).applyQuaternion(this.turn);
    const along = d.dot(normal);
    if (Math.abs(along) < 1e-6) return false;
    const t = across.subVectors(centre, a).dot(normal) / along;
    if (t < 0 || t > 1) return false;
    if (across.copy(a).addScaledVector(d, t).distanceTo(centre) > this.radius + BALLISTICS.bulletRadius) return false;
    out.t = t;
    out.zone = 'prop';
    return true;
  }

  strike(point: THREE.Vector3, direction: THREE.Vector3): number {
    const { push, standard, offCentre, twist, quiet } = RANGE.swing;
    this.locate();
    const off = Math.min(1, point.distanceTo(centre) / this.radius);
    const side = across.subVectors(point, centre).dot(normal.set(1, 0, 0).applyQuaternion(this.turn)) / this.radius;
    const away = direction.z < 0 ? 1 : -1;
    this.swing.strike(away * push * (standard / this.radius) * (1 + offCentre * off), away * side * twist);
    if (this.wait > 0) return 0;
    this.wait = quiet;
    return 1;
  }
}

/** Iron plates on chains. */
export class Gongs {
  readonly mesh: THREE.InstancedMesh;
  readonly members = RANGE.gongs.map((spec) => new Gong(spec));

  constructor() {
    const { hang: length } = RANGE.swing;
    const disc = (radius: number, depth: number, color: number) =>
      tint(new THREE.CylinderGeometry(radius, radius, depth, 20).rotateX(Math.PI / 2).translate(0, -length, 0), color);
    const chain = (x: number) => {
      const drop = length - Math.sqrt(1 - x * x) + 0.1;
      return tint(new THREE.BoxGeometry(0.06, drop, 0.06).translate(x, -drop / 2, 0), 0x3a312b);
    };
    // Bright rubbed edge, weathered face, and a brass-bright boss to aim at. The radius is 1; each is scaled.
    this.mesh = instanced([
      disc(1, 0.1, 0xf0c98c), disc(0.86, 0.13, 0x6f625a), disc(0.4, 0.17, 0xffd27a), chain(-0.55), chain(0.55),
    ], metal, this.members.length, 0.8);
    this.pose(true);
  }

  still(): void {
    for (const gong of this.members) {
      gong.swing.still();
      gong.wait = 0;
    }
    this.pose(true);
  }

  update(dt: number): void {
    let moving = false;
    for (let i = 0; i < this.members.length; i++) {
      const gong = this.members[i]!;
      if (gong.wait > 0) gong.wait -= dt;
      if (gong.swing.resting) continue;
      gong.swing.update(dt);
      moving = true;
    }
    if (moving) this.pose(false);
  }

  private pose(all: boolean): void {
    for (let i = 0; i < this.members.length; i++) {
      const { swing, turn: q, pivot, radius } = this.members[i]!;
      if (swing.resting && !all && q.w === 1) continue;
      q.setFromEuler(hang.set(swing.state[0]!, swing.state[2]!, 0));
      this.mesh.setMatrixAt(i, matrix.compose(pivot, q, scale.setScalar(radius)));
    }
    scale.set(1, 1, 1);
    this.mesh.instanceMatrix.needsUpdate = true;
  }
}

/** What bottles and cans have in common: a round-ish thing that flies and tumbles. */
class Flyer {
  readonly name = 'prop';
  /** On show, and so there to be hit. */
  up = false;
  readonly position = new THREE.Vector3();
  readonly velocity = new THREE.Vector3();
  readonly rotation = new THREE.Quaternion();
  readonly axis = new THREE.Vector3(1, 0, 0);
  private readonly hitRadius: number;

  constructor(hitRadius: number) {
    this.hitRadius = hitRadius;
  }

  intersect(a: THREE.Vector3, d: THREE.Vector3, out: TargetHit): boolean {
    if (!this.up) return false;
    out.t = segmentSphere(a, d, this.position, this.hitRadius);
    out.zone = 'prop';
    return out.t >= 0;
  }

  fly(gravity: number, spin: number, dt: number): void {
    this.velocity.y -= gravity * dt;
    this.position.addScaledVector(this.velocity, dt);
    this.rotation.premultiply(turn.setFromAxisAngle(this.axis, spin * dt));
  }
}

class Bottle extends Flyer implements RangeTarget {
  readonly kind = 'bottle';
  private readonly shatter: (bottle: Bottle, direction: THREE.Vector3) => void;

  constructor(shatter: (bottle: Bottle, direction: THREE.Vector3) => void) {
    super(RANGE.bottle.hitRadius);
    this.shatter = shatter;
  }

  strike(_point: THREE.Vector3, direction: THREE.Vector3): number {
    this.shatter(this, direction);
    return 1;
  }
}

/** Bottles thrown up in arcs, and the pieces they end in. */
export class Bottles {
  readonly mesh: THREE.InstancedMesh;
  readonly shards: THREE.InstancedMesh;
  readonly members: Bottle[] = [];
  /** One that was missed broke on the ground here. */
  onSmash: ((at: THREE.Vector3) => void) | null = null;
  private readonly pieces: { life: number; body: Flyer }[] = [];
  private nextPiece = 0;
  private flying = false;

  constructor() {
    const { bottle, shard } = RANGE;
    const profile = [[0, 0.078], [0.03, 0.084], [0.23, 0.082], [0.29, 0.034], [0.38, 0.028], [0.4, 0.036]] as const;
    const body = loft(profile.map(([y, r]) => ({ y: y - 0.18, rx: r, rz: r })), { segments: 10, capTop: true, capBottom: true });
    const label = new THREE.CylinderGeometry(0.086, 0.086, 0.1, 10, 1, true).translate(0, -0.05, 0);
    this.mesh = instanced([tint(body, 0xc8722a), tint(label, 0xf0dcb4)], glass, bottle.count, 1);
    this.shards = instanced([tint(new THREE.TetrahedronGeometry(0.045).scale(1, 1.5, 0.35), 0xe08a3c)], glass, shard.count, 1);
    this.shards.castShadow = false;
    for (let i = 0; i < bottle.count; i++) this.members.push(new Bottle((b, direction) => this.burst(b, direction)));
    for (let i = 0; i < shard.count; i++) this.pieces.push({ life: 0, body: new Flyer(0) });
  }

  toss(): void {
    const bottle = this.members.find((b) => !b.up);
    if (!bottle) return;
    const { from, lift, liftSpread, drift } = RANGE.bottle;
    bottle.up = this.flying = true;
    const x = (Math.random() * 2 - 1) * from.x;
    bottle.position.set(x, from.y, from.zNear + Math.random() * (from.zFar - from.zNear));
    // Always back towards the middle, where the player is looking.
    bottle.velocity.set(-Math.sign(x) * Math.random() * drift, lift + Math.random() * liftSpread, 0);
    bottle.rotation.identity();
    tumbleAxis(bottle.axis);
  }

  clear(): void {
    for (const bottle of this.members) bottle.up = false;
    for (const piece of this.pieces) piece.life = 0;
    this.flying = true; // one more pass, to hide them
    this.update(0);
  }

  private burst(bottle: Bottle, direction: THREE.Vector3): void {
    const { each, speed, life } = RANGE.shard;
    bottle.up = false;
    this.flying = true;
    for (let i = 0; i < each; i++) {
      const piece = this.pieces[this.nextPiece]!;
      this.nextPiece = (this.nextPiece + 1) % this.pieces.length;
      piece.life = life * (0.7 + Math.random() * 0.3);
      const { position, velocity, rotation, axis } = piece.body;
      position.copy(bottle.position);
      velocity.set(Math.random() - 0.5, Math.random() - 0.3, Math.random() - 0.5).multiplyScalar(speed * 2)
        .addScaledVector(bottle.velocity, 0.6).addScaledVector(direction, speed * 0.6);
      axis.randomDirection();
      rotation.setFromAxisAngle(axis, i);
    }
  }

  update(dt: number): void {
    if (!this.flying) return;
    this.flying = false;
    const { gravity, spin } = RANGE.bottle;
    for (let i = 0; i < this.members.length; i++) {
      const bottle = this.members[i]!;
      if (bottle.up) {
        bottle.fly(gravity, spin, dt);
        if (bottle.velocity.y < 0 && bottle.position.y < ground.floorAt(bottle.position.x, bottle.position.z) + 0.1) {
          this.burst(bottle, UP);
          this.onSmash?.(bottle.position);
        }
      }
      if (bottle.up) this.flying = true;
      this.mesh.setMatrixAt(i, bottle.up ? matrix.compose(bottle.position, bottle.rotation, scale) : HIDDEN);
    }
    for (let i = 0; i < this.pieces.length; i++) {
      const piece = this.pieces[i]!;
      if (piece.life > 0) {
        this.flying = true;
        piece.life -= dt;
        const { position, velocity } = piece.body;
        const floor = ground.floorAt(position.x, position.z) + 0.015;
        // Once down they lie where they fell until they are swept up.
        if (position.y > floor || velocity.y > 0) piece.body.fly(gravity, 14, dt);
        else position.y = floor;
      }
      this.shards.setMatrixAt(i, piece.life > 0 ? matrix.compose(piece.body.position, piece.body.rotation, scale) : HIDDEN);
    }
    this.mesh.instanceMatrix.needsUpdate = this.shards.instanceMatrix.needsUpdate = true;
  }
}

export class Can extends Flyer implements RangeTarget {
  readonly kind = 'can';
  flying = false;
  /** Seconds it has been lying in the dirt, or -1 while it is on the shelf or in the air. */
  down = -1;
  private streak = 0;
  private bounces = 0;
  private readonly home: THREE.Vector3;

  constructor(x: number, y: number, z: number) {
    super(RANGE.can.hitRadius);
    this.home = new THREE.Vector3(x, y + RANGE.can.height / 2, z);
    this.stand();
  }

  stand(): void {
    this.up = true;
    this.flying = false;
    this.down = -1;
    this.streak = 0;
    this.position.copy(this.home);
    this.rotation.identity();
  }

  strike(point: THREE.Vector3, direction: THREE.Vector3): number {
    const { lift, push, side } = RANGE.can;
    this.flying = true;
    this.down = -1;
    this.bounces = 0;
    // Clip its left edge and it hops to the right.
    this.velocity.set((this.position.x - point.x) * side, lift * (0.9 + Math.random() * 0.2), direction.z * push);
    tumbleAxis(this.axis);
    return ++this.streak;
  }

  /** Returns true when it strikes the ground. */
  update(dt: number): boolean {
    if (!this.flying) {
      if (this.down >= 0) this.down += dt;
      return false;
    }
    const { can } = RANGE;
    this.fly(can.gravity, can.spin / (1 + this.bounces), dt);
    const floor = ground.floorAt(this.position.x, this.position.z) + can.radius;
    if (this.position.y > floor || this.velocity.y > 0) return false;
    this.position.y = floor;
    this.streak = 0;
    this.velocity.set(this.velocity.x * can.friction, -this.velocity.y * can.bounce, this.velocity.z * can.friction);
    if (++this.bounces >= can.bounces) {
      this.flying = false;
      this.down = 0;
      // Settles on its side, pointing whichever way it had rolled.
      across.copy(UP).applyQuaternion(this.rotation).setY(0);
      if (across.lengthSq() < 1e-4) across.set(1, 0, 0);
      this.rotation.setFromUnitVectors(UP, across.normalize());
    }
    return true;
  }
}

/** Empty tins along the fence rails. */
export class Cans {
  readonly mesh: THREE.InstancedMesh;
  readonly members = RANGE.shelves.flatMap(({ y, z, cans }) => cans.map((x) => new Can(x, y, z)));
  onLand: ((at: THREE.Vector3) => void) | null = null;

  constructor() {
    const { height: h, radius: r } = RANGE.can;
    const ring = (radius: number, height: number, y: number, color: number, open = false) =>
      tint(new THREE.CylinderGeometry(radius, radius, height, 12, 1, open).translate(0, y, 0), color);
    this.mesh = instanced([
      ring(r, h, 0, 0xe8dcc8), ring(r * 1.05, 0.016, h / 2 - 0.008, 0xffd27a), ring(r * 1.05, 0.016, 0.008 - h / 2, 0xffd27a),
      ring(r * 1.02, h * 0.56, 0, 0xc23f26, true),
    ], metal, this.members.length, 0.8);
    this.pose();
  }

  stand(): void {
    for (const can of this.members) can.stand();
    this.pose();
  }

  /** Fallen cans are stood back up after `away` seconds. */
  update(dt: number, away: number): void {
    let moved = false;
    for (let i = 0; i < this.members.length; i++) {
      const can = this.members[i]!;
      moved ||= can.flying;
      if (can.update(dt)) this.onLand?.(can.position);
      if (can.down > away) {
        can.stand();
        moved = true;
      }
    }
    if (moved) this.pose();
  }

  private pose(): void {
    for (let i = 0; i < this.members.length; i++) {
      const { position, rotation } = this.members[i]!;
      this.mesh.setMatrixAt(i, matrix.compose(position, rotation, scale));
    }
    this.mesh.instanceMatrix.needsUpdate = true;
  }
}
