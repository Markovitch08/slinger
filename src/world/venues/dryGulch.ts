import * as THREE from 'three';
import { loft, merge, place } from '../../engine/geometry.ts';
import { seededRandom } from '../../engine/random.ts';
import { Tumbleweeds } from '../props.ts';
import { createMesas } from '../sky.ts';
import { TownBuilder } from '../street.ts';
import { addLand, addRock } from './scenery.ts';
import type { VenueBuilder } from './types.ts';

/** Half-width of the level bed of the wash. */
const BED = 4.2;
const STRATA = [0xf0cdb8, 0xd9b09c, 0xffe6d6, 0xe2bca8, 0xc9a08e, 0xf7d8c6, 0xdbb8a6].map((c) => new THREE.Color(c));

/** The bed is flat where anyone walks, then silts up against the canyon walls. */
function bankAt(x: number, z: number): number {
  const out = Math.max(0, Math.abs(x) - BED);
  if (out === 0) return 0;
  return Math.min(1.7, out * out * 0.09) * (0.85 + 0.15 * Math.sin(z * 0.7 + x));
}

/** One canyon wall: ledges of sandstone, each set back from the one below, broken along its length. */
function addCanyonWall(
  town: TownBuilder, points: readonly (readonly [number, number])[], height: number, seed: number,
): void {
  const curve = new THREE.CatmullRomCurve3(points.map(([x, z]) => new THREE.Vector3(x, 0, z)));
  const along = 34;
  // Height as a fraction of the wall, and how far that course is set back.
  const courses = [
    [-0.05, 0], [0.16, 0.25], [0.18, 0.7], [0.42, 0.85], [0.44, 1.35], [0.6, 1.5], [0.63, 1.2], [0.86, 1.45], [0.88, 2.1], [1, 2.3], [1.02, 14],
  ] as const;
  const at = (a: number, c: number) => {
    const t = a / along;
    const p = curve.getPoint(t);
    const tangent = curve.getTangent(t);
    const [lift, back] = courses[c]!;
    const rough = 0.6 * Math.sin(a * 1.1 + seed) + 0.45 * Math.sin(a * 2.7 + seed * 2) + 0.16 * Math.sin(a * 5 + c * 2.1);
    const rise = 1 + 0.13 * Math.sin(a * 0.8 + seed * 3) + 0.07 * Math.sin(a * 2.3 + seed);
    // Each wall is listed so that open air is on its left.
    return new THREE.Vector3(p.x + tangent.z * (back + rough), lift * height * rise, p.z - tangent.x * (back + rough));
  };
  const positions: number[] = [];
  const uvs: number[] = [];
  const colors: number[] = [];
  for (let a = 0; a < along; a++) {
    for (let c = 0; c < courses.length - 1; c++) {
      const [p, q, r, s] = [at(a, c), at(a + 1, c), at(a + 1, c + 1), at(a, c + 1)];
      const shade = STRATA[c % STRATA.length]!;
      for (const v of [p, q, r, p, r, s]) {
        positions.push(v.x, v.y, v.z);
        uvs.push((v.z + v.x) / 3.2, v.y / 3.2);
        colors.push(shade.r, shade.g, shade.b);
      }
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geometry.computeVertexNormals();
  town.addPainted('adobe', geometry);
}

function addSaguaro(town: TownBuilder, x: number, z: number, height: number, turn: number): void {
  const green = 0x8fa36a;
  const stem = (r: number, from: number, to: number) => loft(
    [
      { y: from, rx: r * 0.86, rz: r * 0.86 }, { y: from + (to - from) * 0.5, rx: r, rz: r },
      { y: to - r * 0.7, rx: r * 0.92, rz: r * 0.92 }, { y: to, rx: r * 0.35, rz: r * 0.35 },
    ],
    { segments: 10, capTop: true, uv: [0, 0, 2, to - from] },
  );
  const y = bankAt(x, z) - 0.1;
  const parts = [stem(0.2, 0, height)];
  for (const [side, low, top] of [[-1, 0.42, 0.8], [1, 0.52, 0.95]] as const) {
    parts.push(new THREE.CylinderGeometry(0.1, 0.12, 0.6, 8).rotateZ(Math.PI / 2).translate(side * 0.32, height * low, 0));
    parts.push(stem(0.125, height * low - 0.08, height * top).translate(side * 0.6, 0, 0));
  }
  town.add('adobe', place(merge(parts), x, y, z, 0, turn), green);
  town.colliders.push({ shape: 'cylinder', kind: 'wood', x, z, radius: 0.2, minY: 0, maxY: y + height });
}

/** Bleached longhorn, propped against a stone. */
function addSkull(town: TownBuilder, x: number, z: number): void {
  const bone = new THREE.Color(1.75, 1.8, 1.9);
  const head = loft(
    [
      { y: -0.3, rx: 0.05, rz: 0.035 }, { y: -0.2, rx: 0.065, rz: 0.06 }, { y: 0, rx: 0.075, rz: 0.075 },
      { y: 0.1, rx: 0.13, rz: 0.09 }, { y: 0.2, rx: 0.12, rz: 0.08 }, { y: 0.26, rx: 0.06, rz: 0.04 },
    ],
    { segments: 9, capTop: true, capBottom: true, uv: [0, 0, 0.4, 0.4] },
  );
  const horns = [-1, 1].flatMap((s) => [
    new THREE.CylinderGeometry(0.024, 0.036, 0.26, 6).rotateZ(s * -1.4).translate(s * 0.23, 0.2, 0),
    new THREE.ConeGeometry(0.024, 0.26, 6).rotateZ(s * -0.5).translate(s * 0.41, 0.32, 0),
  ]);
  const set = (part: THREE.BufferGeometry) => place(part, x, 0.36, z, -0.5, 0.5);
  town.add('adobe', set(merge([head, ...horns])), bone);
  for (const s of [-1, 1]) town.add('adobe', set(new THREE.SphereGeometry(0.03, 6, 4).translate(s * 0.075, 0.09, 0.07)), 0x20160f);
}

/** A freight wagon that got this far: bed down on one side, a wheel off, tongue in the sand. */
function addWreck(town: TownBuilder, x: number, z: number): void {
  const old = 0xa99078;
  const wood = (w: number, h: number, d: number, px: number, py: number, pz: number, rx = 0, rz = 0) =>
    town.box('planks', w, h, d, x + px, py, z + pz, { tint: old, rx, rz: rz + 0.2 });
  wood(1.3, 0.09, 3, 0, 0.62, 0);
  wood(0.07, 0.5, 3, -0.62, 0.78, 0);
  wood(0.07, 0.5, 3, 0.55, 1.02, 0);
  wood(1.3, 0.5, 0.07, -0.03, 0.9, -1.46);
  wood(0.12, 0.12, 2, 0, 0.3, 2.3, 0.18, -0.2);
  for (const pz of [-1, 0.9]) wood(1.7, 0.1, 0.1, 0, 0.5, pz);
  for (const [px, py, pz, turn, lean] of [[0.86, 0.66, -1, 0, 0.1], [0.86, 0.66, 0.9, 0.7, 0.1], [-0.95, 0.4, -1, 0.3, 0.5], [-1.25, 0.09, 1.2, 0.2, 1.45]] as const) {
    const wheel: THREE.BufferGeometry[] = [new THREE.TorusGeometry(0.55, 0.04, 6, 18), new THREE.CylinderGeometry(0.08, 0.08, 0.18, 8).rotateX(Math.PI / 2)];
    for (let i = 0; i < 6; i++) wheel.push(new THREE.BoxGeometry(0.045, 1.08, 0.04).rotateZ((i * Math.PI) / 6 + turn));
    town.add('planks', merge(wheel).rotateY(Math.PI / 2).rotateZ(lean).translate(x + px, py, z + pz), 0xb39a80);
  }
  town.colliders.push({ shape: 'box', kind: 'wood', minX: x - 0.6, maxX: x + 0.8, minY: 0.3, maxY: 1.15, minZ: z - 1.5, maxZ: z + 1.5 });
}

function addScrub(town: TownBuilder): void {
  const random = seededRandom(43);
  const blades: THREE.BufferGeometry[] = [];
  for (let i = 0; i < 26; i++) {
    const x = (i % 2 ? 1 : -1) * (2.9 + random() * 3.6);
    const z = 3 - i * 1.7 - random();
    for (let b = 0; b < 9; b++) {
      const blade = new THREE.ConeGeometry(0.018, 0.3 + random() * 0.3, 3).translate(0, 0.18, 0);
      blades.push(place(blade, x, bankAt(x, z), z, 0.25 + random() * 0.6, random() * 6.28));
    }
  }
  town.add('dirt', merge(blades), new THREE.Color(0.85, 0.95, 0.5));
}

/** A dry wash between sandstone walls, open at the far end on nothing but heat haze. */
export const buildDryGulch: VenueBuilder = ({ materials, palette }) => {
  const town = new TownBuilder();
  addLand(town, [1.22, 1.24, 1.28], { width: 26, from: 18, to: -74, cell: 1 }, bankAt, (x, z) => {
    // Paler ribbons where the last flood ran.
    const run = Math.sin(x * 1.5 + Math.sin(z * 0.23) * 1.7);
    return 0.95 + 0.13 * run * run;
  });
  addCanyonWall(town, [[-6, 15], [-7.6, 4], [-7, -9], [-8.4, -24], [-10, -42], [-19, -66]], 9, 1.3);
  addCanyonWall(town, [[21, -64], [11, -44], [9.2, -26], [7.4, -10], [8, 4], [6, 15]], 6.6, 4.1);
  addCanyonWall(town, [[9, 13], [3, 15.6], [-3, 15.2], [-9, 13]], 8, 2.2);

  // Cover first: two for the player, one for the man opposite.
  addRock(town, -1.15, 0.4, -0.6, 0.5, 0.66, 0.4, 0xeed0c0, 1);
  addRock(town, 1.3, 0.4, -0.75, 0.52, 0.64, 0.42, 0xe4c2b0, 5);
  addRock(town, 1.68, 0.4, -15.3, 0.56, 0.68, 0.4, 0xe4c2b0, 3);
  for (const [x, z, size, seed] of [
    [-4.9, -3.6, 0.9, 2], [-5.4, -5.1, 1.4, 7], [5.6, -3.4, 1.2, 4], [4.6, -14.6, 0.8, 9], [5.7, -16.2, 1.5, 6],
    [-4.8, -14.2, 1, 8], [-5.9, -19.5, 1.7, 3], [-4.2, -23, 0.7, 5], [6.2, -30, 1.6, 1], [-6.6, -36, 1.8, 2], [4.4, 5.4, 1.3, 7],
  ] as const) {
    addRock(town, x, bankAt(x, z) + size * 0.25, z, size, size * 0.8, size * 0.85, STRATA[seed % STRATA.length]!, seed);
  }
  const random = seededRandom(29);
  for (let i = 0; i < 22; i++) {
    const x = (i % 2 ? 1 : -1) * (2.7 + random() * 2.6);
    const z = 3 - random() * 34;
    const size = 0.08 + random() * 0.14;
    addRock(town, x, bankAt(x, z) + size * 0.3, z, size, size * 0.7, size, 0xf2d8c8, i, false);
  }
  addWreck(town, 4.1, -8.4);
  addSaguaro(town, -4.6, -9.6, 3.4, 0.4);
  addSaguaro(town, 5.6, -21, 4, -0.5);
  addSaguaro(town, -6, -29, 3.7, 0.9);
  addRock(town, -2.85, 0.1, -5.6, 0.32, 0.3, 0.26, 0xeed0c0, 4, false);
  addSkull(town, -2.8, -5.3);
  addScrub(town);

  const weeds = new Tumbleweeds(materials.tumbleweed);
  const group = new THREE.Group();
  group.add(createMesas(materials.skyline, palette), ...town.build(materials), weeds.mesh);
  return {
    group,
    colliders: town.colliders,
    // A mission bell, somewhere over the rim.
    bell: new THREE.Vector3(-16, 11, -52),
    bounds: { x: 3.9, zMin: -3.2, zMax: 2 },
    floorAt: bankAt,
    update: (dt) => weeds.update(dt),
  };
};
