import * as THREE from 'three';
import { place, worldBox } from '../../engine/geometry.ts';
import { seededRandom } from '../../engine/random.ts';
import type { BoxCollider, Collider } from '../colliders.ts';
import type { Batch, TownBuilder } from '../street.ts';

/** Linear RGB. Above 1 it glows, or brightens the texture beneath. */
type Rgb = readonly [number, number, number];

export const flat = (): number => 0;

const smooth = (from: number, to: number, x: number) => THREE.MathUtils.smoothstep(x, from, to);

/**
 * Bare ground to the horizon: a fine patch that follows `height`, on a coarse plain that
 * swallows it at the edges. Neither may have a vertex at the spawn point (see street.ts).
 */
export function addLand(
  town: TownBuilder, color: Rgb,
  patch: { width: number; from: number; to: number; cell: number },
  height: (x: number, z: number) => number = flat, shade: (x: number, z: number) => number = () => 1,
): void {
  const random = seededRandom(77);
  const lay = (geometry: THREE.BufferGeometry, heightAt: (x: number, z: number) => number) => {
    const position = geometry.getAttribute('position');
    const uv = geometry.getAttribute('uv');
    const colors = new Float32Array(position.count * 3);
    for (let i = 0; i < position.count; i++) {
      const x = position.getX(i);
      const z = position.getZ(i);
      position.setY(i, heightAt(x, z));
      uv.setXY(i, x / 2.6, z / 2.6);
      const k = (0.84 + random() * 0.24) * shade(x, z);
      for (let c = 0; c < 3; c++) colors[i * 3 + c] = color[c]! * k;
    }
    geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geometry.computeVertexNormals();
    town.addPainted('dirt', geometry);
  };
  const { width, from, to, cell } = patch;
  const depth = from - to;
  lay(new THREE.PlaneGeometry(width, depth, Math.round(width / cell), Math.round(depth / cell))
    .rotateX(-Math.PI / 2).translate(0.13, 0, (from + to) / 2 + 0.17), height);
  lay(new THREE.PlaneGeometry(1100, 1100, 60, 60).rotateX(-Math.PI / 2).translate(5.3, 0, 7.1), (x, z) => {
    const r = Math.hypot(x, z + 15);
    return r > 75 ? (random() - 0.35) * Math.min(3.2, (r - 75) * 0.05) : -0.05;
  });
}

/** A flat sheet cut fine enough to carry pools of lamplight. Faces +z until turned. */
export function addPanel(
  town: TownBuilder, batch: Batch, width: number, height: number,
  x: number, y: number, z: number,
  { tint, rx, ry, vertical = false }: { tint: THREE.ColorRepresentation; rx?: number; ry?: number; vertical?: boolean },
): void {
  const cell = 0.7;
  const geometry = new THREE.PlaneGeometry(width, height, Math.ceil(width / cell), Math.ceil(height / cell));
  const uv = geometry.getAttribute('uv');
  for (let i = 0; i < uv.count; i++) {
    const u = (uv.getX(i) * width) / 2;
    const v = (uv.getY(i) * height) / 2;
    if (vertical) uv.setXY(i, v, u);
    else uv.setXY(i, u, v);
  }
  town.add(batch, place(geometry, x, y, z, rx, ry), tint);
}

/** A battened packing crate, standing on `base`. Solid. */
export function addCrate(
  town: TownBuilder, x: number, base: number, z: number, width: number, height: number, turn = 0,
): void {
  town.box('planks', width, height, width, x, base + height / 2, z, { ry: turn, tint: 0xb08a5e, solid: 'wood' });
  for (const s of [-1, 1]) {
    for (const [w, h, dx, dy] of [[width + 0.03, 0.09, 0, s * (height / 2 - 0.045)], [0.09, height, s * (width / 2 - 0.045), 0]] as const) {
      const batten = worldBox(w, h, width + 0.035, 2, h > w).translate(dx, 0, 0);
      town.add('planks', place(batten, x, base + height / 2 + dy, z, 0, turn), 0x8a6a48);
    }
  }
}

/** A weathered boulder with broken faces, half sunk in the sand. */
export function addRock(
  town: TownBuilder, x: number, y: number, z: number, rx: number, ry: number, rz: number,
  color: THREE.ColorRepresentation, seed: number, solid = true,
): void {
  const geometry = new THREE.IcosahedronGeometry(1, ry > 0.5 ? 2 : 1);
  const position = geometry.getAttribute('position');
  const uv = geometry.getAttribute('uv');
  for (let i = 0; i < position.count; i++) {
    const px = position.getX(i), py = position.getY(i), pz = position.getZ(i);
    // A function of direction, so the corners that faces share stay together.
    const k = 1 + 0.07 * Math.sin(px * 5.1 + seed) + 0.06 * Math.sin(py * 6.3 + seed * 2.7) + 0.06 * Math.sin(pz * 5.7 + seed * 1.9);
    position.setXYZ(i, px * k * rx, py * k * ry, pz * k * rz);
    uv.setXY(i, (px * rx + pz * rz) * 0.6, py * ry * 0.6);
  }
  geometry.computeVertexNormals();
  town.add('adobe', geometry.translate(x, y, z), color);
  if (solid) {
    town.colliders.push({ shape: 'cylinder', kind: 'stone', x, z, radius: Math.min(rx, rz) * 0.82, minY: 0, maxY: y + ry * 0.86 });
  }
}

export interface Lamp {
  readonly x: number; readonly y: number; readonly z: number;
  /** Illumination of a surface one metre away, relative to the daylight on it. */
  readonly power: number;
  /** Nothing is lit beyond this. */
  readonly reach: number;
}

const FLAME: Rgb = [3.4, 1.75, 0.55];

/** An iron storm lantern with its flame lit, hung from a cord `drop` metres long. */
export function addLantern(town: TownBuilder, { x, y, z }: Lamp, drop = 0.3, flame: Rgb = FLAME): void {
  town.add('glow', new THREE.CylinderGeometry(0.065, 0.075, 0.17, 7).translate(x, y, z), new THREE.Color(...flame));
  town.add('iron', new THREE.CylinderGeometry(0.1, 0.11, 0.06, 7).translate(x, y - 0.12, z), 0x4a3c30);
  town.add('iron', new THREE.ConeGeometry(0.125, 0.12, 7).translate(x, y + 0.15, z), 0x4a3c30);
  for (const s of [-1, 1]) town.box('iron', 0.015, 0.2, 0.015, x + s * 0.085, y, z, { tint: 0x4a3c30 });
  town.box('iron', 0.014, drop, 0.014, x, y + 0.2 + drop / 2, z, { tint: 0x33291f });
}

/**
 * Lamplight painted into vertex colours. A real light would make three.js recompile every
 * material, and a dozen of them would sink the frame rate on a headset.
 */
export function bakeLamps(meshes: readonly THREE.Mesh[], lamps: readonly Lamp[], warmth: Rgb): void {
  for (const mesh of meshes) {
    if (mesh.name === 'glow' || mesh.name === 'glass') continue;
    const position = mesh.geometry.getAttribute('position');
    const normal = mesh.geometry.getAttribute('normal');
    const color = mesh.geometry.getAttribute('color');
    for (let i = 0; i < position.count; i++) {
      let light = 0;
      for (const lamp of lamps) {
        const dx = lamp.x - position.getX(i), dy = lamp.y - position.getY(i), dz = lamp.z - position.getZ(i);
        const distance = Math.hypot(dx, dy, dz);
        if (distance >= lamp.reach) continue;
        const facing = (dx * normal.getX(i) + dy * normal.getY(i) + dz * normal.getZ(i)) / Math.max(distance, 0.01);
        // Wrapped a little, so the wall a lantern hangs on isn't left black beside it.
        const lit = Math.max(0, facing * 0.8 + 0.2);
        light += (lamp.power * lit * (1 - smooth(lamp.reach * 0.35, lamp.reach, distance))) / (distance * distance + 0.6);
      }
      if (light > 0) {
        color.setXYZ(
          i, color.getX(i) * (1 + light * warmth[0]), color.getY(i) * (1 + light * warmth[1]), color.getZ(i) * (1 + light * warmth[2]),
        );
      }
    }
  }
}

/** Moves a finished set piece, solid parts and all. */
export function shift(meshes: readonly THREE.Mesh[], colliders: readonly Collider[], x: number, y: number): Collider[] {
  for (const mesh of meshes) mesh.geometry.translate(x, y, 0);
  return colliders.map((c) => {
    const height = { minY: c.minY + y, maxY: c.maxY + y };
    if (c.shape === 'cylinder') return { ...c, ...height, x: c.x + x };
    return { ...c, ...height, minX: c.minX + x, maxX: c.maxX + x } satisfies BoxCollider;
  });
}
