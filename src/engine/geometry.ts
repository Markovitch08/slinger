import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const WHITE = new THREE.Color(1, 1, 1);
const scratchColor = new THREE.Color();

/** Fills a vertex colour attribute; merged meshes use it for per-part tint. */
export function tint(geometry: THREE.BufferGeometry, color: THREE.ColorRepresentation): THREE.BufferGeometry {
  scratchColor.set(color);
  const count = geometry.getAttribute('position').count;
  const data = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) scratchColor.toArray(data, i * 3);
  geometry.setAttribute('color', new THREE.BufferAttribute(data, 3));
  return geometry;
}

/** Merges parts, whatever mix of indexed/coloured they are, and frees the inputs. */
export function merge(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const prepared = parts.map((part) => {
    const flat = part.index ? part.toNonIndexed() : part;
    if (!flat.getAttribute('color')) tint(flat, WHITE);
    if (flat !== part) part.dispose();
    return flat;
  });
  const merged = mergeGeometries(prepared, false);
  if (!merged) throw new Error('Geometry parts have mismatched attributes');
  for (const part of prepared) part.dispose();
  merged.computeBoundingSphere();
  return merged;
}

/** Takes an object out of the scene and frees its GPU buffers. Materials and textures are shared, so they stay. */
export function disposeTree(root: THREE.Object3D): void {
  root.removeFromParent();
  root.traverse((object) => {
    if (!(object instanceof THREE.Mesh)) return;
    (object.geometry as THREE.BufferGeometry).dispose();
    if (object instanceof THREE.InstancedMesh) object.dispose();
    if (object instanceof THREE.SkinnedMesh) object.skeleton.dispose();
  });
}

/**
 * Box whose UVs are measured in metres, so every board in town shares one texel
 * density. `vertical` turns the grain upright.
 */
export function worldBox(
  width: number,
  height: number,
  depth: number,
  metresPerTile = 2,
  vertical = false,
): THREE.BufferGeometry {
  const geometry = new THREE.BoxGeometry(width, height, depth);
  const uv = geometry.getAttribute('uv') as THREE.BufferAttribute;
  // BoxGeometry face order: +x, -x, +y, -y, +z, -z, four vertices each.
  const spans = [
    [depth, height],
    [depth, height],
    [width, depth],
    [width, depth],
    [width, height],
    [width, height],
  ] as const;
  for (let face = 0; face < 6; face++) {
    const [su, sv] = spans[face]!;
    for (let v = 0; v < 4; v++) {
      const i = face * 4 + v;
      const u = (uv.getX(i) * su) / metresPerTile;
      const w = (uv.getY(i) * sv) / metresPerTile;
      if (vertical) uv.setXY(i, w, u);
      else uv.setXY(i, u, w);
    }
  }
  return geometry;
}

export function place(
  geometry: THREE.BufferGeometry,
  x: number,
  y: number,
  z: number,
  rx = 0,
  ry = 0,
  rz = 0,
): THREE.BufferGeometry {
  if (rx) geometry.rotateX(rx);
  if (rz) geometry.rotateZ(rz);
  if (ry) geometry.rotateY(ry);
  return geometry.translate(x, y, z);
}

export interface Ring {
  /** Centre of the ring. */
  readonly x?: number;
  readonly y: number;
  readonly z?: number;
  /** Radii along x and z. */
  readonly rx: number;
  readonly rz: number;
}

export interface LoftOptions {
  segments?: number;
  /** Superellipse exponent: 2 is an ellipse, higher is squarer. */
  power?: number;
  /** Arc covered, in radians, measured from +z towards +x. Default: a closed tube. */
  arcStart?: number;
  arcLength?: number;
  capTop?: boolean;
  capBottom?: boolean;
  /** Rectangle of the texture to map onto: u0, v0, u1, v1. */
  uv?: readonly [number, number, number, number];
}

/**
 * Skins a stack of elliptical rings running along y. Limbs, torsos, coats, hats and
 * grips are all lofts, which is what keeps the figures organic instead of blocky.
 */
export function loft(rings: readonly Ring[], options: LoftOptions = {}): THREE.BufferGeometry {
  const {
    segments = 12,
    power = 2,
    arcStart = -Math.PI,
    arcLength = Math.PI * 2,
    capTop = false,
    capBottom = false,
    uv = [0, 0, 1, 1],
  } = options;
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  const stride = segments + 1;
  const [u0, v0, u1, v1] = uv;

  rings.forEach((ring, r) => {
    const v = v0 + (v1 - v0) * (r / (rings.length - 1));
    for (let s = 0; s <= segments; s++) {
      const t = s / segments;
      const angle = arcStart + arcLength * t;
      const sin = Math.sin(angle);
      const cos = Math.cos(angle);
      const k = Math.pow(Math.pow(Math.abs(sin), power) + Math.pow(Math.abs(cos), power), -1 / power);
      positions.push((ring.x ?? 0) + sin * k * ring.rx, ring.y, (ring.z ?? 0) + cos * k * ring.rz);
      uvs.push(u0 + (u1 - u0) * t, v);
    }
  });
  const ascending = rings[rings.length - 1]!.y >= rings[0]!.y;
  for (let r = 0; r < rings.length - 1; r++) {
    for (let s = 0; s < segments; s++) {
      const a = r * stride + s;
      const b = a + 1;
      const c = a + stride;
      const d = c + 1;
      if (ascending) indices.push(a, b, d, a, d, c);
      else indices.push(a, d, b, a, c, d);
    }
  }
  const cap = (ringIndex: number, up: boolean) => {
    const ring = rings[ringIndex]!;
    const centre = positions.length / 3;
    positions.push(ring.x ?? 0, ring.y, ring.z ?? 0);
    uvs.push((u0 + u1) / 2, (v0 + v1) / 2);
    for (let s = 0; s < segments; s++) {
      const a = ringIndex * stride + s;
      if (up) indices.push(centre, a, a + 1);
      else indices.push(centre, a + 1, a);
    }
  };
  if (capBottom) cap(ascending ? 0 : rings.length - 1, false);
  if (capTop) cap(ascending ? rings.length - 1 : 0, true);

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  // A closed tube duplicates its seam vertices for UVs; average their normals.
  if (arcLength >= Math.PI * 2 - 1e-6) {
    const normal = geometry.getAttribute('normal');
    const a = new THREE.Vector3();
    const b = new THREE.Vector3();
    for (let r = 0; r < rings.length; r++) {
      const first = r * stride;
      const last = first + segments;
      a.fromBufferAttribute(normal, first).add(b.fromBufferAttribute(normal, last)).normalize();
      normal.setXYZ(first, a.x, a.y, a.z);
      normal.setXYZ(last, a.x, a.y, a.z);
    }
  }
  return geometry;
}

/** Fits existing UVs into a rectangle of a texture atlas. */
export function atlas(
  geometry: THREE.BufferGeometry,
  [u0, v0, u1, v1]: readonly [number, number, number, number],
): THREE.BufferGeometry {
  const uv = geometry.getAttribute('uv') as THREE.BufferAttribute;
  for (let i = 0; i < uv.count; i++) {
    uv.setXY(i, u0 + (u1 - u0) * uv.getX(i), v0 + (v1 - v0) * uv.getY(i));
  }
  return geometry;
}
