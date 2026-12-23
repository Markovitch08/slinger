import * as THREE from 'three';
import { retroStandard, retrofy } from '../engine/retroMaterial.ts';
import type { WorldTextures } from './textures.ts';

/**
 * Made once and shared by every venue. three.js throws a compiled shader away with the
 * last material that uses it, so materials owned by a venue would recompile on each visit.
 */
export function createWorldMaterials(textures: WorldTextures) {
  const standard = (params: THREE.MeshStandardMaterialParameters) =>
    retroStandard({ vertexColors: true, roughness: 0.92, metalness: 0, ...params });
  return {
    planks: standard({ map: textures.planks }),
    adobe: standard({ map: textures.adobe, roughness: 0.97 }),
    shingles: standard({ map: textures.shingles }),
    signs: standard({ map: textures.signs, roughness: 0.8 }),
    dirt: standard({ map: textures.dirt, roughness: 1 }),
    glass: standard({ color: 0x2b3338, roughness: 0.12, metalness: 0.55 }),
    iron: standard({ roughness: 0.42, metalness: 0.85 }),
    glow: retrofy(new THREE.MeshBasicMaterial({ vertexColors: true })),
    barrel: retroStandard({ map: textures.barrel, roughness: 0.8 }),
    tumbleweed: retroStandard({ color: 0xa5814f, roughness: 1 }),
    /** Buttes on the skyline, hazed by hand because they stand beyond the reach of fog. */
    skyline: retrofy(new THREE.MeshBasicMaterial({ vertexColors: true, fog: false, toneMapped: false })),
  };
}

export type WorldMaterials = ReturnType<typeof createWorldMaterials>;
