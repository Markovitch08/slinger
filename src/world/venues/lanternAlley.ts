import * as THREE from 'three';
import { atlas } from '../../engine/geometry.ts';
import { createBarrels } from '../props.ts';
import { createMesas } from '../sky.ts';
import { addWindow, TownBuilder } from '../street.ts';
import { signRect } from '../textures.ts';
import { addCrate, addLand, addLantern, addPanel, bakeLamps, flat } from './scenery.ts';
import type { Lamp } from './scenery.ts';
import type { VenueBuilder } from './types.ts';

const HALF = 2.75;
/** The alley lets out on a back street, and this wall across it catches the light behind the outlaw. */
const FAR_WALL = -26;

/** Buildings along the alley: side, near end, far end, height, boards or plaster, tint. */
const WALLS = [
  [-1, 7, -5.4, 5.4, 'planks', 0xb8aaa0], [-1, -5.4, -12.2, 4.3, 'adobe', 0xc9b8a8], [-1, -12.2, -18.6, 5.8, 'planks', 0xa89a92],
  [1, 7, -2.8, 4.4, 'adobe', 0xbfae9e], [1, -2.8, -11, 6, 'planks', 0xb0a298], [1, -11, -18.6, 4.6, 'adobe', 0xc4b2a0],
] as const;

const ALLEY_LAMPS: readonly Lamp[] = [
  { x: -2.4, y: 2.5, z: -3.9, power: 22, reach: 6 },
  { x: 2.4, y: 2.6, z: -8.6, power: 22, reach: 6 },
  { x: -2.4, y: 2.6, z: -13.4, power: 22, reach: 6 },
];
/** Brighter, so the outlaw stands dark against them. */
const STREET_LAMPS: readonly Lamp[] = [-6, -2.1, 2.1, 6].map((x) => ({ x, y: 2.45, z: FAR_WALL + 0.75, power: 26, reach: 8 }));

function addWalls(town: TownBuilder): void {
  for (const [side, from, to, height, skin, tint] of WALLS) {
    const width = from - to;
    const z = (from + to) / 2;
    const face = side * HALF;
    town.box(skin, 5, height, width, face + side * 2.52, height / 2, z, { tint, solid: skin === 'planks' ? 'wood' : 'stone' });
    addPanel(town, skin, width, height, face, height / 2, z, { tint, ry: -side * Math.PI / 2 });
    town.box('planks', 0.3, 0.16, width, face - side * 0.1, height + 0.02, z, { tint: 0x5e5048 });
    if (skin === 'planks') town.box('planks', 0.08, height, 0.16, face - side * 0.03, height / 2, to + 0.08, { tint: 0x5e5048, vertical: true });
  }
  // A board fence closes the end behind the player.
  town.box('planks', HALF * 2, 2.3, 0.1, 0, 1.15, 6.4, { tint: 0x7a6c62, vertical: true, solid: 'wood' });
  for (const [side, z, y, lit] of [[-1, -8.6, 2.9, true], [1, -5.6, 3.9, true], [-1, 1.4, 3.6, false], [1, -14.6, 2.8, false], [-1, -15.8, 4.2, true]] as const) {
    addWindow(town, side, side * HALF, y, z, 0.85, 1.05, 0x54463e, lit);
  }
}

function addBackStreet(town: TownBuilder): void {
  const z = FAR_WALL;
  town.box('adobe', 24, 4.6, 4, 0, 2.3, z - 2.02, { tint: 0xd8c2a8, solid: 'stone' });
  addPanel(town, 'adobe', 24, 4.6, 0, 2.3, z, { tint: 0xd8c2a8 });
  town.box('planks', 24.3, 0.18, 0.4, 0, 4.66, z, { tint: 0x5e5048 });
  for (let x = -11; x < 12; x += 1.4) {
    town.add('planks', new THREE.CylinderGeometry(0.08, 0.09, 0.6, 6).rotateX(Math.PI / 2).translate(x, 3.95, z + 0.2), 0x6a584c);
  }
  // Doors either side, so nothing dark stands directly behind him.
  for (const x of [-4.2, 4.2]) {
    town.box('planks', 1.1, 2.2, 0.08, x, 1.1, z + 0.03, { tint: 0x6e5444, vertical: true });
    town.box('planks', 1.4, 0.14, 0.12, x, 2.27, z + 0.04, { tint: 0x54463e });
  }
  for (const lamp of STREET_LAMPS) {
    town.box('iron', 0.03, 0.03, 0.8, lamp.x, lamp.y + 0.42, z + 0.4, { tint: 0x33291f });
    addLantern(town, lamp, 0.2);
  }
}

/** Sheets left out overnight: above a tall hat, and beyond the captions. */
function addWashing(town: TownBuilder, z: number, y: number, sheets: readonly (readonly [number, number, number])[]): void {
  town.box('iron', HALF * 2, 0.014, 0.014, 0, y, z, { tint: 0x4a4038 });
  sheets.forEach(([x, width, drop], i) => {
    const cloth = new THREE.PlaneGeometry(width, drop, 6, 3);
    const position = cloth.getAttribute('position');
    for (let v = 0; v < position.count; v++) {
      const hang = 0.5 - position.getY(v) / drop;
      position.setZ(v, Math.sin(position.getX(v) * 9 + i * 2) * 0.05 * hang);
    }
    cloth.computeVertexNormals();
    // Both faces, as the shared materials only draw the front.
    const back = cloth.clone().rotateY(Math.PI);
    for (const side of [cloth, back]) town.add('adobe', side.translate(x, y - drop / 2, z), new THREE.Color(1.1, 1.15, 1.3));
  });
}

/** A crack between buildings at midnight: cold moon above, lanterns at every other door. */
export const buildLanternAlley: VenueBuilder = ({ materials, palette }) => {
  const town = new TownBuilder();
  addLand(town, [0.92, 0.9, 0.92], { width: 24, from: 9, to: -34, cell: 0.6 });
  addWalls(town);
  addBackStreet(town);
  addWashing(town, -9.2, 3.75, [[-1.5, 0.9, 1.05], [-0.4, 0.7, 0.8], [1.2, 1.1, 1.2]]);
  addWashing(town, -12.8, 3.65, [[-0.9, 1.1, 1.1], [0.6, 0.6, 0.75], [1.6, 0.8, 0.95]]);
  // A shop's back door, and its shingle hung out over the alley.
  const sign = atlas(new THREE.PlaneGeometry(1.5, 0.35), signRect('UNDERTAKER'));
  town.add('signs', sign.translate(1.9, 2.95, -3.52));
  town.box('planks', 1.6, 0.44, 0.05, 1.9, 2.95, -3.56, { tint: 0x5e5048 });

  // Cover: one either side of the player's mark, and one for the man opposite.
  addCrate(town, -1.15, 0, -0.6, 0.72, 0.95);
  addCrate(town, 1.3, 0, -0.75, 0.74, 0.95);
  addCrate(town, 1.66, 0, -15.4, 0.74, 0.95);
  for (const [x, base, z, size, turn] of [
    [2.25, 0, -5.4, 0.85, 0.1], [2.3, 0.85, -5.45, 0.55, -0.35], [-2.25, 0, -9.8, 0.8, 0.2],
    [-2.2, 0, -10.75, 0.65, -0.15], [2.3, 0, -12.6, 0.75, 0.25], [-3.6, 0, -24.4, 0.9, 0.3], [5.4, 0, -24.6, 1, -0.2],
  ] as const) addCrate(town, x, base, z, size, size, turn);
  for (const lamp of ALLEY_LAMPS) {
    town.box('iron', 0.4, 0.03, 0.03, lamp.x + Math.sign(lamp.x) * 0.16, lamp.y + 0.42, lamp.z, { tint: 0x33291f });
    addLantern(town, lamp, 0.2);
  }

  const meshes = town.build(materials);
  bakeLamps(meshes, [...ALLEY_LAMPS, ...STREET_LAMPS], [1.5, 0.72, 0.2]);
  const barrels = createBarrels(materials.barrel, [[-2.3, 0, 1.6, 0.4], [2.3, 0, 1.2, 1.7], [-2.3, 0, -7.1, 0.9], [-2.3, 0, -17.3, 2.1]]);
  const group = new THREE.Group();
  group.add(createMesas(materials.skyline, palette), ...meshes, barrels.mesh);
  return {
    group,
    colliders: [...town.colliders, ...barrels.colliders],
    // The church clock, over the rooftops.
    bell: new THREE.Vector3(-7, 11, -40),
    bounds: { x: 2.4, zMin: -3.2, zMax: 2 },
    floorAt: flat,
  };
};
