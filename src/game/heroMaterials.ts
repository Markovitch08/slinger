import * as THREE from 'three';
import { retroStandard, retrofy } from '../engine/retroMaterial.ts';
import type { HeroTextures } from './heroTextures.ts';

/** Shared by every gun and gunman, and kept for the session so no mode ever recompiles them. */
export function createHeroMaterials(textures: HeroTextures) {
  return {
    steel: retroStandard({ map: textures.steel, roughnessMap: textures.steel, vertexColors: true, metalness: 0.92, roughness: 0.42 }),
    brass: retroStandard({ vertexColors: true, metalness: 0.95, roughness: 0.24 }),
    walnut: retroStandard({ map: textures.walnut, roughness: 0.42, metalness: 0 }),
    leather: retroStandard({ map: textures.outlaw, vertexColors: true, roughness: 0.72, side: THREE.DoubleSide }),
    aimDot: retrofy(new THREE.MeshBasicMaterial({ vertexColors: true, depthTest: false, transparent: true, toneMapped: false, fog: false })),
    /** Loose canvas. Flat shading takes its normals from the moving cloth itself. */
    cloth: retroStandard({ map: textures.cloth, roughness: 0.95, side: THREE.DoubleSide, flatShading: true }),
    outlaw: retroStandard({ map: textures.outlaw, vertexColors: true, roughness: 0.88, side: THREE.DoubleSide }, 'rim'),
    outlawGun: retroStandard({ vertexColors: true, map: textures.steel, metalness: 0.75, roughness: 0.36 }, 'rim'),
  };
}

export type HeroMaterials = ReturnType<typeof createHeroMaterials>;
