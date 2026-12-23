import * as THREE from 'three';
import { atlas } from '../../engine/geometry.ts';
import { boxCollider } from '../colliders.ts';
import { createBarrels } from '../props.ts';
import { createMesas } from '../sky.ts';
import { addHitchingRail, addStorefront, addTrough, addWindow, TownBuilder } from '../street.ts';
import { signRect } from '../textures.ts';
import { addCrate, addLand, addLantern, addPanel, bakeLamps, shift } from './scenery.ts';
import type { Lamp } from './scenery.ts';
import type { VenueBuilder } from './types.ts';

/** The boardwalk is the floor, at height 0; the street lies a step below it. */
const PORCH = { left: -2.55, right: 2.75, from: 4.2, to: -20.4, roof: 3.05 } as const;
const STREET = -0.32;
const LENGTH = PORCH.from - PORCH.to;
const MID = (PORCH.from + PORCH.to) / 2;
const RED = 0x8f4a34;
/** Porch lanterns, down the middle of the walk and clear of the line of fire. */
const LAMPS: readonly Lamp[] = [0.9, -5.2, -11.2, -18.6].map((z) => ({ x: -0.95, y: 2.5, z, power: 9, reach: 6.5 }));

const floorAt = (x: number, z: number): number =>
  x > PORCH.left && x < PORCH.right + 0.15 && z < PORCH.from && z > PORCH.to ? 0 : STREET;

function addSaloonWall(town: TownBuilder): void {
  const x = PORCH.left;
  town.box('planks', 6, 6.6, LENGTH, x - 3.02, 6.6 / 2 + STREET, MID, { tint: 0xd8c09a, solid: 'wood' });
  addPanel(town, 'planks', LENGTH, PORCH.roof, x, PORCH.roof / 2, MID, { tint: 0xe2cda8, ry: Math.PI / 2 });
  town.box('planks', 0.05, 0.2, LENGTH, x + 0.03, 0.1, MID, { tint: RED });
  for (const z of [1.6, -3.9, -10.6, -13.9, -17.4]) addWindow(town, -1, x, 1.6, z, 1.5, 1.3, RED, true);
  // Batwing doors, with the lamplit bar behind them.
  const z = -7.2;
  town.box('glow', 0.02, 2.2, 1.5, x + 0.012, 1.1, z, { tint: 0x9a4c1e });
  town.box('planks', 0.1, 0.12, 1.8, x + 0.05, 2.26, z, { tint: RED });
  for (const s of [-1, 1]) {
    town.box('planks', 0.1, 2.2, 0.14, x + 0.05, 1.1, z + s * 0.82, { tint: RED });
    town.box('planks', 0.05, 1.05, 0.71, x + 0.07, 1.05, z + s * 0.37, { tint: 0x8a5a3c, vertical: true });
    town.box('planks', 0.03, 0.1, 0.69, x + 0.11, 1.52, z + s * 0.37, { tint: RED });
    town.box('planks', 0.03, 0.1, 0.69, x + 0.11, 0.62, z + s * 0.37, { tint: RED });
  }
}

function addRoof(town: TownBuilder): void {
  const width = PORCH.right - PORCH.left + 0.5;
  const x = PORCH.left + width / 2;
  town.box('shingles', width, 0.1, LENGTH + 0.4, x, PORCH.roof + 0.22, MID, { solid: 'wood' });
  // Boarded underneath, where the lamplight shows it.
  addPanel(town, 'planks', width, LENGTH + 0.4, x, PORCH.roof + 0.16, MID, { tint: 0xb79a7c, rx: Math.PI / 2, vertical: true });
  for (let z = PORCH.from - 0.7; z > PORCH.to; z -= 1.45) {
    town.box('planks', width, 0.16, 0.1, x, PORCH.roof + 0.07, z, { tint: 0x9a7a60 });
  }
}

/** Posts heavy enough to stand behind, and a railing with a gap for the steps. */
function addRailing(town: TownBuilder): void {
  const x = PORCH.right;
  const bays = 9;
  const bay = (LENGTH - 0.3) / bays;
  town.box('planks', 0.14, 0.22, LENGTH, x, PORCH.roof - 0.08, MID, { tint: RED });
  for (let i = 0; i <= bays; i++) {
    const z = PORCH.from - 0.15 - i * bay;
    town.box('planks', 0.2, PORCH.roof - STREET, 0.2, x, (PORCH.roof + STREET) / 2, z, { tint: RED, vertical: true, solid: 'wood' });
    for (const s of [-1, 1]) town.box('planks', 0.07, 0.55, 0.07, x, PORCH.roof - 0.38, z + s * 0.18, { tint: RED, rx: s * 0.75 });
    if (i === bays || i === 4) continue;
    const mid = z - bay / 2;
    town.box('planks', 0.13, 0.08, bay - 0.2, x, 0.98, mid, { tint: 0xa85c42, solid: 'wood' });
    town.box('planks', 0.08, 0.07, bay - 0.2, x, 0.16, mid, { tint: RED, solid: 'wood' });
    for (let b = 1; b < 10; b++) town.box('planks', 0.045, 0.78, 0.045, x, 0.57, z - 0.1 - (b * (bay - 0.2)) / 10, { tint: 0xa85c42 });
  }
  const steps = PORCH.from - 0.15 - 4.5 * bay;
  town.box('planks', 0.5, 0.16, bay - 0.3, x + 0.42, STREET + 0.08, steps, { tint: 0xb79a7c, solid: 'wood' });
}

/** The saloon's long front walk just after sunset, lamps lit, with the street falling dark alongside. */
export const buildSaloonPorch: VenueBuilder = ({ materials, palette }) => {
  const town = new TownBuilder();
  addLand(town, [0.95, 0.92, 0.95], { width: 34, from: 14, to: -62, cell: 1.15 }, () => STREET);
  const width = PORCH.right - PORCH.left + 0.2;
  const x = PORCH.left + width / 2;
  addPanel(town, 'planks', width, LENGTH, x, 0, MID, { tint: 0xcdb79a, rx: -Math.PI / 2 });
  town.box('planks', width, 0.3, LENGTH, x, -0.16, MID, { tint: 0x9c8468 });
  town.colliders.push(boxCollider('wood', width, 0.3, LENGTH, x, -0.15, MID));
  addSaloonWall(town);
  addRoof(town);
  addRailing(town);

  // Hung square to the walk, to the right of where the captions float.
  const sign = atlas(new THREE.PlaneGeometry(1.24, 0.29), signRect('SALOON'));
  town.add('signs', sign.translate(1.96, 2.66, -4.94));
  town.box('planks', 1.32, 0.36, 0.06, 1.96, 2.66, -4.98, { tint: RED });

  // A bench under the windows, and stores by the far door.
  town.box('planks', 0.42, 0.06, 2, PORCH.left + 0.36, 0.46, -10.6, { tint: 0xa07c5c, solid: 'wood' });
  town.box('planks', 0.05, 0.4, 2, PORCH.left + 0.14, 0.76, -10.6, { tint: 0xa07c5c });
  for (const z of [-9.75, -11.45]) town.box('planks', 0.38, 0.44, 0.07, PORCH.left + 0.36, 0.22, z, { tint: 0x8a6a4c });
  addCrate(town, -2.1, 0, -15.6, 0.72, 0.72, 0.15);
  addCrate(town, -2.15, 0.72, -15.62, 0.46, 0.46, -0.3);
  for (const lamp of LAMPS) addLantern(town, lamp, 0.42);

  const near = town.build(materials);
  bakeLamps(near, LAMPS, [1.5, 0.86, 0.36]);

  // The other side of the street, built where Main Street has it, then moved out and down.
  const far = new TownBuilder();
  addStorefront(far, { side: 1, from: 4, to: -6, height: 6.9, style: 'board', tint: 0xc4ab8a, trim: 0x57675f, sign: 'HOTEL', porch: true, upperFloor: true, doors: 'single' });
  addStorefront(far, { side: 1, from: -8, to: -14.6, height: 4.2, style: 'adobe', tint: 0xf0d3b2, trim: 0x6f5038, sign: 'SHERIFF', doors: 'single' });
  addStorefront(far, { side: 1, from: -16.4, to: -24, height: 5.4, style: 'board', tint: 0x9fa38e, trim: 0x4c3f3a, sign: 'BANK', porch: true, doors: 'single' });
  addHitchingRail(far, 4.4, -3, 3);
  addTrough(far, 4.4, -18);
  const across = far.build(materials);
  const acrossColliders = shift(across, far.colliders, 6.4, STREET);

  const barrels = createBarrels(materials.barrel, [
    [-1.15, 0, -0.6, 0.9], [1.3, 0, -0.75, 2.2], [1.64, 0, -15.4, 0.6], [-2.1, 0, -5.6, 1.4], [2.25, 0, -11.9, 0.3], [-2.1, 0, -19.3, 2.2],
  ]);
  const group = new THREE.Group();
  group.add(createMesas(materials.skyline, palette), ...near, ...across, barrels.mesh);
  return {
    group,
    colliders: [...town.colliders, ...acrossColliders, ...barrels.colliders],
    // The town clock, up the street.
    bell: new THREE.Vector3(9, 9, -48),
    bounds: { x: 2.3, zMin: -3.2, zMax: 2 },
    floorAt,
  };
};
