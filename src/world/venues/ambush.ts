import * as THREE from 'three';
import { merge } from '../../engine/geometry.ts';
import { boxCollider } from '../colliders.ts';
import { createBarrels } from '../props.ts';
import { createMesas } from '../sky.ts';
import { addTrough, BELL_POSITION, createStreet, floorHeightAt, TownBuilder } from '../street.ts';
import type { VenueBuilder } from './types.ts';

/** Somewhere a gunman can hide and shoot from. */
export interface Post {
  readonly id: string;
  /** Where he stands to shoot. */
  readonly at: THREE.Vector3;
  /** Crouched behind something at `at`, or round a corner at `hideX`. */
  readonly hides: 'crouch' | 'step';
  readonly hideX: number;
  /** Which way he faces as he drops, so that he lands on clear floor. */
  readonly fallYaw: number;
  /** Up on a gallery: whatever is shot off him lands there too. */
  readonly raised: boolean;
}

const GALLERY = 3.22;
const EDGE = 5;
const WALL = 6.9;
/** Ends of each gallery along the street: the porches they stand on. */
const GALLERIES = [
  { side: -1, from: -0.6, to: -11, tint: 0x8f4a34 },
  { side: 1, from: -2.4, to: -11.4, tint: 0x57675f },
] as const;
const PARAPET = 0.86;

const crouch = (id: string, x: number, y: number, z: number): Post => ({
  id, at: new THREE.Vector3(x, y, z), hides: 'crouch', hideX: x, fallYaw: 0, raised: y > 1,
});
const step = (id: string, x: number, z: number, hideX: number): Post => ({
  id, at: new THREE.Vector3(x, 0, z), hides: 'step', hideX, fallYaw: -Math.sign(x) * (Math.PI / 2), raised: false,
});

/** In the order the waves start using them. */
export const POSTS: readonly Post[] = [
  crouch('near wagon', -1.9, 0, -9.95),
  crouch('saloon gallery', -5.55, GALLERY, -8.4),
  step('hotel alley', 6.1, -12.3, 8.3),
  crouch('far wagon', 2.3, 0, -13.95),
  crouch('hotel gallery', 5.55, GALLERY, -6.4),
  step('saloon alley', -4.85, -11.95, -7.8),
  crouch('hotel gallery end', 5.55, GALLERY, -9.2),
  crouch('saloon gallery front', -5.55, GALLERY, -5.4),
  step('store alley', -5, -21, -7.7),
];

/** Near ends of the galleries: they look down past the player's cover. */
export const FLANKS: readonly Post[] = [
  crouch('saloon corner', -5.55, GALLERY, -2.2),
  crouch('hotel corner', 5.55, GALLERY, -3.4),
];

/** Where the player can duck. */
export const COVER: readonly THREE.Vector3[] = [
  new THREE.Vector3(-1.2, 0, -0.25), new THREE.Vector3(1.3, 0, -0.1), new THREE.Vector3(3.2, 0, -0.25),
];

/** As the floor looks to something dropped on a gallery. */
export function galleryFloorAt(x: number, z: number): number {
  const across = Math.abs(x);
  for (let i = 0; i < GALLERIES.length; i++) {
    const g = GALLERIES[i]!;
    if (g.side === Math.sign(x) && across >= EDGE && across <= WALL && z <= g.from && z >= g.to) return GALLERY;
  }
  return floorHeightAt(x, z);
}

function addGallery(town: TownBuilder, { side, from, to, tint }: (typeof GALLERIES)[number]): void {
  const length = from - to;
  const z = (from + to) / 2;
  const edge = side * (EDGE + 0.02);
  town.box('planks', WALL - EDGE + 0.04, 0.09, length, side * ((EDGE + WALL) / 2), GALLERY - 0.045, z, {
    tint: 0xb59a7c, vertical: true, solid: 'wood',
  });
  town.box('planks', 0.08, 0.42, length + 0.06, side * (EDGE - 0.04), GALLERY - 0.17, z, { tint });
  // Close-set boards, so a man can crouch behind them.
  const boards = Math.round(length / 0.24);
  for (let i = 0; i < boards; i++) {
    const shade = [0xc2a684, 0xb1957a, 0xcbb08e][i % 3]!;
    town.box('planks', 0.035, PARAPET - 0.14, 0.215, edge, GALLERY + PARAPET / 2, from - (i + 0.5) * (length / boards), {
      tint: shade, vertical: true,
    });
  }
  town.box('planks', 0.12, 0.07, length + 0.1, edge, GALLERY + PARAPET - 0.03, z, { tint });
  town.colliders.push(boxCollider('wood', 0.06, PARAPET, length, edge, GALLERY + PARAPET / 2, z));
  const posts = Math.round(length / 2.6) + 1;
  for (let i = 0; i < posts; i++) {
    town.box('planks', 0.13, PARAPET + 0.1, 0.13, edge, GALLERY + (PARAPET + 0.1) / 2, from - 0.12 - (i * (length - 0.24)) / (posts - 1), {
      tint, vertical: true,
    });
  }
}

const BED = { length: 2.9, height: 1.14, z: 0.62 };

/** A farm wagon on its side: the floor of the bed stands up as a wall, underside to the player. */
function addWagon(town: TownBuilder, x: number, z: number, turn: number, tint: number): void {
  const at = new THREE.Matrix4().makeRotationY(turn).setPosition(x, 0, z);
  const add = (geometry: THREE.BufferGeometry, color: number) => town.add('planks', geometry.applyMatrix4(at), color);
  const { length, height } = BED;
  const plank = height / 5;
  for (let i = 0; i < 5; i++) {
    add(new THREE.BoxGeometry(length, plank - 0.012, 0.06).rotateX(-0.07).translate(0, plank * (i + 0.5), 0.03 - i * 0.016), i % 2 ? tint : tint - 0x0c0a08);
  }
  // Sideboards lie flat on the ground and stick out from the top, away from the player.
  add(new THREE.BoxGeometry(length, 0.05, 0.42).translate(0, 0.03, -0.24), tint);
  add(new THREE.BoxGeometry(length, 0.05, 0.3).rotateX(0.12).translate(0, height - 0.02, -0.2), tint);
  for (const end of [-1, 1]) {
    add(new THREE.BoxGeometry(0.05, height * 0.94, 0.4).translate(end * (length / 2 - 0.03), height * 0.48, -0.24), 0x8a6a4e);
    // Axle, then the wheels at either end of it: one in the dirt, one in the air.
    add(new THREE.BoxGeometry(0.11, height * 1.02, 0.12).translate(end * 0.95, height * 0.51, 0.16), 0x7a5a42);
    for (const top of [false, true]) {
      const wheel: THREE.BufferGeometry[] = [new THREE.TorusGeometry(0.44, 0.035, 5, 16), new THREE.CylinderGeometry(0.075, 0.075, 0.16, 7).rotateX(Math.PI / 2)];
      for (let i = 0; i < 5; i++) wheel.push(new THREE.BoxGeometry(0.04, 0.86, 0.03).rotateZ((i * Math.PI) / 5));
      const lean = top ? end * 0.16 : 0;
      add(merge(wheel).rotateX(Math.PI / 2 + (top ? 0.2 : 0)).rotateZ(lean).translate(end * 0.95, top ? height - 0.03 : 0.05, 0.5), 0x9a6a44);
    }
  }
  // The shaft, snapped upwards as she went over.
  add(new THREE.BoxGeometry(1.7, 0.08, 0.09).rotateZ(0.42).translate(length / 2 + 0.7, 0.62, 0.05), 0x8a6a4e);
  const slices = 5;
  for (let i = 0; i < slices; i++) {
    const along = ((i + 0.5) / slices - 0.5) * length;
    town.colliders.push(boxCollider(
      'wood', length / slices + 0.02, height, 0.12, x + along * Math.cos(turn), height / 2, z - along * Math.sin(turn),
    ));
  }
}

function addCrates(town: TownBuilder, x: number, z: number): void {
  for (const [dx, y, size, turn, tint] of [
    [-0.34, 0, 0.66, 0.04, 0xb79a76], [0.34, 0, 0.66, -0.05, 0xa88a68],
    [-0.32, 0.66, 0.6, -0.06, 0xa98d70], [0.32, 0.66, 0.6, 0.07, 0xbda07c],
  ] as const) {
    town.box('planks', size, size, 0.56, x + dx, y + size / 2, z, { ry: turn, tint });
    for (const edge of [-1, 1]) {
      town.box('planks', size + 0.02, 0.07, 0.6, x + dx, y + size / 2 + edge * (size / 2 - 0.035), z, { ry: turn, tint: 0x86684c });
    }
  }
  town.colliders.push(boxCollider('wood', 1.34, 1.26, 0.56, x, 0.63, z));
}

/** x, y, z, turn. */
const BARRELS = [
  [0.96, 0, -0.75, 0.9], [1.66, 0, -0.78, 2.2],
  [-4.45, 0, -1.9, 0.4], [4.5, 0, -2.6, 2.0], [-6.3, 0.18, -10.4, 1.3],
  [-0.05, 0, -8.7, 1.9], [4.3, 0, -14.6, 0.9], [-3.9, 0, -14.8, 2.4], [-4.4, 0, -20.4, 0.2],
] as const;

/** Main Street with the town shut up and the posse in it. */
export const buildAmbush: VenueBuilder = ({ materials, palette }) => {
  const street = createStreet(materials);
  const siege = new TownBuilder();
  for (const gallery of GALLERIES) addGallery(siege, gallery);
  addWagon(siege, -1.9, -9.25, 0.08, 0xa8805c);
  addWagon(siege, 2.3, -13.25, -0.1, 0x9c8a70);
  addCrates(siege, -1.2, -0.95);
  addCrates(siege, 3.2, -0.95);
  addTrough(siege, 2.45, -2.3);
  const barrels = createBarrels(materials.barrel, BARRELS);
  const group = new THREE.Group();
  group.add(createMesas(materials.skyline, palette), ...street.meshes, ...siege.build(materials), barrels.mesh);
  return {
    group,
    colliders: [...street.colliders, ...siege.colliders, ...barrels.colliders],
    bell: BELL_POSITION,
    floorAt: floorHeightAt,
  };
};
