import * as THREE from 'three';
import { MODE_BOARD_COLLIDER } from '../modeBoard.ts';
import { createBarrels, Tumbleweeds } from '../props.ts';
import { createMesas } from '../sky.ts';
import { BELL_POSITION, createStreet, floorHeightAt } from '../street.ts';
import type { VenueBuilder } from './types.ts';

/** x, y, z, turn. */
const BARRELS = [
  // Cover: one either side of the player's mark, and one the Regulator ducks behind.
  [-1.15, 0, -0.6, 0.9], [1.3, 0, -0.75, 2.2], [1.64, 0, -15.4, 0.6],
  [-4.45, 0, -1.9, 0.4], [-6.3, 0.18, -10.4, 1.3], [-5.6, 0.18, -10.55, 2.6],
  [4.5, 0, -2.6, 2.0], [4.35, 0, -11.9, 0.9], [4.9, 0, -12.55, 2.9],
  [-4.5, 0, -12.1, 1.9], [-4.4, 0, -20.8, 0.2], [4.6, 0, -20.6, 1.5], [4.5, 0, -32.5, 0.7],
] as const;

export const buildMainStreet: VenueBuilder = ({ materials, palette }) => {
  const street = createStreet(materials);
  const barrels = createBarrels(materials.barrel, BARRELS);
  const weeds = new Tumbleweeds(materials.tumbleweed);
  const group = new THREE.Group();
  group.add(createMesas(materials.skyline, palette), ...street.meshes, barrels.mesh, weeds.mesh);
  return {
    group,
    colliders: [...street.colliders, ...barrels.colliders, MODE_BOARD_COLLIDER],
    bell: BELL_POSITION,
    floorAt: floorHeightAt,
    update: (dt) => weeds.update(dt),
  };
};
