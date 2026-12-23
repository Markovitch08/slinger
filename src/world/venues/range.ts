import * as THREE from 'three';
import { loft } from '../../engine/geometry.ts';
import { RANGE } from '../../game/config.ts';
import { createBarrels } from '../props.ts';
import { createMesas } from '../sky.ts';
import { addGround, addHitchingRail, addStorefront, addWagonWheel, addWaterTower, TownBuilder } from '../street.ts';
import type { VenueBuilder } from './types.ts';

const TIMBER = 0xa98c6e;
const PALE = 0xc6a883;

/** x, y, z, turn. */
const BARRELS = [
  [2.75, 0, -1.7, 0.4], [-5.3, 0, -7.2, 1.1], [-5.0, 0, -8.0, 2.4], [5.2, 0, -12.4, 0.8],
  [-4.9, 0, -17.6, 1.9], [4.7, 0, -20.4, 0.3], [5.4, 0, -20.9, 2.7],
] as const;

/** Two posts, a beam and knee braces for one gong. */
function addGallows(town: TownBuilder, { x, z, beam, radius }: (typeof RANGE.gongs)[number]): void {
  const half = radius + 0.38;
  const top = beam + 0.09;
  for (const s of [-1, 1]) {
    town.box('planks', 0.14, top, 0.14, x + s * half, top / 2, z, { tint: TIMBER, vertical: true, solid: 'wood' });
    town.box('planks', 0.07, 0.5, 0.07, x + s * (half - 0.19), beam - 0.17, z, { tint: TIMBER, rz: s * -0.8 });
    town.box('planks', 0.1, 0.9, 0.1, x + s * half, 0.4, z - 0.26, { tint: TIMBER, rx: 0.62 });
  }
  town.box('planks', half * 2 + 0.5, 0.16, 0.18, x, top, z, { tint: PALE, solid: 'wood' });
}

function addShelf(town: TownBuilder, { y, z, width }: (typeof RANGE.shelves)[number]): void {
  town.box('planks', width, 0.05, 0.24, 0, y - 0.025, z, { tint: PALE, solid: 'wood' });
  town.box('planks', width, 0.12, 0.05, 0, y - 0.42, z - 0.08, { tint: TIMBER, solid: 'wood' });
  for (const s of [-1, 0, 1]) {
    town.box('planks', 0.12, y - 0.05, 0.12, s * (width / 2 - 0.2), (y - 0.05) / 2, z, { tint: TIMBER, vertical: true, solid: 'wood' });
  }
}

/** A shooting gallery on the edge of town: counter, gongs, can shelves and a plank backstop. */
export const buildRange: VenueBuilder = ({ materials, palette }) => {
  const town = new TownBuilder();
  addGround(town);

  // The counter stops short of the settings chalkboard on the left.
  town.box('planks', 3, 0.06, 0.46, 0.85, 0.93, -1.2, { tint: PALE, solid: 'wood' });
  town.box('planks', 2.9, 0.78, 0.05, 0.85, 0.5, -1.32, { tint: TIMBER, solid: 'wood' });
  for (const x of [-0.55, 0.85, 2.25]) town.box('planks', 0.12, 0.9, 0.12, x, 0.45, -1.2, { tint: TIMBER, vertical: true });

  for (const gong of RANGE.gongs) addGallows(town, gong);
  for (const shelf of RANGE.shelves) addShelf(town, shelf);

  // Backstop: upright planks with their tops cut any old how, two rails, and raking props behind.
  for (let i = 0; i < 28; i++) {
    const height = 3.5 + Math.sin(i * 12.9) * 0.16;
    town.box('planks', 0.46, height, 0.08, -6.62 + i * 0.49, height / 2, -24.2, {
      tint: i % 3 ? 0x8d735b : 0x7c6450, vertical: true,
    });
  }
  town.box('planks', 13.8, 3.4, 0.02, 0, 1.7, -24.26, { tint: 0x4b3a2e, solid: 'wood' });
  for (const y of [0.8, 2.9]) town.box('planks', 13.8, 0.16, 0.08, 0, y, -24.12, { tint: TIMBER });
  for (const x of [-5.5, 0, 5.5]) town.box('planks', 0.16, 3.6, 0.16, x, 1.5, -25.1, { tint: TIMBER, rx: 0.5 });

  // Fences down both sides, and what a yard collects.
  for (const x of [-6.6, 6.6]) for (const z of [-5, -9, -13, -17, -21]) addHitchingRail(town, x, z, 3.4);
  addWagonWheel(town, -5.9, -12.6, -1);
  for (const [x, base, z, size, turn] of [
    [4.9, 0, -9.2, 0.7, 0.3], [4.85, 0.7, -9.25, 0.42, 0.9], [-4.4, 0, -11.2, 0.62, 0.2], [2.3, 0.96, -1.2, 0.2, 0.4],
  ] as const) {
    town.box('planks', size, size, size, x, base + size / 2, z, { ry: turn, tint: 0xb79a76, solid: 'wood' });
  }

  // The last of the town, seen over the fence.
  addStorefront(town, { side: -1, from: -28, to: -37, height: 6.6, style: 'board', tint: 0xb08d72, trim: 0x8a6a52, sign: 'LIVERY', doors: 'barn' });
  addStorefront(town, { side: 1, from: -27, to: -34, height: 4.4, style: 'adobe', tint: 0xf6e2cc, trim: 0x7d5c44, sign: 'ASSAY OFFICE', doors: 'single' });
  addWaterTower(town, 3.4, -36);

  // The scorekeeper's bell, beside his board.
  const bell = new THREE.Vector3(RANGE.board.x - 1.35, 2.5, RANGE.board.z);
  town.box('planks', 0.1, 2.75, 0.1, bell.x + 0.16, 1.37, bell.z, { tint: TIMBER, vertical: true, solid: 'wood' });
  town.box('planks', 0.42, 0.08, 0.08, bell.x + 0.05, 2.74, bell.z, { tint: TIMBER });
  town.add('iron', loft([
    { y: 0, rx: 0.11, rz: 0.11 }, { y: 0.03, rx: 0.09, rz: 0.09 }, { y: 0.14, rx: 0.06, rz: 0.06 }, { y: 0.19, rx: 0.015, rz: 0.015 },
  ], { segments: 10 }).translate(bell.x, bell.y, bell.z), 0xe0a850);

  const barrels = createBarrels(materials.barrel, BARRELS);
  const group = new THREE.Group();
  group.add(createMesas(materials.skyline, palette), ...town.build(materials), barrels.mesh);
  return {
    group,
    colliders: [...town.colliders, ...barrels.colliders],
    bell,
    bounds: { x: 2.4, zMin: -0.7, zMax: 1.6 },
    floorAt: () => 0,
  };
};
