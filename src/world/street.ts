import * as THREE from 'three';
import { loft, merge, place, tint, worldBox } from '../engine/geometry.ts';
import type { Ring } from '../engine/geometry.ts';
import { seededRandom } from '../engine/random.ts';
import { retroStandard, retrofy } from '../engine/retroMaterial.ts';
import { boxCollider } from './colliders.ts';
import type { Collider, SurfaceKind } from './colliders.ts';
import { signRect } from './textures.ts';
import type { SignName, WorldTextures } from './textures.ts';

type Batch = 'planks' | 'adobe' | 'shingles' | 'signs' | 'glass' | 'glow' | 'dirt' | 'iron';

const STREET_HALF = 5;
const WALK_WIDTH = 1.9;
const FRONT = STREET_HALF + WALK_WIDTH;
const WALK_HEIGHT = 0.18;

/** Where the clock bell hangs; the audio cue plays from here. */
export const BELL_POSITION = new THREE.Vector3(-8.5, 11.2, -57);

interface BoxOptions {
  tint?: THREE.ColorRepresentation;
  vertical?: boolean;
  /** Surface for bullets; omit for trim too thin to matter. */
  solid?: SurfaceKind;
  rx?: number;
  ry?: number;
  rz?: number;
}

interface Storefront {
  /** -1 is the left side of the street, 1 the right. */
  side: -1 | 1;
  /** Near and far ends along the street. */
  from: number;
  to: number;
  height: number;
  style: 'board' | 'adobe';
  tint: number;
  trim: number;
  sign?: SignName;
  porch?: boolean;
  upperFloor?: boolean;
  doors?: 'single' | 'batwing' | 'barn';
}

const FRONTS: readonly Storefront[] = [
  { side: -1, from: 9.5, to: 1.4, height: 5.6, style: 'board', tint: 0xb08d72, trim: 0x8a6a52, sign: 'LIVERY', doors: 'barn' },
  { side: -1, from: -0.6, to: -11, height: 7, style: 'board', tint: 0xe2cda8, trim: 0x8f4a34, sign: 'SALOON', porch: true, upperFloor: true, doors: 'batwing' },
  { side: -1, from: -12.6, to: -20, height: 5.4, style: 'board', tint: 0xb9b49a, trim: 0x6f7a68, sign: 'GENERAL STORE', porch: true, doors: 'single' },
  { side: -1, from: -22, to: -30, height: 4.3, style: 'adobe', tint: 0xffffff, trim: 0x7d5c44, sign: 'ASSAY OFFICE', doors: 'single' },
  { side: -1, from: -31.5, to: -39.5, height: 6.6, style: 'board', tint: 0xc9a27e, trim: 0xd9c6a2, sign: 'BANK', upperFloor: true, doors: 'single' },
  { side: 1, from: 8.5, to: 0.4, height: 4.1, style: 'adobe', tint: 0xf6e2cc, trim: 0x7d5c44, sign: 'SHERIFF', doors: 'single' },
  { side: 1, from: -2.4, to: -11.4, height: 6.9, style: 'board', tint: 0xc4ab8a, trim: 0x57675f, sign: 'HOTEL', porch: true, upperFloor: true, doors: 'single' },
  { side: 1, from: -13.4, to: -19.6, height: 4.2, style: 'adobe', tint: 0xf0d3b2, trim: 0x6f5038, doors: 'single' },
  { side: 1, from: -33, to: -40, height: 5.3, style: 'board', tint: 0x8f8074, trim: 0x4c3f3a, sign: 'UNDERTAKER', porch: true, doors: 'single' },
];

/**
 * Collects geometry into one bucket per material and emits a single mesh for each,
 * so the entire town costs a handful of draw calls.
 */
class TownBuilder {
  readonly colliders: Collider[] = [];
  private readonly batches = new Map<Batch, THREE.BufferGeometry[]>();

  add(batch: Batch, geometry: THREE.BufferGeometry, color: THREE.ColorRepresentation = 0xffffff): void {
    this.addPainted(batch, tint(geometry, color));
  }

  /** For geometry that already carries its own vertex colours. */
  addPainted(batch: Batch, geometry: THREE.BufferGeometry): void {
    const list = this.batches.get(batch);
    if (list) list.push(geometry);
    else this.batches.set(batch, [geometry]);
  }

  box(
    batch: Batch,
    w: number, h: number, d: number,
    x: number, y: number, z: number,
    options: BoxOptions = {},
  ): void {
    const geometry = worldBox(w, h, d, 2, options.vertical);
    place(geometry, x, y, z, options.rx, options.ry, options.rz);
    this.add(batch, geometry, options.tint);
    if (options.solid) this.colliders.push(boxCollider(options.solid, w, h, d, x, y, z));
  }

  build(materials: Record<Batch, THREE.Material>): THREE.Mesh[] {
    return [...this.batches].map(([batch, parts]) => {
      const mesh = new THREE.Mesh(merge(parts), materials[batch]);
      mesh.name = batch;
      mesh.castShadow = batch !== 'glow' && batch !== 'dirt';
      mesh.receiveShadow = batch !== 'glow';
      mesh.matrixAutoUpdate = false;
      return mesh;
    });
  }
}

function addWindow(
  town: TownBuilder, side: number, x: number, y: number, z: number,
  width: number, height: number, trim: number, lit: boolean,
): void {
  const inward = -side;
  town.box(lit ? 'glow' : 'glass', 0.02, height, width, x + inward * 0.012, y, z, {
    tint: lit ? 0xc8782c : 0xffffff,
  });
  const frame = 0.09;
  const fx = x + inward * 0.04;
  const color = { tint: trim };
  town.box('planks', 0.08, frame, width + frame * 2, fx, y + height / 2 + frame / 2, z, color);
  town.box('planks', 0.16, frame, width + frame * 3, x + inward * 0.07, y - height / 2 - frame / 2, z, color);
  town.box('planks', 0.08, height, frame, fx, y, z - width / 2 - frame / 2, color);
  town.box('planks', 0.08, height, frame, fx, y, z + width / 2 + frame / 2, color);
  town.box('planks', 0.05, height, 0.035, fx, y, z, color);
  town.box('planks', 0.05, 0.035, width, fx, y, z, color);
}

function addDoor(town: TownBuilder, spec: Storefront, x: number, z: number, floor: number): void {
  const inward = -spec.side;
  const { trim } = spec;
  if (spec.doors === 'barn') {
    town.box('planks', 0.08, 3, 3.2, x + inward * 0.05, floor + 1.5, z, { tint: 0x9a7a62, vertical: true });
    town.box('planks', 0.05, 0.16, 3.2, x + inward * 0.11, floor + 0.4, z, { tint: trim });
    town.box('planks', 0.05, 0.16, 3.2, x + inward * 0.11, floor + 2.6, z, { tint: trim });
    town.box('planks', 0.05, 3, 0.1, x + inward * 0.11, floor + 1.5, z, { tint: trim });
    return;
  }
  const width = spec.doors === 'batwing' ? 1.5 : 1.0;
  const height = 2.2;
  town.box('planks', 0.1, 0.12, width + 0.3, x + inward * 0.05, floor + height + 0.06, z, { tint: trim });
  for (const s of [-1, 1]) {
    town.box('planks', 0.1, height, 0.14, x + inward * 0.05, floor + height / 2, z + s * (width / 2 + 0.07), { tint: trim });
  }
  if (spec.doors === 'batwing') {
    // Lamplit interior showing above and below the swing doors.
    town.box('glow', 0.02, height, width, x + inward * 0.01, floor + height / 2, z, { tint: 0x7a3c18 });
    for (const s of [-1, 1]) {
      town.box('planks', 0.05, 1.05, width / 2 - 0.03, x + inward * 0.06, floor + 1.05, z + s * width * 0.25, {
        tint: 0x8a5a3c, vertical: true,
      });
      town.box('planks', 0.03, 0.1, width / 2 - 0.06, x + inward * 0.1, floor + 1.52, z + s * width * 0.25, { tint: trim });
      town.box('planks', 0.03, 0.1, width / 2 - 0.06, x + inward * 0.1, floor + 0.62, z + s * width * 0.25, { tint: trim });
    }
  } else {
    town.box('planks', 0.05, height, width, x + inward * 0.03, floor + height / 2, z, { tint: 0x7a5540, vertical: true });
    town.box('iron', 0.05, 0.05, 0.05, x + inward * 0.08, floor + 1.02, z + width * 0.38, { tint: 0xc89b4a });
  }
}

function addStorefront(town: TownBuilder, spec: Storefront): void {
  const { side, from, to, height, trim } = spec;
  const width = from - to;
  const zMid = (from + to) / 2;
  const face = side * FRONT;
  const inward = -side;
  const board = spec.style === 'board';
  const skin: Batch = board ? 'planks' : 'adobe';
  const bodyHeight = board ? height - 1.3 : height - 0.35;
  const depth = 7;

  // The building proper, then the taller false front that hides it from the street.
  town.box(skin, depth, bodyHeight, width - 0.2, side * (FRONT + depth / 2 + 0.1), bodyHeight / 2, zMid, {
    tint: spec.tint, solid: board ? 'wood' : 'stone',
  });
  if (board) {
    town.box('shingles', depth + 0.3, 0.1, width, side * (FRONT + depth / 2 + 0.2), bodyHeight + 0.35, zMid, {
      rz: side * 0.09,
    });
  }
  town.box(skin, 0.2, height, width, face + side * 0.1, height / 2, zMid, {
    tint: spec.tint, solid: board ? 'wood' : 'stone',
  });

  if (board) {
    town.box('planks', 0.42, 0.14, width + 0.24, face + inward * 0.08, height + 0.02, zMid, { tint: trim });
    town.box('planks', 0.26, 0.16, width + 0.1, face + inward * 0.04, height - 0.16, zMid, { tint: trim });
    for (let z = to + 0.3; z < from; z += 0.62) {
      town.box('planks', 0.22, 0.24, 0.1, face + inward * 0.1, height - 0.34, z, { tint: trim });
    }
    for (const z of [from - 0.09, to + 0.09]) {
      town.box('planks', 0.1, height, 0.18, face + inward * 0.03, height / 2, z, { tint: trim, vertical: true });
    }
  } else {
    // Rounded parapet shoulders and protruding roof beams.
    town.box('adobe', 0.5, 0.5, width * 0.36, face + side * 0.16, height + 0.1, zMid, { tint: spec.tint });
    for (const z of [from - 0.25, to + 0.25]) {
      town.box('adobe', 0.6, height * 0.96, 0.6, face + side * 0.12, height * 0.48, z, { tint: spec.tint });
    }
    for (let z = to + 0.8; z < from - 0.4; z += 1.05) {
      const beam = new THREE.CylinderGeometry(0.085, 0.095, 0.75, 7).rotateZ(Math.PI / 2);
      town.add('planks', beam.translate(face + inward * 0.28, height - 0.85, z), 0x8f7058);
    }
  }

  // Boardwalk with a proud front edge.
  const walkX = side * (STREET_HALF + WALK_WIDTH / 2);
  town.box('planks', WALK_WIDTH, WALK_HEIGHT, width, walkX, WALK_HEIGHT / 2, zMid, {
    tint: 0xcdb79a, vertical: true, solid: 'wood',
  });
  town.box('planks', 0.1, WALK_HEIGHT + 0.03, width, side * STREET_HALF, WALK_HEIGHT / 2 + 0.01, zMid, { tint: 0x9c8468 });

  if (spec.porch) {
    town.box('shingles', WALK_WIDTH + 0.5, 0.09, width + 0.1, walkX + inward * 0.1, 2.98, zMid, { rz: inward * -0.13 });
    town.box('planks', 0.12, 0.2, width, side * STREET_HALF + side * 0.12, 2.78, zMid, { tint: trim });
    const posts = Math.max(2, Math.round(width / 2.6) + 1);
    for (let i = 0; i < posts; i++) {
      const z = from - 0.12 - (i * (width - 0.24)) / (posts - 1);
      const x = side * (STREET_HALF + 0.12);
      // Heavy enough timber to stand behind.
      town.box('planks', 0.2, 2.55, 0.2, x, WALK_HEIGHT + 1.27, z, { tint: trim, vertical: true, solid: 'wood' });
      for (const s of [-1, 1]) {
        if ((i === 0 && s > 0) || (i === posts - 1 && s < 0)) continue;
        town.box('planks', 0.07, 0.5, 0.07, x, 2.5, z + s * 0.17, { tint: trim, rx: s * 0.75 });
      }
    }
  }

  const doorZ = zMid + (spec.doors === 'batwing' ? 0 : width * 0.12);
  addDoor(town, spec, face, doorZ, WALK_HEIGHT);
  if (spec.doors !== 'barn') {
    const lit = side > 0 || spec.doors === 'batwing';
    const offset = width * 0.32;
    addWindow(town, side, face, 1.55, zMid + offset, Math.min(1.5, width * 0.2), 1.25, trim, lit);
    addWindow(town, side, face, 1.55, zMid - offset, Math.min(1.5, width * 0.2), 1.25, trim, lit);
  }
  if (spec.upperFloor) {
    for (let i = -1; i <= 1; i++) {
      addWindow(town, side, face, 3.95, zMid + i * width * 0.3, 0.85, 1.3, trim, i === 0 && side > 0);
    }
  }
  if (spec.sign) {
    const signWidth = Math.min(width * 0.72, 4.8);
    const signHeight = signWidth / 4.4;
    const y = spec.upperFloor ? height - 0.62 - signHeight / 2 : height - 0.55 - signHeight / 2;
    const [u0, v0, u1, v1] = signRect(spec.sign);
    const sign = new THREE.PlaneGeometry(signWidth, signHeight);
    const uv = sign.getAttribute('uv');
    for (let i = 0; i < uv.count; i++) {
      uv.setXY(i, u0 + (u1 - u0) * uv.getX(i), v0 + (v1 - v0) * uv.getY(i));
    }
    sign.rotateY(inward * Math.PI / 2).translate(face + inward * 0.17, y, zMid);
    town.add('signs', sign);
    town.box('planks', 0.1, signHeight + 0.14, signWidth + 0.14, face + inward * 0.1, y, zMid, { tint: trim });
  }
}

function addWaterTower(town: TownBuilder, x: number, z: number): void {
  const legs = 6.2;
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      town.box('planks', 0.22, legs + 0.1, 0.22, x + sx * 1.35, legs / 2, z + sz * 1.35, {
        tint: 0x9a7f66, vertical: true, solid: 'wood', rz: sx * 0.06, rx: -sz * 0.06,
      });
    }
    for (const y of [1.6, 3.9]) {
      for (const lean of [-1, 1]) {
        town.box('planks', 0.07, 3.4, 0.1, x + sx * 1.45, y, z, { tint: 0x86705c, rx: lean * 0.9 });
        town.box('planks', 0.1, 3.4, 0.07, x, y, z + sx * 1.45, { tint: 0x86705c, rz: lean * 0.9 });
      }
    }
  }
  town.box('planks', 3.7, 0.2, 3.7, x, legs + 0.1, z, { tint: 0x9a7f66, solid: 'wood' });
  const tank = loft(
    [
      { y: 0, rx: 1.62, rz: 1.62 }, { y: 1.35, rx: 1.66, rz: 1.66 }, { y: 2.7, rx: 1.58, rz: 1.58 },
    ],
    { segments: 18, uv: [0, 0, 1.35, 5] },
  );
  // The plank texture's grain runs along u; swap so staves stand upright.
  const uv = tank.getAttribute('uv');
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getY(i) * 0.27, uv.getX(i) * 3.7);
  town.add('planks', tank.translate(x, legs + 0.2, z), 0xb08a68);
  for (const y of [0.35, 1.3, 2.3]) {
    town.add('iron', new THREE.CylinderGeometry(1.69, 1.69, 0.08, 18, 1, true).translate(x, legs + 0.2 + y, z), 0x5a4438);
  }
  town.add('shingles', new THREE.ConeGeometry(1.95, 1.25, 18, 1).translate(x, legs + 3.5, z));
  town.colliders.push({ shape: 'cylinder', kind: 'wood', x, z, radius: 1.64, minY: legs + 0.2, maxY: legs + 2.9 });
}

function addChurch(town: TownBuilder, x: number, z: number): void {
  const white = 0xd9c9ac;
  town.box('planks', 7, 5, 11, x, 2.5, z - 5, { tint: white, solid: 'wood' });
  for (const s of [-1, 1]) {
    town.box('shingles', 4.7, 0.14, 11.4, x + s * 1.9, 6.35, z - 5, { rz: -s * 0.72 });
  }
  town.box('planks', 2.8, 10, 2.8, x, 5, z + 1, { tint: white, solid: 'wood' });
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      town.box('planks', 0.3, 2.2, 0.3, x + sx * 1.2, 11.1, z + 1 + sz * 1.2, { tint: white, vertical: true });
    }
  }
  town.box('planks', 3.1, 0.2, 3.1, x, 12.25, z + 1, { tint: white });
  town.add('shingles', new THREE.ConeGeometry(2.3, 3.8, 4, 1).rotateY(Math.PI / 4).translate(x, 14.2, z + 1));
  const bell: Ring[] = [
    { y: 0, rx: 0.62, rz: 0.62 }, { y: 0.12, rx: 0.52, rz: 0.52 }, { y: 0.5, rx: 0.36, rz: 0.36 },
    { y: 0.78, rx: 0.3, rz: 0.3 }, { y: 0.92, rx: 0.1, rz: 0.1 },
  ];
  town.add('iron', loft(bell, { segments: 12 }).translate(x, 10.8, z + 1), 0xc08c3c);
  // Clock face, stopped at high noon.
  town.add('planks', new THREE.CylinderGeometry(0.85, 0.85, 0.1, 20).rotateX(Math.PI / 2).translate(x, 8.6, z + 2.44), 0xfff0d0);
  town.box('iron', 0.09, 0.62, 0.04, x - 0.02, 8.9, z + 2.52, { tint: 0x20140e });
  town.box('iron', 0.12, 0.42, 0.04, x + 0.03, 8.8, z + 2.53, { tint: 0x20140e });
  town.box('planks', 1.4, 2.6, 0.1, x, 1.3, z + 2.45, { tint: 0x6e4a34, vertical: true });
}

function addHitchingRail(town: TownBuilder, side: number, z: number, length: number): void {
  const x = side * (STREET_HALF - 0.55);
  const color = { tint: 0xa58a6e } as const;
  for (const s of [-1, 0, 1]) {
    town.box('planks', 0.13, 1.1, 0.13, x, 0.55, z + (s * length) / 2, { ...color, vertical: true, solid: 'wood' });
  }
  const rail = new THREE.CylinderGeometry(0.055, 0.06, length + 0.5, 7).rotateX(Math.PI / 2);
  town.add('planks', rail.translate(x, 1.0, z), 0xb89a78);
  town.colliders.push(boxCollider('wood', 0.12, 0.12, length + 0.5, x, 1.0, z));
}

function addTrough(town: TownBuilder, side: number, z: number): void {
  const x = side * (STREET_HALF - 0.6);
  const t = { tint: 0x8d745c } as const;
  town.box('planks', 0.06, 0.45, 1.9, x - 0.28, 0.3, z, { ...t, solid: 'wood' });
  town.box('planks', 0.06, 0.45, 1.9, x + 0.28, 0.3, z, { ...t, solid: 'wood' });
  town.box('planks', 0.62, 0.45, 0.06, x, 0.3, z - 0.95, t);
  town.box('planks', 0.62, 0.45, 0.06, x, 0.3, z + 0.95, t);
  town.box('glass', 0.5, 0.02, 1.84, x, 0.42, z);
}

function addWagonWheel(town: TownBuilder, x: number, z: number, side: number): void {
  const parts: THREE.BufferGeometry[] = [new THREE.TorusGeometry(0.55, 0.04, 6, 20)];
  parts.push(new THREE.CylinderGeometry(0.09, 0.09, 0.2, 8).rotateX(Math.PI / 2));
  for (let i = 0; i < 6; i++) {
    parts.push(new THREE.BoxGeometry(0.045, 1.08, 0.04).rotateZ((i * Math.PI) / 6));
  }
  const wheel = merge(parts);
  wheel.rotateY(Math.PI / 2).rotateZ(side * -0.28).translate(x, 0.55 + WALK_HEIGHT, z);
  town.add('planks', wheel, 0x9a7a5c);
}

/** Height of the walking surface: the street, or a boardwalk in front of a building. */
export function floorHeightAt(x: number, z: number): number {
  const across = Math.abs(x);
  if (across < STREET_HALF || across > FRONT) return 0;
  for (let i = 0; i < FRONTS.length; i++) {
    const front = FRONTS[i]!;
    if (front.side === Math.sign(x) && z <= front.from && z >= front.to) return WALK_HEIGHT;
  }
  return 0;
}

function addGround(town: TownBuilder): void {
  const random = seededRandom(77);
  const paint = (geometry: THREE.BufferGeometry, street: boolean) => {
    const position = geometry.getAttribute('position');
    const uv = geometry.getAttribute('uv');
    tint(geometry, 0xffffff);
    const color = geometry.getAttribute('color');
    for (let i = 0; i < position.count; i++) {
      const x = position.getX(i);
      const z = position.getZ(i);
      uv.setXY(i, x / 2.6, z / 2.6);
      let k = 0.82 + random() * 0.26;
      if (street) {
        // Wagon ruts and the trodden centre line.
        const rut = Math.exp(-(((Math.abs(x + 0.4) - 1.5) / 0.35) ** 2));
        k -= rut * 0.2;
        position.setY(i, -rut * 0.02 + (Math.abs(x) > 4 ? 0.015 : 0));
      } else {
        const r = Math.hypot(x, z + 15);
        position.setY(i, r > 75 ? (random() - 0.35) * Math.min(3.2, (r - 75) * 0.05) : -0.04);
      }
      color.setXYZ(i, k, k * 0.985, k * 0.96);
    }
    geometry.computeVertexNormals();
    return geometry;
  };
  // Neither grid may have a vertex at the spawn point: directly under a level camera it
  // projects to w = 0 exactly, which some rasterisers turn into a street-wide smear.
  const street = paint(new THREE.PlaneGeometry(12, 100, 36, 60).rotateX(-Math.PI / 2).translate(0.07, 0, -20.63), true);
  const desert = paint(new THREE.PlaneGeometry(1100, 1100, 60, 60).rotateX(-Math.PI / 2).translate(5.3, 0, 7.1), false);
  town.addPainted('dirt', street);
  town.addPainted('dirt', desert);
}

export interface Street {
  readonly group: THREE.Group;
  readonly colliders: readonly Collider[];
}

export function createStreet(textures: WorldTextures): Street {
  const town = new TownBuilder();
  addGround(town);

  for (const front of FRONTS) addStorefront(town, front);

  addWaterTower(town, 10.2, -27);
  addChurch(town, BELL_POSITION.x, BELL_POSITION.z - 1);
  addHitchingRail(town, -1, -4.2, 3.2);
  addHitchingRail(town, 1, -8.6, 3);
  addHitchingRail(town, -1, -17.4, 2.6);
  addTrough(town, 1, -4.6);
  addTrough(town, -1, -24.5);
  addWagonWheel(town, -FRONT + 0.32, -13.2, -1);
  addWagonWheel(town, FRONT - 0.32, -14.2, 1);
  // Crates: x, height of the base, z, size, turn.
  for (const [x, base, z, size, turn] of [
    [6.2, WALK_HEIGHT, -3.2, 0.7, 0.3], [6.15, WALK_HEIGHT + 0.7, -3.25, 0.42, 0.9],
    [-6.2, WALK_HEIGHT, -19.2, 0.62, 0.2], [5.9, WALK_HEIGHT, -19, 0.75, -0.3],
  ] as const) {
    town.box('planks', size, size, size, x, base + size / 2, z, { ry: turn, tint: 0xb79a76, solid: 'wood' });
  }

  const standard = (params: THREE.MeshStandardMaterialParameters) =>
    retroStandard({ vertexColors: true, roughness: 0.92, metalness: 0, ...params });
  const group = new THREE.Group();
  group.add(
    ...town.build({
      planks: standard({ map: textures.planks }),
      adobe: standard({ map: textures.adobe, roughness: 0.97 }),
      shingles: standard({ map: textures.shingles }),
      signs: standard({ map: textures.signs, roughness: 0.8 }),
      dirt: standard({ map: textures.dirt, roughness: 1 }),
      glass: standard({ color: 0x2b3338, roughness: 0.12, metalness: 0.55 }),
      iron: standard({ roughness: 0.42, metalness: 0.85 }),
      glow: retrofy(new THREE.MeshBasicMaterial({ vertexColors: true })),
    }),
  );
  return { group, colliders: town.colliders };
}
