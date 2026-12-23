import * as THREE from 'three';
import { createBarrels, Tumbleweeds } from '../props.ts';
import { createMesas } from '../sky.ts';
import { addHitchingRail, addStorefront, addWaterTower, TownBuilder } from '../street.ts';
import type { Storefront } from '../street.ts';
import { addCrate, addLand, addLantern, bakeLamps } from './scenery.ts';
import type { Lamp } from './scenery.ts';
import type { VenueBuilder } from './types.ts';

/** Centre line of the track, which crosses the street behind the outlaw. */
const TRACK = -21.5;
const GAUGE = 1.435;

/** The last two buildings in town. Boardwalks as on Main Street: |x| from 5 to 6.9. */
const FRONTS: readonly Storefront[] = [
  { side: -1, from: -1.6, to: -9.6, height: 5.2, style: 'board', tint: 0xc9a27e, trim: 0x6f4a3a, sign: 'GENERAL STORE', porch: true, doors: 'single' },
  { side: 1, from: 1.4, to: -6.2, height: 4.1, style: 'adobe', tint: 0xf0d3b2, trim: 0x6f5038, sign: 'ASSAY OFFICE', doors: 'single' },
];
const WALK = { from: 5, to: 6.9, height: 0.18 } as const;

function floorAt(x: number, z: number): number {
  const across = Math.abs(x);
  if (across < WALK.from || across > WALK.to) return 0;
  const front = FRONTS[x < 0 ? 0 : 1]!;
  return z <= front.from && z >= front.to ? WALK.height : 0;
}

function addTrack(town: TownBuilder): void {
  // Ballast, ties, rails. Low enough to see a man's boots over.
  town.box('dirt', 120, 0.06, 3.4, 0, 0.01, TRACK, { tint: 0x8d8288 });
  for (let x = -40.2; x < 41; x += 0.68) {
    if (Math.abs(x) > 3.1) town.box('planks', 0.24, 0.1, 2.5, x, 0.06, TRACK, { tint: 0x6d5a50, vertical: true });
  }
  for (const s of [-1, 1]) {
    town.box('iron', 120, 0.13, 0.07, 0, 0.115, TRACK + (s * GAUGE) / 2, { tint: 0xd0a48e });
  }
  // Boards laid between the rails so wagons can get over.
  for (const [z, depth] of [[TRACK, 1.22], [TRACK - 1.12, 0.6], [TRACK + 1.12, 0.6]] as const) {
    town.box('planks', 6, 0.13, depth, 0, 0.09, z, { tint: 0xa58a72, solid: 'wood' });
  }
}

/** A boxcar left standing on the line, door half open. */
function addBoxcar(town: TownBuilder, x: number): void {
  const length = 9.6;
  const red = 0x9c5442;
  const trim = 0x6e3c32;
  const near = TRACK + 1.3;
  town.box('planks', length, 2.4, 2.6, x, 2.25, TRACK, { tint: red, vertical: true, solid: 'wood' });
  town.box('planks', length + 0.3, 0.26, 2.3, x, 0.93, TRACK, { tint: 0x57483f, solid: 'wood' });
  for (const s of [-1, 1]) town.box('shingles', length + 0.3, 0.08, 1.5, x, 3.6, TRACK + s * 0.7, { rx: s * 0.2 });
  town.box('planks', length + 0.2, 0.05, 0.45, x, 3.78, TRACK, { tint: 0xa58a72 });
  town.box('glass', 0.9, 2, 0.02, x - 0.75, 2.2, near + 0.01);
  town.box('planks', 1.5, 2.1, 0.08, x + 0.5, 2.2, near + 0.06, { tint: 0xb0644e, vertical: true });
  town.box('iron', 3.6, 0.07, 0.08, x + 0.2, 3.3, near + 0.08, { tint: 0x5a4a44 });
  for (const dx of [-length / 2 + 0.06, -length / 4, length / 4, length / 2 - 0.06]) {
    town.box('planks', 0.13, 2.4, 0.06, x + dx, 2.25, near + 0.02, { tint: trim, vertical: true });
  }
  for (const truck of [-1, 1]) {
    const tx = x + truck * (length / 2 - 1.5);
    town.box('iron', 2, 0.18, 0.12, tx, 0.55, TRACK + 0.95, { tint: 0x5a4a44 });
    for (const dx of [-0.65, 0.65]) {
      town.add('iron', new THREE.CylinderGeometry(0.4, 0.4, 1.56, 14).rotateX(Math.PI / 2).translate(tx + dx, 0.55, TRACK), 0x4c4040);
    }
  }
}

function addTelegraph(town: TownBuilder): void {
  const z = TRACK - 3.2;
  const poles = [-49, -31, -13, 5, 23, 41];
  for (const x of poles) {
    town.box('planks', 0.2, 6.6, 0.2, x, 3.3, z, { tint: 0x7a6458, vertical: true, solid: 'wood' });
    for (const y of [5.75, 6.25]) town.box('planks', 0.1, 0.12, 1.7, x, y, z, { tint: 0x7a6458 });
  }
  const span = poles[1]! - poles[0]!;
  const pieces = 6;
  for (const y of [5.85, 6.35]) {
    for (const s of [-1, 1]) {
      const sag = (t: number) => y - 0.55 * 4 * t * (1 - t);
      for (const x of poles.slice(0, -1)) {
        for (let i = 0; i < pieces; i++) {
          const a = sag(i / pieces);
          const b = sag((i + 1) / pieces);
          town.box('iron', span / pieces + 0.01, 0.028, 0.028, x + (span * (i + 0.5)) / pieces, (a + b) / 2, z + s * 0.72, {
            tint: 0x30262c, rz: Math.atan2(b - a, span / pieces),
          });
        }
      }
    }
  }
}

/** The X of whitewashed boards that warns the wagons. */
function addCrossbuck(town: TownBuilder, x: number, z: number): void {
  town.box('planks', 0.15, 3.1, 0.15, x, 1.55, z, { tint: 0xe6dcc8, vertical: true, solid: 'wood' });
  for (const s of [-1, 1]) town.box('planks', 1.6, 0.24, 0.05, x, 2.72, z + 0.09 + s * 0.02, { tint: 0xfff4de, rz: s * 0.62 });
}

/** The edge of town after sundown, where the line crosses the street and runs off into the dusk. */
export const buildRailCrossing: VenueBuilder = ({ materials, palette }) => {
  const town = new TownBuilder();
  addLand(town, [0.92, 0.98, 1.2], { width: 30, from: 14, to: -62, cell: 1 }, undefined, (x) => {
    const rut = Math.exp(-(((Math.abs(x + 0.4) - 1.5) / 0.5) ** 2));
    return 1.05 - rut * 0.18;
  });
  for (const front of FRONTS) addStorefront(town, front);
  addTrack(town);
  addBoxcar(town, 10.6);
  addTelegraph(town);
  addCrossbuck(town, -3.3, TRACK + 2.9);
  addWaterTower(town, -11, TRACK - 5.4);
  addHitchingRail(town, 4.4, -11.4, 2.8);

  // Freight waiting on the morning train.
  for (const [x, base, z, size, turn] of [
    [4.9, 0, -16.7, 0.95, 0.2], [5.95, 0, -17.2, 0.85, -0.3], [5.2, 0.95, -16.8, 0.6, 0.5], [-4.7, 0, -12.4, 0.9, 0.3], [-5.6, 0, -12.9, 0.7, -0.2],
  ] as const) addCrate(town, x, base, z, size, size, turn);

  const lamps: readonly Lamp[] = [
    { x: -5.4, y: 2.35, z: -5, power: 8, reach: 6 },
    { x: 4.75, y: 2.1, z: TRACK + 1.72, power: 7, reach: 5 },
  ];
  addLantern(town, lamps[0]!, 0.25);
  addLantern(town, lamps[1]!, 0.25);
  // A red lamp on the crossing post: the line is not clear.
  addLantern(town, { x: -3.3, y: 1.9, z: TRACK + 3.1, power: 0, reach: 0 }, 0.1, [2.6, 0.22, 0.1]);

  const meshes = town.build(materials);
  bakeLamps(meshes, lamps, [1.6, 0.85, 0.3]);
  const barrels = createBarrels(materials.barrel, [
    [-1.15, 0, -0.6, 0.9], [1.3, 0, -0.75, 2.2], [1.64, 0, -15.4, 0.6],
    [-4.4, 0, -10.9, 1.2], [4.5, 0, -7.4, 0.4], [4.95, 0, -8.05, 2.4],
  ]);
  const weeds = new Tumbleweeds(materials.tumbleweed);
  const group = new THREE.Group();
  group.add(createMesas(materials.skyline, palette), ...meshes, barrels.mesh, weeds.mesh);
  return {
    group,
    colliders: [...town.colliders, ...barrels.colliders],
    // The depot bell, down the line.
    bell: new THREE.Vector3(-13, 4.5, TRACK - 4),
    floorAt,
    update: (dt) => weeds.update(dt),
  };
};
